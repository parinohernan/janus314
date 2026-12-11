const XLSX = require("xlsx");
const {
  formatDate,
  formatFactura,
  rotuloMes,
  textoColumnaProveedor,
  validarPedidoDinamicas,
  armarLibroDinamicas,
} = require("../services/informeDinamicas.service");

describe("formatDate", () => {
  it("escribe el día sin ceros a la izquierda", () => {
    expect(formatDate("2026-10-01")).toBe("2026-10-1");
    expect(formatDate("2026-10-01 00:00:00")).toBe("2026-10-1");
  });

  it("toma el día en hora Argentina", () => {
    expect(formatDate(new Date("2026-10-01T02:30:00.000Z"))).toBe("2026-9-30");
    expect(formatDate(new Date("2026-10-01T03:00:00.000Z"))).toBe("2026-10-1");
  });
});

describe("formatFactura", () => {
  it("une tipo, sucursal y número", () => {
    expect(formatFactura("FAC", "0003", "00000012")).toBe("FAC-0003-00000012");
  });
});

describe("rotuloMes", () => {
  it("arma el mes en minúsculas a partir de la fecha desde", () => {
    expect(rotuloMes("2026-10-01")).toBe("octubre-2026");
  });
});

describe("textoColumnaProveedor", () => {
  it("mantiene GRUPO FAMILIA para LF y usa la descripción del resto", () => {
    expect(textoColumnaProveedor("LF", "LA FAMILIA")).toBe("GRUPO FAMILIA");
    expect(textoColumnaProveedor("ACME", "Acme S.A.")).toBe("Acme S.A.");
  });
});

describe("validarPedidoDinamicas", () => {
  const pedido = {
    fechaDesde: "2026-10-01",
    fechaHasta: "2026-10-31",
    grupos: [
      { nombre: "Nosotras", codigosProveedor: ["107260"] },
      { nombre: "Calipso", codigosProveedor: ["105104"] },
    ],
  };

  it("acepta dos grupos distintos y toma LF si no eligen proveedor", () => {
    const resultado = validarPedidoDinamicas(pedido);
    expect(resultado.ok).toBe(true);
    expect(resultado.pedido.proveedor).toBe("LF");
  });

  it("rechaza un producto en los dos grupos", () => {
    const invalido = validarPedidoDinamicas({
      ...pedido,
      grupos: [
        { nombre: "Nosotras", codigosProveedor: ["107260"] },
        { nombre: "Calipso", codigosProveedor: ["107260"] },
      ],
    });
    expect(invalido.ok).toBe(false);
  });
});

describe("armarLibroDinamicas", () => {
  const buffer = armarLibroDinamicas({
    mes: "octubre-2026",
    grupos: [
      {
        nombre: "Nosotras",
        resumen: [
          {
            CodigoDelProveedor: "107260",
            Descripcion: "Toallitas",
            PrecioLista: 100.5,
            CantidadTotal: 4,
            PromedioPorcentajeBonificado: 10,
          },
        ],
        detalle: [
          {
            Fecha: "2026-10-01",
            DocumentoTipo: "FAC",
            DocumentoSucursal: "0003",
            DocumentoNumero: "00000012",
            Codigo: "ART1",
            Descripcion: "Toallitas",
            Cantidad: 2,
            PorcentajeBonificado: 10,
            Cliente: "Kiosco",
          },
        ],
      },
      {
        nombre: "Calipso",
        resumen: [],
        detalle: [],
      },
    ],
  });
  const libro = XLSX.read(buffer, { type: "buffer" });

  it("crea la hoja general y una hoja por grupo, en ese orden", () => {
    expect(libro.SheetNames).toEqual(["Dinamica", "Nosotras", "Calipso"]);
  });

  it("arma la hoja general como el script", () => {
    const general = libro.Sheets.Dinamica;
    expect(general.A1.v).toBe("DINAMICA octubre-2026 SUC. OSVALDO NOVAK");
    expect(general["!merges"]).toEqual([{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }]);

    const filas = XLSX.utils.sheet_to_json(general, { header: 1, defval: "" });
    expect(filas[1][0]).toBe("Dinamica Nosotras");
    expect(filas[1].slice(1).every((celda) => celda === "")).toBe(true);
    expect(filas[2]).toEqual([
      "Codigo",
      "Descripcion",
      "Precio",
      "Cantidad",
      "% bonificado",
      "Total",
    ]);
    expect(filas[3]).toEqual(["107260", "Toallitas", 100.5, 4, 10, ""]);
    expect(filas[4][0]).toBe("Dinamica Calipso");
    expect(filas[4].slice(1).every((celda) => celda === "")).toBe(true);
    expect(filas[5]).toEqual([
      "Codigo",
      "Descripcion",
      "Precio",
      "Cantidad",
      "% bonificado",
      "Total",
    ]);
  });

  it("arma el detalle con fecha, factura y proveedor fijos", () => {
    const filas = XLSX.utils.sheet_to_json(libro.Sheets.Nosotras, {
      header: 1,
      defval: "",
    });
    expect(filas[0]).toEqual([
      "Fecha",
      "Fac",
      "Codigo",
      "Descripcion",
      "Cantidad",
      "% bonificado",
      "Cliente",
      "Proveedor",
    ]);
    expect(filas[1]).toEqual([
      "2026-10-1",
      "FAC-0003-00000012",
      "ART1",
      "Toallitas",
      2,
      10,
      "Kiosco",
      "GRUPO FAMILIA",
    ]);

    const calipso = XLSX.utils.sheet_to_json(libro.Sheets.Calipso, {
      header: 1,
      defval: "",
    });
    expect(calipso).toEqual([filas[0]]);
  });
});
