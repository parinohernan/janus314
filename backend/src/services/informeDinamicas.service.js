const { QueryTypes } = require("sequelize");
const XLSX = require("xlsx");

const PROVEEDOR = "LF";
const SUCURSAL = "0003";
const PROVEEDOR_TEXTO = "GRUPO FAMILIA";
const TITULO_SUCURSAL = "SUC. OSVALDO NOVAK";
const HOJA_GENERAL = "Dinamica";

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const CABECERA_RESUMEN = [
  "Codigo",
  "Descripcion",
  "Precio",
  "Cantidad",
  "% bonificado",
  "Total",
];

const CABECERA_DETALLE = [
  "Fecha",
  "Fac",
  "Codigo",
  "Descripcion",
  "Cantidad",
  "% bonificado",
  "Cliente",
  "Proveedor",
];

function formatDate(date) {
  if (date == null || date === "") return "";
  if (typeof date === "string") {
    const calendario = /^(\d{4})-(\d{2})-(\d{2})(?:$| )/.exec(date.trim());
    if (calendario) {
      return `${Number(calendario[1])}-${Number(calendario[2])}-${Number(calendario[3])}`;
    }
  }
  const instante = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(instante.getTime())) return "";
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(instante);
  const valor = (tipo) => partes.find((parte) => parte.type === tipo).value;
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

function formatFactura(tipo, sucursal, numero) {
  return `${tipo}-${sucursal}-${numero}`;
}

function rotuloMes(fechaDesde) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fechaDesde || ""));
  if (!match) return "";
  return `${MESES[Number(match[2]) - 1]}-${match[1]}`;
}

function comoNumero(valor) {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (typeof valor === "string" && valor.trim() !== "" && Number.isFinite(Number(valor))) {
    return Number(valor);
  }
  return valor ?? "";
}

function textoColumnaProveedor(codigo, descripcion) {
  if (String(codigo || "").trim().toUpperCase() === PROVEEDOR) return PROVEEDOR_TEXTO;
  const texto = String(descripcion || "").trim();
  return texto || String(codigo || "").trim();
}

function validarPedidoDinamicas(body) {
  const fechaDesde = String(body?.fechaDesde || "");
  const fechaHasta = String(body?.fechaHasta || "");
  const proveedor = String(body?.proveedorCodigo || PROVEEDOR).trim();
  if (!proveedor || proveedor.length > 20) {
    return { ok: false, message: "Elegí un proveedor" };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaDesde) || !/^\d{4}-\d{2}-\d{2}$/.test(fechaHasta)) {
    return { ok: false, message: "Se requieren fechaDesde y fechaHasta con formato AAAA-MM-DD" };
  }
  if (fechaDesde > fechaHasta) {
    return { ok: false, message: "La fecha desde no puede ser posterior a la fecha hasta" };
  }
  if (!Array.isArray(body?.grupos) || body.grupos.length !== 2) {
    return { ok: false, message: "Se requieren dos grupos de productos" };
  }

  const grupos = [];
  const nombres = new Set();
  const codigosUsados = new Set();
  for (const grupo of body.grupos) {
    const nombre = String(grupo?.nombre || "").trim();
    if (!nombre || nombre.length > 31 || /[:\\/?*[\]]/.test(nombre)) {
      return { ok: false, message: "Cada grupo necesita un nombre válido para la hoja de Excel" };
    }
    const clave = nombre.toLowerCase();
    if (clave === HOJA_GENERAL.toLowerCase() || nombres.has(clave)) {
      return { ok: false, message: "Los nombres de los grupos tienen que ser distintos" };
    }
    nombres.add(clave);

    if (!Array.isArray(grupo?.codigosProveedor) || grupo.codigosProveedor.length === 0) {
      return { ok: false, message: "Cada grupo tiene que tener al menos un producto" };
    }
    const codigos = [];
    for (const codigo of grupo.codigosProveedor) {
      const limpio = String(codigo ?? "").trim();
      if (!limpio || limpio.length > 20) {
        return { ok: false, message: "Hay un código de artículo del proveedor inválido" };
      }
      if (codigosUsados.has(limpio)) {
        return { ok: false, message: "Un producto no puede estar en los dos grupos" };
      }
      codigosUsados.add(limpio);
      codigos.push(limpio);
    }
    grupos.push({ nombre, codigosProveedor: codigos });
  }

  return { ok: true, pedido: { fechaDesde, fechaHasta, proveedor, grupos } };
}

const FILTRO = `
  WHERE t_articulos.ProveedorCodigo = :proveedor
    AND t_articulos.ProveedorArticuloCodigo IN (:codigos)
    AND facturacabeza.DocumentoSucursal = :sucursal
    AND facturacabeza.Fecha BETWEEN :fechaDesde AND :fechaHasta
`;

const JOIN = `
  FROM facturacabeza
  INNER JOIN facturaitems ON (
    facturacabeza.DocumentoNumero = facturaitems.DocumentoNumero
    AND facturacabeza.DocumentoTipo = facturaitems.DocumentoTipo
    AND facturacabeza.DocumentoSucursal = facturaitems.DocumentoSucursal
  )
  INNER JOIN t_articulos ON facturaitems.CodigoArticulo = t_articulos.Codigo
  INNER JOIN t_clientes ON t_clientes.Codigo = facturacabeza.ClienteCodigo
`;

async function consultarGrupo(sequelize, { fechaDesde, fechaHasta, codigosProveedor, proveedor }) {
  const replacements = {
    proveedor,
    sucursal: SUCURSAL,
    fechaDesde,
    fechaHasta,
    codigos: codigosProveedor,
  };
  const opciones = { replacements, type: QueryTypes.SELECT };
  const [resumen, detalle] = await Promise.all([
    sequelize.query(
      `SELECT
        facturaitems.CodigoArticulo as Codigo,
        facturaitems.PrecioLista,
        t_articulos.Descripcion,
        t_articulos.ProveedorCodigo as Proveedor,
        t_articulos.ProveedorArticuloCodigo as CodigoDelProveedor,
        SUM(facturaitems.Cantidad) AS CantidadTotal,
        AVG(facturaitems.PorcentajeBonificado) AS PromedioPorcentajeBonificado
      ${JOIN}
      ${FILTRO}
      GROUP BY facturaitems.CodigoArticulo, t_articulos.Descripcion, t_articulos.ProveedorCodigo, t_articulos.ProveedorArticuloCodigo`,
      opciones
    ),
    sequelize.query(
      `SELECT
        facturacabeza.Fecha,
        facturacabeza.DocumentoTipo,
        facturacabeza.DocumentoSucursal,
        facturacabeza.DocumentoNumero,
        facturaitems.CodigoArticulo as Codigo,
        t_articulos.Descripcion,
        t_articulos.ProveedorCodigo as Proveedor,
        t_articulos.ProveedorArticuloCodigo as CodigoDelProveedor,
        facturaitems.Cantidad,
        facturaitems.PorcentajeBonificado,
        t_clientes.Descripcion AS Cliente
      ${JOIN}
      ${FILTRO}
      GROUP BY facturacabeza.DocumentoNumero, facturaitems.CodigoArticulo`,
      opciones
    ),
  ]);
  return { resumen, detalle };
}

async function descripcionProveedor(sequelize, proveedor) {
  const filas = await sequelize.query(
    `SELECT Descripcion FROM t_proveedores WHERE Codigo = :proveedor LIMIT 1`,
    { replacements: { proveedor }, type: QueryTypes.SELECT }
  );
  return filas[0]?.Descripcion || "";
}

async function consultarDinamicas(sequelize, pedido) {
  const grupos = [];
  for (const grupo of pedido.grupos) {
    const filas = await consultarGrupo(sequelize, {
      fechaDesde: pedido.fechaDesde,
      fechaHasta: pedido.fechaHasta,
      codigosProveedor: grupo.codigosProveedor,
      proveedor: pedido.proveedor,
    });
    grupos.push({ nombre: grupo.nombre, ...filas });
  }
  const descripcion = await descripcionProveedor(sequelize, pedido.proveedor);
  return {
    mes: rotuloMes(pedido.fechaDesde),
    grupos,
    proveedorTexto: textoColumnaProveedor(pedido.proveedor, descripcion),
  };
}

function filasResumen(grupo) {
  const filas = [[`Dinamica ${grupo.nombre}`], CABECERA_RESUMEN];
  for (const fila of grupo.resumen) {
    filas.push([
      fila.CodigoDelProveedor ?? "",
      fila.Descripcion ?? "",
      comoNumero(fila.PrecioLista),
      comoNumero(fila.CantidadTotal),
      comoNumero(fila.PromedioPorcentajeBonificado),
      "",
    ]);
  }
  return filas;
}

function filasDetalle(grupo, proveedorTexto = PROVEEDOR_TEXTO) {
  const filas = [CABECERA_DETALLE];
  for (const fila of grupo.detalle) {
    filas.push([
      formatDate(fila.Fecha),
      formatFactura(fila.DocumentoTipo, fila.DocumentoSucursal, fila.DocumentoNumero),
      fila.Codigo ?? "",
      fila.Descripcion ?? "",
      comoNumero(fila.Cantidad),
      comoNumero(fila.PorcentajeBonificado),
      fila.Cliente ?? "",
      proveedorTexto,
    ]);
  }
  return filas;
}

function armarLibroDinamicas({ mes, grupos, proveedorTexto = PROVEEDOR_TEXTO }) {
  const libro = XLSX.utils.book_new();
  const general = XLSX.utils.aoa_to_sheet([
    [`DINAMICA ${mes} ${TITULO_SUCURSAL}`],
    ...grupos.flatMap((grupo) => filasResumen(grupo)),
  ]);
  general["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }];
  XLSX.utils.book_append_sheet(libro, general, HOJA_GENERAL);

  for (const grupo of grupos) {
    XLSX.utils.book_append_sheet(
      libro,
      XLSX.utils.aoa_to_sheet(filasDetalle(grupo, proveedorTexto)),
      grupo.nombre
    );
  }

  return XLSX.write(libro, { type: "buffer", bookType: "xlsx" });
}

async function generarExcelDinamicas(sequelize, body) {
  const validacion = validarPedidoDinamicas(body);
  if (!validacion.ok) {
    const error = new Error(validacion.message);
    error.status = 400;
    throw error;
  }
  const datos = await consultarDinamicas(sequelize, validacion.pedido);
  return {
    buffer: armarLibroDinamicas(datos),
    filename: `reporte-dinamicas-mes-${datos.mes}.xlsx`,
  };
}

module.exports = {
  PROVEEDOR,
  SUCURSAL,
  PROVEEDOR_TEXTO,
  formatDate,
  formatFactura,
  rotuloMes,
  textoColumnaProveedor,
  validarPedidoDinamicas,
  consultarDinamicas,
  armarLibroDinamicas,
  generarExcelDinamicas,
};
