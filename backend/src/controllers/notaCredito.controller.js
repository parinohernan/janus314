const NotaCreditoCabeza = require("../models/notaCreditoCabeza.model");
const NotaCreditoItem = require("../models/notaCreditoItem.model");
const Articulo = require("../models/articulo.model");
const Cliente = require("../models/cliente.model");
const sequelize = require("../config/database");
const { Op, QueryTypes } = require("sequelize");
const { esAdminOSuperadm } = require("../middleware/vendedorRoles");

const DEV_PASSWORD = process.env.DEV_OPTIONS_PASSWORD || "tel0303456";
const TIPOS_NC_FISCAL = new Set(["NCA", "NCB", "NCC"]);
const numerosControlController = require("./numerosControl.controller");
const NotaCreditoService = require("../services/notaCredito.service");
const NotaCreditoValidator = require("../services/notaCreditoValidator.service");
const { aplicarBonificacionATotales } = require("../utils/bonificacionGeneral");
const { modeloPorConexion } = require("../utils/modeloPorConexion");
const {
  mapearItemPreventaANotaCredito,
  porcentajeBonificacionNcRapida,
} = require("../utils/ncRapidaPreventa");
const { calcularTotalesComprobante } = require("../templates/pdf/common/precioItem");
const { usaMatematicaExacta } = require("../utils/matematicaExacta");

function normalizarTipoFactura(tipo) {
  if (!tipo) return null;
  const tipoUpper = tipo.toUpperCase();
  if (tipoUpper === 'A') return 'FCA';
  if (tipoUpper === 'B') return 'FCB';
  if (tipoUpper === 'C') return 'FCC';
  if (tipoUpper === 'F') return 'PRF';
  return tipoUpper;
}

async function adjuntarVendedoresNotasCredito(items, dbConnection) {
  if (!items?.length) return [];

  const plainItems = items.map((row) => (row.toJSON ? row.toJSON() : { ...row }));
  const FacturaCabeza = dbConnection.model('FacturaCabeza');
  const Vendedor = dbConnection.model('Vendedor');

  FacturaCabeza.belongsTo(Vendedor, {
    foreignKey: 'VendedorCodigo',
    targetKey: 'Codigo',
  });

  for (const item of plainItems) {
    if (item.Vendedor?.Descripcion) continue;
    if (!item.factura_tipo || !item.factura_sucursal || !item.factura_numero) continue;

    const tipos = [...new Set([
      normalizarTipoFactura(item.factura_tipo),
      item.factura_tipo.toUpperCase(),
    ].filter(Boolean))];

    const factura = await FacturaCabeza.findOne({
      where: {
        DocumentoTipo: { [Op.in]: tipos },
        DocumentoSucursal: item.factura_sucursal,
        DocumentoNumero: item.factura_numero,
        FechaAnulacion: null,
      },
      include: [{ model: Vendedor, attributes: ['Codigo', 'Descripcion'] }],
    });

    if (factura?.Vendedor) {
      item.Vendedor = factura.Vendedor;
    }
  }

  return plainItems;
}

// Obtener listado de notas de crédito (con paginación y filtros)
exports.listarNotasCredito = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const offset = (page - 1) * limit;
    const tipo = req.query.tipo || null;
    const clienteCodigo = req.query.cliente || null;
    const vendedorCodigo = req.query.vendedor || null;
    const fechaDesde = req.query.fechaDesde || null;
    const fechaHasta = req.query.fechaHasta || null;
    const sucursal = req.query.sucursal || null;

    // Construir condiciones de filtrado
    const whereClause = {};

    if (tipo) whereClause.DocumentoTipo = tipo;
    if (clienteCodigo) whereClause.CodigoCliente = clienteCodigo;
    if (sucursal) whereClause.DocumentoSucursal = sucursal;

    if (fechaDesde && fechaHasta) {
      whereClause.Fecha = {
        [Op.between]: [fechaDesde, fechaHasta],
      };
    } else if (fechaDesde) {
      whereClause.Fecha = {
        [Op.gte]: fechaDesde,
      };
    } else if (fechaHasta) {
      whereClause.Fecha = {
        [Op.lte]: fechaHasta,
      };
    }
    
    console.log("whereClause", whereClause);

    // Definir los modelos para esta conexión
    const NotaCreditoCabezaEmpresa = modeloPorConexion(NotaCreditoCabeza, req.dbConnection, {
      modelName: "NotaCreditoCabezaListado",
      tableName: "notacreditocabeza",
      timestamps: false
    });

    const ClienteEmpresa = req.dbConnection.model('Cliente');
    const VendedorEmpresa = req.dbConnection.model('Vendedor');
    
    // Establecer asociaciones
    NotaCreditoCabezaEmpresa.belongsTo(ClienteEmpresa, {
      foreignKey: "CodigoCliente",
      targetKey: "Codigo",
    });
    NotaCreditoCabezaEmpresa.belongsTo(VendedorEmpresa, {
      foreignKey: "CodigoVendedor",
      targetKey: "Codigo",
    });

    // Consulta con join a cliente y vendedor
    const notasCredito = await NotaCreditoCabezaEmpresa.findAndCountAll({
      where: whereClause,
      attributes: [
        'DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero', 'Fecha', 
        'ImporteTotal', 'FechaAnulacion', 'afip_cae', 'afip_cae_vencimiento',
        'afip_cae_observaciones', 'CodigoCliente', 'CodigoVendedor',
        'factura_tipo', 'factura_sucursal', 'factura_numero'
      ],
      include: [
        {
          model: ClienteEmpresa,
          attributes: ["Codigo", "Descripcion"],
        },
        {
          model: VendedorEmpresa,
          attributes: ["Codigo", "Descripcion"],
        },
      ],
      order: [
        ["DocumentoSucursal", "DESC"],
        ["DocumentoTipo", "DESC"],
        ["DocumentoNumero", "DESC"],
      ],
      limit: vendedorCodigo ? 9999 : limit, // Si hay filtro de vendedor, traer todas para filtrar después
      offset: vendedorCodigo ? 0 : offset,
    });

    let itemsFiltrados = notasCredito.rows;
    let totalFiltrado = notasCredito.count;

    // Si hay filtro por vendedor, filtrar por facturas relacionadas
    if (vendedorCodigo) {
      const FacturaCabezaEmpresa = req.dbConnection.model('FacturaCabeza');
      
      // Obtener todas las facturas del vendedor para cachearlas
      const facturasVendedor = await FacturaCabezaEmpresa.findAll({
        where: {
          VendedorCodigo: vendedorCodigo,
          FechaAnulacion: null
        },
        attributes: ['DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero', 'VendedorCodigo'],
        raw: true
      });
      
      console.log(`Facturas del vendedor ${vendedorCodigo}: ${facturasVendedor.length}`);
      
      // Crear un mapa para búsqueda rápida
      const facturasMap = new Map();
      facturasVendedor.forEach(f => {
        // Clave exacta
        const claveExacta = `${f.DocumentoTipo}-${f.DocumentoSucursal}-${f.DocumentoNumero}`;
        facturasMap.set(claveExacta, f);
        
        // Clave normalizada (sin ceros a la izquierda)
        const claveNormalizada = `${f.DocumentoTipo}-${parseInt(f.DocumentoSucursal)}-${parseInt(f.DocumentoNumero)}`;
        facturasMap.set(claveNormalizada, f);
      });
      
      // Filtrar NC por vendedor de factura relacionada
      const ncFiltradas = [];
      for (const nc of notasCredito.rows) {
        if (nc.factura_tipo && nc.factura_sucursal && nc.factura_numero) {
          // Normalizar el tipo de factura
          const tipoNormalizado = normalizarTipoFactura(nc.factura_tipo);
          
          // Intentar diferentes combinaciones de búsqueda
          const claves = [
            // Con tipo normalizado, exacto
            `${tipoNormalizado}-${nc.factura_sucursal}-${nc.factura_numero}`,
            // Con tipo original, exacto
            `${nc.factura_tipo.toUpperCase()}-${nc.factura_sucursal}-${nc.factura_numero}`,
            // Con tipo normalizado, sin ceros
            `${tipoNormalizado}-${parseInt(nc.factura_sucursal)}-${parseInt(nc.factura_numero)}`
          ];
          
          let encontrada = false;
          for (const clave of claves) {
            if (facturasMap.has(clave)) {
              ncFiltradas.push(nc);
              encontrada = true;
              break;
            }
          }
          
          if (!encontrada) {
            console.log(`NC no encontrada: ${nc.DocumentoTipo}-${nc.DocumentoSucursal}-${nc.DocumentoNumero}, busca factura: ${nc.factura_tipo}-${nc.factura_sucursal}-${nc.factura_numero}`);
          }
        }
      }
      
      console.log(`NC filtradas por vendedor: ${ncFiltradas.length}`);
      
      itemsFiltrados = ncFiltradas;
      totalFiltrado = ncFiltradas.length;
      
      // Aplicar paginación manual
      const start = offset;
      const end = offset + limit;
      itemsFiltrados = ncFiltradas.slice(start, end);
    }

    const itemsRespuesta = await adjuntarVendedoresNotasCredito(itemsFiltrados, req.dbConnection);

    res.json({
      items: itemsRespuesta,
      meta: {
        totalItems: totalFiltrado,
        itemsPerPage: limit,
        currentPage: page,
        totalPages: Math.ceil(totalFiltrado / limit),
      },
    });
  } catch (error) {
    console.error("Error al listar notas de crédito:", error);
    res.status(500).json({
      success: false,
      message: "Error al obtener notas de crédito",
      error: error.message,
    });
  }
};

// Obtener detalle de una nota de crédito
exports.obtenerNotaCredito = async (req, res) => {
  try {
    const { tipo, sucursal, numero } = req.params;

    // Definir los modelos para esta conexión
    const NotaCreditoCabezaEmpresa = modeloPorConexion(NotaCreditoCabeza, req.dbConnection, {
      modelName: "NotaCreditoCabezaDetalle",
      tableName: "notacreditocabeza",
      timestamps: false
    });

    const NotaCreditoItemEmpresa = modeloPorConexion(NotaCreditoItem, req.dbConnection, {
      modelName: "NotaCreditoItemDetalle",
      tableName: "notacreditoitems",
      timestamps: false
    });
    
    const ClienteEmpresa = req.dbConnection.model('Cliente');
    const ArticuloEmpresa = req.dbConnection.model('Articulo');
    
    // Establecer asociaciones
    NotaCreditoCabezaEmpresa.belongsTo(ClienteEmpresa, {
      foreignKey: "CodigoCliente",
      targetKey: "Codigo",
    });
    
    NotaCreditoItemEmpresa.belongsTo(ArticuloEmpresa, {
      foreignKey: 'CodigoArticulo',
      targetKey: 'Codigo'
    });

    // Obtener encabezado
    const notaCredito = await NotaCreditoCabezaEmpresa.findOne({
      where: {
        DocumentoTipo: tipo,
        DocumentoSucursal: sucursal,
        DocumentoNumero: numero,
      },
      include: [
        {
          model: ClienteEmpresa,
          attributes: ["Codigo", "Descripcion", "CategoriaIva"],
        },
      ],
    });

    if (!notaCredito) {
      return res.status(404).json({
        success: false,
        message: "Nota de crédito no encontrada",
      });
    }

    // Obtener items manualmente
    const items = await NotaCreditoItemEmpresa.findAll({
      where: {
        DocumentoTipo: tipo,
        DocumentoSucursal: sucursal,
        DocumentoNumero: numero,
      },
      attributes: [
        'DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero',
        'CodigoArticulo', 'Cantidad', 'PrecioUnitario'
      ],
      include: [{ 
        model: ArticuloEmpresa,
        attributes: ['Codigo', 'Descripcion', 'UnidadVenta', 'Lista1', 'PorcentajeIVA1', 'PorcentajeIVA2']
      }],
    });

    // Obtener los códigos de artículos para buscarlos
    const codigosArticulos = items.map((item) => item.CodigoArticulo);

    // Buscar los artículos correspondientes
    const articulos = await ArticuloEmpresa.findAll({
      where: {
        Codigo: codigosArticulos,
      },
      raw: true,
    });

    // Crear un mapa de artículos por código para facilitar la búsqueda
    const articulosPorCodigo = {};
    articulos.forEach((articulo) => {
      articulosPorCodigo[articulo.Codigo] = articulo;
    });

    // Combinar los items con la información de artículos
    const itemsConArticulos = items.map((item) => {
      const articulo = articulosPorCodigo[item.CodigoArticulo] || null;
      return {
        ...item.get({ plain: true }),
        Articulo: articulo,
      };
    });

    res.json({
      success: true,
      data: {
        encabezado: notaCredito,
        items: itemsConArticulos,
      },
    });
  } catch (error) {
    console.error("Error al obtener detalle de nota de crédito:", error);
    res.status(500).json({
      success: false,
      message: "Error al obtener detalle de nota de crédito",
      error: error.message,
    });
  }
};

/**
 * Crea una nota de crédito RÁPIDA (tipo NCA, NCB o NCF) desde una preventa (devolución).
 * El comprobante asociado debe ser una factura de este cliente.
 */
exports.crearNotaCreditoRapidaDesdePreventa = async (req, res) => {
  try {
    const { preventaTipo, preventaSucursal, preventaNumero, FormaPagoCodigo, DocumentoTipo, FacturaReferencia } = req.body;
    if (!preventaTipo || !preventaSucursal || !preventaNumero) {
      return res.status(400).json({
        success: false,
        message: "Faltan datos de la preventa (preventaTipo, preventaSucursal, preventaNumero)",
      });
    }
    const tipoNC = (DocumentoTipo === "NCA" || DocumentoTipo === "NCB" || DocumentoTipo === "NCC" || DocumentoTipo === "NCF") ? DocumentoTipo : "NCF";
    if (!FacturaReferencia || !FacturaReferencia.tipo || !FacturaReferencia.sucursal || !FacturaReferencia.numero) {
      return res.status(400).json({
        success: false,
        message: "El comprobante asociado es obligatorio: debe seleccionar una factura del cliente.",
      });
    }

    const { PreventaCabeza, PreventaItem, Cliente, Articulo, DatosEmpresa, FacturaCabeza } = req.models;
    const dbConnection = req.dbConnection;

    // Obtener sucursal de la empresa
    const datosEmpresa = await DatosEmpresa.findOne({ raw: true });
    const sucursal = (datosEmpresa && datosEmpresa.Sucursal) ? String(datosEmpresa.Sucursal).trim() : "0001";
    const sucursalPadded = sucursal.padStart(4, "0");

    // Cargar preventa (cabeza + items)
    const preventaCabeza = await PreventaCabeza.findOne({
      where: {
        DocumentoTipo: preventaTipo,
        DocumentoSucursal: preventaSucursal,
        DocumentoNumero: preventaNumero,
      },
      include: [{ model: Cliente, attributes: ["Codigo", "Descripcion", "CategoriaIva"] }],
    });

    if (!preventaCabeza) {
      return res.status(404).json({
        success: false,
        message: "Preventa no encontrada",
      });
    }

    if (preventaCabeza.FechaAnulacion) {
      return res.status(400).json({
        success: false,
        message: "No se puede generar NC rápida desde una preventa anulada",
      });
    }

    const preventaItems = await PreventaItem.findAll({
      where: {
        DocumentoTipo: preventaTipo,
        DocumentoSucursal: preventaSucursal,
        DocumentoNumero: preventaNumero,
      },
      include: [{ model: Articulo, attributes: ["Codigo", "Descripcion", "PorcentajeIVA1"] }],
    });

    if (!preventaItems || preventaItems.length === 0) {
      return res.status(400).json({
        success: false,
        message: "La preventa no tiene ítems",
      });
    }

    const cabeza = preventaCabeza.get ? preventaCabeza.get({ plain: true }) : preventaCabeza;
    const cliente = cabeza.Cliente || {};

    // Validar que la factura de referencia sea de este cliente
    const facturaRef = FacturaReferencia;
    const asociacion = NotaCreditoValidator.validarComprobanteAsociado(
      tipoNC,
      facturaRef.tipo
    );
    if (!asociacion.isValid) {
      return res.status(400).json({
        success: false,
        message: asociacion.errors[0],
      });
    }
    if (asociacion.facturaTipo) {
      facturaRef.tipo = asociacion.facturaTipo;
    }

    const facturaAsociada = await FacturaCabeza.findOne({
      where: {
        DocumentoTipo: facturaRef.tipo,
        DocumentoSucursal: facturaRef.sucursal,
        DocumentoNumero: facturaRef.numero,
        ClienteCodigo: cabeza.ClienteCodigo,
      },
    });
    if (!facturaAsociada) {
      return res.status(400).json({
        success: false,
        message: "La factura seleccionada no corresponde al cliente de la preventa o no existe.",
      });
    }

    const origenItems = Array.isArray(req.body.Items) && req.body.Items.length
      ? req.body.Items
      : preventaItems.map((pi) => (pi.get ? pi.get({ plain: true }) : pi));
    let importeBruto = 0;
    let baseImponible1 = 0;
    let baseImponible2 = 0;
    const Items = origenItems.map((plain) => {
      const item = mapearItemPreventaANotaCredito(plain);
      const subtotal = item.Cantidad * item.PrecioUnitario;
      importeBruto += subtotal;
      if (item.PorcentajeIva === 21) baseImponible1 += subtotal;
      else if (item.PorcentajeIva === 10.5) baseImponible2 += subtotal;
      return item;
    });

    const porcentajeBonificacion = porcentajeBonificacionNcRapida({
      solicitado: req.body.PorcentajeBonificacion,
      preventa: cabeza,
    });
    const hoy = new Date().toISOString().slice(0, 10);
    const totalesConBonificacion = usaMatematicaExacta(hoy)
      ? calcularTotalesComprobante({
          items: Items,
          tipo: tipoNC,
          porcentajeBonificacion,
        })
      : aplicarBonificacionATotales(
          { importeBruto, baseImponible1, baseImponible2 },
          porcentajeBonificacion
        );

    const notaCreditoData = {
      DocumentoTipo: tipoNC,
      DocumentoSucursal: sucursalPadded,
      DocumentoNumero: "", // lo asigna el servicio
      Fecha: hoy,
      CodigoCliente: cabeza.ClienteCodigo,
      Cliente: { Codigo: cliente.Codigo, Descripcion: cliente.Descripcion, CategoriaIva: cliente.CategoriaIva },
      ListaNumero: String(cabeza.ListaNumero || "1"),
      ImporteBruto: totalesConBonificacion.ImporteBruto,
      PorcentajeBonificacion: porcentajeBonificacion,
      ImporteBonificado: totalesConBonificacion.ImporteBonificado,
      ImporteNeto: totalesConBonificacion.ImporteNeto,
      ImporteIva1: totalesConBonificacion.ImporteIva1,
      ImporteIva2: totalesConBonificacion.ImporteIva2,
      BaseImponible1: totalesConBonificacion.BaseImponible1,
      BaseImponible2: totalesConBonificacion.BaseImponible2,
      PorcentajeIva1: 21,
      PorcentajeIva2: 10.5,
      ImporteTotal: totalesConBonificacion.ImporteTotal,
      Observacion: (cabeza.Observacion || "") + (cabeza.Observacion ? " " : "") + `[NC rápida desde ${preventaTipo}-${preventaSucursal}-${preventaNumero}]`,
      PorStock: true,
      Items,
      FormaPagoCodigo: FormaPagoCodigo || "CC",
      CodigoVendedor: cabeza.VendedorCodigo || "1",
      factura_tipo: facturaRef.tipo,
      factura_sucursal: facturaRef.sucursal,
      factura_numero: facturaRef.numero,
    };

    const notaCreditoCreada = await NotaCreditoService.crearNotaCredito(notaCreditoData, dbConnection);

    // Marcar la preventa para que no siga pendiente (usada para devolución)
    await PreventaCabeza.update(
      {
        FacturaTipo: tipoNC,
        FacturaSucursal: notaCreditoCreada.DocumentoSucursal,
        FacturaNumero: notaCreditoCreada.DocumentoNumero,
      },
      {
        where: {
          DocumentoTipo: preventaTipo,
          DocumentoSucursal: preventaSucursal,
          DocumentoNumero: preventaNumero,
        },
      }
    );

    res.json({
      success: true,
      data: {
        ...notaCreditoCreada,
        factura_tipo: facturaRef.tipo,
        factura_sucursal: facturaRef.sucursal,
        factura_numero: facturaRef.numero,
      },
    });
  } catch (error) {
    console.error("Error al crear nota de crédito rápida desde preventa:", error);
    res.status(500).json({
      success: false,
      message: "Error al crear nota de crédito rápida",
      error: error.message,
    });
  }
};

// Crear nueva nota de crédito
exports.crearNotaCredito = async (req, res) => {
  try {
    console.log("notaCreditoData", req.body);
    const notaCreditoData = req.body;

    // Completar datos necesarios
    notaCreditoData.DocumentoNumero = notaCreditoData.DocumentoNumero
      ? notaCreditoData.DocumentoNumero.toString().padStart(8, "0")
      : null;

    // Si tiene referencia a factura, formatear los datos
    if (notaCreditoData.FacturaReferencia) {
      notaCreditoData.factura_tipo = notaCreditoData.FacturaReferencia.tipo;
      notaCreditoData.factura_sucursal = notaCreditoData.FacturaReferencia.sucursal;
      notaCreditoData.factura_numero = notaCreditoData.FacturaReferencia.numero;
      delete notaCreditoData.FacturaReferencia;
    }

    const asociacion = NotaCreditoValidator.validarComprobanteAsociado(
      notaCreditoData.DocumentoTipo,
      notaCreditoData.factura_tipo
    );
    if (!asociacion.isValid) {
      return res.status(400).json({
        success: false,
        message: asociacion.errors[0],
      });
    }
    if (asociacion.facturaTipo) {
      notaCreditoData.factura_tipo = asociacion.facturaTipo;
    }

    // Crear nota de crédito usando el servicio
    const notaCreditoCreada = await NotaCreditoService.crearNotaCredito(
      notaCreditoData,
      req.dbConnection
    );

    res.json({
      success: true,
      data: notaCreditoCreada,
    });
  } catch (error) {
    console.error("Error al crear nota de crédito:", error);
    res.status(500).json({
      success: false,
      message: "Error al crear nota de crédito",
      error: error.message,
    });
  }
};

// Anular nota de crédito
exports.anularNotaCredito = async (req, res) => {
  try {
    const { NotaCreditoCabeza, NotaCreditoItem, Articulo } = req.models;
    const sequelizeEmpresa = NotaCreditoCabeza.sequelize;
    const t = await sequelizeEmpresa.transaction();

    try {
      const { tipo, sucursal, numero } = req.params;

      // Verificar si la nota de crédito existe
      const notaCredito = await NotaCreditoCabeza.findOne({
      where: {
        DocumentoTipo: tipo,
        DocumentoSucursal: sucursal,
        DocumentoNumero: numero,
      },
      transaction: t,
    });

    if (!notaCredito) {
      await t.rollback();
      return res.status(404).json({
        success: false,
        message: "Nota de crédito no encontrada",
      });
    }

    // Verificar si ya está anulada
    if (notaCredito.FechaAnulacion) {
      await t.rollback();
      return res.status(400).json({
        success: false,
        message: "La nota de crédito ya se encuentra anulada",
      });
    }

    // Solo se pueden anular notas de crédito tipo F (NCF). NCA y NCB no se anulan.
    if (tipo !== "NCF") {
      await t.rollback();
      return res.status(400).json({
        success: false,
        message: "Solo se pueden anular notas de crédito tipo F (NCF). Las notas de crédito A y B no pueden anularse.",
      });
    }

    // Obtener ítems para restaurar stock si es necesario
    if (notaCredito.PorStock) {
      const items = await NotaCreditoItem.findAll({
        where: {
          DocumentoTipo: tipo,
          DocumentoSucursal: sucursal,
          DocumentoNumero: numero,
        },
        include: [{ model: Articulo }],
        transaction: t,
      });

      // Restaurar stock de artículos
      for (const item of items) {
        if (item.Articulo) {
          // Al anular nota de crédito, restamos el stock (ya que la NC había sumado)
          const nuevoStock =
            parseFloat(item.Articulo.Existencia) - parseFloat(item.Cantidad);
          await item.Articulo.update(
            { Existencia: nuevoStock },
            { transaction: t }
          );
        }
      }
    }

    // Marcar como anulada
    await notaCredito.update(
      {
        FechaAnulacion: new Date(),
      },
      { transaction: t }
    );

    // Actualizar la deuda del cliente
    const { Cliente } = req.models;
    const cliente = await Cliente.findByPk(notaCredito.CodigoCliente, { transaction: t });

    if (cliente) {
      // Al anular NC, restamos el saldo de NC no aplicado
      // esto no lo hacemos mas porque ya no se usa saldo.
      // Solo afecta el saldo disponible (ImporteTotal - ImporteUtilizado)
      const saldoDisponible = (notaCredito.ImporteTotal || 0) - (notaCredito.ImporteUtilizado || 0);
      // await cliente.update({
      //   SaldoNTCNoAplicado: Math.max(0, (cliente.SaldoNTCNoAplicado || 0) - saldoDisponible)
      // }, { transaction: t });
    }

      await t.commit();

      res.json({
        success: true,
        message: "Nota de crédito anulada correctamente",
      });
    } catch (error) {
      await t.rollback();
      throw error;
    }
  } catch (error) {
    console.error("Error al anular nota de crédito:", error);
    res.status(500).json({
      success: false,
      message: "Error al anular nota de crédito",
      error: error.message,
    });
  }
};

/**
 * Borra una NCA, NCB o NCC que todavía no tiene CAE.
 * Revierte stock y deuda, y rebobina el número si era el último emitido.
 */
exports.eliminarNotaCreditoSinCae = async (req, res) => {
  const {
    NotaCreditoCabeza,
    NotaCreditoItem,
    Articulo,
    MovimientoStock,
    NumerosControl,
    ReciboItem,
  } = req.models;
  const sequelizeEmpresa = NotaCreditoCabeza.sequelize;
  let transaction;

  try {
    if (!esAdminOSuperadm(req)) {
      return res.status(403).json({
        success: false,
        message: "Solo admin o superadmin pueden eliminar notas de crédito.",
      });
    }
    if (String(req.body?.password || "") !== DEV_PASSWORD) {
      return res.status(403).json({
        success: false,
        message: "Contraseña incorrecta.",
      });
    }

    const tipo = String(req.params.tipo || "").toUpperCase();
    const sucursal = String(req.params.sucursal || "");
    const numero = String(req.params.numero || "");
    if (!TIPOS_NC_FISCAL.has(tipo)) {
      return res.status(400).json({
        success: false,
        message: "Solo se pueden eliminar notas de crédito A, B o C sin CAE.",
      });
    }

    transaction = await sequelizeEmpresa.transaction();

    const nota = await NotaCreditoCabeza.findOne({
      where: {
        DocumentoTipo: tipo,
        DocumentoSucursal: sucursal,
        DocumentoNumero: numero,
      },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!nota) {
      await transaction.rollback();
      return res.status(404).json({
        success: false,
        message: "Nota de crédito no encontrada",
      });
    }
    if (nota.FechaAnulacion) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "La nota de crédito está anulada. No se elimina.",
      });
    }
    if (nota.afip_cae && String(nota.afip_cae).trim()) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "La nota de crédito ya tiene CAE. No se puede eliminar.",
      });
    }

    const imputada = await ReciboItem.findOne({
      where: {
        FacturaTipo: tipo,
        FacturaSucursal: nota.DocumentoSucursal,
        FacturaNumero: nota.DocumentoNumero,
      },
      transaction,
    });
    if (imputada) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "La nota de crédito está imputada en un recibo. No se puede eliminar.",
      });
    }

    const utilizado = Number(nota.ImporteUtilizado) || 0;
    const total = Number(nota.ImporteTotal) || 0;
    if (utilizado > 0.0005 && utilizado + 0.0005 < total) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "La nota de crédito está usada en parte. No se puede eliminar.",
      });
    }
    if (utilizado > total + 0.0005) {
      await transaction.rollback();
      return res.status(400).json({
        success: false,
        message: "El importe utilizado supera el total. No se puede eliminar.",
      });
    }

    const clave = {
      DocumentoTipo: tipo,
      DocumentoSucursal: nota.DocumentoSucursal,
      DocumentoNumero: nota.DocumentoNumero,
    };

    if (Number(nota.PorStock) === 1) {
      const items = await NotaCreditoItem.findAll({
        where: clave,
        attributes: ["CodigoArticulo", "Cantidad"],
        transaction,
      });
      for (const item of items) {
        const articulo = await Articulo.findByPk(item.CodigoArticulo, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!articulo) continue;
        const nuevoStock = parseFloat(articulo.Existencia) - parseFloat(item.Cantidad);
        await articulo.update({ Existencia: nuevoStock }, { transaction });
      }
      await MovimientoStock.destroy({ where: clave, transaction });
    }

    if (utilizado <= 0.0005) {
      await sequelizeEmpresa.query(
        `UPDATE t_clientes
            SET ImporteDeuda = COALESCE(ImporteDeuda, 0) + ?
          WHERE Codigo = ?`,
        {
          replacements: [total, nota.CodigoCliente],
          type: QueryTypes.UPDATE,
          transaction,
        }
      );
    }

    const columnasValores = await sequelizeEmpresa.query(
      `SELECT COLUMN_NAME AS columna
         FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'notacreditovalores'
          AND COLUMN_NAME IN ('DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero')`,
      { type: QueryTypes.SELECT, transaction }
    );
    if (columnasValores.length === 3) {
      await sequelizeEmpresa.query(
        `DELETE FROM notacreditovalores
          WHERE DocumentoTipo = ? AND DocumentoSucursal = ? AND DocumentoNumero = ?`,
        { replacements: [tipo, nota.DocumentoSucursal, nota.DocumentoNumero], transaction }
      );
    }

    await NotaCreditoItem.destroy({ where: clave, transaction });
    await nota.destroy({ transaction });

    let numeroRebobinado = false;
    const numeroEntero = parseInt(String(nota.DocumentoNumero), 10);
    const control = await NumerosControl.findOne({
      where: { Codigo: tipo, Sucursal: nota.DocumentoSucursal },
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (
      control &&
      Number.isFinite(numeroEntero) &&
      Number(control.NumeroProximo) - 1 === numeroEntero
    ) {
      await control.update({ NumeroProximo: numeroEntero }, { transaction });
      numeroRebobinado = true;
    }

    await transaction.commit();
    res.json({
      success: true,
      numeroRebobinado,
      message: numeroRebobinado
        ? "Nota de crédito eliminada. El número volvió atrás."
        : "Nota de crédito eliminada. El contador no cambió porque no era el último número emitido.",
    });
  } catch (error) {
    if (transaction) {
      try {
        await transaction.rollback();
      } catch (_) {
        /* ya cerrada */
      }
    }
    console.error("Error al eliminar nota de crédito sin CAE:", error);
    res.status(500).json({
      success: false,
      message: "Error al eliminar la nota de crédito",
      error: error.message,
    });
  }
};

const FACTURA_ASOCIADA_POR_NC = {
  NCA: "FCA",
  NCB: "FCB",
  NCC: "FCC",
};

function padSucursal(valor) {
  const digitos = String(valor || "").replace(/\D/g, "");
  if (!digitos) return "";
  return digitos.padStart(4, "0").slice(-4);
}

function padNumeroComprobante(valor) {
  const digitos = String(valor || "").replace(/\D/g, "");
  if (!digitos) return "";
  return digitos.padStart(8, "0").slice(-8);
}

/** Guarda factura_tipo/sucursal/numero en la NC (CbteAsoc para AFIP vía grabar-cae). */
exports.actualizarComprobanteAsociado = async (req, res) => {
  try {
    const { NotaCreditoCabeza } = req.models;
    const { tipo, sucursal, numero } = req.params;
    const body = req.body || {};
    const ref = body.FacturaReferencia || body;

    const ncTipo = String(tipo || "").toUpperCase();
    if (!FACTURA_ASOCIADA_POR_NC[ncTipo]) {
      return res.status(400).json({
        success: false,
        message: "Solo aplica a notas de crédito A, B o C (NCA, NCB, NCC).",
      });
    }

    const facturaTipoRaw = ref.tipo || ref.factura_tipo;
    const facturaSucursalRaw = ref.sucursal || ref.factura_sucursal;
    const facturaNumeroRaw = ref.numero || ref.factura_numero;

    const facturaTipo = normalizarTipoFactura(facturaTipoRaw);
    const facturaSucursal = padSucursal(facturaSucursalRaw);
    const facturaNumero = padNumeroComprobante(facturaNumeroRaw);

    if (!facturaTipo || !facturaSucursal || !facturaNumero) {
      return res.status(400).json({
        success: false,
        message: "Indique tipo, punto de venta y número de la factura asociada.",
      });
    }

    const facturaEsperada = FACTURA_ASOCIADA_POR_NC[ncTipo];
    if (facturaTipo !== facturaEsperada) {
      return res.status(400).json({
        success: false,
        message: `Para una ${ncTipo} la factura asociada debe ser ${facturaEsperada}.`,
      });
    }

    const notaCredito = await NotaCreditoCabeza.findOne({
      where: {
        DocumentoTipo: ncTipo,
        DocumentoSucursal: sucursal,
        DocumentoNumero: numero,
      },
    });

    if (!notaCredito) {
      return res.status(404).json({
        success: false,
        message: "Nota de crédito no encontrada",
      });
    }

    if (notaCredito.FechaAnulacion) {
      return res.status(400).json({
        success: false,
        message: "No se puede modificar una nota de crédito anulada",
      });
    }

    if (notaCredito.afip_cae && String(notaCredito.afip_cae).trim()) {
      return res.status(400).json({
        success: false,
        message: "La nota de crédito ya tiene CAE; no se puede cambiar el comprobante asociado.",
      });
    }

    await notaCredito.update({
      factura_tipo: facturaTipo,
      factura_sucursal: facturaSucursal,
      factura_numero: facturaNumero,
    });

    res.json({
      success: true,
      message: "Comprobante asociado actualizado",
      data: {
        factura_tipo: facturaTipo,
        factura_sucursal: facturaSucursal,
        factura_numero: facturaNumero,
      },
    });
  } catch (error) {
    console.error("Error al actualizar comprobante asociado:", error);
    res.status(500).json({
      success: false,
      message: "Error al actualizar comprobante asociado",
      error: error.message,
    });
  }
};

// Actualizar vendedor de una nota de crédito
exports.actualizarVendedorNotaCredito = async (req, res) => {
  try {
    const { NotaCreditoCabeza, Vendedor } = req.models;
    const { tipo, sucursal, numero } = req.params;
    const codigoVendedor = (req.body?.CodigoVendedor || '').trim();

    if (!codigoVendedor) {
      return res.status(400).json({
        success: false,
        message: 'Debe indicar un vendedor',
      });
    }

    const vendedor = await Vendedor.findByPk(codigoVendedor);
    if (!vendedor) {
      return res.status(400).json({
        success: false,
        message: 'El vendedor seleccionado no existe',
      });
    }

    NotaCreditoCabeza.belongsTo(Vendedor, {
      foreignKey: 'CodigoVendedor',
      targetKey: 'Codigo',
    });

    const notaCredito = await NotaCreditoCabeza.findOne({
      where: {
        DocumentoTipo: tipo,
        DocumentoSucursal: sucursal,
        DocumentoNumero: numero,
      },
    });

    if (!notaCredito) {
      return res.status(404).json({
        success: false,
        message: 'Nota de crédito no encontrada',
      });
    }

    if (notaCredito.FechaAnulacion) {
      return res.status(400).json({
        success: false,
        message: 'No se puede modificar el vendedor de una nota de crédito anulada',
      });
    }

    if (notaCredito.CodigoVendedor === codigoVendedor) {
      return res.status(400).json({
        success: false,
        message: 'La nota de crédito ya tiene asignado ese vendedor',
      });
    }

    await notaCredito.update({ CodigoVendedor: codigoVendedor });

    const actualizada = await NotaCreditoCabeza.findOne({
      where: {
        DocumentoTipo: tipo,
        DocumentoSucursal: sucursal,
        DocumentoNumero: numero,
      },
      attributes: [
        'DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero',
        'CodigoVendedor', 'FechaAnulacion',
      ],
      include: [
        {
          model: Vendedor,
          attributes: ['Codigo', 'Descripcion'],
        },
      ],
    });

    res.json({
      success: true,
      message: 'Vendedor actualizado correctamente',
      data: actualizada,
    });
  } catch (error) {
    console.error('Error al actualizar vendedor de nota de crédito:', error);
    res.status(500).json({
      success: false,
      message: 'Error al actualizar el vendedor',
      error: error.message,
    });
  }
};

// Obtener próximo número de nota de crédito
exports.obtenerProximoNumero = async (req, res) => {
  try {
    const { tipo, sucursal } = req.params;
    
    // Validar parámetros
    if (!tipo || !sucursal) {
      return res.status(400).json({
        success: false,
        message: "Tipo y sucursal son requeridos"
      });
    }

    // Obtener próximo número usando el controlador de números de control
    const proximoNumero = await numerosControlController.obtenerProximoNumeroDirecto(
      tipo,
      sucursal,
      req.models
    );

    res.json({
      success: true,
      data: proximoNumero
    });
  } catch (error) {
    console.error("Error al obtener próximo número:", error);
    res.status(500).json({
      success: false,
      message: "Error al obtener próximo número",
      error: error.message
    });
  }
};
