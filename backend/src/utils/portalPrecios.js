const { precioListaSinIva, redondear2 } = require('./precioListaArticulo');
const { alicuotaIvaArticulo } = require('./ivaArticulo');

function listaNumeroDe(cliente) {
  const n = parseInt(String(cliente?.ListaPrecio || '1').replace(/\D/g, ''), 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

function parseModoLista(valor) {
  const v = String(valor || '').trim();
  if (v === 'PrecioConIva' || v === 'PrecioSinIva' || v === 'PorcentajeDeGanancia') return v;
  return 'PorcentajeDeGanancia';
}

async function contextoPreciosPortal(models, cliente) {
  const lista = listaNumeroDe(cliente);
  let modo = 'PorcentajeDeGanancia';
  try {
    const art = await models.Configuracion.findByPk('ART');
    modo = parseModoLista(art?.ValorConfig);
  } catch {
    /* sin config ART */
  }

  let mostrarConIva;
  if (modo === 'PrecioConIva') {
    mostrarConIva = true;
  } else if (modo === 'PrecioSinIva') {
    mostrarConIva = false;
  } else {
    let documento = '';
    try {
      if (cliente?.CategoriaIva && models.CategoriaIva) {
        const cat = await models.CategoriaIva.findByPk(cliente.CategoriaIva);
        documento = String(cat?.Documento || '').toUpperCase();
      }
    } catch {
      documento = '';
    }
    // Factura A discrimina IVA; B/F y el resto se muestran con IVA incluido
    mostrarConIva = documento !== 'A';
  }

  return { lista, mostrarConIva, modo };
}

function preciosDeArticulo(articulo, lista, mostrarConIva) {
  const sinIva = precioListaSinIva(articulo, String(lista));
  const alicuota = alicuotaIvaArticulo(articulo);
  const conIva = redondear2(sinIva * (1 + alicuota / 100));
  return {
    precioSinIva: sinIva,
    precioConIva: conIva,
    precio: mostrarConIva ? conIva : sinIva,
    ivaIncluido: !!mostrarConIva,
    alicuotaIva: alicuota
  };
}

function enriquecerItem(item, articulo, mostrarConIva, lista) {
  const cantidad = Number(item.cantidad ?? item.Cantidad) || 0;
  const precios = articulo
    ? preciosDeArticulo(articulo, lista, mostrarConIva)
    : {
        precioSinIva: Number(item.precio_unitario || item.precioUnitario) || 0,
        precioConIva: Number(item.precio_unitario || item.precioUnitario) || 0,
        precio: Number(item.precio_unitario || item.precioUnitario) || 0,
        ivaIncluido: !!mostrarConIva,
        alicuotaIva: 0
      };
  return {
    ...precios,
    subtotal: redondear2(cantidad * precios.precio)
  };
}

function nivelStock(articulo) {
  const exist = Number(articulo?.Existencia) || 0;
  const min = Number(articulo?.ExistenciaMinima) || 0;
  const max = Number(articulo?.ExistenciaMaxima) || 0;
  if (exist <= 0) return 'empty';
  if (max > 0) {
    const r = exist / max;
    if (r < 0.25) return 'low';
    if (r < 0.6) return 'medium';
    return 'high';
  }
  if (min > 0) {
    if (exist <= min) return 'low';
    if (exist <= min * 2.5) return 'medium';
    return 'high';
  }
  if (exist <= 5) return 'low';
  if (exist <= 20) return 'medium';
  return 'high';
}

module.exports = {
  listaNumeroDe,
  contextoPreciosPortal,
  preciosDeArticulo,
  enriquecerItem,
  nivelStock,
  redondear2
};
