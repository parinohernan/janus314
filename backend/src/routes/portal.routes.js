const express = require('express');
const router = express.Router();
const { loginRateLimit } = require('../middleware/loginRateLimit');
const portalClienteAuth = require('../middleware/portalClienteAuth');
const { requireClientePortal } = require('../middleware/portalClienteAuth');
const portalController = require('../controllers/portal.controller');

router.get('/empresa/:slug', portalController.infoEmpresa);
router.post('/auth/login', loginRateLimit, portalController.login);
router.post('/auth/login-vendedor', loginRateLimit, portalController.loginVendedor);

router.get('/me', portalClienteAuth, portalController.me);
router.get('/clientes', portalClienteAuth, portalController.listarClientes);
router.post('/sesion/cliente', portalClienteAuth, portalController.elegirCliente);
router.get('/catalogo', portalClienteAuth, requireClientePortal, portalController.catalogo);
router.get('/pedido', portalClienteAuth, requireClientePortal, portalController.getPedido);
router.put('/pedido', portalClienteAuth, requireClientePortal, portalController.putPedido);
router.post('/pedido/enviar', portalClienteAuth, requireClientePortal, portalController.enviarPedido);

module.exports = router;
