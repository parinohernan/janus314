const express = require('express');
const multer = require('multer');
const router = express.Router();
const { loginRateLimit } = require('../middleware/loginRateLimit');
const portalClienteAuth = require('../middleware/portalClienteAuth');
const { requireClientePortal, requirePortalAdmin } = require('../middleware/portalClienteAuth');
const portalController = require('../controllers/portal.controller');

const uploadImagenPortal = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: function (req, file, cb) {
    if (!/^image\/(jpeg|png|webp)$/i.test(file.mimetype)) {
      return cb(new Error('Solo se permiten JPG, PNG o WebP'));
    }
    cb(null, true);
  }
}).single('imagen');

function handleImagenPortal(req, res, next) {
  uploadImagenPortal(req, res, (err) => {
    if (err) {
      return res.status(400).json({ success: false, error: err.message || 'No se pudo leer la imagen' });
    }
    next();
  });
}

router.get('/empresa/:slug', portalController.infoEmpresa);
router.post('/auth/login', loginRateLimit, portalController.login);
router.post('/auth/login-vendedor', loginRateLimit, portalController.loginVendedor);
router.post('/auth/login-admin', loginRateLimit, portalController.loginAdmin);
router.post('/auth/login-empresa', loginRateLimit, portalController.loginEmpresa);

router.get('/me', portalClienteAuth, portalController.me);
router.get('/clientes', portalClienteAuth, portalController.listarClientes);
router.post('/sesion/cliente', portalClienteAuth, portalController.elegirCliente);
router.get('/catalogo', portalClienteAuth, requireClientePortal, portalController.catalogo);
router.patch(
  '/articulos/:codigo/bulto',
  portalClienteAuth,
  requirePortalAdmin,
  portalController.patchBulto
);
router.post(
  '/articulos/:codigo/imagenes',
  portalClienteAuth,
  requirePortalAdmin,
  handleImagenPortal,
  portalController.subirImagen
);
router.delete(
  '/articulos/:codigo/imagenes/:imagenId',
  portalClienteAuth,
  requirePortalAdmin,
  portalController.eliminarImagen
);
router.get('/pedido', portalClienteAuth, requireClientePortal, portalController.getPedido);
router.put('/pedido', portalClienteAuth, requireClientePortal, portalController.putPedido);
router.post('/pedido/enviar', portalClienteAuth, requireClientePortal, portalController.enviarPedido);

module.exports = router;
