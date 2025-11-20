/**
 * Servicio principal de WhatsApp
 *
 * Gestiona la conexión, autenticación y funcionalidades principales
 * de WhatsApp usando Baileys de manera encapsulada y robusta.
 */

const { default: makeWASocket, DisconnectReason, fetchLatestBaileysVersion, useMultiFileAuthState } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode');
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');

const { config, getBaileysConfig } = require('../config/config');
const logger = require('../utils/logger');

class WhatsAppService extends EventEmitter {
    constructor() {
        super();
        this.sock = null;
        this.isAuthenticated = false;
        this.isConnected = false;
        this.currentQR = null;
        this.authPath = config.whatsapp.authPath;
        this.reconnectAttempts = 0;
        this.maxReconnectAttempts = 5;
    }

    /**
     * Inicializa el socket de WhatsApp
     */
    async initialize() {
        try {
            logger.whatsapp('Inicializando servicio de WhatsApp...');
            await this.createSocket();
            logger.success('Servicio de WhatsApp inicializado correctamente');
        } catch (error) {
            logger.error('Error inicializando WhatsApp service:', error.message);
            throw error;
        }
    }

    /**
     * Crea y configura el socket de WhatsApp
     */
    async createSocket() {
        // Limpiar socket anterior si existe
        if (this.sock) {
            await this.cleanup();
        }

        try {
            // Configurar autenticación
            const { state, saveCreds } = await useMultiFileAuthState(this.authPath);
            const { version } = await fetchLatestBaileysVersion();

            logger.debug('Creando socket de WhatsApp', {
                version: version.join('.'),
                authPath: this.authPath
            });

            // Crear socket con configuración optimizada
            this.sock = makeWASocket({
                ...getBaileysConfig(),
                version,
                auth: state
            });

            // Configurar event listeners
            this.setupEventListeners(saveCreds);

            this.reconnectAttempts = 0;
            logger.success('Socket de WhatsApp creado exitosamente');

        } catch (error) {
            logger.error('Error creando socket de WhatsApp:', error.message);
            throw error;
        }
    }

    /**
     * Configura los event listeners del socket
     */
    setupEventListeners(saveCreds) {
        // Actualización de credenciales
        this.sock.ev.on('creds.update', saveCreds);

        // Mensajes entrantes
        this.sock.ev.on('messages.upsert', (messageUpdate) => {
            this.handleIncomingMessages(messageUpdate);
        });

        // Actualizaciones de conexión
        this.sock.ev.on('connection.update', (update) => {
            this.handleConnectionUpdate(update);
        });

        // Actualizaciones de presencia
        this.sock.ev.on('presence.update', (presenceUpdate) => {
            this.emit('presence.update', presenceUpdate);
        });

        // Actualizaciones de chats
        this.sock.ev.on('chats.upsert', (chats) => {
            this.emit('chats.upsert', chats);
        });

        logger.debug('Event listeners configurados');
    }

    /**
     * Maneja los mensajes entrantes
     */
    handleIncomingMessages({ messages, type }) {
        if (type !== 'notify') return;

        for (const msg of messages) {
            try {
                // Ignorar mensajes propios
                if (msg.key.fromMe) continue;

                // Ignorar mensajes sin contenido
                if (!msg.message) continue;

                this.emit('message.incoming', msg);
                logger.incoming('Mensaje entrante procesado', {
                    from: msg.key.remoteJid,
                    id: msg.key.id,
                    type: Object.keys(msg.message)[0]
                });

            } catch (error) {
                logger.error('Error procesando mensaje entrante:', error.message);
            }
        }
    }

    /**
     * Maneja las actualizaciones de conexión
     */
    async handleConnectionUpdate({ connection, lastDisconnect, qr }) {
        const statusCode = lastDisconnect?.error?.output?.statusCode;

        // Manejar QR
        if (qr) {
            try {
                this.currentQR = await qrcode.toDataURL(qr);
                this.emit('qr.generated', this.currentQR);
                logger.qr('Código QR generado');
            } catch (error) {
                logger.error('Error generando QR:', error.message);
            }
        }

        // Manejar conexión abierta
        if (connection === 'open') {
            this.isAuthenticated = true;
            this.isConnected = true;
            this.currentQR = null;
            this.reconnectAttempts = 0;

            logger.success('WhatsApp conectado exitosamente', {
                user: this.sock.user?.id,
                name: this.sock.user?.name
            });

            this.emit('connection.authenticated');
        }

        // Manejar conexión cerrada
        if (connection === 'close') {
            this.isAuthenticated = false;
            this.isConnected = false;

            logger.warn('Conexión de WhatsApp cerrada', {
                statusCode,
                reason: lastDisconnect?.error?.message
            });

            await this.handleDisconnection(statusCode);
        }

        // Manejar conexión en progreso
        if (connection === 'connecting') {
            logger.connection('Conectando a WhatsApp...');
        }
    }

    /**
     * Maneja las desconexiones y reconexiones
     */
    async handleDisconnection(statusCode) {
        if (statusCode === DisconnectReason.loggedOut) {
            logger.warn('Sesión cerrada en el dispositivo, eliminando credenciales');
            await this.clearAuth();
            this.emit('connection.logged_out');

            // Reiniciar después de logout
            setTimeout(() => this.initialize(), config.whatsapp.reconnectInterval);

        } else if (statusCode === DisconnectReason.restartRequired) {
            logger.info('Reinicio requerido por WhatsApp');
            await this.initialize();

        } else if (this.shouldReconnect(statusCode)) {
            await this.attemptReconnection();

        } else {
            logger.error('Desconexión permanente', { statusCode });
            this.emit('connection.failed', statusCode);
        }
    }

    /**
     * Determina si se debe intentar reconectar
     */
    shouldReconnect(statusCode) {
        const reconnectableCodes = [
            DisconnectReason.connectionClosed,
            DisconnectReason.connectionLost,
            DisconnectReason.timedOut
        ];

        return reconnectableCodes.includes(statusCode) &&
               this.reconnectAttempts < this.maxReconnectAttempts;
    }

    /**
     * Intenta reconectar con backoff exponencial
     */
    async attemptReconnection() {
        this.reconnectAttempts++;
        const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);

        logger.warn(`Intentando reconexión ${this.reconnectAttempts}/${this.maxReconnectAttempts} en ${delay}ms`);

        setTimeout(async () => {
            try {
                await this.initialize();
            } catch (error) {
                logger.error('Error en reconexión:', error.message);
                if (this.reconnectAttempts >= this.maxReconnectAttempts) {
                    logger.error('Máximo de intentos de reconexión alcanzado');
                    this.emit('connection.failed', 'max_attempts_reached');
                }
            }
        }, delay);
    }

    /**
     * Envía un mensaje de texto
     */
    async sendTextMessage(jid, text) {
        if (!this.isAuthenticated) {
            throw new Error('WhatsApp no está autenticado');
        }

        try {
            const normalizedJid = this.normalizeJid(jid);
            await this.sock.sendMessage(normalizedJid, { text });

            logger.outgoing('Mensaje de texto enviado', {
                to: normalizedJid,
                length: text.length
            });

            return { success: true };
        } catch (error) {
            logger.error('Error enviando mensaje de texto:', error.message);
            throw error;
        }
    }

    /**
     * Envía un documento o imagen
     */
    async sendDocument(jid, filePath, fileName, mimetype, caption = null) {
        if (!this.isAuthenticated) {
            throw new Error('WhatsApp no está autenticado');
        }

        try {
            const normalizedJid = this.normalizeJid(jid);
            let messageContent;

            // Configurar mensaje según tipo MIME
            if (mimetype.startsWith('image/')) {
                messageContent = {
                    image: { url: filePath },
                    caption: caption || undefined
                };
            } else {
                messageContent = {
                    document: { url: filePath },
                    fileName: fileName,
                    mimetype: mimetype,
                    caption: caption || undefined
                };
            }

            await this.sock.sendMessage(normalizedJid, messageContent);

            logger.outgoing('Documento enviado', {
                to: normalizedJid,
                fileName,
                mimetype,
                hasCaption: !!caption
            });

            return { success: true };
        } catch (error) {
            logger.error('Error enviando documento:', error.message);
            throw error;
        }
    }

    /**
     * Normaliza un JID para WhatsApp
     */
    normalizeJid(jid) {
        if (jid.includes('@s.whatsapp.net')) {
            return jid;
        }
        return `${jid}@s.whatsapp.net`;
    }

    /**
     * Obtiene el estado actual de la conexión
     */
    getConnectionStatus() {
        return {
            authenticated: this.isAuthenticated,
            connected: this.isConnected && this.sock?.ws?.readyState === 1,
            user: this.sock?.user || null,
            qr: this.currentQR
        };
    }

    /**
     * Cierra sesión
     */
    async logout() {
        try {
            if (this.sock) {
                await this.sock.logout();
            }
            await this.clearAuth();
            logger.auth('Sesión cerrada manualmente');
        } catch (error) {
            logger.error('Error cerrando sesión:', error.message);
            throw error;
        }
    }

    /**
     * Limpia credenciales de autenticación
     */
    async clearAuth() {
        try {
            if (fs.existsSync(this.authPath)) {
                fs.rmSync(this.authPath, { recursive: true, force: true });
                logger.debug('Credenciales eliminadas');
            }
        } catch (error) {
            logger.error('Error eliminando credenciales:', error.message);
        }
    }

    /**
     * Limpia recursos del socket
     */
    async cleanup() {
        if (this.sock) {
            try {
                this.sock.ev.removeAllListeners();
                if (this.isAuthenticated) {
                    await this.sock.logout();
                }
            } catch (error) {
                logger.debug('Error en cleanup:', error.message);
            }
            this.sock = null;
        }
    }

    /**
     * Destructor del servicio
     */
    async destroy() {
        await this.cleanup();
        this.removeAllListeners();
        logger.debug('WhatsApp service destruido');
    }
}

module.exports = WhatsAppService;