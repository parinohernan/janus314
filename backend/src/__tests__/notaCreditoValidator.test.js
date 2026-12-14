const NotaCreditoValidator = require("../services/notaCreditoValidator.service");

const base = {
  DocumentoTipo: "NCB",
  DocumentoSucursal: "0004",
  CodigoCliente: "1",
  Fecha: "2026-09-23",
  factura_tipo: "FCB",
};

describe("NotaCreditoValidator", () => {
  test("acepta PrecioUnitario negativo para anular una factura mal cargada", () => {
    const { isValid, errors } = NotaCreditoValidator.validarNotaCredito({
      ...base,
      Items: [
        { CodigoArticulo: "30028", Cantidad: 10, PrecioUnitario: -1.51 },
        { CodigoArticulo: "30059", Cantidad: 16, PrecioUnitario: 793.39 },
      ],
    });
    expect(isValid).toBe(true);
    expect(errors).toEqual([]);
  });

  test("rechaza PrecioUnitario ausente o no numérico", () => {
    const { isValid, errors } = NotaCreditoValidator.validarNotaCredito({
      ...base,
      Items: [{ CodigoArticulo: "30028", Cantidad: 10 }],
    });
    expect(isValid).toBe(false);
    expect(errors.some((e) => e.includes("precio unitario"))).toBe(true);
  });

  test("NCA, NCB y NCC exigen la factura de la misma letra", () => {
    expect(
      NotaCreditoValidator.validarComprobanteAsociado("NCA", "FCA").isValid
    ).toBe(true);
    expect(
      NotaCreditoValidator.validarComprobanteAsociado("NCB", "B").facturaTipo
    ).toBe("FCB");
    expect(
      NotaCreditoValidator.validarComprobanteAsociado("NCC", "FCC").isValid
    ).toBe(true);

    const sinFactura = NotaCreditoValidator.validarComprobanteAsociado("NCA", "");
    expect(sinFactura.isValid).toBe(false);
    expect(sinFactura.errors[0]).toMatch(/factura A/);

    const otraLetra = NotaCreditoValidator.validarComprobanteAsociado("NCB", "FCA");
    expect(otraLetra.isValid).toBe(false);
    expect(otraLetra.errors[0]).toMatch(/factura B/);

    const prefactura = NotaCreditoValidator.validarComprobanteAsociado("NCC", "PRF");
    expect(prefactura.isValid).toBe(false);
  });

  test("NCF acepta cualquier comprobante, o ninguno", () => {
    for (const tipo of ["FCA", "FCB", "FCC", "PRF", "TKB", "A", ""]) {
      expect(
        NotaCreditoValidator.validarComprobanteAsociado("NCF", tipo).isValid
      ).toBe(true);
    }
    expect(
      NotaCreditoValidator.validarComprobanteAsociado("NCF", "A").facturaTipo
    ).toBe("FCA");
  });
});
