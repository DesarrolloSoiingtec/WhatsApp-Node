# WhatsApp Node.js Server - Baileys Integration

Servidor Node.js profesional y modular para integración con WhatsApp Web usando Baileys, diseñado con arquitectura escalable y mantenible.

## 📁 Estructura del Proyecto

```
Node/
├── README.md                          # Esta documentación
├── server.js                          # Servidor original (legacy)
├── server-new.js                      # Nuevo punto de entrada
├── package.json                       # Dependencias y scripts
├── .env.example                       # Variables de entorno ejemplo
├── public/                            # Archivos estáticos (HTML, CSS, JS)
│   ├── qr.html                       # Página de código QR
│   └── chat.html                     # Página de chat
└── src/                              # Código fuente organizado
    ├── app.js                        # Aplicación principal
    ├── config/
    │   └── config.js                 # Configuración centralizada
    ├── utils/
    │   └── logger.js                 # Sistema de logging
    ├── services/
    │   ├── WhatsAppService.js        # Servicio principal de WhatsApp
    │   ├── MediaService.js           # Servicio de manejo de medios
    │   └── WebhookService.js         # Servicio de comunicación con Laravel
    ├── controllers/
    │   ├── StatusController.js       # Controlador de estado
    │   ├── MessageController.js      # Controlador de mensajes
    │   ├── MediaController.js        # Controlador de medios
    │   └── AuthController.js         # Controlador de autenticación
    └── routes/
        └── index.js                  # Router principal
```

## 🚀 Características Principales

### ✅ Arquitectura Modular
- **Separación de responsabilidades** clara entre servicios y controladores
- **Configuración centralizada** con variables de entorno
- **Logging estructurado** con niveles y colores
- **Manejo robusto de errores** con reintentos automáticos

### ✅ Servicios Especializados
- **WhatsAppService**: Gestión de conexión y autenticación con Baileys
- **MediaService**: Descarga y cache de archivos multimedia
- **WebhookService**: Comunicación robusta con Laravel con reintentos

### ✅ API REST Completa
- **Endpoints de estado**: `/qr-status`, `/status`, `/health`
- **Endpoints de mensajes**: `/send`, `/send-document`
- **Endpoints de medios**: `/download-media`, `/media/stats`
- **Endpoints de auth**: `/logout`, `/restart`, `/auth/status`

### ✅ Integración con Laravel
- **Webhook automático** para mensajes entrantes
- **Sistema de reintentos** con backoff exponencial
- **Validación de payloads** antes del envío
- **Health checks** para verificar conectividad

## 🔧 Instalación y Configuración

### Prerrequisitos
- Node.js 18+ (recomendado LTS)
- NPM o Yarn
- Laravel backend funcionando
- Ngrok o dominio público para webhooks

### Instalación
```bash
# Clonar el proyecto
cd Node

# Instalar dependencias
npm install

# Copiar configuración de ejemplo
cp .env.example .env

# Editar configuración
nano .env
```

### Variables de Entorno

```env
# === CONFIGURACIÓN DEL SERVIDOR ===
PORT=3000
HOST=localhost
NODE_ENV=development

# === CONFIGURACIÓN DE WHATSAPP ===
WA_AUTH_PATH=./auth
WA_RECONNECT_INTERVAL=1000
WA_CACHE_TIMEOUT=300000
WA_DOWNLOAD_TIMEOUT=30000
WA_MAX_FILE_SIZE=16777216

# === CONFIGURACIÓN DE LARAVEL ===
LARAVEL_URL=https://your-ngrok-url.ngrok.app/api
WHATSAPP_ENDPOINT=your-webhook-endpoint
LARAVEL_TIMEOUT=5000
LARAVEL_RETRIES=3

# === CONFIGURACIÓN DE LOGGING ===
LOG_LEVEL=info
LOG_COLORS=true
LOG_TIMESTAMP=true
DEBUG=false

# === CONFIGURACIÓN DE SEGURIDAD ===
ENABLE_RATE_LIMIT=false
RATE_LIMIT_WINDOW=900000
RATE_LIMIT_MAX=100
ENABLE_AUTH=false
API_KEY=your-api-key-here

# === CONFIGURACIÓN AVANZADA ===
ENABLE_METRICS=true
FILE_LOGGING=false
MAX_LOG_SIZE=10mb
```

## 🚀 Arranque

### Desarrollo
```bash
# Servidor original (legacy)
npm start

# Nuevo servidor modular
npm run dev
# o
node server-new.js
```

### Producción
```bash
# Con PM2 (recomendado)
npm install -g pm2
pm2 start server-new.js --name whatsapp-server

# O directo
NODE_ENV=production node server-new.js
```

## 📊 API Endpoints

### Estado y Monitoreo

#### `GET /qr-status`
Obtiene el estado de conexión y código QR
```json
{
  "success": true,
  "authenticated": false,
  "connected": false,
  "user": null,
  "qr": "data:image/png;base64,..."
}
```

#### `GET /status`
Estado completo del servicio
```json
{
  "success": true,
  "service": {
    "name": "WhatsApp Node Service",
    "version": "1.0.0",
    "uptime": 3600,
    "environment": "development"
  },
  "whatsapp": {
    "authenticated": true,
    "connected": true,
    "user": "573001234567"
  }
}
```

#### `GET /health`
Health check para monitoreo
```json
{
  "status": "healthy",
  "timestamp": "2025-09-30T12:00:00.000Z",
  "uptime": 3600
}
```

### Mensajería

#### `POST /send`
Envía mensaje de texto
```json
{
  "number": "573001234567",
  "message": "Hola mundo"
}
```

#### `POST /send-document`
Envía documento o imagen
```json
{
  "number": "573001234567",
  "filePath": "/path/to/file.pdf",
  "fileName": "documento.pdf",
  "mimetype": "application/pdf",
  "caption": "Aquí tienes el documento"
}
```

### Medios

#### `POST /download-media`
Descarga archivos multimedia de WhatsApp
```json
{
  "url": "https://mmg.whatsapp.net/...",
  "mediaKey": "base64-key",
  "mimetype": "image/jpeg",
  "isDocument": false,
  "isAudio": false
}
```

### Autenticación

#### `POST /logout`
Cierra sesión de WhatsApp
```json
{
  "success": true,
  "message": "Sesión cerrada exitosamente"
}
```

#### `POST /restart`
Reinicia la conexión
```json
{
  "success": true,
  "message": "Conexión reiniciada exitosamente"
}
```

## 🔄 Integración con Laravel

### Webhook de Mensajes Entrantes
Todos los mensajes recibidos se envían automáticamente a Laravel:

```
POST {LARAVEL_URL}/{WHATSAPP_ENDPOINT}
Content-Type: application/json

{
  "from": "573001234567@s.whatsapp.net",
  "body": "Hola",
  "id": "mensaje-id-unico",
  "timestamp": 1696075200,
  "raw": {
    "conversation": "Hola"
  }
}
```

### Configuración en Laravel
Asegúrate de que Laravel tenga el endpoint configurado:

```php
// En routes/api.php
Route::post('/{uuid}/whatsapp/receive/message', [ReceiveWhatsApp::class, 'receiveMessage']);
```

## 📊 Logging y Monitoreo

### Sistema de Logging
El servidor incluye logging estructurado con diferentes niveles:

```javascript
// Ejemplos de logs
📱 WhatsApp conectado exitosamente
📥 Mensaje entrante procesado
📤 Mensaje de texto enviado
🎵 Mensaje de audio almacenado en cache
📦 Media descargada exitosamente
❌ Error enviando mensaje
⚠️ Reintentando envío a Laravel (2/3)
```

### Métricas Disponibles
- Tiempo de uptime del servidor
- Uso de memoria y CPU
- Estado de conexión de WhatsApp
- Estadísticas de cache de medios
- Latencia de comunicación con Laravel

## 🔧 Desarrollo y Extensión

### Agregar Nuevo Endpoint

1. **Crear método en controlador apropiado**:
```javascript
// En src/controllers/MessageController.js
sendBulkMessage = async (req, res) => {
    // Lógica del endpoint
};
```

2. **Agregar ruta en RouterManager**:
```javascript
// En src/routes/index.js
this.router.post('/send-bulk', this.messageController.sendBulkMessage);
```

### Agregar Nuevo Servicio

1. **Crear archivo de servicio**:
```javascript
// src/services/NewService.js
class NewService {
    constructor() {
        // Inicialización
    }
}
module.exports = NewService;
```

2. **Integrar en app.js**:
```javascript
// En src/app.js
const NewService = require('./services/NewService');
this.newService = new NewService();
```

## 🐛 Troubleshooting

### Problemas Comunes

#### WhatsApp no se conecta
```bash
# Verificar logs
tail -f logs/server.log

# Limpiar credenciales
rm -rf auth/
```

#### Errores de descarga de medios
```bash
# Verificar conectividad
curl -X POST http://localhost:3000/health

# Limpiar cache
curl -X POST http://localhost:3000/media/clear-cache
```

#### Laravel no recibe mensajes
```bash
# Verificar webhook URL
echo $LARAVEL_URL/$WHATSAPP_ENDPOINT

# Probar conectividad
curl -X GET $LARAVEL_URL/health
```

### Debugging Avanzado

#### Habilitar debug completo
```env
DEBUG=true
LOG_LEVEL=debug
NODE_ENV=development
```

#### Monitorear requests HTTP
```bash
# Instalar herramientas de debugging
npm install --save-dev nodemon

# Ejecutar en modo debug
DEBUG=* nodemon server-new.js
```

## 📋 Scripts Disponibles

```bash
# Desarrollo
npm run dev          # Servidor con nodemon
npm run start        # Servidor normal
npm run debug        # Servidor con debug

# Producción
npm run prod         # Servidor optimizado para producción

# Utilidades
npm run logs         # Ver logs en tiempo real
npm run clean        # Limpiar cache y auth
npm run health       # Health check rápido
```

## 🔒 Seguridad

### Recomendaciones de Producción
- Usar HTTPS siempre
- Configurar rate limiting
- Validar todos los inputs
- Usar API keys para autenticación
- Monitorear logs de seguridad
- Mantener Baileys actualizado

### Variables Sensibles
- Nunca commitear archivos `.env`
- Rotar API keys regularmente
- Usar secretos seguros para producción
- Configurar firewalls apropiados

## 📞 Soporte y Contribución

### Reportar Issues
- Incluir logs completos
- Especificar versión de Node.js
- Describir pasos para reproducir
- Incluir configuración (sin secretos)

### Mejores Prácticas
- Seguir el estilo de código existente
- Agregar tests para nuevas funcionalidades
- Documentar cambios en README
- Usar commits descriptivos

### Recursos Útiles
- [Documentación de Baileys](https://github.com/WhiskeySockets/Baileys)
- [WhatsApp Business API](https://developers.facebook.com/docs/whatsapp)
- [Node.js Best Practices](https://github.com/goldbergyoni/nodebestpractices)