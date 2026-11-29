const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { Op } = require('sequelize');
const Empresa = require('../models/Empresa');
const AccesoCliente = require('../models/accesoCliente.model');
const DBManager = require('../utils/DBManager');
const initializeModels = require('../utils/modelInitializer');
const { attachPortalModels } = require('../utils/portalSchema');
const { verifyPin } = require('../utils/portalPin');
const { contextoPreciosPortal, preciosDeArticulo, nivelStock } = require('../utils/portalPrecios');
const portalPedidoService = require('../services/portalPedido.service');

const DUMMY_HASH = bcrypt.hashSync('__janus314-portal-dummy__', 12);

function modelosDe(sequelize) {
  if (!sequelize.__janusModels) {
    sequelize.__janusModels = initializeModels(sequelize);
  }
  return sequelize.__janusModels;
}

function requireJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    const err = new Error('JWT_SECRET no configurado');
    err.status = 500;
    throw err;
  }
  return secret;
}

exports.infoEmpresa = async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const empresa = await Empresa.findOne({ where: { portal_slug: slug, estado: 'activo' } });
    if (!empresa) {
      return res.status(404).json({ success: false, error: 'Empresa no encontrada' });
    }

    const sequelize = await DBManager.getConnectionWithConfig(empresa);
    const models = modelosDe(sequelize);
    const datos = await models.DatosEmpresa.findOne();

    return res.json({
      success: true,
      data: {
        slug: empresa.portal_slug,
        nombre: datos?.RazonSocial || empresa.nombre,
        logoUrl: datos?.LogoURL || null
      }
    });
  } catch (error) {
    console.error('Error infoEmpresa portal:', error);
    return res.status(500).json({ success: false, error: 'Error al cargar la empresa' });
  }
};

exports.login = async (req, res) => {
  try {
    const slug = String(req.body.slug || '').trim().toLowerCase();
    const clienteCodigo = String(req.body.clienteCodigo || req.body.cliente || '').trim();
    const password = String(req.body.password || '').trim();

    if (!slug || !clienteCodigo || !password) {
      return res.status(400).json({ success: false, error: 'Completá código y contraseña' });
    }

    const empresa = await Empresa.findOne({ where: { portal_slug: slug, estado: 'activo' } });
    const acceso = empresa
      ? await AccesoCliente.findOne({
          where: { empresa_id: empresa.id, cliente: clienteCodigo }
        })
      : null;

    const hash = acceso?.passwordcifrada || DUMMY_HASH;
    const pinOk = await verifyPin(password, hash);

    if (!empresa || !acceso || !acceso.isActivo || !pinOk) {
      return res.status(401).json({ success: false, error: 'Credenciales inválidas' });
    }

    const sequelize = await DBManager.getConnectionWithConfig(empresa);
    const models = modelosDe(sequelize);
    const cliente = await models.Cliente.findByPk(clienteCodigo);
    if (!cliente || Number(cliente.Activo) === 0) {
      return res.status(401).json({ success: false, error: 'Credenciales inválidas' });
    }

    await acceso.update({ ultimoIngreso: new Date() });

    const datos = await models.DatosEmpresa.findOne();
    const token = jwt.sign(
      {
        tipo: 'cliente',
        empresaId: empresa.id,
        clienteCodigo: cliente.Codigo,
        slug: empresa.portal_slug
      },
      requireJwtSecret(),
      { expiresIn: '7d' }
    );

    return res.json({
      success: true,
      token,
      cliente: {
        codigo: cliente.Codigo,
        nombre: cliente.Descripcion || cliente.NombreFantasia || cliente.Codigo
      },
      empresa: {
        slug: empresa.portal_slug,
        nombre: datos?.RazonSocial || empresa.nombre,
        logoUrl: datos?.LogoURL || null
      }
    });
  } catch (error) {
    console.error('Error login portal:', error);
    const status = error.status || 500;
    return res.status(status).json({ success: false, error: error.message || 'Error al iniciar sesión' });
  }
};

exports.me = async (req, res) => {
  try {
    const cliente = await req.models.Cliente.findByPk(req.portalCliente.codigo);
    const datos = await req.models.DatosEmpresa.findOne();
    return res.json({
      success: true,
      data: {
        cliente: {
          codigo: cliente?.Codigo,
          nombre: cliente?.Descripcion || cliente?.NombreFantasia || cliente?.Codigo
        },
        empresa: {
          slug: req.empresaData.portal_slug,
          nombre: datos?.RazonSocial || req.empresaData.nombre,
          logoUrl: datos?.LogoURL || null
        }
      }
    });
  } catch (error) {
    console.error('Error me portal:', error);
    return res.status(500).json({ success: false, error: 'Error al cargar el perfil' });
  }
};

exports.catalogo = async (req, res) => {
  try {
    const cliente = await req.models.Cliente.findByPk(req.portalCliente.codigo);
    const ctx = await contextoPreciosPortal(req.models, cliente);
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(60, Math.max(1, parseInt(req.query.limit, 10) || 24));
    const offset = (page - 1) * limit;

    const where = { Activo: 1, SeVende: 1 };
    if (search) {
      where[Op.or] = [
        { Codigo: { [Op.like]: `%${search}%` } },
        { Descripcion: { [Op.like]: `%${search}%` } }
      ];
    }

    const { count, rows } = await req.models.Articulo.findAndCountAll({
      where,
      attributes: [
        'Codigo',
        'Descripcion',
        'PrecioCosto',
        'Lista1',
        'Lista2',
        'Lista3',
        'Lista4',
        'Lista5',
        'UnidadVenta',
        'PorcentajeIVA1',
        'Existencia',
        'ExistenciaMinima',
        'ExistenciaMaxima'
      ],
      order: [['Descripcion', 'ASC']],
      limit,
      offset
    });

    return res.json({
      success: true,
      data: {
        items: rows.map((a) => {
          const precios = preciosDeArticulo(a, ctx.lista, ctx.mostrarConIva);
          return {
            codigo: a.Codigo,
            descripcion: a.Descripcion,
            unidad: a.UnidadVenta,
            imagen: null,
            stock: nivelStock(a),
            ...precios
          };
        }),
        ivaIncluido: ctx.mostrarConIva,
        page,
        limit,
        totalItems: count,
        totalPages: Math.ceil(count / limit)
      }
    });
  } catch (error) {
    console.error('Error catalogo portal:', error);
    return res.status(500).json({ success: false, error: 'Error al cargar el catálogo' });
  }
};

exports.getPedido = async (req, res) => {
  try {
    const pedido = await portalPedidoService.getBorrador(req.models, req.portalCliente.codigo);
    return res.json({ success: true, data: pedido });
  } catch (error) {
    console.error('Error getPedido portal:', error);
    return res.status(error.status || 500).json({ success: false, error: error.message || 'Error al cargar el pedido' });
  }
};

exports.putPedido = async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const pedido = await portalPedidoService.upsertBorrador(
      req.models,
      req.portalCliente.codigo,
      items
    );
    return res.json({ success: true, data: pedido });
  } catch (error) {
    console.error('Error putPedido portal:', error);
    return res.status(error.status || 500).json({ success: false, error: error.message || 'Error al guardar el pedido' });
  }
};

exports.enviarPedido = async (req, res) => {
  try {
    const datos = await req.models.DatosEmpresa.findOne();
    const sucursal = datos?.Sucursal || '0001';
    const pedido = await portalPedidoService.enviarBorrador(
      req.models,
      req.db,
      req.portalCliente.codigo,
      sucursal
    );
    return res.json({ success: true, data: pedido });
  } catch (error) {
    console.error('Error enviarPedido portal:', error);
    return res.status(error.status || 500).json({
      success: false,
      error: error.message || 'Error al enviar el pedido'
    });
  }
};
