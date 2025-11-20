/**
 * Router principal del servidor WhatsApp
 *
 * Configura todas las rutas y middlewares del servidor
 * de manera organizada y modular.
 */

const express = require('express');
const path = require('path');

const StatusController = require('../controllers/StatusController');
const MessageController = require('../controllers/MessageController');
const MediaController = require('../controllers/MediaController');
const AuthController = require('../controllers/AuthController');

const logger = require('../utils/logger');

class RouterManager {
    constructor(whatsappService, mediaService, io) {
        this.router = express.Router();
        this.whatsappService = whatsappService;
        this.mediaService = mediaService;
        this.io = io;

        // Inicializar controladores
        this.initializeControllers();

        // Configurar rutas
        this.setupRoutes();
    }

    /**
     * Inicializa todos los controladores
     */
    initializeControllers() {
        this.statusController = new StatusController(this.whatsappService, this.io);
        this.messageController = new MessageController(this.whatsappService);
        this.mediaController = new MediaController(this.mediaService);
        this.authController = new AuthController(this.whatsappService);

        logger.debug('Controladores inicializados');
    }

    /**
     * Configura todas las rutas
     */
    setupRoutes() {
        // Middleware de logging para todas las rutas
        this.router.use(this.requestLogger);

        // === RUTAS DE STATUS ===
        this.router.get('/qr-status', this.statusController.getQRStatus);
        this.router.get('/status', this.statusController.getFullStatus);
        this.router.get('/health', this.statusController.healthCheck);

        // === RUTAS DE MENSAJES ===
        this.router.post('/send', this.messageController.sendTextMessage);
        this.router.post('/send-document', this.messageController.sendDocument);

        // === RUTAS DE MEDIA ===
        this.router.post('/download-media', this.mediaController.downloadMedia);
        this.router.get('/media/stats', this.mediaController.getMediaStats);
        this.router.post('/media/clear-cache', this.mediaController.clearMediaCache);

        // === RUTAS DE AUTENTICACIÓN ===
        this.router.post('/logout', this.authController.logout);
        this.router.post('/restart', this.authController.restart);
        this.router.get('/auth/status', this.authController.getAuthStatus);
        this.router.get('/auth/qr', this.authController.getCurrentQR);
        this.router.delete('/auth/credentials', this.authController.clearCredentials);

        // === RUTAS ESTÁTICAS Y PÁGINAS ===
        this.setupStaticRoutes();

        // === MIDDLEWARE DE MANEJO DE ERRORES ===
        this.router.use(this.errorHandler);

        logger.debug('Rutas configuradas');
    }

    /**
     * Configura rutas estáticas y páginas
     */
    setupStaticRoutes() {
        // Servir archivos estáticos
        this.router.use('/static', express.static(path.join(__dirname, '../../public')));

        // Ruta raíz - redirige según estado de conexión
        this.router.get('/', (req, res) => {
            const status = this.whatsappService.getConnectionStatus();
            const redirectTo = status.connected ? '/static/chat.html' : '/static/qr.html';

            logger.debug('Redirigiendo desde raíz', {
                connected: status.connected,
                redirectTo
            });

            res.redirect(redirectTo);
        });

        // Rutas específicas para páginas
        this.router.get('/qr', (req, res) => {
            res.sendFile(path.join(__dirname, '../../public/qr.html'));
        });

        this.router.get('/chat', (req, res) => {
            const status = this.whatsappService.getConnectionStatus();
            if (!status.connected) {
                return res.redirect('/qr');
            }
            res.sendFile(path.join(__dirname, '../../public/chat.html'));
        });
    }

    /**
     * Middleware de logging de requests
     */
    requestLogger = (req, res, next) => {
        const start = Date.now();

        // Logging de request entrante
        logger.debug(`${req.method} ${req.path}`, {
            ip: req.ip,
            userAgent: req.get('User-Agent')?.substring(0, 50),
            hasBody: Object.keys(req.body || {}).length > 0
        });

        // Logging de response al completarse
        res.on('finish', () => {
            const duration = Date.now() - start;
            const level = res.statusCode >= 400 ? 'warn' : 'debug';

            logger[level](`${req.method} ${req.path} - ${res.statusCode}`, {
                duration: `${duration}ms`,
                status: res.statusCode,
                contentLength: res.get('Content-Length') || 0
            });
        });

        next();
    };

    /**
     * Middleware de manejo de errores
     */
    errorHandler = (err, req, res, next) => {
        logger.error('Error no capturado en ruta:', {
            error: err.message,
            stack: err.stack,
            path: req.path,
            method: req.method
        });

        // No exponer detalles del error en producción
        const isDevelopment = process.env.NODE_ENV === 'development';

        res.status(500).json({
            success: false,
            error: 'Error interno del servidor',
            details: isDevelopment ? err.message : 'Error interno',
            timestamp: new Date().toISOString()
        });
    };

    /**
     * Middleware de validación de WhatsApp autenticado
     */
    requireAuthenticated = (req, res, next) => {
        if (!this.whatsappService.isAuthenticated) {
            return res.status(503).json({
                success: false,
                error: 'WhatsApp no está autenticado',
                code: 'NOT_AUTHENTICATED'
            });
        }
        next();
    };

    /**
     * Middleware de rate limiting básico
     */
    rateLimiter = (windowMs = 60000, maxRequests = 100) => {
        const requests = new Map();

        return (req, res, next) => {
            const clientId = req.ip;
            const now = Date.now();
            const windowStart = now - windowMs;

            // Limpiar requests antiguos
            if (requests.has(clientId)) {
                const clientRequests = requests.get(clientId);
                const recentRequests = clientRequests.filter(time => time > windowStart);
                requests.set(clientId, recentRequests);
            }

            // Verificar límite
            const clientRequests = requests.get(clientId) || [];
            if (clientRequests.length >= maxRequests) {
                logger.warn('Rate limit excedido', {
                    ip: clientId,
                    requests: clientRequests.length,
                    limit: maxRequests
                });

                return res.status(429).json({
                    success: false,
                    error: 'Demasiadas solicitudes',
                    retryAfter: Math.ceil(windowMs / 1000)
                });
            }

            // Registrar request
            clientRequests.push(now);
            requests.set(clientId, clientRequests);

            next();
        };
    };

    /**
     * Obtiene el router configurado
     */
    getRouter() {
        return this.router;
    }

    /**
     * Obtiene estadísticas de las rutas
     */
    getStats() {
        return {
            controllers: {
                status: !!this.statusController,
                message: !!this.messageController,
                media: !!this.mediaController,
                auth: !!this.authController
            },
            routesConfigured: true,
            timestamp: new Date().toISOString()
        };
    }
}

module.exports = RouterManager;