const express = require("express");
const router = express.Router();
const articuloController = require("../controllers/articulo.controller");
const articuloImagenController = require("../controllers/articuloImagen.controller");
const getEmpresaConnection = require("../middleware/dbConnection");
const multer = require('multer');
const path = require('path');

// Aplicar el middleware de conexión a todas las rutas
router.use(getEmpresaConnection);

// Configurar multer
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, '/tmp/');
  },
  filename: function (req, file, cb) {
    cb(null, file.fieldname + '-' + Date.now() + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  fileFilter: function (req, file, cb) {
    if (!file.originalname.match(/\.(xls|xlsx)$/)) {
      return cb(new Error('Solo se permiten archivos Excel'));
    }
    cb(null, true);
  },
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB
  }
});

const uploadCsv = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }
}).single('archivo');

const uploadImagenArticulo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: function (req, file, cb) {
    if (!/^image\/(jpeg|png|webp)$/i.test(file.mimetype)) {
      return cb(new Error('Solo se permiten JPG, PNG o WebP'));
    }
    cb(null, true);
  }
}).single('imagen');

// Rutas específicas primero
router.post("/procesar-lista-precios", upload.single('archivo'), articuloController.procesarListaPrecios);
router.post("/importar-catalogo", (req, res, next) => {
  uploadCsv(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message || 'No se pudo leer el archivo' });
    next();
  });
}, articuloController.importarCatalogo);
router.get("/stock-bajo", articuloController.getStockBajo);
router.post("/asociar-codigo", articuloController.asociarCodigoBarras);
router.post("/actualizar-precios", articuloController.actualizarPrecios);
router.post("/actualizar-precios-lista", articuloController.actualizarPreciosLista);
router.post("/actualizar-precios-manual", articuloController.actualizarPreciosManual);
router.post("/actualizar-precios-stock", articuloController.actualizarPreciosStock);
router.post("/listado-precios-pdf", articuloController.generarListadoPreciosPDF);
router.post("/resumen-existencia-pdf", articuloController.generarResumenExistenciaPDF);
router.get("/listado-precios", articuloController.getAllArticulosForPricing);
router.get("/listado-precios-proveedor", (req, res, next) => {
  // El listado por proveedor usa el mismo controlador, forzando el criterio de orden.
  req.query.ordenarPor = "proveedor";
  return articuloController.getAllArticulosForPricing(req, res, next);
});
router.get("/costo-historico", articuloController.getCostoHistorico);
router.get("/by-proveedor-articulo", articuloController.getArticuloByProveedorYCodigoProveedor);
router.get("/lookup", articuloController.lookupArticulo);
router.get("/pos/catalogo", articuloController.catalogoPos);
router.post("/pos/ensure-varios", articuloController.ensurePosVarios);
router.post("/subproductos/por-padres", articuloController.subproductosPorPadres);

// Rutas con parámetros después
router.get("/:id/imagenes", articuloImagenController.listar);
router.post("/:id/imagenes", (req, res, next) => {
  uploadImagenArticulo(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, error: err.message || 'No se pudo leer la imagen' });
    }
    next();
  });
}, articuloImagenController.subir);
router.put("/:id/imagenes/:imagenId", articuloImagenController.marcarPrincipal);
router.delete("/:id/imagenes/:imagenId", articuloImagenController.eliminar);
router.get("/:id/subproductos", articuloController.getSubproductos);
router.put("/:id/subproductos", articuloController.putSubproductos);
router.get("/:id/costo-historico", articuloController.getCostoHistoricoArticulo);
router.get("/:id", articuloController.getArticuloById);
router.put("/:id", articuloController.updateArticulo);
router.delete("/:id", articuloController.deleteArticulo);
// Buscar artículo por proveedor + código artículo proveedor (para ingreso por remito)

// Rutas genéricas al final
router.get("/", articuloController.getAllArticulos);
router.post("/", articuloController.createArticulo);

module.exports = router;
