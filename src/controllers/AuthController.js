/**
 * Controlador de Autenticación
 *
 * Maneja operaciones relacionadas con la autenticación de WhatsApp,
 * logout y gestión de sesión.
 */

const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

class AuthController {
    constructor(whatsappService) {
        this.whatsappService = whatsappService;
    }

    /**
     * POST /logout
     * Cierra la sesión de WhatsApp y limpia credenciales
     */
    logout = async (req, res) => {
        try {
            logger.auth('Iniciando proceso de logout');

            // Cerrar sesión en WhatsApp
            await this.whatsappService.logout();

            // Reinicializar el servicio
            setTimeout(async () => {
                try {
                    await this.whatsappService.initialize();
                    logger.auth('Servicio reinicializado después de logout');
                } catch (error) {
                    logger.error('Error reinicializando servicio después de logout:', error.message);
                }
            }, 1000);

            logger.success('Logout completado exitosamente');

            res.json({
                success: true,
                message: 'Sesión cerrada exitosamente',
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            logger.error('Error durante logout:', error.message);

            res.status(500).json({
                success: false,
                error: 'Error cerrando sesión',
                details: error.message
            });
        }
    };

    /**
     * POST /restart
     * Reinicia la conexión de WhatsApp
     */
    restart = async (req, res) => {
        try {
            logger.auth('Iniciando reinicio de conexión');

            // Limpiar conexión actual
            await this.whatsappService.cleanup();

            // Reinicializar
            await this.whatsappService.initialize();

            logger.success('Conexión reiniciada exitosamente');

            res.json({
                success: true,
                message: 'Conexión reiniciada exitosamente',
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            logger.error('Error durante reinicio:', error.message);

            res.status(500).json({
                success: false,
                error: 'Error reiniciando conexión',
                details: error.message
            });
        }
    };

    /**
     * GET /auth/status
     * Obtiene el estado detallado de autenticación
     */
    getAuthStatus = (req, res) => {
        try {
            const status = this.whatsappService.getConnectionStatus();
            const authPath = this.whatsappService.authPath;

            // Verificar si existen credenciales guardadas
            const hasStoredCredentials = this.hasStoredCredentials(authPath);

            const authStatus = {
                authenticated: status.authenticated,
                connected: status.connected,
                hasQR: !!status.qr,
                hasStoredCredentials,
                user: status.user,
                lastUpdate: new Date().toISOString()
            };

            logger.debug('Estado de autenticación solicitado', {
                authenticated: authStatus.authenticated,
                connected: authStatus.connected,
                hasQR: authStatus.hasQR,
                hasStoredCredentials: authStatus.hasStoredCredentials
            });

            res.json({
                success: true,
                auth: authStatus
            });

        } catch (error) {
            logger.error('Error obteniendo estado de autenticación:', error.message);

            res.status(500).json({
                success: false,
                error: 'Error obteniendo estado de autenticación',
                details: error.message
            });
        }
    };

    /**
     * DELETE /auth/credentials
     * Elimina las credenciales almacenadas
     */
    clearCredentials = async (req, res) => {
        try {
            logger.auth('Eliminando credenciales almacenadas');

            // Limpiar credenciales del servicio
            await this.whatsappService.clearAuth();

            // Reinicializar para generar nuevo QR
            setTimeout(async () => {
                try {
                    await this.whatsappService.initialize();
                    logger.auth('Servicio reinicializado después de limpiar credenciales');
                } catch (error) {
                    logger.error('Error reinicializando después de limpiar credenciales:', error.message);
                }
            }, 1000);

            res.json({
                success: true,
                message: 'Credenciales eliminadas exitosamente',
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            logger.error('Error eliminando credenciales:', error.message);

            res.status(500).json({
                success: false,
                error: 'Error eliminando credenciales',
                details: error.message
            });
        }
    };

    /**
     * GET /auth/qr
     * Obtiene el código QR actual si está disponible
     */
    getCurrentQR = (req, res) => {
        try {
            const status = this.whatsappService.getConnectionStatus();

            if (status.authenticated) {
                return res.json({
                    success: false,
                    message: 'Ya está autenticado, no se necesita QR',
                    authenticated: true
                });
            }

            if (!status.qr) {
                return res.json({
                    success: false,
                    message: 'QR no disponible en este momento',
                    qr: null
                });
            }

            logger.qr('Código QR enviado a cliente');

            res.json({
                success: true,
                qr: status.qr,
                timestamp: new Date().toISOString()
            });

        } catch (error) {
            logger.error('Error obteniendo QR actual:', error.message);

            res.status(500).json({
                success: false,
                error: 'Error obteniendo código QR',
                details: error.message
            });
        }
    };

    /**
     * Verifica si existen credenciales almacenadas
     */
    hasStoredCredentials(authPath) {
        try {
            if (!fs.existsSync(authPath)) {
                return false;
            }

            // Verificar archivos principales de credenciales
            const credentialFiles = ['creds.json', 'keys.json', 'session-info.json'];
            const hasFiles = credentialFiles.some(file => {
                return fs.existsSync(path.join(authPath, file));
            });

            return hasFiles;

        } catch (error) {
            logger.debug('Error verificando credenciales almacenadas:', error.message);
            return false;
        }
    }
}

module.exports = AuthController;