const express = require('express');
const router = express.Router();
const { loginRateLimit } = require('../middleware/loginRateLimit');
const portalClienteAuth = require('../middleware/portalClienteAuth');
const portalController = require('../controllers/portal.controller');

router.get('/empresa/:slug', portalController.infoEmpresa);
router.post('/auth/login', loginRateLimit, portalController.login);

router.get('/me', portalClienteAuth, portalController.me);
router.get('/catalogo', portalClienteAuth, portalController.catalogo);
router.get('/pedido', portalClienteAuth, portalController.getPedido);
router.put('/pedido', portalClienteAuth, portalController.putPedido);
router.post('/pedido/enviar', portalClienteAuth, portalController.enviarPedido);

module.exports = router;
