const jwt = require('jsonwebtoken');
const Empresa = require('../models/Empresa');
const AccesoCliente = require('../models/accesoCliente.model');
const DBManager = require('../utils/DBManager');
const initializeModels = require('../utils/modelInitializer');
const { attachPortalModels } = require('../utils/portalSchema');
const backupMaintenance = require('../utils/backupMaintenance');

function modelosDe(sequelize) {
  if (!sequelize) return null;
  if (sequelize.__janusModels) return sequelize.__janusModels;
  sequelize.__janusModels = initializeModels(sequelize);
  return sequelize.__janusModels;
}

async function portalClienteAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      return res.status(401).json({ success: false, error: 'No se proporcionó token de autenticación' });
    }

    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      return res.status(401).json({ success: false, error: 'Formato de token inválido' });
    }

    const decoded = jwt.verify(parts[1], process.env.JWT_SECRET);
    if (decoded.tipo !== 'cliente' || !decoded.empresaId || !decoded.clienteCodigo) {
      return res.status(403).json({ success: false, error: 'Token de cliente inválido' });
    }

    const empresaData = await Empresa.findByPk(decoded.empresaId);
    if (!empresaData || empresaData.estado !== 'activo') {
      return res.status(401).json({ success: false, error: 'Empresa no disponible' });
    }

    if (decoded.slug && empresaData.portal_slug && decoded.slug !== empresaData.portal_slug) {
      return res.status(401).json({ success: false, error: 'El acceso no corresponde a esta empresa' });
    }

    const acceso = await AccesoCliente.findOne({
      where: {
        empresa_id: empresaData.id,
        cliente: decoded.clienteCodigo,
        isActivo: true
      }
    });
    if (!acceso) {
      return res.status(401).json({ success: false, error: 'Acceso deshabilitado' });
    }

    if (backupMaintenance.isRestoring(empresaData.id)) {
      return res.status(503).json({
        success: false,
        error: 'La empresa está en mantenimiento. Probá de nuevo en unos minutos.'
      });
    }

    const empresaDB = await DBManager.getConnectionWithConfig(empresaData);
    const models = modelosDe(empresaDB);
    await attachPortalModels(empresaDB, models);

    req.db = empresaDB;
    req.dbConnection = empresaDB;
    req.models = models;
    req.empresaData = empresaData;
    req.portalCliente = {
      codigo: decoded.clienteCodigo,
      slug: empresaData.portal_slug
    };

    return next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ success: false, error: 'Token inválido' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, error: 'Token expirado' });
    }
    console.error('Error en portalClienteAuth:', error);
    return res.status(500).json({ success: false, error: 'Error interno del servidor' });
  }
}

module.exports = portalClienteAuth;
