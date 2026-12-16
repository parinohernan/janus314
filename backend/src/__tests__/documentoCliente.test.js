const {
  validarDocumentoCliente,
  categoriaEsConsumidorFinal,
  mensajeDatosLegalesFactura,
} = require("../utils/documentoCliente");

describe("documento del cliente", () => {
  test("reconoce consumidor final por código F o por la descripción", () => {
    expect(categoriaEsConsumidorFinal("F", "Otra")).toBe(true);
    expect(categoriaEsConsumidorFinal("CF", "Consumidor Final")).toBe(true);
    expect(categoriaEsConsumidorFinal("I", "Responsable Inscripto")).toBe(false);
  });

  test("el CUIT sigue exigiendo 11 dígitos", () => {
    expect(
      validarDocumentoCliente({
        tipoDocumento: "80",
        cuit: "20123456786",
        esConsumidorFinal: false,
      })
    ).toMatchObject({ ok: true, tipoDocumento: "80", cuit: "20123456786" });

    const corto = validarDocumentoCliente({
      tipoDocumento: "80",
      cuit: "12345678",
      esConsumidorFinal: true,
    });
    expect(corto.ok).toBe(false);
    expect(corto.message).toMatch(/11 dígitos/);
  });

  test("el DNI solo es válido para consumidor final y con 7 u 8 dígitos", () => {
    expect(
      validarDocumentoCliente({
        tipoDocumento: "96",
        cuit: "12345678",
        esConsumidorFinal: true,
      })
    ).toMatchObject({ ok: true, tipoDocumento: "96", cuit: "12345678" });

    const noFinal = validarDocumentoCliente({
      tipoDocumento: "96",
      cuit: "12345678",
      esConsumidorFinal: false,
    });
    expect(noFinal.ok).toBe(false);
    expect(noFinal.message).toMatch(/consumidor final/);

    const largo = validarDocumentoCliente({
      tipoDocumento: "96",
      cuit: "20123456786",
      esConsumidorFinal: true,
    });
    expect(largo.ok).toBe(false);
    expect(largo.message).toMatch(/7 u 8/);
  });

  test("una factura A o B exige tipo de documento y número con formato", () => {
    expect(mensajeDatosLegalesFactura({ TipoDocumento: "80", Cuit: "20-12345678-6" })).toBeNull();
    expect(mensajeDatosLegalesFactura({ TipoDocumento: "96", Cuit: "12345678" })).toBeNull();
    expect(mensajeDatosLegalesFactura({ TipoDocumento: "", Cuit: "20123456786" })).toMatch(/tipo de documento/);
    expect(mensajeDatosLegalesFactura({ TipoDocumento: "80", Cuit: "123" })).toMatch(/11 dígitos/);
    expect(mensajeDatosLegalesFactura({ TipoDocumento: "96", Cuit: "20123456786" })).toMatch(/7 u 8/);
    expect(mensajeDatosLegalesFactura({ TipoDocumento: "99", Cuit: "" })).toMatch(/CUIT o DNI/);
  });
});
