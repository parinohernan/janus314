const { QueryTypes } = require('sequelize');

/** JOIN estándar preventa_cabeza → facturacabeza (informes y listados). */
const JOIN_PREVENTA_A_FACTURA = `
  INNER JOIN facturacabeza f
    ON TRIM(f.DocumentoTipo) = TRIM(p.FacturaTipo)
   AND CAST(f.DocumentoSucursal AS UNSIGNED) = CAST(NULLIF(TRIM(p.FacturaSucursal), '') AS UNSIGNED)
   AND CAST(f.DocumentoNumero AS UNSIGNED) = CAST(NULLIF(TRIM(p.FacturaNumero), '') AS UNSIGNED)
`;

/** Preventa facturada y no anulada. */
const WHERE_PREVENTA_VIGENTE_FACTURADA = `
  p.FechaAnulacion IS NULL
  AND p.FacturaNumero IS NOT NULL
  AND TRIM(p.FacturaNumero) <> ''
`;

/**
 * Clave normalizada de comprobante (tipo-suc-num) para deduplicar y mapear.
 */
function claveFacturaNormalizada(tipo, sucursal, numero) {
  const suc = parseInt(String(sucursal ?? '').trim(), 10);
  const num = parseInt(String(numero ?? '').trim(), 10);
  return `${String(tipo ?? '').trim().toUpperCase()}-${suc}-${num}`;
}

function extraerClavesFactura(item) {
  return {
    DocumentoTipo: item.DocumentoTipo ?? item.tipo,
    DocumentoSucursal: item.DocumentoSucursal ?? item.sucursal,
    DocumentoNumero: item.DocumentoNumero ?? item.numero ?? item.numeroDoc,
  };
}

/** Días hacia atrás de la factura donde puede estar la preventa. El máximo visto en 2025-2026 es 31. */
const DIAS_PREVENTA_ANTES = 45;
const DIAS_PREVENTA_DESPUES = 2;

function fechaIso(valor) {
  if (!valor) return null;
  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    return valor.toISOString().slice(0, 10);
  }
  const coincidencia = String(valor).match(/^(\d{4}-\d{2}-\d{2})/);
  return coincidencia ? coincidencia[1] : null;
}

function sumarDiasIso(iso, dias) {
  const [anio, mes, dia] = iso.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia + dias));
  return fecha.toISOString().slice(0, 10);
}

/**
 * Ventana de Fecha de preventa que cubre las facturas pedidas.
 * idx_fecha_factura es (Fecha, FacturaNumero): sin este rango MySQL lee las ~130.000 preventas.
 */
function ventanaPreventa(facturas) {
  const fechas = facturas.map((item) => fechaIso(item.Fecha ?? item.fecha)).filter(Boolean).sort();
  if (!fechas.length) return null;
  return {
    desde: sumarDiasIso(fechas[0], -DIAS_PREVENTA_ANTES),
    hasta: sumarDiasIso(fechas[fechas.length - 1], DIAS_PREVENTA_DESPUES),
  };
}

/**
 * Genera cláusula OR para matchear facturas por tipo/sucursal/número (con CAST).
 */
function buildFacturaMatchOrClause(facturas, alias = 'f') {
  const orParts = [];
  const replacements = {};

  facturas.forEach((item, i) => {
    const { DocumentoTipo, DocumentoSucursal, DocumentoNumero } = extraerClavesFactura(item);
    if (!DocumentoTipo || !DocumentoSucursal || !DocumentoNumero) return;

    orParts.push(`(
      TRIM(${alias}.DocumentoTipo) = TRIM(:tipo${i})
      AND CAST(${alias}.DocumentoSucursal AS UNSIGNED) = CAST(NULLIF(TRIM(:suc${i}), '') AS UNSIGNED)
      AND CAST(${alias}.DocumentoNumero AS UNSIGNED) = CAST(NULLIF(TRIM(:num${i}), '') AS UNSIGNED)
    )`);
    replacements[`tipo${i}`] = DocumentoTipo;
    replacements[`suc${i}`] = DocumentoSucursal;
    replacements[`num${i}`] = DocumentoNumero;
  });

  return { orParts, replacements };
}

function buildPreventaPorFacturaOrClause(facturas) {
  const orParts = [];
  const replacements = {};

  facturas.forEach((item, i) => {
    const { DocumentoTipo, DocumentoSucursal, DocumentoNumero } = extraerClavesFactura(item);
    if (!DocumentoTipo || DocumentoSucursal == null || DocumentoNumero == null || DocumentoNumero === '') return;

    orParts.push(`(
      p.FacturaTipo = :tipo${i}
      AND p.FacturaSucursal = :suc${i}
      AND p.FacturaNumero = :num${i}
    )`);
    replacements[`tipo${i}`] = String(DocumentoTipo).trim();
    replacements[`suc${i}`] = String(DocumentoSucursal).trim();
    replacements[`num${i}`] = String(DocumentoNumero).trim();
  });

  return { orParts, replacements };
}

/**
 * Preventistas (preventa_cabeza.VendedorCodigo) indexados por factura.
 * @returns {Promise<Map<string, { Codigo: string, Descripcion: string|null, Preventa: object }>>}
 */
async function obtenerPreventistasPorFacturas(db, facturas) {
  if (!facturas?.length || !db) return new Map();

  const { orParts, replacements } = buildPreventaPorFacturaOrClause(facturas);
  if (!orParts.length) return new Map();

  const ventana = ventanaPreventa(facturas);
  if (ventana) {
    replacements.desde = ventana.desde;
    replacements.hasta = ventana.hasta;
  }

  const rows = await db.query(
    `
    SELECT
      p.FacturaTipo AS DocumentoTipo,
      p.FacturaSucursal AS DocumentoSucursal,
      p.FacturaNumero AS DocumentoNumero,
      p.VendedorCodigo AS PreventistaCodigo,
      v.Descripcion AS PreventistaDescripcion,
      p.DocumentoTipo AS PreventaTipo,
      p.DocumentoSucursal AS PreventaSucursal,
      p.DocumentoNumero AS PreventaNumero
    FROM preventa_cabeza p
    LEFT JOIN t_vendedores v ON v.Codigo = p.VendedorCodigo
    WHERE ${WHERE_PREVENTA_VIGENTE_FACTURADA}
      ${ventana ? 'AND p.Fecha >= :desde AND p.Fecha <= :hasta' : ''}
      AND (${orParts.join(' OR ')})
    `,
    { replacements, type: QueryTypes.SELECT }
  );

  const map = new Map();
  for (const row of rows) {
    const key = claveFacturaNormalizada(
      row.DocumentoTipo,
      row.DocumentoSucursal,
      row.DocumentoNumero
    );
    if (map.has(key) || !row.PreventistaCodigo) continue;

    map.set(key, {
      Codigo: row.PreventistaCodigo,
      Descripcion: row.PreventistaDescripcion,
      Preventa: {
        DocumentoTipo: row.PreventaTipo,
        DocumentoSucursal: row.PreventaSucursal,
        DocumentoNumero: row.PreventaNumero,
      },
    });
  }

  return map;
}

/**
 * Agrega campo Preventista { Codigo, Descripcion } a ítems de listado de facturas.
 */
async function adjuntarPreventistasAFacturas(items, db) {
  if (!items?.length || !db) return items;

  const map = await obtenerPreventistasPorFacturas(db, items);

  return items.map((item) => {
    const key = claveFacturaNormalizada(
      item.DocumentoTipo,
      item.DocumentoSucursal,
      item.DocumentoNumero
    );
    const data = map.get(key);
    if (!data) return item;

    return {
      ...item,
      Preventista: {
        Codigo: data.Codigo,
        Descripcion: data.Descripcion,
      },
    };
  });
}

module.exports = {
  JOIN_PREVENTA_A_FACTURA,
  WHERE_PREVENTA_VIGENTE_FACTURADA,
  claveFacturaNormalizada,
  buildFacturaMatchOrClause,
  obtenerPreventistasPorFacturas,
  adjuntarPreventistasAFacturas,
};
