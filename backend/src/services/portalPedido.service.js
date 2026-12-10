const { Op } = require('sequelize');
const numerosControlController = require('../controllers/numerosControl.controller');
const {
  listaNumeroDe,
  contextoPreciosPortal,
  preciosDeArticulo,
  enriquecerItem,
  redondear2
} = require('../utils/portalPrecios');
const { precioListaSinIva } = require('../utils/precioListaArticulo');
const { urlsPrincipalesPorCodigos } = require('../utils/articuloImagenesSchema');

function parsePreventas(json) {
  if (json.documentos) {
    try {
      const arr = typeof json.documentos === 'string' ? JSON.parse(json.documentos) : json.documentos;
      if (Array.isArray(arr) && arr.length) return arr;
    } catch {
      /* ignore */
    }
  }
  if (json.documento_numero) {
    return [
      {
        tipo: json.documento_tipo,
        sucursal: json.documento_sucursal,
        numero: json.documento_numero
      }
    ];
  }
  return [];
}

function serializarPedidoBase(pedido) {
  if (!pedido) return null;
  const json = pedido.toJSON ? pedido.toJSON() : pedido;
  const preventas = parsePreventas(json);
  return {
    id: json.id,
    clienteCodigo: json.cliente_codigo,
    estado: json.estado,
    importeBruto: Number(json.importe_bruto) || 0,
    importeNeto: Number(json.importe_neto) || 0,
    importeTotal: Number(json.importe_total) || 0,
    listaNumero: json.lista_numero,
    enviadoAt: json.enviado_at,
    createdAt: json.created_at,
    updatedAt: json.updated_at,
    origen: json.origen || 'cliente',
    vendedorCodigo: json.vendedor_codigo || null,
    preventas,
    preventa: preventas[0] || null,
    items: (json.items || []).map((item) => ({
      id: item.id,
      codigoArticulo: item.codigo_articulo,
      descripcion: item.descripcion,
      cantidad: Number(item.cantidad) || 0,
      precioUnitario: Number(item.precio_unitario) || 0,
      precioLista: Number(item.precio_lista) || 0,
      imagen: null
    }))
  };
}

async function serializarPedido(pedido, models) {
  const base = serializarPedidoBase(pedido);
  if (!base || !models) return base;
  const cliente = await models.Cliente.findByPk(base.clienteCodigo);
  const ctx = await contextoPreciosPortal(models, cliente);
  const codigos = base.items.map((i) => i.codigoArticulo);
  const articulos = codigos.length
    ? await models.Articulo.findAll({ where: { Codigo: { [Op.in]: codigos } } })
    : [];
  const artMap = new Map(articulos.map((a) => [a.Codigo, a]));
  const imagenes = await urlsPrincipalesPorCodigos(models, codigos);
  const items = base.items.map((item) => {
    const art = artMap.get(item.codigoArticulo);
    const extra = enriquecerItem(item, art, ctx.mostrarConIva, ctx.lista);
    const n = parseInt(art?.UnidadesPorBulto, 10);
    const unidadesPorBulto = Number.isFinite(n) && n >= 1 ? n : null;
    return {
      ...item,
      ...extra,
      imagen: imagenes.get(item.codigoArticulo) || null,
      unidadesPorBulto,
      precioBulto: extra.precio,
      precioUnidad: unidadesPorBulto ? redondear2(extra.precio / unidadesPorBulto) : null
    };
  });
  const importeTotalSinIva = redondear2(
    items.reduce((acc, it) => acc + Number(it.cantidad) * Number(it.precioSinIva || 0), 0)
  );
  const importeTotalConIva = redondear2(
    items.reduce((acc, it) => acc + Number(it.cantidad) * Number(it.precioConIva || 0), 0)
  );
  const importeVisible = ctx.mostrarConIva ? importeTotalConIva : importeTotalSinIva;
  return {
    ...base,
    items,
    ivaIncluido: ctx.mostrarConIva,
    importeTotalSinIva,
    importeTotalConIva,
    importeTotal: importeVisible
  };
}

function serializarEvento(evento) {
  const json = evento.toJSON ? evento.toJSON() : evento;
  return {
    id: json.id,
    accion: json.accion,
    codigoArticulo: json.codigo_articulo,
    descripcion: json.descripcion,
    cantidadAnterior: json.cantidad_anterior == null ? null : Number(json.cantidad_anterior),
    cantidadNueva: json.cantidad_nueva == null ? null : Number(json.cantidad_nueva),
    createdAt: json.created_at
  };
}

async function obtenerCliente(models, codigo) {
  const cliente = await models.Cliente.findByPk(codigo);
  if (!cliente || Number(cliente.Activo) === 0) {
    const err = new Error('Cliente inactivo o inexistente');
    err.status = 403;
    throw err;
  }
  return cliente;
}

function normalizarCtx(ctx) {
  const origen = ctx?.origen === 'vendedor' ? 'vendedor' : 'cliente';
  const vendedorCodigo = origen === 'vendedor' ? String(ctx?.vendedorCodigo || '').trim() : '';
  return { origen, vendedorCodigo };
}

function whereBorrador(clienteCodigo, ctx) {
  const { origen, vendedorCodigo } = normalizarCtx(ctx);
  const where = {
    cliente_codigo: clienteCodigo,
    estado: 'borrador',
    origen
  };
  if (origen === 'vendedor') {
    where.vendedor_codigo = vendedorCodigo;
  }
  return where;
}

async function obtenerOCrearBorrador(models, clienteCodigo, listaNumero, ctx) {
  const { origen, vendedorCodigo } = normalizarCtx(ctx);
  let pedido = await models.PortalPedido.findOne({
    where: whereBorrador(clienteCodigo, ctx),
    include: [{ model: models.PortalPedidoItem, as: 'items' }]
  });
  if (!pedido) {
    pedido = await models.PortalPedido.create({
      cliente_codigo: clienteCodigo,
      estado: 'borrador',
      lista_numero: listaNumero,
      importe_bruto: 0,
      importe_neto: 0,
      importe_total: 0,
      origen,
      vendedor_codigo: origen === 'vendedor' ? vendedorCodigo : null
    });
    pedido.items = [];
  }
  return pedido;
}

function calcularTotales(items) {
  const bruto = items.reduce((acc, item) => acc + Number(item.cantidad) * Number(item.precio_unitario), 0);
  const redondeado = Math.round(bruto * 1000) / 1000;
  return { bruto: redondeado, neto: redondeado, total: redondeado };
}

async function registrarEventos(models, pedidoId, anteriores, siguientes, transaction) {
  const prevMap = new Map(anteriores.map((i) => [i.codigo_articulo, i]));
  const nextMap = new Map(siguientes.map((i) => [i.codigo_articulo, i]));
  const eventos = [];

  for (const [codigo, next] of nextMap) {
    const prev = prevMap.get(codigo);
    if (!prev) {
      eventos.push({
        pedido_id: pedidoId,
        accion: 'agrego',
        codigo_articulo: codigo,
        descripcion: next.descripcion,
        cantidad_anterior: 0,
        cantidad_nueva: next.cantidad
      });
    } else if (Number(prev.cantidad) !== Number(next.cantidad)) {
      eventos.push({
        pedido_id: pedidoId,
        accion: 'modifico',
        codigo_articulo: codigo,
        descripcion: next.descripcion,
        cantidad_anterior: prev.cantidad,
        cantidad_nueva: next.cantidad
      });
    }
  }

  for (const [codigo, prev] of prevMap) {
    if (!nextMap.has(codigo)) {
      eventos.push({
        pedido_id: pedidoId,
        accion: 'quito',
        codigo_articulo: codigo,
        descripcion: prev.descripcion,
        cantidad_anterior: prev.cantidad,
        cantidad_nueva: 0
      });
    }
  }

  if (eventos.length) {
    await models.PortalPedidoEvento.bulkCreate(eventos, { transaction });
  }
}

async function upsertBorrador(models, clienteCodigo, itemsInput, ctx) {
  const cliente = await obtenerCliente(models, clienteCodigo);
  const listaNumero = listaNumeroDe(cliente);
  const pedido = await obtenerOCrearBorrador(models, clienteCodigo, listaNumero, ctx);
  const anteriores = (pedido.items || []).map((i) => i.toJSON());

  const codigos = [...new Set((itemsInput || []).map((i) => String(i.codigoArticulo || i.codigo_articulo || '').trim()).filter(Boolean))];
  const articulos = codigos.length
    ? await models.Articulo.findAll({
        where: {
          Codigo: { [Op.in]: codigos },
          Activo: 1,
          SeVende: 1
        }
      })
    : [];
  const artMap = new Map(articulos.map((a) => [a.Codigo, a]));

  const siguientes = [];
  for (const raw of itemsInput || []) {
    const codigo = String(raw.codigoArticulo || raw.codigo_articulo || '').trim();
    const cantidad = Number(raw.cantidad);
    if (!codigo || !Number.isFinite(cantidad) || cantidad <= 0) continue;
    const articulo = artMap.get(codigo);
    if (!articulo) continue;
    const precio = precioListaSinIva(articulo, String(listaNumero));
    siguientes.push({
      pedido_id: pedido.id,
      codigo_articulo: articulo.Codigo,
      descripcion: articulo.Descripcion,
      cantidad,
      precio_unitario: precio,
      precio_lista: precio,
      porcentaje_bonificacion: 0
    });
  }

  const totales = calcularTotales(siguientes);
  const t = await pedido.sequelize.transaction();
  try {
    await models.PortalPedidoItem.destroy({ where: { pedido_id: pedido.id }, transaction: t });
    if (siguientes.length) {
      await models.PortalPedidoItem.bulkCreate(siguientes, { transaction: t });
    }
    await registrarEventos(models, pedido.id, anteriores, siguientes, t);
    await pedido.update(
      {
        lista_numero: listaNumero,
        importe_bruto: totales.bruto,
        importe_neto: totales.neto,
        importe_total: totales.total
      },
      { transaction: t }
    );
    await t.commit();
  } catch (error) {
    await t.rollback();
    throw error;
  }

  return getPedidoById(models, pedido.id);
}

async function getPedidoById(models, id) {
  const pedido = await models.PortalPedido.findByPk(id, {
    include: [{ model: models.PortalPedidoItem, as: 'items' }]
  });
  return serializarPedido(pedido, models);
}

async function getBorrador(models, clienteCodigo, ctx) {
  const cliente = await obtenerCliente(models, clienteCodigo);
  const pedido = await obtenerOCrearBorrador(models, clienteCodigo, listaNumeroDe(cliente), ctx);
  const full = await models.PortalPedido.findByPk(pedido.id, {
    include: [{ model: models.PortalPedidoItem, as: 'items' }]
  });
  return serializarPedido(full, models);
}

async function asegurarNumeroControl(models, tipo, sucursal, transaction) {
  const { NumerosControl } = models;
  let control = await NumerosControl.findOne({
    where: { Codigo: tipo, Sucursal: sucursal },
    transaction
  });
  if (!control) {
    control = await NumerosControl.create(
      {
        Codigo: tipo,
        Sucursal: sucursal,
        NumeroProximo: 1,
        Descripcion: `Numeración ${tipo}`
      },
      { transaction }
    );
  }
  return control;
}

function partirItems(items, maxPorPreventa) {
  const lista = [...(items || [])];
  if (!maxPorPreventa || maxPorPreventa < 1 || lista.length <= maxPorPreventa) {
    return [lista];
  }
  const grupos = [];
  for (let i = 0; i < lista.length; i += maxPorPreventa) {
    grupos.push(lista.slice(i, i + maxPorPreventa));
  }
  return grupos;
}

async function limiteCantItems(models) {
  try {
    const cfg = await models.Configuracion.findByPk('CANT_ITEMS');
    const n = parseInt(String(cfg?.ValorConfig ?? ''), 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function totalesDeItems(items) {
  const bruto = items.reduce(
    (acc, item) => acc + Number(item.cantidad) * Number(item.precio_unitario),
    0
  );
  const redondeado = Math.round(bruto * 1000) / 1000;
  return { bruto: redondeado, neto: redondeado, total: redondeado };
}

async function enviarBorrador(models, sequelize, clienteCodigo, sucursalEmpresa, ctx) {
  const { origen, vendedorCodigo } = normalizarCtx(ctx);
  const cliente = await obtenerCliente(models, clienteCodigo);
  const pedido = await models.PortalPedido.findOne({
    where: whereBorrador(clienteCodigo, ctx),
    include: [{ model: models.PortalPedidoItem, as: 'items' }]
  });
  if (!pedido || !(pedido.items || []).length) {
    const err = new Error('No hay ítems para enviar');
    err.status = 400;
    throw err;
  }

  const sucursal = String(sucursalEmpresa || '0001').padStart(4, '0');
  const listaNumero = listaNumeroDe(cliente);
  const vendedor =
    origen === 'vendedor' && vendedorCodigo ? vendedorCodigo : cliente.CodigoVendedor || '1';
  const ahora = new Date();
  ahora.setHours(ahora.getHours() - 3);
  const maxItems = await limiteCantItems(models);
  const grupos = partirItems(pedido.items, maxItems);
  const totalGrupos = grupos.length;

  const t = await sequelize.transaction();
  try {
    await asegurarNumeroControl(models, 'PRV', sucursal, t);
    const preventas = [];

    for (let i = 0; i < grupos.length; i++) {
      const grupo = grupos[i];
      const tot = totalesDeItems(grupo);
      const numeroInfo = await numerosControlController.actualizarNumeroDirecto(
        'PRV',
        sucursal,
        tot.total,
        t,
        models
      );
      const documentoNumero = numeroInfo.toString().padStart(8, '0');
      const etiqueta =
        origen === 'vendedor' ? `Portal vendedor ${vendedor}` : 'Portal web';
      const observacion = totalGrupos > 1 ? `${etiqueta} ${i + 1}/${totalGrupos}` : etiqueta;

      await models.PreventaCabeza.create(
        {
          DocumentoTipo: 'PRV',
          DocumentoSucursal: sucursal,
          DocumentoNumero: documentoNumero,
          Fecha: ahora,
          ClienteCodigo: cliente.Codigo,
          VendedorCodigo: vendedor,
          PagoTipo: 'CC',
          ImporteBruto: tot.bruto,
          PorcentajeBonificacion: 0,
          ImporteBonificado: 0,
          ImporteNeto: tot.neto,
          ImporteAdicional: 0,
          ImporteIva1: 0,
          ImporteIva2: 0,
          ImporteTotal: tot.total,
          ImportePagado: 0,
          ListaNumero: listaNumero,
          Observacion: observacion,
          FechaHoraEnvio: ahora
        },
        { transaction: t }
      );

      await models.PreventaItem.bulkCreate(
        grupo.map((item) => ({
          DocumentoTipo: 'PRV',
          DocumentoSucursal: sucursal,
          DocumentoNumero: documentoNumero,
          CodigoArticulo: item.codigo_articulo,
          Cantidad: item.cantidad,
          PrecioUnitario: item.precio_unitario,
          PrecioLista: item.precio_lista,
          PorcentajeBonificacion: item.porcentaje_bonificacion || 0
        })),
        { transaction: t }
      );

      preventas.push({
        tipo: 'PRV',
        sucursal,
        numero: documentoNumero
      });
    }

    const primera = preventas[0];
    await pedido.update(
      {
        estado: 'enviado',
        enviado_at: ahora,
        documento_tipo: primera.tipo,
        documento_sucursal: primera.sucursal,
        documento_numero: primera.numero,
        documentos: JSON.stringify(preventas)
      },
      { transaction: t }
    );

    await t.commit();
  } catch (error) {
    await t.rollback();
    throw error;
  }

  return getPedidoById(models, pedido.id);
}

module.exports = {
  serializarPedido,
  serializarPedidoBase,
  serializarEvento,
  getBorrador,
  upsertBorrador,
  enviarBorrador,
  getPedidoById,
  listaNumeroDe
};
