/**
 * Aplicación principal del servidor WhatsApp
 *
 * Servidor Express organizado y modular para WhatsApp Web
 * usando Baileys con arquitectura profesional.
 */

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const cors = require('cors');

// Importar configuración y utilidades
const { config, validateConfig } = require('./config/config');
const logger = require('./utils/logger');

// Importar servicios
const WhatsAppService = require('./services/WhatsAppService');
const MediaService = require('./services/MediaService');
const WebhookService = require('./services/WebhookService');

// Importar router
const RouterManager = require('./routes');

class WhatsAppServer {
    constructor() {
        this.app = express();
        this.server = null;
        this.io = null;
        this.whatsappService = null;
        this.mediaService = null;
        this.webhookService = null;
        this.routerManager = null;
    }

    /**
     * Inicializa el servidor completo
     */
    async initialize() {
        try {
            logger.server('Inicializando servidor WhatsApp...');

            // Validar configuración
            validateConfig();

            // Configurar Express y Socket.io
            this.setupExpressApp();
            this.setupSocketIO();

            // Inicializar servicios
            await this.initializeServices();

            // Configurar rutas
            this.setupRoutes();

            // Configurar manejo de errores global
            this.setupErrorHandling();

            // Configurar manejo de señales del sistema
            this.setupSignalHandling();

            logger.success('Servidor inicializado correctamente');

        } catch (error) {
            logger.error('Error inicializando servidor:', error.message);
            throw error;
        }
    }

    /**
     * Configura la aplicación Express
     */
    setupExpressApp() {
        // Crear servidor HTTP
        this.server = http.createServer(this.app);

        // Configurar middlewares básicos
        this.app.use(cors(config.server.cors));
        this.app.use(express.json({ limit: '50mb' }));
        this.app.use(express.urlencoded({ extended: true, limit: '50mb' }));

        // Middleware de trust proxy para obtener IP real
        this.app.set('trust proxy', true);

        logger.debug('Express configurado');
    }

    /**
     * Configura Socket.IO
     */
    setupSocketIO() {
        this.io = socketIo(this.server, {
            cors: config.server.cors,
            pingTimeout: 60000,
            pingInterval: 25000
        });

        // Eventos de conexión de Socket.IO
        this.io.on('connection', (socket) => {
            logger.debug('Cliente conectado via WebSocket', {
                socketId: socket.id,
                address: socket.handshake.address
            });

            socket.on('disconnect', (reason) => {
                logger.debug('Cliente desconectado', {
                    socketId: socket.id,
                    reason
                });
            });
        });

        logger.debug('Socket.IO configurado');
    }

    /**
     * Inicializa todos los servicios
     */
    async initializeServices() {
        logger.debug('Inicializando servicios...');

        // Inicializar servicio de WhatsApp
        this.whatsappService = new WhatsAppService();
        await this.whatsappService.initialize();

        // Inicializar servicio de medios
        this.mediaService = new MediaService(this.whatsappService);

        // Inicializar servicio de webhook
        this.webhookService = new WebhookService();

        // Configurar event listeners entre servicios
        this.setupServiceEventListeners();

        logger.success('Servicios inicializados');
    }

    /**
     * Configura los event listeners entre servicios
     */
    setupServiceEventListeners() {
        // Eventos de WhatsApp
        this.whatsappService.on('qr.generated', (qr) => {
            this.io.emit('qr', qr);
            logger.qr('QR enviado a clientes conectados');
        });

        this.whatsappService.on('connection.authenticated', () => {
            setTimeout(() => {
                this.io.emit('authenticated');
                logger.auth('Evento de autenticación enviado a clientes');
            }, 3000);
        });

        this.whatsappService.on('connection.logged_out', () => {
            this.io.emit('logged_out');
            logger.auth('Evento de logout enviado a clientes');
        });

        this.whatsappService.on('message.incoming', async (message) => {
            await this.handleIncomingMessage(message);
        });

        logger.debug('Event listeners configurados');
    }

    /**
     * Maneja mensajes entrantes de WhatsApp
     */
    async handleIncomingMessage(message) {
        try {
            // Preparar payload para Laravel
            const payload = this.prepareMessagePayload(message);

            // Cache mensaje de audio si aplica
            if (message.message.audioMessage) {
                this.mediaService.cacheAudioMessage(message.key.id, message);
            }

            // Emitir a clientes WebSocket
            this.io.emit('incoming', payload);

            // Enviar a Laravel via webhook
            await this.webhookService.sendMessage(payload);

        } catch (error) {
            logger.error('Error manejando mensaje entrante:', {
                error: error.message,
                messageId: message.key.id,
                from: message.key.remoteJid
            });
        }
    }

    /**
     * Prepara payload de mensaje para Laravel
     */
    prepareMessagePayload(message) {
        const from = message.key.remoteJid;
        const body = message.message.conversation ||
                    message.message.extendedTextMessage?.text ||
                    '';

        return {
            from,
            body: body || '',
            id: message.key.id,
            timestamp: message.messageTimestamp || Math.floor(Date.now() / 1000),
            raw: message.message
        };
    }

    /**
     * Configura las rutas usando RouterManager
     */
    setupRoutes() {
        this.routerManager = new RouterManager(
            this.whatsappService,
            this.mediaService,
            this.io
        );

        // Usar el router configurado
        this.app.use('/', this.routerManager.getRouter());

        logger.debug('Rutas configuradas');
    }

    /**
     * Configura manejo de errores global
     */
    setupErrorHandling() {
        // Manejo de errores no capturados
        process.on('uncaughtException', (error) => {
            logger.error('Error no capturado:', error);
            this.gracefulShutdown('uncaughtException');
        });

        process.on('unhandledRejection', (reason, promise) => {
            logger.error('Promise rechazada no manejada:', {
                reason: reason?.message || reason,
                promise: promise?.toString()
            });
        });

        logger.debug('Manejo de errores configurado');
    }

    /**
     * Configura manejo de señales del sistema
     */
    setupSignalHandling() {
        const signals = ['SIGTERM', 'SIGINT', 'SIGUSR2'];

        signals.forEach(signal => {
            process.on(signal, () => {
                logger.warn(`Señal ${signal} recibida, iniciando cierre graceful`);
                this.gracefulShutdown(signal);
            });
        });

        logger.debug('Manejo de señales configurado');
    }

    /**
     * Inicia el servidor en el puerto configurado
     */
    async start() {
        const port = config.server.port;
        const host = config.server.host;

        this.server.listen(port, host, () => {
            logger.server(`Servidor escuchando en http://${host}:${port}`);
            logger.info('🚀 WhatsApp Server iniciado exitosamente', {
                port,
                host,
                environment: config.environment.isDevelopment ? 'development' : 'production',
                pid: process.pid
            });
        });

        // Manejo de errores del servidor
        this.server.on('error', (error) => {
            if (error.code === 'EADDRINUSE') {
                logger.error(`Puerto ${port} ya está en uso`);
            } else {
                logger.error('Error del servidor:', error.message);
            }
            process.exit(1);
        });
    }

    /**
     * Cierre graceful del servidor
     */
    async gracefulShutdown(signal) {
        logger.warn(`Iniciando cierre graceful por ${signal}`);

        try {
            // Cerrar servidor HTTP
            if (this.server) {
                await new Promise((resolve) => {
                    this.server.close(resolve);
                });
                logger.info('Servidor HTTP cerrado');
            }

            // Cerrar Socket.IO
            if (this.io) {
                this.io.close();
                logger.info('Socket.IO cerrado');
            }

            // Limpiar servicios
            if (this.whatsappService) {
                await this.whatsappService.destroy();
                logger.info('Servicio de WhatsApp cerrado');
            }

            if (this.mediaService) {
                this.mediaService.clearAllCaches();
                logger.info('Servicio de medios limpiado');
            }

            logger.success('Cierre graceful completado');
            process.exit(0);

        } catch (error) {
            logger.error('Error durante cierre graceful:', error.message);
            process.exit(1);
        }
    }

    /**
     * Obtiene estadísticas del servidor
     */
    getServerStats() {
        return {
            uptime: process.uptime(),
            memory: process.memoryUsage(),
            whatsapp: this.whatsappService?.getConnectionStatus(),
            media: this.mediaService?.getCacheStats(),
            routes: this.routerManager?.getStats(),
            timestamp: new Date().toISOString()
        };
    }
}

module.exports = WhatsAppServer;