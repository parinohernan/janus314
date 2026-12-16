const TIPO_CUIT = "80";
const TIPO_DNI = "96";
const TIPO_SIN_IDENTIFICAR = "99";

function soloDigitos(valor) {
  return String(valor || "").replace(/\D/g, "");
}

function categoriaEsConsumidorFinal(codigo, descripcion) {
  const c = String(codigo || "").trim().toUpperCase();
  if (c === "F") return true;
  return /consumidor\s*final/i.test(String(descripcion || ""));
}

/**
 * CUIT (80) y CUIL (86) exigen 11 dígitos.
 * DNI (96) exige 7 u 8 dígitos y solo aplica a consumidor final.
 */
function validarDocumentoCliente({ tipoDocumento, cuit, esConsumidorFinal }) {
  const tipo = String(tipoDocumento || TIPO_CUIT).trim() || TIPO_CUIT;
  const numero = soloDigitos(cuit);

  if (tipo === TIPO_DNI) {
    if (!esConsumidorFinal) {
      return {
        ok: false,
        message: "El DNI solo puede usarse en un cliente consumidor final.",
        campo: "TipoDocumento",
      };
    }
    if (!/^\d{7,8}$/.test(numero)) {
      return {
        ok: false,
        message: "El DNI debe tener 7 u 8 dígitos.",
        campo: "Cuit",
      };
    }
    return { ok: true, tipoDocumento: TIPO_DNI, cuit: numero };
  }

  if (tipo === TIPO_SIN_IDENTIFICAR) {
    return {
      ok: true,
      tipoDocumento: TIPO_SIN_IDENTIFICAR,
      cuit: numero || null,
    };
  }

  if (!/^\d{11}$/.test(numero)) {
    return {
      ok: false,
      message: "El CUIT es obligatorio y debe tener 11 dígitos.",
      campo: "Cuit",
    };
  }

  return { ok: true, tipoDocumento: tipo, cuit: numero };
}

/**
 * Factura A o B: el cliente tiene que tener tipo 80 (CUIT de 11) o 96 (DNI de 7 u 8).
 * Devuelve el mensaje para el usuario, o null si los datos alcanzan.
 */
function mensajeDatosLegalesFactura(cliente) {
  const tipo = String(cliente?.TipoDocumento || "").trim();
  const numero = String(cliente?.Cuit || "").replace(/\D/g, "");

  if (!tipo) {
    return "El cliente no tiene tipo de documento. Actualizá la ficha del cliente antes de emitir la factura.";
  }
  if (tipo === TIPO_CUIT || tipo === "86") {
    if (!/^\d{11}$/.test(numero)) {
      return "El CUIT del cliente debe tener 11 dígitos. Actualizá la ficha del cliente antes de emitir la factura.";
    }
    return null;
  }
  if (tipo === TIPO_DNI) {
    if (!/^\d{7,8}$/.test(numero)) {
      return "El DNI del cliente debe tener 7 u 8 dígitos. Actualizá la ficha del cliente antes de emitir la factura.";
    }
    return null;
  }
  return "El cliente debe tener CUIT o DNI como tipo de documento. Actualizá la ficha del cliente antes de emitir la factura.";
}

module.exports = {
  TIPO_CUIT,
  TIPO_DNI,
  categoriaEsConsumidorFinal,
  validarDocumentoCliente,
  mensajeDatosLegalesFactura,
};
