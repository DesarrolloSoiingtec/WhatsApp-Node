/**
 * Configuración centralizada del servidor WhatsApp
 *
 * Gestiona todas las variables de entorno y configuraciones
 * del sistema de manera centralizada y tipada.
 */

const config = {
    // Configuración del servidor
    server: {
        port: process.env.PORT || 3000,
        host: process.env.HOST || 'localhost',
        cors: {
            origin: process.env.CORS_ORIGIN || '*',
            methods: ['GET', 'POST', 'PUT', 'DELETE'],
            allowedHeaders: ['Content-Type', 'Authorization']
        }
    },

    // Configuración de WhatsApp
    whatsapp: {
        authPath: process.env.WA_AUTH_PATH || './auth',
        reconnectInterval: parseInt(process.env.WA_RECONNECT_INTERVAL) || 1000,
        cacheTimeout: parseInt(process.env.WA_CACHE_TIMEOUT) || 5 * 60 * 1000, // 5 minutos
        downloadTimeout: parseInt(process.env.WA_DOWNLOAD_TIMEOUT) || 30000, // 30 segundos
        maxFileSize: parseInt(process.env.WA_MAX_FILE_SIZE) || 16 * 1024 * 1024 // 16MB
    },

    // Configuración de Laravel/Backend
    laravel: {
        baseUrl: process.env.LARAVEL_URL || 'https://webhookapi.ngrok.app/api',
        webhookEndpoint: process.env.WHATSAPP_ENDPOINT || '5f675d5a-01a8-4b34-afc0-18d5ce96365c/whatsapp/receive/message',
        timeout: parseInt(process.env.LARAVEL_TIMEOUT) || 5000,
        retries: parseInt(process.env.LARAVEL_RETRIES) || 3
    },

    // Configuración de logging
    logging: {
        level: process.env.LOG_LEVEL || 'info',
        enableColors: process.env.LOG_COLORS !== 'false',
        enableTimestamp: process.env.LOG_TIMESTAMP !== 'false',
        maxLogSize: process.env.MAX_LOG_SIZE || '10mb',
        enableFileLogging: process.env.FILE_LOGGING === 'true'
    },

    // Configuración de seguridad
    security: {
        enableRateLimit: process.env.ENABLE_RATE_LIMIT === 'true',
        rateLimitWindow: parseInt(process.env.RATE_LIMIT_WINDOW) || 15 * 60 * 1000, // 15 minutos
        rateLimitMaxRequests: parseInt(process.env.RATE_LIMIT_MAX) || 100,
        enableAuth: process.env.ENABLE_AUTH === 'true',
        apiKey: process.env.API_KEY
    },

    // Configuración de desarrollo/producción
    environment: {
        isDevelopment: process.env.NODE_ENV === 'development',
        isProduction: process.env.NODE_ENV === 'production',
        enableDebug: process.env.DEBUG === 'true',
        enableMetrics: process.env.ENABLE_METRICS === 'true'
    }
};

/**
 * Valida que todas las configuraciones requeridas estén presentes
 */
function validateConfig() {
    const requiredVars = [];

    // Validar configuraciones críticas
    if (!config.laravel.baseUrl) {
        requiredVars.push('LARAVEL_URL');
    }

    if (config.security.enableAuth && !config.security.apiKey) {
        requiredVars.push('API_KEY');
    }

    if (requiredVars.length > 0) {
        throw new Error(`Variables de entorno requeridas no encontradas: ${requiredVars.join(', ')}`);
    }

    return true;
}

/**
 * Obtiene la URL completa del webhook de Laravel
 */
function getWebhookUrl() {
    return `${config.laravel.baseUrl}/${config.laravel.webhookEndpoint}`;
}

/**
 * Obtiene configuración de Baileys optimizada
 */
function getBaileysConfig() {
    return {
        printQRInTerminal: false,
        markOnlineOnConnect: true,
        browser: ['Ubuntu', 'Chrome', '22.04.4'],
        syncFullHistory: false,
        generateHighQualityLinkPreview: false
    };
}

module.exports = {
    config,
    validateConfig,
    getWebhookUrl,
    getBaileysConfig
};