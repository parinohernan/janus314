const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const dotenv = require("dotenv");
const { requestLogger, logError } = require('./utils/logger');
const getEmpresaConnection = require('./middleware/dbConnection');
const requireAdmin = require('./middleware/requireAdmin');
require("./config/timezone");

// Cargar variables de entorno
dotenv.config();

// Importar rutas
const authRoutes = require('./routes/auth.routes');
const relacionesArticuloProveedorRoutes = require('./routes/relacionesArticuloProveedor.routes');
// Comentamos las rutas que aún no existen
const productoRoutes = require("./routes/articulo.routes");
const proveedorRoutes = require("./routes/proveedor.routes");
const rubroRoutes = require("./routes/rubro.routes");
const provinciaRoutes = require("./routes/provincia.routes");
const localidadRoutes = require("./routes/localidad.routes");
const clienteRoutes = require("./routes/cliente.routes");
const categoriaIvaRoutes = require("./routes/categoriaIva.routes");
const movimientoStockRoutes = require("./routes/movimientoStock.routes");
const numerosControlRoutes = require("./routes/numerosControl.routes");
const datosEmpresaRoutes = require("./routes/datosEmpresa.routes");
const facturaRoutes = require("./routes/factura.routes");
const vendedorRoutes = require("./routes/vendedor.routes");
const usuarioRoutes = require("./routes/usuario.routes");
const tipoDePagoRoutes = require("./routes/tipoDePago.routes");
const afipRoutes = require("./routes/arca.routes");
const pedidoRoutes = require("./routes/pedido.routes");
const preventaRoutes = require("./routes/preventa.routes");
const configRoutes = require("./routes/config.routes");
const notaCreditoRoutes = require("./routes/notaCredito.routes");
const notaDebitoRoutes = require("./routes/notaDebito.routes");
const reciboRoutes = require("./routes/recibo.routes");
const informesRoutes = require("./routes/informes.routes");
const configuracionRoutes = require('./routes/configuracion.routes');
const sincronizacionRoutes = require('./routes/sincronizacion.routes');
const reciboController = require('./controllers/recibo.controller');
const telegramRoutes = require('./routes/telegram.routes');
// const telegramController = require('./controllers/telegram.controller'); // Bot de Telegram deshabilitado
const solicitudRoutes = require('./routes/solicitud.routes');
const adminRoutes = require('./routes/admin.routes');
const healthRoutes = require('./routes/health.routes');
const cajaRoutes = require('./routes/caja.routes');
const remitoRoutes = require('./routes/remito.routes');
const comprasRoutes = require('./routes/compras.routes');
const ordenCompraRoutes = require('./routes/ordenCompra.routes');
const proveedoresReciboRoutes = require('./routes/proveedoresRecibo.routes');
const proveedoresNotaCreditoRoutes = require('./routes/proveedoresNotaCredito.routes');
const proveedoresNotaDebitoRoutes = require('./routes/proveedoresNotaDebito.routes');
const optimizacionRoutes = require('./routes/optimizacion.routes');
const backupRoutes = require('./routes/backup.routes');
const desarrolladorRoutes = require('./routes/desarrollador.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const wikiRoutes = require('./routes/wiki.routes');
const posRoutes = require('./routes/pos.routes');
const portalRoutes = require('./routes/portal.routes');
const portalAdminRoutes = require('./routes/portalAdmin.routes');

// Crear app Express
const app = express();

// Middleware de logging
app.use(requestLogger);

// Configuración de CORS
const staticCorsOrigins = [
  'http://localhost:5173', 
  'https://janus314.osvi.lat', 
  'https://janus314-api.osvi.lat',
  'https://janus314-api.janus314.com.ar',
  'https://jano.janus314.com.ar',
  'http://jano.janus314.com.ar',
  'https://janus314.com.ar',
  'https://janus314-api.com.ar',
  'https://jano.janus314.com.ar',
  'http://jano.janus314.com.ar',
  'https://janus314.netlify.app',
  'https://erp.janus314.com.ar',
  'http://erp.janus314.com.ar',
];

// Permitir agregar orígenes por ENV (separados por comas)
const envCorsOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(o => o.length > 0);

// Unir y de-duplicar
const allowedOrigins = Array.from(new Set([...staticCorsOrigins, ...envCorsOrigins]));

const viteDevPorts = new Set(['5173', '4173', '5174']);

/**
 * En desarrollo, permite Vite desde la red local (p. ej. http://192.168.x.x:5173 desde el celular).
 * Con credentials: true el origen debe estar permitido explícitamente; localhost:5173 no cubre la IP LAN.
 */
function isDevLanViteOrigin(origin) {
  if (process.env.NODE_ENV === 'production') return false;
  try {
    const u = new URL(origin);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    if (!viteDevPorts.has(u.port)) return false;
    if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(u.hostname)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(u.hostname)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(u.hostname)) return true;
    return false;
  } catch {
    return false;
  }
}

const corsOptions = {
  origin(origin, callback) {
    if (!origin) {
      return callback(null, true);
    }
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    if (isDevLanViteOrigin(origin)) {
      return callback(null, true);
    }
    console.warn('[CORS] Origen no permitido:', origin);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Accept'],
  credentials: true,
  maxAge: 86400 // 24 horas
};

// Seguridad HTTP con configuración para recursos externos
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));

// Habilitar CORS con opciones específicas
app.use(cors(corsOptions));

// Middleware para manejar diferentes tipos de contenido
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Rutas
app.use('/api/auth', authRoutes);
// app.use("/api/productos", productoRoutes);
app.use("/api/articulos", getEmpresaConnection, productoRoutes);
app.use("/api/proveedores", getEmpresaConnection, proveedorRoutes);
app.use("/api/rubros", getEmpresaConnection, rubroRoutes);
app.use("/api/provincias", getEmpresaConnection, provinciaRoutes);
app.use("/api/localidades", getEmpresaConnection, localidadRoutes);
app.use("/api/clientes", getEmpresaConnection, clienteRoutes);
app.use("/api/categorias-iva", getEmpresaConnection, categoriaIvaRoutes);
app.use("/api/movimientos-stock", getEmpresaConnection, movimientoStockRoutes);
app.use("/api/numeros-control", getEmpresaConnection, numerosControlRoutes);
app.use("/api/datos-empresa", getEmpresaConnection, datosEmpresaRoutes);
app.use("/api/stockmovimientos", (req, res) => {
  res.json({ message: "API de Gestión Comercial funcionando correctamente. v1.0.1" });
});
app.use("/api/relaciones-articulo-proveedor", getEmpresaConnection, relacionesArticuloProveedorRoutes);
app.use("/api/facturas", getEmpresaConnection, facturaRoutes);
app.use("/api/compras", getEmpresaConnection, comprasRoutes);
app.use("/api/ordenes-compra", getEmpresaConnection, ordenCompraRoutes);
app.use("/api/proveedores-recibos", getEmpresaConnection, proveedoresReciboRoutes);
app.use("/api/proveedores-notas-credito", getEmpresaConnection, proveedoresNotaCreditoRoutes);
app.use("/api/proveedores-notas-debito", getEmpresaConnection, proveedoresNotaDebitoRoutes);
app.use("/api/notascredito", getEmpresaConnection, notaCreditoRoutes);
app.use("/api/notasdebito", getEmpresaConnection, notaDebitoRoutes);
app.use("/api/vendedores", getEmpresaConnection, vendedorRoutes);
app.use("/api/usuarios", getEmpresaConnection, usuarioRoutes);

// Rutas de tipo de pago
app.use("/api/tipos-pago", getEmpresaConnection, tipoDePagoRoutes);

// Rutas de AFIP ARCA
app.use("/api/afip", getEmpresaConnection, afipRoutes);

// Rutas de pedidos
app.use("/api/pedidos", getEmpresaConnection, pedidoRoutes);

// Rutas de preventas
app.use("/api/preventas", getEmpresaConnection, preventaRoutes);

app.use('/api/portal', portalRoutes);
app.use('/api/portal-admin', getEmpresaConnection, portalAdminRoutes);

// Rutas de sincronización (MOVIDA ANTES DE /api)
app.use('/api/sincronizacion', getEmpresaConnection, sincronizacionRoutes);

// Rutas de configuración 
app.use('/api/config', getEmpresaConnection, configRoutes);

// Optimización (solo vendedor Codigo=admin)
app.use('/api/optimizacion', getEmpresaConnection, requireAdmin, optimizacionRoutes);

// Backups de la empresa (admin lista/genera; superadm restaura). No abre el pool del tenant.
app.use('/api/backups', getEmpresaConnection.requireAuthEmpresaOnly, backupRoutes);

// Opciones de desarrollador (reseteo de base por etapas)
app.use('/api/desarrollador', getEmpresaConnection, desarrolladorRoutes);

// Wiki / Ayuda (contenido compartido en BD maestra)
app.use('/api/wiki', getEmpresaConnection.requireAuthEmpresaOnly, wikiRoutes);
app.use('/api/pos', getEmpresaConnection.requireAuthEmpresaOnly, posRoutes);

// Rutas de informes
app.use("/api/informes", getEmpresaConnection, informesRoutes);

// Rutas de recibos
app.use("/api/recibos", getEmpresaConnection, reciboRoutes);

// Rutas de cajas
app.use("/api/cajas", getEmpresaConnection, cajaRoutes);

// Rutas de Telegram
app.use('/api/telegram', telegramRoutes);

// Rutas de remitos
app.use('/api/remito', remitoRoutes);
// Rutas de solicitudes
app.use('/api/solicitudes', solicitudRoutes);

// Rutas de administración y monitoreo
app.use('/api/admin', adminRoutes);
app.use('/health', healthRoutes);

// Rutas de dashboard
app.use('/api/dashboard', getEmpresaConnection, dashboardRoutes);

// Ruta de prueba
app.get("/", (req, res) => {
  res.json({ message: "API de Gestión Comercial funcionando correctamente. v1.0.1" });
});

// Ruta de prueba para logos (sin autenticación)
app.get("/test-logo", require('./controllers/pdf.controller').probarLogo);

// Ruta de prueba temporal para factura sin autenticación
app.get("/test-factura/:tipo/:sucursal/:numero", async (req, res) => {
  try {
    const { tipo, sucursal, numero } = req.params;
    
    // Simular una conexión de empresa para pruebas
    const DBManager = require('./utils/DBManager');
    const connection = await DBManager.getConnection('8'); // ID de otarolaTest
    req.db = connection;
    req.models = connection.models;
    
    // Llamar al controlador de PDF
    const pdfController = require('./controllers/pdf.controller');
    await pdfController.generarFacturaPDF(req, res);
  } catch (error) {
    console.error('Error en test-factura:', error);
    res.status(500).json({
      success: false,
      message: 'Error al generar PDF de prueba',
      error: error.message
    });
  }
});

// Ruta de prueba temporal para cuenta corriente sin autenticación
app.get("/test-cuenta-corriente/:codigoCliente", async (req, res) => {
  try {
    const { codigoCliente } = req.params;
    
    // Simular una conexión de empresa para pruebas
    const DBManager = require('./utils/DBManager');
    const connection = await DBManager.getConnection('8'); // ID de otarolaTest
    req.db = connection;
    req.models = connection.models;
    
    // Llamar al controlador de PDF
    const pdfController = require('./controllers/pdf.controller');
    await pdfController.generarCuentaCorrientePDF(req, res);
  } catch (error) {
    console.error('Error en test-cuenta-corriente:', error);
    res.status(500).json({
      success: false,
      message: 'Error al generar PDF de cuenta corriente de prueba',
      error: error.message
    });
  }
});

// Manejo de rutas no encontradas
app.use((req, res) => {
  res.status(404).json({
    message: "Sección en construcción",
    description: "El recurso solicitado no existe o está en desarrollo.",
  });
});

// Middleware de errores
app.use((err, req, res, next) => {
  logError(err);
  res.status(500).json({
    success: false,
    error: 'Error interno del servidor'
  });
});

// Iniciar el bot de Telegram después de iniciar el servidor
// telegramController.initBot(); // Bot de Telegram deshabilitado

module.exports = app;
