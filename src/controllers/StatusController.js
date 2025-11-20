/**
 * Controlador de Estado de WhatsApp
 *
 * Maneja endpoints relacionados con el estado de conexión,
 * autenticación y información general del servicio.
 */

const logger = require('../utils/logger');

class StatusController {
    constructor(whatsappService, io) {
        this.whatsappService = whatsappService;
        this.io = io;
    }

    /**
     * GET /qr-status
     * Obtiene el estado actual de la conexión y QR
     */
    getQRStatus = (req, res) => {
        try {
            const status = this.whatsappService.getConnectionStatus();

            logger.debug('Estado de QR solicitado', {
                authenticated: status.authenticated,
                connected: status.connected,
                hasQR: !!status.qr,
                hasUser: !!status.user
            });

            res.json({
                success: true,
                authenticated: status.authenticated,
                connected: status.connected,
                user: status.user?.id || null,
                qr: status.qr
            });

        } catch (error) {
            logger.error('Error obteniendo estado de QR:', error.message);
            res.status(500).json({
                success: false,
                error: 'Error interno del servidor',
                details: error.message
            });
        }
    };

    /**
     * GET /status
     * Obtiene estado completo del servicio
     */
    getFullStatus = (req, res) => {
        try {
            const whatsappStatus = this.whatsappService.getConnectionStatus();
            const uptime = process.uptime();
            const memoryUsage = process.memoryUsage();

            const status = {
                service: {
                    name: 'WhatsApp Node Service',
                    version: '1.0.0',
                    uptime: uptime,
                    uptimeFormatted: this.formatUptime(uptime),
                    environment: process.env.NODE_ENV || 'development'
                },
                whatsapp: {
                    authenticated: whatsappStatus.authenticated,
                    connected: whatsappStatus.connected,
                    user: whatsappStatus.user,
                    hasQR: !!whatsappStatus.qr
                },
                system: {
                    memory: {
                        used: Math.round(memoryUsage.heapUsed / 1024 / 1024),
                        total: Math.round(memoryUsage.heapTotal / 1024 / 1024),
                        rss: Math.round(memoryUsage.rss / 1024 / 1024)
                    },
                    nodeVersion: process.version,
                    platform: process.platform
                },
                timestamp: new Date().toISOString()
            };

            logger.debug('Estado completo del servicio solicitado');

            res.json({
                success: true,
                ...status
            });

        } catch (error) {
            logger.error('Error obteniendo estado completo:', error.message);
            res.status(500).json({
                success: false,
                error: 'Error interno del servidor',
                details: error.message
            });
        }
    };

    /**
     * GET /health
     * Health check básico para monitoreo
     */
    healthCheck = (req, res) => {
        try {
            const whatsappStatus = this.whatsappService.getConnectionStatus();
            const isHealthy = whatsappStatus.authenticated && whatsappStatus.connected;

            const health = {
                status: isHealthy ? 'healthy' : 'unhealthy',
                timestamp: new Date().toISOString(),
                uptime: process.uptime(),
                whatsapp: {
                    authenticated: whatsappStatus.authenticated,
                    connected: whatsappStatus.connected
                }
            };

            const statusCode = isHealthy ? 200 : 503;

            res.status(statusCode).json(health);

            if (statusCode === 503) {
                logger.warn('Health check falló - servicio no saludable');
            }

        } catch (error) {
            logger.error('Error en health check:', error.message);
            res.status(500).json({
                status: 'error',
                timestamp: new Date().toISOString(),
                error: error.message
            });
        }
    };

    /**
     * Formatea el uptime en formato legible
     */
    formatUptime(seconds) {
        const days = Math.floor(seconds / 86400);
        const hours = Math.floor((seconds % 86400) / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);

        const parts = [];
        if (days > 0) parts.push(`${days}d`);
        if (hours > 0) parts.push(`${hours}h`);
        if (minutes > 0) parts.push(`${minutes}m`);
        parts.push(`${secs}s`);

        return parts.join(' ');
    }
}

module.exports = StatusController;