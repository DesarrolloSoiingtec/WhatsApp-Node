/**
 * Sistema de logging centralizado
 *
 * Proporciona logging estructurado y consistente en todo el servidor
 * con soporte para diferentes niveles y formateo con colores.
 */

const { config } = require('../config/config');

class Logger {
    constructor() {
        this.colors = {
            reset: '\x1b[0m',
            bright: '\x1b[1m',
            dim: '\x1b[2m',
            red: '\x1b[31m',
            green: '\x1b[32m',
            yellow: '\x1b[33m',
            blue: '\x1b[34m',
            magenta: '\x1b[35m',
            cyan: '\x1b[36m',
            white: '\x1b[37m'
        };

        this.levels = {
            error: 0,
            warn: 1,
            info: 2,
            debug: 3
        };

        this.currentLevel = this.levels[config.logging.level] || this.levels.info;
        this.enableColors = config.logging.enableColors;
        this.enableTimestamp = config.logging.enableTimestamp;
    }

    /**
     * Formatea un mensaje con timestamp y colores
     */
    format(level, emoji, message, data = null) {
        let formatted = '';

        // Timestamp
        if (this.enableTimestamp) {
            const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
            formatted += this.colorize('dim', `[${timestamp}] `);
        }

        // Emoji y nivel
        formatted += `${emoji} `;

        // Mensaje principal
        formatted += message;

        // Datos adicionales
        if (data && typeof data === 'object') {
            formatted += '\n' + this.colorize('cyan', JSON.stringify(data, null, 2));
        } else if (data) {
            formatted += ` ${data}`;
        }

        return formatted;
    }

    /**
     * Aplica colores al texto si está habilitado
     */
    colorize(color, text) {
        if (!this.enableColors) return text;
        return `${this.colors[color]}${text}${this.colors.reset}`;
    }

    /**
     * Registra un mensaje si el nivel lo permite
     */
    log(level, emoji, message, data = null) {
        if (this.levels[level] <= this.currentLevel) {
            const formatted = this.format(level, emoji, message, data);
            console.log(formatted);
        }
    }

    /**
     * Métodos de logging específicos
     */
    error(message, data = null) {
        this.log('error', '❌', this.colorize('red', message), data);
    }

    warn(message, data = null) {
        this.log('warn', '⚠️', this.colorize('yellow', message), data);
    }

    info(message, data = null) {
        this.log('info', 'ℹ️', this.colorize('blue', message), data);
    }

    success(message, data = null) {
        this.log('info', '✅', this.colorize('green', message), data);
    }

    debug(message, data = null) {
        this.log('debug', '🐛', this.colorize('magenta', message), data);
    }

    // Métodos específicos para WhatsApp con emojis temáticos
    whatsapp(message, data = null) {
        this.log('info', '📱', this.colorize('green', message), data);
    }

    qr(message, data = null) {
        this.log('info', '📲', this.colorize('yellow', message), data);
    }

    incoming(message, data = null) {
        this.log('info', '📥', this.colorize('blue', message), data);
    }

    outgoing(message, data = null) {
        this.log('info', '📤', this.colorize('cyan', message), data);
    }

    media(message, data = null) {
        this.log('info', '🎵', this.colorize('magenta', message), data);
    }

    download(message, data = null) {
        this.log('info', '📦', this.colorize('cyan', message), data);
    }

    connection(message, data = null) {
        this.log('info', '🔗', this.colorize('blue', message), data);
    }

    auth(message, data = null) {
        this.log('info', '🔑', this.colorize('yellow', message), data);
    }

    server(message, data = null) {
        this.log('info', '🚀', this.colorize('green', message), data);
    }
}

// Exportar instancia única (singleton)
const logger = new Logger();

module.exports = logger;