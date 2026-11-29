const express = require('express');
const router = express.Router();
const portalAdminController = require('../controllers/portalAdmin.controller');

router.get('/config', portalAdminController.getConfig);
router.put('/slug', portalAdminController.putSlug);
router.get('/accesos/:clienteCodigo', portalAdminController.getAcceso);
router.post('/accesos/:clienteCodigo/habilitar', portalAdminController.habilitarAcceso);
router.post('/accesos/:clienteCodigo/pin', portalAdminController.mostrarPin);
router.post('/accesos/:clienteCodigo/desactivar', portalAdminController.desactivarAcceso);
router.get('/pedidos', portalAdminController.listarPedidos);
router.get('/pedidos/:id', portalAdminController.getPedido);

module.exports = router;
