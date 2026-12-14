/**
 * Servicio para validar datos de notas de crédito
 */

/** NCA, NCB y NCC solo pueden asociarse a la factura de la misma letra. NCF acepta cualquiera. */
const FACTURA_POR_NC = {
  NCA: "FCA",
  NCB: "FCB",
  NCC: "FCC",
};

const ALIAS_COMPROBANTE = {
  A: "FCA",
  B: "FCB",
  C: "FCC",
  F: "PRF",
};

function normalizarTipoComprobante(tipo) {
  if (tipo == null || String(tipo).trim() === "") return "";
  const upper = String(tipo).trim().toUpperCase();
  return ALIAS_COMPROBANTE[upper] || upper;
}

const NotaCreditoValidator = {
  FACTURA_POR_NC,

  normalizarTipoComprobante,

  /**
   * NCA/NCB/NCC exigen una factura de la misma letra.
   * NCF acepta cualquier comprobante, o ninguno.
   */
  validarComprobanteAsociado(documentoTipo, facturaTipo) {
    const tipoNc = String(documentoTipo || "").trim().toUpperCase();
    const esperada = FACTURA_POR_NC[tipoNc];
    if (!esperada) {
      const normalizado = normalizarTipoComprobante(facturaTipo);
      return {
        isValid: true,
        errors: [],
        facturaTipo: normalizado || null,
      };
    }

    const tipo = normalizarTipoComprobante(facturaTipo);
    const letra = esperada.slice(-1);
    if (!tipo) {
      return {
        isValid: false,
        errors: [
          `La nota de crédito ${letra} debe asociarse a una factura ${letra} (${esperada}).`,
        ],
      };
    }
    if (tipo !== esperada) {
      return {
        isValid: false,
        errors: [
          `Para una nota de crédito ${letra} el comprobante asociado debe ser una factura ${letra} (${esperada}).`,
        ],
      };
    }
    return { isValid: true, errors: [], facturaTipo: tipo };
  },

  /**
   * Valida que los datos de la nota de crédito sean correctos
   * @param {Object} notaCreditoData - Datos de la nota de crédito a validar
   * @returns {Object} - Resultado de la validación
   */
  validarNotaCredito(notaCreditoData) {
    const errors = [];

    // Validar campos obligatorios
    if (!notaCreditoData.DocumentoTipo) {
      errors.push("El tipo de documento es obligatorio");
    }

    if (!notaCreditoData.DocumentoSucursal) {
      errors.push("La sucursal es obligatoria");
    }

    if (!notaCreditoData.CodigoCliente) {
      errors.push("El código de cliente es obligatorio");
    }

    if (!notaCreditoData.Fecha) {
      errors.push("La fecha es obligatoria");
    }

    // Validar items
    if (
      !notaCreditoData.Items ||
      !Array.isArray(notaCreditoData.Items) ||
      notaCreditoData.Items.length === 0
    ) {
      errors.push("Debe incluir al menos un ítem en la nota de crédito");
    } else {
      // Validar cada item
      notaCreditoData.Items.forEach((item, index) => {
        if (!item.CodigoArticulo) {
          errors.push(`El ítem ${index + 1} debe tener un código de artículo`);
        }
        if (!item.Cantidad || item.Cantidad <= 0) {
          errors.push(`El ítem ${index + 1} debe tener una cantidad válida`);
        }
        if (!Number.isFinite(Number(item.PrecioUnitario))) {
          errors.push(
            `El ítem ${index + 1} debe tener un precio unitario válido`
          );
        }
      });
    }

    const tipoAsociado =
      notaCreditoData.factura_tipo || notaCreditoData.FacturaReferencia?.tipo;
    const asociacion = this.validarComprobanteAsociado(
      notaCreditoData.DocumentoTipo,
      tipoAsociado
    );
    if (!asociacion.isValid) {
      errors.push(...asociacion.errors);
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  },
};

module.exports = NotaCreditoValidator;
