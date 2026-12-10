const jwt = require('jsonwebtoken');
const { QueryTypes } = require('sequelize');
const Empresa = require('../models/Empresa');
const AccesoCliente = require('../models/accesoCliente.model');
const DBManager = require('../utils/DBManager');
const initializeModels = require('../utils/modelInitializer');
const { attachPortalModels } = require('../utils/portalSchema');
const { attachArticuloImagenes } = require('../utils/articuloImagenesSchema');
const { ensureUnidadesPorBultoSchema } = require('../utils/unidadesPorBulto');
const { puedeAccederErp } = require('../utils/permisos');
const backupMaintenance = require('../utils/backupMaintenance');

function modelosDe(sequelize) {
  if (!sequelize) return null;
  if (sequelize.__janusModels) return sequelize.__janusModels;
  sequelize.__janusModels = initializeModels(sequelize);
  return sequelize.__janusModels;
}

function campo(row, ...keys) {
  if (!row) return undefined;
  for (const key of keys) {
    if (row[key] != null) return row[key];
  }
  return undefined;
}

async function abrirEmpresa(decoded, res) {
  const empresaData = await Empresa.findByPk(decoded.empresaId);
  if (!empresaData || empresaData.estado !== 'activo') {
    res.status(401).json({ success: false, error: 'Empresa no disponible' });
    return null;
  }

  if (decoded.slug && empresaData.portal_slug && decoded.slug !== empresaData.portal_slug) {
    res.status(401).json({ success: false, error: 'El acceso no corresponde a esta empresa' });
    return null;
  }

  if (backupMaintenance.isRestoring(empresaData.id)) {
    res.status(503).json({
      success: false,
      error: 'La empresa está en mantenimiento. Probá de nuevo en unos minutos.'
    });
    return null;
  }

  const empresaDB = await DBManager.getConnectionWithConfig(empresaData);
  const models = modelosDe(empresaDB);
  await attachPortalModels(empresaDB, models);
  await ensureUnidadesPorBultoSchema(empresaDB);
  await attachArticuloImagenes(empresaDB, models);
  return { empresaData, empresaDB, models };
}

async function authCliente(decoded, req, res, next) {
  if (!decoded.empresaId || !decoded.clienteCodigo) {
    return res.status(403).json({ success: false, error: 'Token de cliente inválido' });
  }

  const ctx = await abrirEmpresa(decoded, res);
  if (!ctx) return undefined;

  const acceso = await AccesoCliente.findOne({
    where: {
      empresa_id: ctx.empresaData.id,
      cliente: decoded.clienteCodigo,
      isActivo: true
    }
  });
  if (!acceso) {
    return res.status(401).json({ success: false, error: 'Acceso deshabilitado' });
  }

  req.db = ctx.empresaDB;
  req.dbConnection = ctx.empresaDB;
  req.models = ctx.models;
  req.empresaData = ctx.empresaData;
  req.portalCliente = {
    codigo: decoded.clienteCodigo,
    slug: ctx.empresaData.portal_slug
  };
  req.portalVendedor = null;
  req.portalAdmin = false;
  return next();
}

async function authVendedor(decoded, req, res, next, { requireAdmin } = {}) {
  if (!decoded.empresaId || !decoded.vendedorCodigo) {
    return res.status(403).json({ success: false, error: 'Token de vendedor inválido' });
  }

  const ctx = await abrirEmpresa(decoded, res);
  if (!ctx) return undefined;

  const [row] = await ctx.empresaDB.query(
    'SELECT * FROM t_vendedores WHERE codigo = ? LIMIT 1',
    {
      replacements: [decoded.vendedorCodigo],
      type: QueryTypes.SELECT
    }
  );
  const codigo = campo(row, 'Codigo', 'codigo');
  const activo = Number(campo(row, 'Activo', 'activo'));
  const permisos = campo(row, 'Permisos', 'permisos');
  if (!codigo || activo !== 1) {
    return res.status(401).json({ success: false, error: 'Vendedor inactivo o inexistente' });
  }
  const esAdmin = puedeAccederErp(permisos, codigo);
  if (requireAdmin && !esAdmin) {
    return res.status(403).json({ success: false, error: 'Se requiere un administrador' });
  }

  req.db = ctx.empresaDB;
  req.dbConnection = ctx.empresaDB;
  req.models = ctx.models;
  req.empresaData = ctx.empresaData;
  req.portalVendedor = {
    codigo,
    nombre: campo(row, 'Descripcion', 'descripcion') || codigo
  };
  req.portalAdmin = !!requireAdmin;
  req.portalCliente = {
    codigo: decoded.clienteCodigo || null,
    slug: ctx.empresaData.portal_slug
  };
  return next();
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
    if (decoded.tipo === 'admin_portal') {
      return authVendedor(decoded, req, res, next, { requireAdmin: true });
    }
    if (decoded.tipo === 'vendedor_portal') {
      return authVendedor(decoded, req, res, next, { requireAdmin: false });
    }
    if (decoded.tipo !== 'cliente') {
      return res.status(403).json({ success: false, error: 'Token de portal inválido' });
    }
    return authCliente(decoded, req, res, next);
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

function requireClientePortal(req, res, next) {
  if (!req.portalCliente?.codigo) {
    return res.status(400).json({ success: false, error: 'Elegí un cliente para continuar' });
  }
  return next();
}

function requireVendedorPortal(req, res, next) {
  if (!req.portalVendedor?.codigo) {
    return res.status(403).json({ success: false, error: 'Solo el vendedor puede hacer esto' });
  }
  return next();
}

function requirePortalAdmin(req, res, next) {
  if (!req.portalAdmin || !req.portalVendedor?.codigo) {
    return res.status(403).json({ success: false, error: 'Solo un administrador puede hacer esto' });
  }
  return next();
}

module.exports = portalClienteAuth;
module.exports.requireClientePortal = requireClientePortal;
module.exports.requireVendedorPortal = requireVendedorPortal;
module.exports.requirePortalAdmin = requirePortalAdmin;
