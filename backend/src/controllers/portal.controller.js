const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
const { Op, QueryTypes } = require('sequelize');
const Empresa = require('../models/Empresa');
const AccesoCliente = require('../models/accesoCliente.model');
const DBManager = require('../utils/DBManager');
const initializeModels = require('../utils/modelInitializer');
const { attachPortalModels } = require('../utils/portalSchema');
const { verifyPin } = require('../utils/portalPin');
const { contextoPreciosPortal, preciosDeArticulo, nivelStock } = require('../utils/portalPrecios');
const portalPedidoService = require('../services/portalPedido.service');
const { urlsPrincipalesPorCodigos, galeriaPorCodigos } = require('../utils/articuloImagenesSchema');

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

function campo(row, ...keys) {
  if (!row) return undefined;
  for (const key of keys) {
    if (row[key] != null) return row[key];
  }
  return undefined;
}

function ctxPedido(req) {
  if (req.portalVendedor?.codigo) {
    return { origen: 'vendedor', vendedorCodigo: req.portalVendedor.codigo };
  }
  return { origen: 'cliente', vendedorCodigo: null };
}

function payloadEmpresa(empresa, datos) {
  return {
    slug: empresa.portal_slug,
    nombre: datos?.RazonSocial || empresa.nombre,
    logoUrl: datos?.LogoURL || null
  };
}

function payloadCliente(cliente) {
  if (!cliente) return null;
  return {
    codigo: cliente.Codigo,
    nombre: cliente.Descripcion || cliente.NombreFantasia || cliente.Codigo,
    fantasia: cliente.NombreFantasia || null
  };
}

function tokenCliente(empresa, clienteCodigo) {
  return jwt.sign(
    {
      tipo: 'cliente',
      empresaId: empresa.id,
      clienteCodigo,
      slug: empresa.portal_slug
    },
    requireJwtSecret(),
    { expiresIn: '7d' }
  );
}

function tokenVendedor(empresa, vendedorCodigo, clienteCodigo) {
  const payload = {
    tipo: 'vendedor_portal',
    empresaId: empresa.id,
    vendedorCodigo,
    slug: empresa.portal_slug
  };
  if (clienteCodigo) payload.clienteCodigo = clienteCodigo;
  return jwt.sign(payload, requireJwtSecret(), { expiresIn: '12h' });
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

    return res.json({
      success: true,
      token: tokenCliente(empresa, cliente.Codigo),
      rol: 'cliente',
      cliente: payloadCliente(cliente),
      empresa: payloadEmpresa(empresa, datos)
    });
  } catch (error) {
    console.error('Error login portal:', error);
    const status = error.status || 500;
    return res.status(status).json({ success: false, error: error.message || 'Error al iniciar sesión' });
  }
};

exports.loginVendedor = async (req, res) => {
  try {
    const slug = String(req.body.slug || '').trim().toLowerCase();
    const vendedorCodigo = String(req.body.vendedorCodigo || req.body.codigo || '').trim();
    const password = String(req.body.password || req.body.clave || '').trim();

    if (!slug || !vendedorCodigo || !password) {
      return res.status(400).json({ success: false, error: 'Completá código y contraseña' });
    }

    const empresa = await Empresa.findOne({ where: { portal_slug: slug, estado: 'activo' } });
    if (!empresa) {
      return res.status(401).json({ success: false, error: 'Credenciales inválidas' });
    }

    const sequelize = await DBManager.getConnectionWithConfig(empresa);
    const [row] = await sequelize.query(
      'SELECT * FROM t_vendedores WHERE codigo = ? LIMIT 1',
      {
        replacements: [vendedorCodigo],
        type: QueryTypes.SELECT
      }
    );
    const codigo = campo(row, 'Codigo', 'codigo');
    const activo = Number(campo(row, 'Activo', 'activo'));
    const clave = String(campo(row, 'Clave', 'clave') || '').trim();

    if (!codigo || activo !== 1 || clave !== password) {
      return res.status(401).json({ success: false, error: 'Credenciales inválidas' });
    }

    const models = modelosDe(sequelize);
    const datos = await models.DatosEmpresa.findOne();
    const vendedor = {
      codigo,
      nombre: campo(row, 'Descripcion', 'descripcion') || codigo
    };

    return res.json({
      success: true,
      token: tokenVendedor(empresa, codigo, null),
      rol: 'vendedor',
      vendedor,
      cliente: null,
      empresa: payloadEmpresa(empresa, datos)
    });
  } catch (error) {
    console.error('Error login vendedor portal:', error);
    const status = error.status || 500;
    return res.status(status).json({ success: false, error: error.message || 'Error al iniciar sesión' });
  }
};

exports.me = async (req, res) => {
  try {
    const cliente = req.portalCliente?.codigo
      ? await req.models.Cliente.findByPk(req.portalCliente.codigo)
      : null;
    const datos = await req.models.DatosEmpresa.findOne();
    return res.json({
      success: true,
      data: {
        rol: req.portalVendedor ? 'vendedor' : 'cliente',
        vendedor: req.portalVendedor || null,
        cliente: payloadCliente(cliente),
        empresa: payloadEmpresa(req.empresaData, datos)
      }
    });
  } catch (error) {
    console.error('Error me portal:', error);
    return res.status(500).json({ success: false, error: 'Error al cargar el perfil' });
  }
};

exports.listarClientes = async (req, res) => {
  try {
    if (!req.portalVendedor) {
      return res.status(403).json({ success: false, error: 'Solo el vendedor puede listar clientes' });
    }

    const search = String(req.query.search || req.query.q || '').trim();
    const limit = Math.min(60, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const where = { Activo: 1 };
    if (search) {
      where[Op.or] = [
        { Codigo: { [Op.like]: `%${search}%` } },
        { Descripcion: { [Op.like]: `%${search}%` } },
        { NombreFantasia: { [Op.like]: `%${search}%` } },
        { Cuit: { [Op.like]: `%${search}%` } }
      ];
    }

    const rows = await req.models.Cliente.findAll({
      where,
      attributes: ['Codigo', 'Descripcion', 'NombreFantasia', 'Cuit', 'CodigoVendedor'],
      order: [['Descripcion', 'ASC']],
      limit
    });

    return res.json({
      success: true,
      data: rows.map((c) => ({
        codigo: c.Codigo,
        nombre: c.Descripcion || c.NombreFantasia || c.Codigo,
        fantasia: c.NombreFantasia || null,
        cuit: c.Cuit || null,
        codigoVendedor: c.CodigoVendedor || null
      }))
    });
  } catch (error) {
    console.error('Error listarClientes portal:', error);
    return res.status(500).json({ success: false, error: 'Error al buscar clientes' });
  }
};

exports.elegirCliente = async (req, res) => {
  try {
    if (!req.portalVendedor) {
      return res.status(403).json({ success: false, error: 'Solo el vendedor puede elegir cliente' });
    }

    const codigo = String(req.body.clienteCodigo || req.body.codigo || '').trim();
    if (!codigo) {
      return res.status(400).json({ success: false, error: 'Indicá el cliente' });
    }

    const cliente = await req.models.Cliente.findByPk(codigo);
    if (!cliente || Number(cliente.Activo) === 0) {
      return res.status(404).json({ success: false, error: 'Cliente inactivo o inexistente' });
    }

    const datos = await req.models.DatosEmpresa.findOne();
    return res.json({
      success: true,
      token: tokenVendedor(req.empresaData, req.portalVendedor.codigo, cliente.Codigo),
      rol: 'vendedor',
      vendedor: req.portalVendedor,
      cliente: payloadCliente(cliente),
      empresa: payloadEmpresa(req.empresaData, datos)
    });
  } catch (error) {
    console.error('Error elegirCliente portal:', error);
    return res.status(500).json({ success: false, error: 'Error al elegir el cliente' });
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

    const galerias = await galeriaPorCodigos(
      req.models,
      rows.map((a) => a.Codigo)
    );

    return res.json({
      success: true,
      data: {
        items: rows.map((a) => {
          const precios = preciosDeArticulo(a, ctx.lista, ctx.mostrarConIva);
          const fotos = galerias.get(a.Codigo) || [];
          return {
            codigo: a.Codigo,
            descripcion: a.Descripcion,
            unidad: a.UnidadVenta,
            imagen: fotos[0] || null,
            imagenes: fotos,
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
    const pedido = await portalPedidoService.getBorrador(
      req.models,
      req.portalCliente.codigo,
      ctxPedido(req)
    );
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
      items,
      ctxPedido(req)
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
      sucursal,
      ctxPedido(req)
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
