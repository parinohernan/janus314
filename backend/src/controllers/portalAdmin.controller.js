const { v4: uuidv4 } = require('uuid');
const { Op } = require('sequelize');
const Empresa = require('../models/Empresa');
const AccesoCliente = require('../models/accesoCliente.model');
const { generatePin, hashPin, validateSlug } = require('../utils/portalPin');
const { attachPortalModels } = require('../utils/portalSchema');
const portalPedidoService = require('../services/portalPedido.service');

async function withPortal(req) {
  await attachPortalModels(req.db, req.models);
}

exports.getConfig = async (req, res) => {
  try {
    const slug = req.empresaData.portal_slug || '';
    return res.json({
      success: true,
      data: {
        slug,
        urlPath: slug ? `/${slug}` : null
      }
    });
  } catch (error) {
    console.error('Error getConfig portal-admin:', error);
    return res.status(500).json({ success: false, error: 'Error al leer la configuración' });
  }
};

exports.putSlug = async (req, res) => {
  try {
    const raw = req.body?.slug;
    if (raw === '' || raw == null) {
      await Empresa.update({ portal_slug: null }, { where: { id: req.empresaData.id } });
      req.empresaData.portal_slug = null;
      return res.json({ success: true, data: { slug: null, urlPath: null } });
    }

    const valid = validateSlug(raw);
    if (!valid.ok) {
      return res.status(400).json({ success: false, error: valid.error });
    }

    const taken = await Empresa.findOne({
      where: {
        portal_slug: valid.slug,
        id: { [Op.ne]: req.empresaData.id }
      }
    });
    if (taken) {
      return res.status(409).json({ success: false, error: 'Ese slug ya está en uso' });
    }

    await Empresa.update({ portal_slug: valid.slug }, { where: { id: req.empresaData.id } });
    req.empresaData.portal_slug = valid.slug;
    return res.json({ success: true, data: { slug: valid.slug, urlPath: `/${valid.slug}` } });
  } catch (error) {
    console.error('Error putSlug portal-admin:', error);
    return res.status(500).json({ success: false, error: 'Error al guardar el slug' });
  }
};

exports.getAcceso = async (req, res) => {
  try {
    const codigo = String(req.params.clienteCodigo || '').trim();
    const acceso = await AccesoCliente.findOne({
      where: { empresa_id: req.empresaData.id, cliente: codigo }
    });
    return res.json({
      success: true,
      data: acceso
        ? {
            cliente: acceso.cliente,
            isActivo: !!acceso.isActivo,
            ultimoIngreso: acceso.ultimoIngreso
          }
        : null
    });
  } catch (error) {
    console.error('Error getAcceso portal-admin:', error);
    return res.status(500).json({ success: false, error: 'Error al consultar el acceso' });
  }
};

async function emitirPin(empresaId, clienteCodigo) {
  const pin = generatePin(empresaId, clienteCodigo);
  const passwordcifrada = await hashPin(pin);
  const existente = await AccesoCliente.findOne({
    where: { empresa_id: empresaId, cliente: clienteCodigo }
  });
  if (existente) {
    await existente.update({ passwordcifrada, isActivo: true });
  } else {
    await AccesoCliente.create({
      id: uuidv4(),
      empresa_id: empresaId,
      cliente: clienteCodigo,
      passwordcifrada,
      isActivo: true
    });
  }
  return pin;
}

exports.habilitarAcceso = async (req, res) => {
  try {
    const codigo = String(req.params.clienteCodigo || '').trim();
    const cliente = await req.models.Cliente.findByPk(codigo);
    if (!cliente) {
      return res.status(404).json({ success: false, error: 'Cliente no encontrado' });
    }
    const pin = await emitirPin(req.empresaData.id, codigo);
    return res.json({
      success: true,
      data: { cliente: codigo, isActivo: true, pin }
    });
  } catch (error) {
    console.error('Error habilitarAcceso:', error);
    return res.status(500).json({ success: false, error: 'Error al habilitar el acceso' });
  }
};

exports.mostrarPin = async (req, res) => {
  try {
    const codigo = String(req.params.clienteCodigo || '').trim();
    const acceso = await AccesoCliente.findOne({
      where: { empresa_id: req.empresaData.id, cliente: codigo }
    });
    if (!acceso) {
      return res.status(404).json({ success: false, error: 'El cliente no tiene acceso web' });
    }
    const pin = generatePin(req.empresaData.id, codigo);
    return res.json({ success: true, data: { cliente: codigo, pin, isActivo: !!acceso.isActivo } });
  } catch (error) {
    console.error('Error mostrarPin:', error);
    return res.status(500).json({ success: false, error: 'Error al obtener el PIN' });
  }
};

exports.desactivarAcceso = async (req, res) => {
  try {
    const codigo = String(req.params.clienteCodigo || '').trim();
    const acceso = await AccesoCliente.findOne({
      where: { empresa_id: req.empresaData.id, cliente: codigo }
    });
    if (!acceso) {
      return res.status(404).json({ success: false, error: 'El cliente no tiene acceso web' });
    }
    await acceso.update({ isActivo: false });
    return res.json({ success: true, data: { cliente: codigo, isActivo: false } });
  } catch (error) {
    console.error('Error desactivarAcceso:', error);
    return res.status(500).json({ success: false, error: 'Error al desactivar el acceso' });
  }
};

exports.listarPedidos = async (req, res) => {
  try {
    await withPortal(req);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * limit;
    const estado = req.query.estado;
    const cliente = String(req.query.cliente || '').trim();

    const where = {};
    if (estado === 'borrador' || estado === 'enviado') where.estado = estado;
    if (cliente) where.cliente_codigo = cliente;

    const { count, rows } = await req.models.PortalPedido.findAndCountAll({
      where,
      include: [{ model: req.models.PortalPedidoItem, as: 'items' }],
      order: [['updated_at', 'DESC']],
      limit,
      offset
    });

    const codigos = [...new Set(rows.map((r) => r.cliente_codigo))];
    const clientes = codigos.length
      ? await req.models.Cliente.findAll({
          where: { Codigo: { [Op.in]: codigos } },
          attributes: ['Codigo', 'Descripcion']
        })
      : [];
    const nombres = new Map(clientes.map((c) => [c.Codigo, c.Descripcion]));

    return res.json({
      success: true,
      data: {
        items: rows.map((p) => ({
          ...portalPedidoService.serializarPedidoBase(p),
          clienteNombre: nombres.get(p.cliente_codigo) || p.cliente_codigo
        })),
        page,
        limit,
        totalItems: count,
        totalPages: Math.ceil(count / limit)
      }
    });
  } catch (error) {
    console.error('Error listarPedidos portal-admin:', error);
    return res.status(500).json({ success: false, error: 'Error al listar pedidos del portal' });
  }
};

exports.getPedido = async (req, res) => {
  try {
    await withPortal(req);
    const id = parseInt(req.params.id, 10);
    const pedido = await req.models.PortalPedido.findByPk(id, {
      include: [{ model: req.models.PortalPedidoItem, as: 'items' }]
    });
    if (!pedido) {
      return res.status(404).json({ success: false, error: 'Pedido no encontrado' });
    }
    const cliente = await req.models.Cliente.findByPk(pedido.cliente_codigo);
    const eventos = await req.models.PortalPedidoEvento.findAll({
      where: { pedido_id: id },
      order: [['created_at', 'DESC'], ['id', 'DESC']]
    });
    return res.json({
      success: true,
      data: {
        ...(await portalPedidoService.serializarPedido(pedido, req.models)),
        clienteNombre: cliente?.Descripcion || pedido.cliente_codigo,
        eventos: eventos.map(portalPedidoService.serializarEvento)
      }
    });
  } catch (error) {
    console.error('Error getPedido portal-admin:', error);
    return res.status(500).json({ success: false, error: 'Error al cargar el pedido' });
  }
};
