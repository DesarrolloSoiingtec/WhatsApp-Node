/**
 * Servicio de Webhook para comunicación con Laravel
 *
 * Gestiona el envío de mensajes y datos a Laravel de manera
 * robusta con reintentos, manejo de errores y logging detallado.
 */

const axios = require('axios');
const { config, getWebhookUrl } = require('../config/config');
const logger = require('../utils/logger');

class WebhookService {
    constructor() {
        this.webhookUrl = getWebhookUrl();
        this.timeout = config.laravel.timeout;
        this.maxRetries = config.laravel.retries;
        this.retryDelay = 1000; // 1 segundo inicial
        this.maxRetryDelay = 10000; // 10 segundos máximo
    }

    /**
     * Envía un mensaje al webhook de Laravel
     */
    async sendMessage(payload) {
        try {
            this.validatePayload(payload);

            logger.debug('Enviando mensaje a Laravel', {
                url: this.webhookUrl,
                from: payload.from,
                messageId: payload.id,
                hasBody: !!payload.body,
                hasRaw: !!payload.raw
            });

            const response = await this.sendWithRetry(payload);

            logger.success('Mensaje enviado a Laravel exitosamente', {
                status: response.status,
                from: payload.from,
                messageId: payload.id
            });

            return {
                success: true,
                status: response.status,
                data: response.data
            };

        } catch (error) {
            logger.error('Error enviando mensaje a Laravel:', {
                message: error.message,
                code: error.code,
                status: error.response?.status,
                data: error.response?.data,
                from: payload?.from,
                messageId: payload?.id
            });

            return {
                success: false,
                error: error.message,
                status: error.response?.status,
                retryAttempts: error.retryAttempts || 0
            };
        }
    }

    /**
     * Valida el payload antes del envío
     */
    validatePayload(payload) {
        if (!payload) {
            throw new Error('Payload es requerido');
        }

        if (!payload.from) {
            throw new Error('Campo "from" es requerido en el payload');
        }

        if (!payload.id) {
            throw new Error('Campo "id" es requerido en el payload');
        }

        // Validar que timestamp sea válido
        if (payload.timestamp && (!Number.isInteger(payload.timestamp) || payload.timestamp <= 0)) {
            logger.warn('Timestamp inválido, usando timestamp actual');
            payload.timestamp = Math.floor(Date.now() / 1000);
        }

        // Asegurar que body esté presente
        if (payload.body === undefined || payload.body === null) {
            payload.body = '';
        }
    }

    /**
     * Envía request con sistema de reintentos
     */
    async sendWithRetry(payload, attempt = 1) {
        try {
            const response = await axios.post(this.webhookUrl, payload, {
                timeout: this.timeout,
                headers: {
                    'Content-Type': 'application/json',
                    'User-Agent': 'WhatsApp-Node-Service/1.0',
                    'X-Request-ID': this.generateRequestId(),
                    'X-Attempt': attempt.toString()
                }
            });

            return response;

        } catch (error) {
            if (this.shouldRetry(error, attempt)) {
                const delay = this.calculateRetryDelay(attempt);

                logger.warn(`Reintentando envío a Laravel (${attempt}/${this.maxRetries}) en ${delay}ms`, {
                    error: error.message,
                    status: error.response?.status,
                    attempt
                });

                await this.sleep(delay);
                return await this.sendWithRetry(payload, attempt + 1);
            }

            // Agregar información de reintentos al error
            error.retryAttempts = attempt;
            throw error;
        }
    }

    /**
     * Determina si se debe reintentar el envío
     */
    shouldRetry(error, attempt) {
        // No reintentar si ya se alcanzó el máximo
        if (attempt >= this.maxRetries) {
            return false;
        }

        // Reintentar en errores de red o timeout
        if (error.code === 'ENOTFOUND' ||
            error.code === 'ECONNREFUSED' ||
            error.code === 'ETIMEDOUT' ||
            error.code === 'ECONNRESET') {
            return true;
        }

        // Reintentar en errores 5xx del servidor
        if (error.response?.status >= 500) {
            return true;
        }

        // Reintentar en error 429 (rate limit)
        if (error.response?.status === 429) {
            return true;
        }

        // No reintentar en otros casos (4xx, etc.)
        return false;
    }

    /**
     * Calcula el delay para el siguiente reintento (exponential backoff)
     */
    calculateRetryDelay(attempt) {
        const exponentialDelay = this.retryDelay * Math.pow(2, attempt - 1);
        const jitter = Math.random() * 0.1 * exponentialDelay; // 10% jitter
        return Math.min(exponentialDelay + jitter, this.maxRetryDelay);
    }

    /**
     * Genera un ID único para el request
     */
    generateRequestId() {
        return `wa-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    }

    /**
     * Pausa la ejecución por el tiempo especificado
     */
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    /**
     * Verifica la conectividad con Laravel
     */
    async healthCheck() {
        try {
            const healthUrl = `${config.laravel.baseUrl}/health`;

            const response = await axios.get(healthUrl, {
                timeout: 5000,
                headers: {
                    'User-Agent': 'WhatsApp-Node-Service/1.0'
                }
            });

            logger.success('Health check de Laravel exitoso', {
                status: response.status,
                url: healthUrl
            });

            return {
                success: true,
                status: response.status,
                latency: response.headers['x-response-time'] || 'unknown'
            };

        } catch (error) {
            logger.error('Health check de Laravel falló:', {
                message: error.message,
                status: error.response?.status,
                url: healthUrl
            });

            return {
                success: false,
                error: error.message,
                status: error.response?.status
            };
        }
    }

    /**
     * Obtiene estadísticas del servicio
     */
    getStats() {
        return {
            webhookUrl: this.webhookUrl,
            timeout: this.timeout,
            maxRetries: this.maxRetries,
            retryDelay: this.retryDelay,
            maxRetryDelay: this.maxRetryDelay
        };
    }

    /**
     * Actualiza la configuración del webhook
     */
    updateConfig(newConfig) {
        if (newConfig.webhookUrl) {
            this.webhookUrl = newConfig.webhookUrl;
        }
        if (newConfig.timeout) {
            this.timeout = newConfig.timeout;
        }
        if (newConfig.maxRetries) {
            this.maxRetries = newConfig.maxRetries;
        }

        logger.info('Configuración de webhook actualizada', this.getStats());
    }
}

module.exports = WebhookService;