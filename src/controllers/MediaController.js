/**
 * Controlador de Medios
 *
 * Maneja la descarga y procesamiento de archivos multimedia
 * de WhatsApp con validación y manejo robusto de errores.
 */

const logger = require('../utils/logger');

class MediaController {
    constructor(mediaService) {
        this.mediaService = mediaService;
    }

    /**
     * POST /download-media
     * Descarga archivos multimedia de WhatsApp
     */
    downloadMedia = async (req, res) => {
        try {
            const mediaData = this.extractMediaData(req.body);

            // Validar datos requeridos
            this.validateMediaData(mediaData);

            logger.download('Iniciando descarga de media', {
                url: mediaData.url?.substring(0, 50) + '...',
                mimetype: mediaData.mimetype,
                hasMediaKey: !!mediaData.mediaKey,
                isDocument: mediaData.isDocument,
                isAudio: mediaData.isAudio,
                messageId: mediaData.messageId?.substring(0, 20) + '...'
            });

            // Realizar descarga
            const result = await this.mediaService.downloadMedia(mediaData);

            if (result.success) {
                logger.success('Media descargada exitosamente', {
                    size: result.size,
                    type: result.type,
                    mimetype: result.mimetype
                });

                res.json(result);
            } else {
                logger.error('Error en descarga de media:', result.error);
                res.status(500).json(result);
            }

        } catch (error) {
            logger.error('Error en controlador de descarga de media:', error.message);
            res.status(500).json({
                success: false,
                error: error.message,
                details: 'Error al procesar solicitud de descarga'
            });
        }
    };

    /**
     * GET /media/stats
     * Obtiene estadísticas del cache de medios
     */
    getMediaStats = (req, res) => {
        try {
            const stats = this.mediaService.getCacheStats();

            logger.debug('Estadísticas de media solicitadas');

            res.json({
                success: true,
                stats,
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            logger.error('Error obteniendo estadísticas de media:', error.message);
            res.status(500).json({
                success: false,
                error: 'Error obteniendo estadísticas',
                details: error.message
            });
        }
    };

    /**
     * POST /media/clear-cache
     * Limpia todos los caches de media
     */
    clearMediaCache = (req, res) => {
        try {
            this.mediaService.clearAllCaches();

            logger.info('Cache de media limpiado manualmente');

            res.json({
                success: true,
                message: 'Cache limpiado exitosamente',
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            logger.error('Error limpiando cache de media:', error.message);
            res.status(500).json({
                success: false,
                error: 'Error limpiando cache',
                details: error.message
            });
        }
    };

    /**
     * Extrae y normaliza datos de media del request
     */
    extractMediaData(body) {
        return {
            url: body.url,
            mediaKey: body.mediaKey,
            mimetype: body.mimetype,
            fileEncSha256: body.fileEncSha256,
            fileSha256: body.fileSha256,
            directPath: body.directPath,
            isDocument: !!body.isDocument,
            isAudio: !!body.isAudio,
            messageId: body.messageId,
            // Campos específicos para audio (convertir a número si vienen como string)
            fileLength: body.fileLength ? parseInt(body.fileLength, 10) : undefined,
            seconds: body.seconds ? parseInt(body.seconds, 10) : undefined,
            ptt: body.ptt
        };
    }

    /**
     * Valida datos de media requeridos
     */
    validateMediaData(mediaData) {
        const requiredFields = ['url', 'mediaKey', 'mimetype'];

        for (const field of requiredFields) {
            if (!mediaData[field]) {
                throw new Error(`Campo requerido faltante: ${field}`);
            }
        }

        // Validar URL básica
        if (!this.isValidUrl(mediaData.url)) {
            throw new Error('URL de media inválida');
        }

        // Validar mimetype básico
        if (!/^[a-zA-Z0-9]+\/[a-zA-Z0-9\-\+\.]+$/.test(mediaData.mimetype)) {
            throw new Error('Formato de tipo MIME inválido');
        }

        // Validar mediaKey (debe ser string no vacío)
        if (typeof mediaData.mediaKey !== 'string' || mediaData.mediaKey.trim().length === 0) {
            throw new Error('Media key inválida');
        }

        // Validaciones específicas para audio
        if (mediaData.isAudio) {
            if (mediaData.seconds !== undefined && (!Number.isInteger(mediaData.seconds) || mediaData.seconds < 0)) {
                throw new Error('Duración de audio inválida');
            }

            if (mediaData.fileLength !== undefined && (!Number.isInteger(mediaData.fileLength) || mediaData.fileLength <= 0)) {
                throw new Error('Tamaño de archivo de audio inválido');
            }
        }
    }

    /**
     * Valida si una URL es válida básicamente
     */
    isValidUrl(url) {
        try {
            const parsedUrl = new URL(url);
            return parsedUrl.protocol === 'https:' && parsedUrl.hostname.length > 0;
        } catch {
            return false;
        }
    }
}

module.exports = MediaController;