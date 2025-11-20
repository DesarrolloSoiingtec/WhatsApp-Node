/**
 * Servicio de medios para WhatsApp
 *
 * Gestiona la descarga, procesamiento y cache de archivos multimedia
 * de WhatsApp de manera optimizada y robusta.
 */

const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { config } = require('../config/config');
const logger = require('../utils/logger');

class MediaService {
    constructor(whatsappService) {
        this.whatsappService = whatsappService;
        this.audioMessagesCache = new Map();
        this.downloadCache = new Map();
        this.cacheTimeout = config.whatsapp.cacheTimeout;
        this.maxFileSize = config.whatsapp.maxFileSize;

        // Limpiar caches periódicamente
        this.setupCacheCleanup();
    }

    /**
     * Configura limpieza automática de caches
     */
    setupCacheCleanup() {
        setInterval(() => {
            this.cleanupCaches();
        }, this.cacheTimeout);
    }

    /**
     * Almacena un mensaje de audio en cache para descarga posterior
     */
    cacheAudioMessage(messageId, message) {
        if (!messageId || !message) return;

        this.audioMessagesCache.set(messageId, {
            message,
            timestamp: Date.now()
        });

        logger.media('Mensaje de audio almacenado en cache', {
            messageId: messageId.substring(0, 20) + '...',
            cacheSize: this.audioMessagesCache.size
        });

        // Limpiar este mensaje específico después del timeout
        setTimeout(() => {
            this.audioMessagesCache.delete(messageId);
        }, this.cacheTimeout);
    }

    /**
     * Descarga contenido multimedia desde WhatsApp
     */
    async downloadMedia(mediaData) {
        const { url, mediaKey, mimetype, messageId, isDocument = false, isAudio = false } = mediaData;

        try {
            // Validar datos requeridos
            this.validateMediaData(mediaData);

            logger.download('Iniciando descarga de media', {
                url: url?.substring(0, 50) + '...',
                mimetype,
                hasMediaKey: !!mediaKey,
                isDocument,
                isAudio,
                messageId: messageId?.substring(0, 20) + '...'
            });

            // Verificar conexión
            if (!this.whatsappService.isAuthenticated) {
                throw new Error('WhatsApp no está conectado o autenticado');
            }

            // Obtener mensaje para descarga
            const messageToDownload = await this.getMessageForDownload(mediaData);

            // Realizar descarga
            const buffer = await this.performDownload(messageToDownload, isAudio);

            // Validar resultado
            this.validateDownloadResult(buffer, mediaData);

            // Convertir a base64
            const base64Data = buffer.toString('base64');

            logger.success('Media descargada exitosamente', {
                originalSize: buffer.length,
                base64Size: base64Data.length,
                mimetype,
                type: isDocument ? 'document' : (isAudio ? 'audio' : 'image')
            });

            return {
                success: true,
                fileData: base64Data,
                size: buffer.length,
                mimetype: mimetype,
                type: isDocument ? 'document' : (isAudio ? 'audio' : 'image')
            };

        } catch (error) {
            logger.error('Error descargando media:', error.message);
            return {
                success: false,
                error: error.message,
                details: 'Error al descargar media de WhatsApp'
            };
        }
    }

    /**
     * Valida los datos de media requeridos
     */
    validateMediaData(mediaData) {
        const { url, mediaKey, mimetype } = mediaData;

        if (!url) {
            throw new Error('URL de media requerida');
        }

        if (!mediaKey) {
            throw new Error('Media key requerida');
        }

        if (!mimetype) {
            throw new Error('Tipo MIME requerido');
        }
    }

    /**
     * Obtiene el mensaje apropiado para descarga
     */
    async getMessageForDownload(mediaData) {
        const { messageId, isAudio } = mediaData;

        // Intentar usar mensaje real desde cache para audios
        if (isAudio && messageId && this.audioMessagesCache.has(messageId)) {
            const cached = this.audioMessagesCache.get(messageId);
            logger.media('Usando mensaje de audio real desde cache');
            return cached.message;
        }

        // Crear mensaje simulado
        return this.createFakeMessage(mediaData);
    }

    /**
     * Crea un mensaje simulado para descarga
     */
    createFakeMessage(mediaData) {
        const { url, mediaKey, mimetype, fileEncSha256, fileSha256, directPath, isDocument, isAudio } = mediaData;

        const baseMessageData = {
            url,
            mediaKey,
            mimetype,
            fileEncSha256,
            fileSha256,
            directPath
        };

        let messageContent;

        if (isDocument) {
            messageContent = {
                documentMessage: baseMessageData
            };
        } else if (isAudio) {
            messageContent = {
                audioMessage: {
                    ...baseMessageData,
                    fileLength: mediaData.fileLength,
                    seconds: mediaData.seconds,
                    ptt: mediaData.ptt || false
                }
            };
        } else {
            messageContent = {
                imageMessage: baseMessageData
            };
        }

        logger.debug('Mensaje simulado creado para descarga');
        return { message: messageContent };
    }

    /**
     * Realiza la descarga usando Baileys
     */
    async performDownload(messageToDownload, isAudio) {
        let downloadOptions = {};

        // Opciones específicas para audio PTT
        if (isAudio) {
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

        logger.debug('Buffer descargado', {
            bufferExists: !!buffer,
            bufferLength: buffer?.length || 0,
            bufferType: typeof buffer
        });

        return buffer;
    }

    /**
     * Valida el resultado de la descarga
     */
    validateDownloadResult(buffer, mediaData) {
        if (!buffer || buffer.length === 0) {
            throw new Error('No se pudo descargar el archivo o está vacío');
        }

        if (buffer.length > this.maxFileSize) {
            throw new Error(`Archivo demasiado grande: ${buffer.length} bytes (máximo: ${this.maxFileSize})`);
        }

        // Validaciones específicas por tipo
        const { mimetype } = mediaData;

        if (mimetype.startsWith('image/')) {
            this.validateImageBuffer(buffer);
        } else if (mimetype.startsWith('audio/')) {
            this.validateAudioBuffer(buffer);
        }
    }

    /**
     * Valida que el buffer sea una imagen válida
     */
    validateImageBuffer(buffer) {
        // Verificar headers de imagen comunes
        const jpegHeader = Buffer.from([0xFF, 0xD8, 0xFF]);
        const pngHeader = Buffer.from([0x89, 0x50, 0x4E, 0x47]);
        const webpHeader = Buffer.from([0x52, 0x49, 0x46, 0x46]);

        const startsWithJpeg = buffer.subarray(0, 3).equals(jpegHeader);
        const startsWithPng = buffer.subarray(0, 4).equals(pngHeader);
        const startsWithWebp = buffer.subarray(0, 4).equals(webpHeader);

        if (!startsWithJpeg && !startsWithPng && !startsWithWebp) {
            logger.warn('Buffer no parece ser una imagen válida', {
                firstBytes: buffer.subarray(0, 8).toString('hex')
            });
        }
    }

    /**
     * Valida que el buffer sea un audio válido
     */
    validateAudioBuffer(buffer) {
        // Verificar headers de audio comunes
        const oggHeader = Buffer.from([0x4F, 0x67, 0x67, 0x53]); // "OggS"
        const mp3Header = Buffer.from([0xFF, 0xFB]); // MP3 header
        const m4aHeader = Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70]); // M4A header

        const startsWithOgg = buffer.subarray(0, 4).equals(oggHeader);
        const startsWithMp3 = buffer.subarray(0, 2).equals(mp3Header);
        const startsWithM4a = buffer.subarray(0, 8).equals(m4aHeader);

        if (!startsWithOgg && !startsWithMp3 && !startsWithM4a) {
            logger.warn('Buffer no parece ser un audio válido', {
                firstBytes: buffer.subarray(0, 8).toString('hex')
            });
        }
    }

    /**
     * Limpia caches antiguos
     */
    cleanupCaches() {
        const now = Date.now();
        let cleanedAudio = 0;
        let cleanedDownload = 0;

        // Limpiar cache de audio
        for (const [messageId, data] of this.audioMessagesCache.entries()) {
            if (now - data.timestamp > this.cacheTimeout) {
                this.audioMessagesCache.delete(messageId);
                cleanedAudio++;
            }
        }

        // Limpiar cache de descarga
        for (const [key, data] of this.downloadCache.entries()) {
            if (now - data.timestamp > this.cacheTimeout) {
                this.downloadCache.delete(key);
                cleanedDownload++;
            }
        }

        if (cleanedAudio > 0 || cleanedDownload > 0) {
            logger.debug('Cache limpiado', {
                audioMessages: cleanedAudio,
                downloads: cleanedDownload,
                remainingAudio: this.audioMessagesCache.size,
                remainingDownload: this.downloadCache.size
            });
        }
    }

    /**
     * Obtiene estadísticas del cache
     */
    getCacheStats() {
        return {
            audioMessages: this.audioMessagesCache.size,
            downloads: this.downloadCache.size,
            cacheTimeout: this.cacheTimeout,
            maxFileSize: this.maxFileSize
        };
    }

    /**
     * Limpia todos los caches
     */
    clearAllCaches() {
        this.audioMessagesCache.clear();
        this.downloadCache.clear();
        logger.debug('Todos los caches limpiados');
    }
}

module.exports = MediaService;