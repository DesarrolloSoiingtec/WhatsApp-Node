const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const qrcode = require('qrcode');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const axios = require('axios');

const { default: makeWASocket, DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState, downloadMediaMessage } = require('@whiskeysockets/baileys');

// --- Setup Express & Socket.io
const app = express();
const server = http.createServer(app);
const io = socketIo(server, { cors: { origin: '*' } });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let sock;
let isAuthenticated = false;
let currentQR = null;

// Ajusta la URL base a tu webhook ngrok + nuevo prefijo sin auth
const LARAVEL_URL = 'https://webhookapi.ngrok.app/api';
const WHATSAPP_ENDPOINT = '5f675d5a-01a8-4b34-afc0-18d5ce96365c/whatsapp/receive/message';

// Storage para mensajes de audio para descarga posterior
const audioMessagesCache = new Map();

// --- Handlers
async function handleIncoming({ messages }) {
  for (const msg of messages) {
    if (!msg.message || msg.key.fromMe) continue;

    const from = msg.key.remoteJid;
    const body = msg.message.conversation || msg.message.extendedTextMessage?.text || '';

    // Si es un mensaje de audio, guardarlo en cache para descarga posterior
    if (msg.message.audioMessage) {
      console.log('🎵 Mensaje de audio detectado, guardando en cache para descarga');
      audioMessagesCache.set(msg.key.id, msg);

      // Limpiar cache después de 5 minutos para evitar acumulación
      setTimeout(() => {
        audioMessagesCache.delete(msg.key.id);
      }, 5 * 60 * 1000);
    }

    // Siempre incluye body, aunque sea vacío
    const payload = {
      from,
      body: body || '', // <-- Siempre presente
      id: msg.key.id,
      timestamp: msg.messageTimestamp || Math.floor(Date.now() / 1000),
      raw: msg.message // Para que Laravel procese cualquier tipo
    };

    io.emit('incoming', payload);

    try {
      await axios.post(
        `${LARAVEL_URL}/${WHATSAPP_ENDPOINT}`,
        payload,
        { timeout: 5000 }
      );
      console.log('✅ Mensaje enviado a Laravel al endpoint público');
    } catch (e) {
      console.error('❌ Error enviando a Laravel:', {
        message: e.message,
        code: e.code,
        status: e.response?.status,
        data: e.response?.data
      });
    }
  }
}

app.post('/download-media', async (req, res) => {
  const { url, mediaKey, mimetype, fileEncSha256, fileSha256, directPath, isDocument, isAudio, messageId } = req.body;

  try {
    console.log('📥 Intentando descargar media desde WhatsApp:', {
      url: url?.substring(0, 50) + '...',
      mimetype,
      hasMediaKey: !!mediaKey,
      isDocument: !!isDocument,
      isAudio: !!isAudio,
      messageId: messageId
    });

    // Verificar que el socket esté autenticado
    if (!sock || !isAuthenticated) {
      throw new Error('WhatsApp no está conectado o autenticado');
    }

    let messageToDownload = null;

    // Si es audio y tenemos messageId, intentar usar el mensaje real del cache
    if (isAudio && messageId && audioMessagesCache.has(messageId)) {
      console.log('🎵 Usando mensaje de audio real desde cache');
      messageToDownload = audioMessagesCache.get(messageId);
    } else {
      // Crear un objeto mensaje simulado para downloadMediaMessage
      console.log('🔧 Creando mensaje simulado para descarga');
      let fakeMessage;

    if (isDocument) {
      // Para documentos
      fakeMessage = {
        message: {
          documentMessage: {
            url: url,
            mediaKey: mediaKey,
            mimetype: mimetype,
            fileEncSha256: fileEncSha256,
            fileSha256: fileSha256,
            directPath: directPath
          }
        }
      };
    } else if (isAudio) {
      // Para audios
      fakeMessage = {
        message: {
          audioMessage: {
            url: url,
            mediaKey: mediaKey,
            mimetype: mimetype,
            fileEncSha256: fileEncSha256,
            fileSha256: fileSha256,
            directPath: directPath,
            // Campos adicionales que pueden ser necesarios para audio
            fileLength: req.body.fileLength,
            seconds: req.body.seconds,
            ptt: req.body.ptt || false
          }
        }
      };
    } else {
      // Para imágenes
      fakeMessage = {
        message: {
          imageMessage: {
            url: url,
            mediaKey: mediaKey,
            mimetype: mimetype,
            fileEncSha256: fileEncSha256,
            fileSha256: fileSha256,
            directPath: directPath
          }
        }
      };
    }

      messageToDownload = fakeMessage;
    }

    console.log('🔧 Mensaje para descarga:', messageToDownload ? 'OK' : 'NULL');

    // Descargar usando Baileys con opciones específicas para audio
    let downloadOptions = {};

    // Para audios PTT, puede ser necesario usar opciones diferentes
    if (isAudio && req.body.ptt) {
      console.log('🎤 Detectado mensaje de voz (PTT), usando opciones especiales');
      downloadOptions = {
        reuploadRequest: false
      };
    }

    const buffer = await downloadMediaMessage(
      messageToDownload,
      'buffer',
      {},
      downloadOptions
    );

    console.log('📦 Buffer descargado:', {
      bufferExists: !!buffer,
      bufferLength: buffer?.length || 0,
      bufferType: typeof buffer
    });

    if (!buffer || buffer.length === 0) {
      throw new Error('No se pudo descargar el archivo o está vacío');
    }

    // Convertir a base64 para enviar al PHP
    const base64Data = buffer.toString('base64');

    console.log('✅ Media descargada exitosamente:', {
      originalSize: buffer.length,
      base64Size: base64Data.length,
      mimetype,
      type: isDocument ? 'document' : (isAudio ? 'audio' : 'image')
    });

    res.json({
      success: true,
      fileData: base64Data,
      size: buffer.length,
      mimetype: mimetype,
      type: isDocument ? 'document' : (isAudio ? 'audio' : 'image')
    });

  } catch (err) {
    console.error('❌ Error descargando media:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
      details: 'Error al descargar media de WhatsApp'
    });
  }
});

app.post('/send-document', async (req, res) => {
  const { number, filePath, fileName, mimetype, caption } = req.body;
  const jid = number.includes('@s.whatsapp.net') ? number : `${number}@s.whatsapp.net`;

  try {
    let messageContent;

    // Leer archivo directamente desde la ruta
    if (mimetype.startsWith('image/')) {
      messageContent = {
        image: { url: filePath }
      };
    } else {
      messageContent = {
        document: { url: filePath },
        fileName: fileName,
        mimetype: mimetype
      };
    }

    if (caption) {
      messageContent.caption = caption;
    }

    await sock.sendMessage(jid, messageContent);
    res.json({ success: true, message: 'Archivo enviado exitosamente' });
  } catch (err) {
    console.error('Error enviando archivo:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

async function handleConnection({ connection, lastDisconnect, qr }) {
  const statusCode = lastDisconnect?.error?.output?.statusCode;

  if (qr) {
    currentQR = await qrcode.toDataURL(qr);
    io.emit('qr', currentQR);
    console.log('📲 QR enviado al frontend');
  }

  if (connection === 'open') {
    isAuthenticated = true;
    currentQR = null;
    console.log('✅ ¡Conectado!');
    setTimeout(() => io.emit('authenticated'), 3000);
  }

  if (connection === 'close') {
    isAuthenticated = false;
    console.log('❌ Conexión cerrada');

    if (statusCode === DisconnectReason.loggedOut) {
      console.log('🚨 Sesión cerrada en el teléfono. Borrando auth...');
      fs.rmSync(path.join(__dirname, 'auth'), { recursive: true, force: true });
      setTimeout(startSock, 1000);
    } else {
      await startSock();
    }
  }
}

// --- Inicializador del socket WhatsApp
async function startSock() {
  if (sock) {
    sock.ev.removeAllListeners();
    try { await sock.logout(); } catch {};
  }

  const { state, saveCreds } = await useMultiFileAuthState('./auth');
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({ version, auth: state });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('messages.upsert', handleIncoming);
  sock.ev.on('connection.update', handleConnection);
}

// --- Rutas HTTP
app.get('/qr-status', (req, res) => {
  const connected = sock?.user && sock.ws.readyState === 1;
  res.json({ success: true, authenticated: isAuthenticated, connected, user: sock?.user?.id || null, qr: currentQR });
});

app.post('/logout', async (req, res) => {
  try {
    if (sock) await sock.logout();
    fs.rmSync(path.join(__dirname, 'auth'), { recursive: true, force: true });
    console.log('🔒 Sesión cerrada manualmente');
    await startSock();
    res.json({ success: true, message: 'Sesión cerrada exitosamente' });
  } catch (error) {
    console.error('❌ Error cerrando sesión:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
});

app.get('/', (req, res) => {
  const connected = sock?.user && sock.ws.readyState === 1;
  res.redirect(connected ? '/chat.html' : '/qr.html');
});

app.post('/send', async (req, res) => {
  const { number, message } = req.body;
  const jid = number.includes('@s.whatsapp.net') ? number : `${number}@s.whatsapp.net`;
  try {
    await sock.sendMessage(jid, { text: message });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// --- Arranque de servidor
startSock();
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`🚀 Server escuchando en http://localhost:${PORT}`));
