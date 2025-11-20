/**
 * Punto de entrada del servidor WhatsApp
 *
 * Servidor principal que inicializa y ejecuta la aplicación
 * WhatsApp Web usando la nueva arquitectura modular.
 */

require('dotenv').config();

const WhatsAppServer = require('./src/app');
const logger = require('./src/utils/logger');

/**
 * Función principal de arranque
 */
async function main() {
    try {
        logger.server('🚀 Iniciando WhatsApp Node Server...');
        logger.info('Versión de Node.js:', process.version);
        logger.info('Entorno:', process.env.NODE_ENV || 'development');

        // Crear e inicializar servidor
        const server = new WhatsAppServer();
        await server.initialize();

        // Iniciar servidor HTTP
        await server.start();

        // Logging de información útil
        logServerInfo();

    } catch (error) {
        logger.error('Error fatal iniciando servidor:', error.message);
        logger.error('Stack trace:', error.stack);
        process.exit(1);
    }
}

/**
 * Registra información útil del servidor
 */
function logServerInfo() {
    const memoryUsage = process.memoryUsage();
    const memoryMB = Math.round(memoryUsage.heapUsed / 1024 / 1024);

    logger.info('📊 Información del servidor:', {
        pid: process.pid,
        platform: process.platform,
        arch: process.arch,
        nodeVersion: process.version,
        memoryUsage: `${memoryMB} MB`,
        uptime: `${Math.round(process.uptime())} segundos`
    });

    logger.info('🔧 Configuración activa:', {
        port: process.env.PORT || 3000,
        laravelUrl: process.env.LARAVEL_URL || 'https://webhookapi.ngrok.app/api',
        logLevel: process.env.LOG_LEVEL || 'info',
        environment: process.env.NODE_ENV || 'development'
    });

    logger.success('✅ Servidor WhatsApp iniciado correctamente');
    logger.info('📱 Para conectar WhatsApp, visita: http://localhost:' + (process.env.PORT || 3000));
}

/**
 * Manejo de errores no capturados a nivel global
 */
process.on('uncaughtException', (error) => {
    logger.error('💥 Error no capturado (uncaughtException):', error.message);
    logger.error('Stack:', error.stack);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error('💥 Promise rechazada no manejada:', {
        reason: reason?.message || reason,
        promise: promise?.toString?.() || 'Promise sin toString'
    });
    // No salir del proceso en desarrollo para debugging
    if (process.env.NODE_ENV === 'production') {
        process.exit(1);
    }
});

// Iniciar aplicación
main().catch((error) => {
    logger.error('💥 Error en función main:', error.message);
    process.exit(1);
});