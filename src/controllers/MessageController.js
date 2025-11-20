/**
 * Controlador de Mensajes
 *
 * Maneja el envío de mensajes de texto y documentos
 * con validación robusta y manejo de errores.
 */

const logger = require('../utils/logger');

class MessageController {
    constructor(whatsappService) {
        this.whatsappService = whatsappService;
    }

    /**
     * POST /send
     * Envía un mensaje de texto
     */
    sendTextMessage = async (req, res) => {
        try {
            const { number, message } = req.body;

            // Validar datos requeridos
            this.validateTextMessageData({ number, message });

            // Verificar autenticación
            if (!this.whatsappService.isAuthenticated) {
                return res.status(503).json({
                    success: false,
                    error: 'WhatsApp no está autenticado',
                    code: 'NOT_AUTHENTICATED'
                });
            }

            logger.outgoing('Enviando mensaje de texto', {
                to: number,
                length: message.length
            });

            // Enviar mensaje
            await this.whatsappService.sendTextMessage(number, message);

            res.json({
                success: true,
                message: 'Mensaje enviado exitosamente',
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            logger.error('Error enviando mensaje de texto:', {
                error: error.message,
                to: req.body?.number
            });

            res.status(500).json({
                success: false,
                error: 'Error enviando mensaje',
                details: error.message
            });
        }
    };

    /**
     * POST /send-document
     * Envía un documento o imagen
     */
    sendDocument = async (req, res) => {
        try {
            const { number, filePath, fileName, mimetype, caption } = req.body;

            // Validar datos requeridos
            this.validateDocumentData({ number, filePath, fileName, mimetype });

            // Verificar autenticación
            if (!this.whatsappService.isAuthenticated) {
                return res.status(503).json({
                    success: false,
                    error: 'WhatsApp no está autenticado',
                    code: 'NOT_AUTHENTICATED'
                });
            }

            logger.outgoing('Enviando documento', {
                to: number,
                fileName,
                mimetype,
                hasCaption: !!caption
            });

            // Enviar documento
            await this.whatsappService.sendDocument(number, filePath, fileName, mimetype, caption);

            res.json({
                success: true,
                message: 'Documento enviado exitosamente',
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            logger.error('Error enviando documento:', {
                error: error.message,
                to: req.body?.number,
                fileName: req.body?.fileName
            });

            res.status(500).json({
                success: false,
                error: 'Error enviando documento',
                details: error.message
            });
        }
    };

    /**
     * Valida datos para mensaje de texto
     */
    validateTextMessageData({ number, message }) {
        if (!number) {
            throw new Error('Número de teléfono es requerido');
        }

        if (!message) {
            throw new Error('Mensaje es requerido');
        }

        if (typeof message !== 'string') {
            throw new Error('Mensaje debe ser una cadena de texto');
        }

        if (message.trim().length === 0) {
            throw new Error('Mensaje no puede estar vacío');
        }

        if (message.length > 4096) {
            throw new Error('Mensaje excede el límite de 4096 caracteres');
        }

        // Validar formato de número básico
        if (!/^[\d+\-\s]+$/.test(number.replace('@s.whatsapp.net', ''))) {
            throw new Error('Formato de número de teléfono inválido');
        }
    }

    /**
     * Valida datos para envío de documento
     */
    validateDocumentData({ number, filePath, fileName, mimetype }) {
        if (!number) {
            throw new Error('Número de teléfono es requerido');
        }

        if (!filePath) {
            throw new Error('Ruta del archivo es requerida');
        }

        if (!fileName) {
            throw new Error('Nombre del archivo es requerido');
        }

        if (!mimetype) {
            throw new Error('Tipo MIME es requerido');
        }

        // Validar formato de número básico
        if (!/^[\d+\-\s]+$/.test(number.replace('@s.whatsapp.net', ''))) {
            throw new Error('Formato de número de teléfono inválido');
        }

        // Validar mimetype básico
        if (!/^[a-zA-Z0-9]+\/[a-zA-Z0-9\-\+\.]+$/.test(mimetype)) {
            throw new Error('Formato de tipo MIME inválido');
        }

        // Validar nombre de archivo
        if (fileName.length > 255) {
            throw new Error('Nombre de archivo demasiado largo (máximo 255 caracteres)');
        }

        // Validar caracteres peligrosos en nombre de archivo
        if (/[<>:"/\\|?*]/.test(fileName)) {
            throw new Error('Nombre de archivo contiene caracteres no permitidos');
        }
    }
}

module.exports = MessageController;