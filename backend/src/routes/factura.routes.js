const express = require("express");
const router = express.Router();
const facturaController = require("../controllers/factura.controller");
const pdfController = require("../controllers/pdf.controller");
const getEmpresaConnection = require("../middleware/dbConnection");

// Listar facturas con paginación y filtros
router.get("/", facturaController.listarFacturas);
router.get("/pantalla", facturaController.abrirPantalla);

// Obtener detalle de una factura
router.get("/:tipo/:sucursal/:numero", facturaController.obtenerFactura);

// Crear nueva factura
router.post("/", facturaController.crearFactura);

// Anular factura (No se elimina físicamente)
router.put("/anular/:tipo/:sucursal/:numero", facturaController.anularFactura);

// Actualizar vendedor de una factura
router.put("/vendedor/:tipo/:sucursal/:numero", facturaController.actualizarVendedorFactura);

// Nueva ruta para generar PDF
router.get("/pdf/:tipo/:sucursal/:numero", getEmpresaConnection, pdfController.generarFacturaPDF);

// Ruta de prueba para verificar logos (sin autenticación temporalmente)
router.get("/prueba-logo", pdfController.probarLogo);

// Ruta de prueba temporal para factura sin autenticación
router.get("/test-factura/:tipo/:sucursal/:numero", getEmpresaConnection, pdfController.generarFacturaPDF);

// Obtener últimas facturas de un cliente
router.get(
  "/cliente/:codigoCliente",
  facturaController.obtenerUltimasFacturasCliente
);

module.exports = router;
