const { DataTypes } = require('sequelize');
const CajaCabezaModel = require('../models/cajaCabeza.model');
const CajaMovimientosModel = require('../models/cajaMovimientos.model');
const CajaArqueoDetalleModel = require('../models/cajaArqueoDetalle.model');
const NotaCreditoCabezaModel = require('../models/notaCreditoCabeza.model');
const NotaCreditoItemModel = require('../models/notaCreditoItem.model');
const { modeloPorConexion } = require('./modeloPorConexion');

const initializeModels = (sequelize) => {
  const CajaCabeza = modeloPorConexion(CajaCabezaModel, sequelize, {
    tableName: 'caja_cabeza_new',
    timestamps: false,
  });

  const CajaMovimientos = modeloPorConexion(CajaMovimientosModel, sequelize, {
    tableName: 'caja_movimientos',
    timestamps: false,
  });

  const CajaArqueoDetalle = modeloPorConexion(CajaArqueoDetalleModel, sequelize, {
    tableName: 'caja_arqueo_detalle',
    timestamps: false,
  });

  // Definir modelo Provincia
  const Provincia = sequelize.define('Provincia', {
    Codigo: {
      type: DataTypes.STRING(20),
      primaryKey: true,
      allowNull: false
    },
    Descripcion: {
      type: DataTypes.STRING(50),
      allowNull: true
    }
  }, {
    tableName: 't_provincias',
    timestamps: false
  });

  // Definir modelo Localidad
  const Localidad = sequelize.define('Localidad', {
    Codigo: {
      type: DataTypes.STRING(20),
      primaryKey: true,
      allowNull: false
    },
    Descripcion: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    Provincia: {
      type: DataTypes.STRING(20),
      allowNull: false,
      references: {
        model: 'Provincia',
        key: 'Codigo'
      }
    }
  }, {
    tableName: 't_codigospostales',
    timestamps: false
  });

  // Definir modelo Articulo
  const Articulo = sequelize.define('Articulo', {
    Codigo: {
      type: DataTypes.STRING(20),
      primaryKey: true,
      allowNull: false
    },
    Descripcion: {
      type: DataTypes.STRING(100),
      allowNull: false
    },
    Existencia: {
      type: DataTypes.DECIMAL(18, 2),
      allowNull: true
    },
    ExistenciaMinima: {
      type: DataTypes.DECIMAL(18, 2),
      allowNull: true,
      defaultValue: 0
    },
    ExistenciaMaxima: {
      type: DataTypes.DECIMAL(18, 2),
      allowNull: true,
      defaultValue: 0
    },
    PrecioCosto: {
      type: DataTypes.DECIMAL(18, 2),
      allowNull: true
    },
    PrecioCostoMasImp: {
      type: DataTypes.DECIMAL(18, 2),
      allowNull: true,
      defaultValue: 0
    },
    FechaActualizacionCosto: {
      type: DataTypes.DATE,
      allowNull: true
    },
    UnidadVenta: {
      type: DataTypes.CHAR(3),
      allowNull: true
    },
    PorcentajeIVA1: {
      type: DataTypes.DECIMAL(5, 2),
      allowNull: true
    },
    PorcentajeIVA2: {
      type: DataTypes.DECIMAL(5, 2),
      allowNull: true,
      defaultValue: 0
    },
    // % de ganancia; la columna real es DOUBLE y se guarda con 6 decimales
    Lista1: {
      type: DataTypes.DOUBLE,
      allowNull: true
    },
    Lista2: {
      type: DataTypes.DOUBLE,
      allowNull: true
    },
    Lista3: {
      type: DataTypes.DOUBLE,
      allowNull: true
    },
    Lista4: {
      type: DataTypes.DOUBLE,
      allowNull: true
    },
    Lista5: {
      type: DataTypes.DOUBLE,
      allowNull: true
    },
    ProveedorCodigo: {
      type: DataTypes.STRING(20),
      allowNull: true
    },
    RubroCodigo: {
      type: DataTypes.STRING(20),
      allowNull: true
    },
    Peso: {
      type: DataTypes.DECIMAL(18, 2),
      allowNull: true,
      defaultValue: 0
    },
    SiempreSeDescarga: {
      type: DataTypes.TINYINT.UNSIGNED,
      allowNull: true,
      defaultValue: 0
    },
    Iva2SobreNeto: {
      type: DataTypes.TINYINT,
      allowNull: true,
      defaultValue: 0
    },
    PorcentajeVendedor: {
      type: DataTypes.DECIMAL(18, 2),
      allowNull: true
    },
    DescuentoXCantidad: {
      type: DataTypes.STRING(245),
      allowNull: true,
      defaultValue: '0'
    },
    SeVende: {
      type: DataTypes.TINYINT,
      allowNull: true,
      defaultValue: 1
    },
    Activo: {
      type: DataTypes.TINYINT,
      defaultValue: 1
    },
    EnviadoACentral: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 0
    },
    RequiereFrio: {
      type: DataTypes.TINYINT,
      allowNull: true,
      defaultValue: 0
    },
    FamiliaCodigo: {
      type: DataTypes.STRING(2),
      allowNull: true
    },
    SubFamiliaCodigo: {
      type: DataTypes.STRING(4),
      allowNull: true
    },
    UbicacionDeposito: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    CodigoBarras: {
      type: DataTypes.STRING(20),
      allowNull: true
    },
    ProveedorArticuloCodigo: {
      type: DataTypes.STRING(20),
      allowNull: true,
      defaultValue: ' '
    },
    EsCompuesto: {
      type: DataTypes.TINYINT,
      allowNull: false,
      defaultValue: 0
    },
    UV_OrdenDeEntrega: {
      type: DataTypes.CHAR(3),
      allowNull: true
    },
    UnidadesPorBulto: {
      type: DataTypes.INTEGER,
      allowNull: true
    }
  }, {
    tableName: 't_articulos',
    timestamps: false
  });

  const ArticuloCostoHistorial = sequelize.define('ArticuloCostoHistorial', {
    Id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    ArticuloCodigo: {
      type: DataTypes.STRING(20),
      allowNull: false
    },
    Fecha: {
      type: DataTypes.DATE,
      allowNull: false
    },
    PrecioCosto: {
      type: DataTypes.DECIMAL(18, 2),
      allowNull: false
    }
  }, {
    tableName: 't_articulos_costo_historial',
    timestamps: false
  });

  // Definir modelo Proveedor
  const Proveedor = sequelize.define('Proveedor', {
    Codigo: {
      type: DataTypes.STRING(20),
      primaryKey: true,
      allowNull: false
    },
    Descripcion: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    Cuit: {
      type: DataTypes.STRING(11),
      allowNull: true
    },
    Calle: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    Numero: {
      type: DataTypes.STRING(15),
      allowNull: true
    },
    Piso: {
      type: DataTypes.STRING(10),
      allowNull: true
    },
    Departamento: {
      type: DataTypes.STRING(10),
      allowNull: true
    },
    CodigoPostal: {
      type: DataTypes.STRING(10),
      allowNull: true
    },
    Telefono: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    Mail: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    ContactoComercial: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    ImporteDeuda: {
      type: DataTypes.DOUBLE,
      allowNull: true,
      defaultValue: 0
    },
    Enviado: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 0
    },
    SaldoNTCNoAplicado: {
      type: DataTypes.DOUBLE,
      allowNull: true,
      defaultValue: 0
    },
    retenciones_generales_codigo: {
      type: DataTypes.STRING(2),
      allowNull: true
    },
    CondicionVentaCodigo: {
      type: DataTypes.STRING(2),
      allowNull: true
    },
    ProveedorTipoCodigo: {
      type: DataTypes.STRING(3),
      allowNull: true
    },
    InvCuentaCompras: {
      type: DataTypes.INTEGER,
      allowNull: true
    },
    Activo: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    }
  }, {
    tableName: 't_proveedores',
    timestamps: false
  });
  // Definir modelo RelacionArticuloProveedor
  const RelacionArticuloProveedor = sequelize.define('RelacionArticuloProveedor', {
    ProveedorCodigo: {
      type: DataTypes.STRING(8),
      primaryKey: true,
      allowNull: false
    },
    CodigoArticuloProveedor: {
      type: DataTypes.STRING(30),
      primaryKey: true,
      allowNull: false,
      defaultValue: ''
    },
    CodigoArticuloEmpresa: {
      type: DataTypes.STRING(13),
      allowNull: false,
      defaultValue: ''
    },
    Relacion: {
      type: DataTypes.DOUBLE(15, 4),
      allowNull: false,
      defaultValue: 1
    },
    DescripcionProveedor: {
      type: DataTypes.STRING(200),
      allowNull: true
    }
  }, {
    tableName: 't_relaciones_articulo_proveedor',
    timestamps: false
  });

  // Definir modelo Rubro
  const Rubro = sequelize.define('Rubro', {
    Codigo: {
      type: DataTypes.STRING(20),
      primaryKey: true,
      allowNull: false
    },
    Descripcion: {
      type: DataTypes.STRING(50),
      allowNull: true
    }
  }, {
    tableName: 't_rubros',
    timestamps: false
  });

  // Definir modelo DatosEmpresa
  const DatosEmpresa = sequelize.define('DatosEmpresa', {
    RazonSocial: {
      type: DataTypes.STRING(50),
      allowNull: false,
      primaryKey: true
    },
    Domicilio: {
      type: DataTypes.STRING(70),
      allowNull: true
    },
    Localidad: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    Telefono: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    EMail: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    Sucursal: {
      type: DataTypes.STRING(4),
      allowNull: true,
      comment: "Código de sucursal predeterminado"
    },
    Cuit: {
      type: DataTypes.STRING(13),
      allowNull: true
    },
    PuertoFiscal: {
      type: DataTypes.TINYINT.UNSIGNED,
      allowNull: true
    },
    CategoriaIva: {
      type: DataTypes.CHAR(1),
      allowNull: true
    },
    IngresosBrutos: {
      type: DataTypes.STRING(40),
      allowNull: true
    },
    InicioActividades: {
      type: DataTypes.DATE,
      allowNull: true
    },
    DomicilioComercial: {
      type: DataTypes.STRING(80),
      allowNull: true
    },
    DomicilioFiscal: {
      type: DataTypes.STRING(80),
      allowNull: true
    },
    PieCero: {
      type: DataTypes.STRING(40),
      allowNull: true
    },
    PieUno: {
      type: DataTypes.STRING(40),
      allowNull: true
    },
    PieDos: {
      type: DataTypes.STRING(40),
      allowNull: true
    },
    PieTres: {
      type: DataTypes.STRING(40),
      allowNull: true
    },
    Timezone: {
      type: DataTypes.STRING(50),
      allowNull: true,
      defaultValue: "America/Argentina/Buenos_Aires",
      comment: "Zona horaria de la empresa"
    },
    LogoURL: {
      type: DataTypes.STRING(1000),
      allowNull: true,
      comment: "URL del logo de la empresa"
    }
  }, {
    tableName: 'datosempresa',
    timestamps: false
  });

  // Definir modelo CategoriaIva
  const CategoriaIva = sequelize.define('CategoriaIva', {
    Codigo: {
      type: DataTypes.CHAR(1),
      primaryKey: true,
      allowNull: false,
    },
    Descripcion: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    Porcentaje1: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    Porcentaje2: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    Documento: {
      type: DataTypes.CHAR(1),
      allowNull: true,
    }
  }, {
    tableName: 't_categoriasiva',
    timestamps: false
  });

  // Definir modelo Cliente
  const Cliente = sequelize.define('Cliente', {
    Codigo: {
      type: DataTypes.STRING(8),
      primaryKey: true,
      allowNull: false,
    },
    Descripcion: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    NombreFantasia: {
      type: DataTypes.STRING(80),
      allowNull: true,
    },
    Cuit: {
      type: DataTypes.STRING(11),
      allowNull: true,
    },
    Calle: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    Numero: {
      type: DataTypes.STRING(15),
      allowNull: true,
    },
    Piso: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    Departamento: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    ProvinciaCodigo: {
      type: DataTypes.STRING(3),
      allowNull: true,
    },
    CodigoPostal: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    Localidad: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    ContactoNombre: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    Mail: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    Telefono: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    TelefonoMovil: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    ContactoComercial: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    CategoriaIva: {
      type: DataTypes.CHAR(1),
      allowNull: true,
      references: {
        model: CategoriaIva,
        key: 'Codigo',
      },
    },
    ListaPrecio: {
      type: DataTypes.CHAR(1),
      allowNull: true,
    },
    ImporteDeuda: {
      type: DataTypes.DOUBLE(15, 2),
      allowNull: true,
      defaultValue: 0.0,
    },
    CodigoVendedor: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
    Actualizado: {
      type: DataTypes.TINYINT,
      allowNull: true,
    },
    SaldoNTCNoAplicado: {
      type: DataTypes.DOUBLE(15, 2),
      allowNull: true,
      defaultValue: 0.0,
    },
    Activo: {
      type: DataTypes.TINYINT(1),
      allowNull: true,
      defaultValue: 0,
    },
    LimiteCredito: {
      type: DataTypes.DOUBLE(15, 2),
      allowNull: true,
      defaultValue: 0.0,
    },
    CanalCodigo: {
      type: DataTypes.STRING(2),
      allowNull: true,
    },
    FechaDeAlta: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    FechaDeBaja: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    TransporteCodigo: {
      type: DataTypes.STRING(3),
      allowNull: true,
    },
    DirEntregaCalle: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    DirEntregaNumero: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    DirEntregaPiso: {
      type: DataTypes.STRING(3),
      allowNull: true,
    },
    DirEntregaDpto: {
      type: DataTypes.STRING(5),
      allowNull: true,
    },
    DirEntregaProvinciaCodigo: {
      type: DataTypes.STRING(3),
      allowNull: true,
    },
    DirEntregaLocalidadCodigo: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    CondicionVentaCodigo: {
      type: DataTypes.STRING(3),
      allowNull: true,
    },
    PorcentajeBonificacionGeneral: {
      type: DataTypes.DOUBLE(15, 2),
      allowNull: true,
      defaultValue: 0.0,
    },
    GrupoPercepcionIIBBCodigo: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    PorcentajePercepcionIIBB: {
      type: DataTypes.DOUBLE(15, 2),
      allowNull: true,
      defaultValue: 0.0,
    },
    GrupoCodigo: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
    cant_facturas_impagas_max: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 0,
    },
    ZonaCodigo: {
      type: DataTypes.STRING(3),
      allowNull: true,
    },
    InvCuentaVentas: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    CliCuentaCredito: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    TipoDocumento: {
      type: DataTypes.STRING(2),
      allowNull: true,
    },
    CodigoLocalidad: {
      type: DataTypes.STRING(8),
      allowNull: true,
    },
  }, {
    tableName: 't_clientes',
    timestamps: false
  });

  // Definir modelo FacturaCabeza
  const FacturaCabeza = sequelize.define('FacturaCabeza', {
    DocumentoTipo: {
      type: DataTypes.CHAR(3),
      primaryKey: true,
      allowNull: false,
      comment: "Tipo de comprobante (FAC, NCA, NCB, etc)",
    },
    DocumentoSucursal: {
      type: DataTypes.STRING(4),
      primaryKey: true,
      allowNull: false,
    },
    DocumentoNumero: {
      type: DataTypes.STRING(8),
      primaryKey: true,
      allowNull: false,
    },
    Fecha: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    ClienteCodigo: {
      type: DataTypes.STRING(8),
      allowNull: true,
    },
    VendedorCodigo: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
    PagoTipo: {
      type: DataTypes.CHAR(3),
      allowNull: true,
      comment: "Código de tipo de pago (hasta 3 caracteres, igual que t_tiposdepago)",
    },
    ImporteBruto: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    PorcentajeBonificacion: {
      type: DataTypes.DOUBLE(15, 2),
      allowNull: true,
      defaultValue: 0.0,
    },
    ImporteBonificado: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    ImporteNeto: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    ImporteAdicional: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    ImporteIva1: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    ImporteIva2: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    BaseImponible1: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    BaseImponible2: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    ImporteTotal: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    ImportePagado: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    PorcentajeIva1: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    PorcentajeIva2: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    ListaNumero: {
      type: DataTypes.TINYINT.UNSIGNED,
      allowNull: true,
      defaultValue: 0,
    },
    FechaAnulacion: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    Observacion: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    CodigoUsuario: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    CajaNumero: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    afip_cae: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    afip_cae_observaciones: {
      type: DataTypes.STRING(254),
      allowNull: true,
    },
    afip_cae_vencimiento: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    TransporteCodigo: {
      type: DataTypes.STRING(3),
      allowNull: true,
    },
    PorcentajePercepcionIIBB: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    ImportePercepcionIIBB: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    FechaVencimiento: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    }
  }, {
    tableName: "facturacabeza",
    timestamps: false
  });

  // Definir modelo FacturaItem
  const FacturaItem = sequelize.define('FacturaItem', {
    DocumentoTipo: {
      type: DataTypes.CHAR(3),
      primaryKey: true,
      allowNull: false,
    },
    DocumentoSucursal: {
      type: DataTypes.STRING(4),
      primaryKey: true,
      allowNull: false,
    },
    DocumentoNumero: {
      type: DataTypes.STRING(8),
      primaryKey: true,
      allowNull: false,
    },
    CodigoArticulo: {
      type: DataTypes.STRING(20),
      primaryKey: true,
      allowNull: false,
    },
    Cantidad: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: false,
    },
    PrecioLista: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
    },
    PorcentajeBonificado: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
    },
    ImporteBonificado: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
    },
    PrecioUnitario: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
    },
    ImporteCosto: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
    },
    DescripcionLibre: {
      type: DataTypes.STRING(100),
      allowNull: true,
    }
  }, {
    tableName: 'facturaitems',
    timestamps: false
  });

  // Definir modelo NotaCreditoCabeza (atributos completos, incl. afip_cae para PDF)
  const NotaCreditoCabeza = modeloPorConexion(NotaCreditoCabezaModel, sequelize, {
    tableName: "notacreditocabeza",
    timestamps: false,
  });

  const NotaCreditoItem = modeloPorConexion(NotaCreditoItemModel, sequelize, {
    tableName: "notacreditoitems",
    timestamps: false,
  });

  // Definir modelo NotaDebitoCabeza
  const NotaDebitoCabeza = sequelize.define('NotaDebitoCabeza', {
    DocumentoTipo: {
      type: DataTypes.STRING(3),
      primaryKey: true,
      allowNull: false,
    },
    DocumentoSucursal: {
      type: DataTypes.STRING(4),
      primaryKey: true,
      allowNull: false,
    },
    DocumentoNumero: {
      type: DataTypes.STRING(8),
      primaryKey: true,
      allowNull: false,
    },
    Fecha: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
    ClienteCodigo: {
      type: DataTypes.STRING(8),
      allowNull: false,
    },
    ImporteTotal: {
      type: DataTypes.DOUBLE,
      allowNull: true,
    },
    ImportePagado: {
      type: DataTypes.DOUBLE,
      allowNull: true,
    },
    FechaAnulacion: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    VendedorCodigo: {
      type: DataTypes.STRING(20),
      allowNull: true,
    },
    CodigoUsuario: {
      type: DataTypes.STRING(10),
      allowNull: true,
    },
    ImporteNeto: {
      type: DataTypes.DECIMAL(15, 4),
      allowNull: true,
      defaultValue: 0.0000
    },
    ImporteIva1: {
      type: DataTypes.DECIMAL(15, 4),
      allowNull: true,
      defaultValue: 0.0000
    }
  }, {
    tableName: "notadebitocabeza",
    timestamps: false
  });

  // Definir modelo NotaDebitoItem
  const NotaDebitoItem = sequelize.define('NotaDebitoItem', {
    DocumentoTipo: {
      type: DataTypes.STRING(3),
      primaryKey: true,
      allowNull: false,
    },
    DocumentoSucursal: {
      type: DataTypes.STRING(4),
      primaryKey: true,
      allowNull: false,
    },
    DocumentoNumero: {
      type: DataTypes.STRING(8),
      primaryKey: true,
      allowNull: false,
    },
    Descripcion: {
      type: DataTypes.STRING(254),
      allowNull: false
    },
    Importe: {
      type: DataTypes.DECIMAL(15, 3),
      allowNull: true,
      defaultValue: 0.000
    }
  }, {
    tableName: 'notadebitoitems',
    timestamps: false
  });

  // Definir modelo ReciboCabeza
  const ReciboCabeza = sequelize.define('ReciboCabeza', {
    DocumentoTipo: {
      type: DataTypes.STRING(3),
      primaryKey: true,
      allowNull: false,
    },
    DocumentoSucursal: {
      type: DataTypes.STRING(4),
      primaryKey: true,
      allowNull: false,
    },
    DocumentoNumero: {
      type: DataTypes.STRING(8),
      primaryKey: true,
      allowNull: false,
    },
    Fecha: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
    ClienteCodigo: {
      type: DataTypes.STRING(10),
      allowNull: false,
    },
    ImporteTotal: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true,
      defaultValue: 0.0,
    },
    FechaAnulacion: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    }
  }, {
    tableName: "reciboscabeza",
    timestamps: false
  });

  // Definir modelo MovimientoStock
  const MovimientoStock = sequelize.define('MovimientoStock', {
    DocumentoTipo: {
      type: DataTypes.CHAR(3),
      allowNull: false,
      primaryKey: true,
    },
    DocumentoSucursal: {
      type: DataTypes.STRING(4),
      allowNull: false,
      primaryKey: true,
    },
    DocumentoNumero: {
      type: DataTypes.STRING(8),
      allowNull: false,
      primaryKey: true,
    },
    Fecha: {
      type: DataTypes.DATEONLY,
      allowNull: false,
    },
    CodigoArticulo: {
      type: DataTypes.STRING(13),
      allowNull: false,
      primaryKey: true,
    },
    Cantidad: {
      type: DataTypes.DECIMAL(15, 2),
      allowNull: false,
      defaultValue: 0.0,
    },
    MovimientoTipo: {
      type: DataTypes.CHAR(3),
      allowNull: true,
      comment: "ING para ingreso, EGR para egreso",
    },
    Observacion: {
      type: DataTypes.STRING(200),
      allowNull: true,
    },
  }, {
    tableName: "movimientosstock",
    timestamps: false
  });

  // Definir modelo NumerosControl
  const NumerosControl = sequelize.define('NumerosControl', {
    Codigo: {
      type: DataTypes.CHAR(3),
      allowNull: false,
      primaryKey: true,
      comment: "Tipo de comprobante (STK, FAC, REC, etc.)",
    },
    Sucursal: {
      type: DataTypes.STRING(4),
      allowNull: false,
      primaryKey: true,
      comment: "Código de sucursal",
    },
    Descripcion: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: "Descripción del tipo de comprobante",
    },
    NumeroProximo: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 1,
      comment: "Próximo número a utilizar",
    },
    Copias: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 1,
      comment: "Cantidad de copias a imprimir",
    },
  }, {
    tableName: "t_numeroscontrol",
    timestamps: false,
  });

  // Establecer relaciones
  Localidad.belongsTo(Provincia, {
    foreignKey: 'Provincia',
    as: 'ProvinciaRelacion'
  });

  Articulo.belongsTo(Proveedor, {
    foreignKey: 'ProveedorCodigo',
    as: 'Proveedor'
  });

  Articulo.belongsTo(Rubro, {
    foreignKey: 'RubroCodigo',
    as: 'Rubro'
  });
  RelacionArticuloProveedor.belongsTo(Proveedor, {
    foreignKey: 'ProveedorCodigo',
    targetKey: 'Codigo',
    as: 'ProveedorRelacion'
  });
  RelacionArticuloProveedor.belongsTo(Articulo, {
    foreignKey: 'CodigoArticuloEmpresa',
    targetKey: 'Codigo',
    as: 'ArticuloRelacion'
  });

  Cliente.belongsTo(CategoriaIva, {
    foreignKey: 'CategoriaIva',
    as: 'CategoriaIvaRelacion'
  });

  MovimientoStock.belongsTo(Articulo, {
    foreignKey: "CodigoArticulo",
    targetKey: "Codigo",
  });

  // Establecer relaciones de FacturaCabeza
  FacturaCabeza.belongsTo(Cliente, {
    foreignKey: "ClienteCodigo",
    targetKey: "Codigo",
  });

  // Establecer relaciones de FacturaItem
  FacturaItem.belongsTo(Articulo, {
    foreignKey: "CodigoArticulo",
    targetKey: "Codigo",
  });

  // Relación entre FacturaCabeza y FacturaItem
  FacturaCabeza.hasMany(FacturaItem, {
    foreignKey: ["DocumentoTipo", "DocumentoSucursal", "DocumentoNumero"]
  });

  // Definir modelo Vendedor
  const Vendedor = sequelize.define('Vendedor', {
    Codigo: {
      type: DataTypes.STRING(20),
      primaryKey: true,
      allowNull: false,
    },
    Descripcion: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    Clave: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    Activo: {
      type: DataTypes.TINYINT(1),
      allowNull: true,
      defaultValue: 1,
    },
    Permisos: {
      type: DataTypes.STRING(8),
      allowNull: true,
    }
  }, {
    tableName: 't_vendedores',
    timestamps: false
  });

  // Establecer asociación entre FacturaCabeza y Vendedor
  FacturaCabeza.belongsTo(Vendedor, {
    foreignKey: "VendedorCodigo",
    targetKey: "Codigo",
  });

  // Definir modelo PreventaCabeza
  const PreventaCabeza = sequelize.define(
    "PreventaCabeza",
    {
      DocumentoTipo: {
        type: DataTypes.CHAR(3),
        allowNull: false,
        primaryKey: true,
        defaultValue: "",
      },
      DocumentoSucursal: {
        type: DataTypes.STRING(4),
        allowNull: false,
        primaryKey: true,
        defaultValue: "",
      },
      DocumentoNumero: {
        type: DataTypes.STRING(8),
        allowNull: false,
        primaryKey: true,
        defaultValue: "",
      },
      Fecha: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      ClienteCodigo: {
        type: DataTypes.STRING(8),
        allowNull: true,
      },
      VendedorCodigo: {
        type: DataTypes.STRING(20),
        allowNull: true,
      },
      PagoTipo: {
        type: DataTypes.CHAR(2),
        allowNull: true,
      },
      ImporteBruto: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      PorcentajeBonificacion: {
        type: DataTypes.DOUBLE(15, 2),
        allowNull: true,
        defaultValue: 0.0,
      },
      ImporteBonificado: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      ImporteNeto: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      ImporteAdicional: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      ImporteIva1: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      ImporteIva2: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      ImporteTotal: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      ImportePagado: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      PorcentajeIva1: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      PorcentajeIva2: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0.0,
      },
      ListaNumero: {
        type: DataTypes.TINYINT.UNSIGNED,
        allowNull: true,
        defaultValue: 0,
      },
      FechaAnulacion: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      Observacion: {
        type: DataTypes.STRING(200),
        allowNull: true,
      },
      FacturaTipo: {
        type: DataTypes.STRING(3),
        allowNull: true,
      },
      FacturaSucursal: {
        type: DataTypes.STRING(4),
        allowNull: true,
      },
      FacturaNumero: {
        type: DataTypes.STRING(8),
        allowNull: true,
      },
      FechaEntrega: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      FechaHoraEnvio: {
        type: DataTypes.DATE,
        allowNull: true,
        comment: "fecha / hora de envio del pedido",
      },
    },
    {
      tableName: "preventa_cabeza",
      timestamps: false,
      indexes: [
        { fields: ["ClienteCodigo"] },
        { fields: ["DocumentoSucursal"] },
        { fields: ["VendedorCodigo"] },
        { fields: ["ClienteCodigo", "VendedorCodigo"] },
      ],
    }
  );

  // Definir modelo PreventaItem
  const PreventaItem = sequelize.define(
    "PreventaItem",
    {
      DocumentoTipo: {
        type: DataTypes.CHAR(3),
        primaryKey: true,
        allowNull: false,
      },
      DocumentoSucursal: {
        type: DataTypes.STRING(4),
        primaryKey: true,
        allowNull: false,
      },
      DocumentoNumero: {
        type: DataTypes.STRING(8),
        primaryKey: true,
        allowNull: false,
      },
      CodigoArticulo: {
        type: DataTypes.STRING(20),
        allowNull: false,
      },
      Cantidad: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0,
      },
      PrecioUnitario: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0,
      },
      PrecioLista: {
        type: DataTypes.DOUBLE(15, 3),
        allowNull: true,
        defaultValue: 0,
      },
      PorcentajeBonificacion: {
        type: DataTypes.DOUBLE(15, 2),
        allowNull: true,
        defaultValue: 0,
      },
    },
    {
      tableName: "preventa_items",
      timestamps: false,
      indexes: [
        { fields: ["DocumentoTipo", "DocumentoSucursal", "DocumentoNumero"] },
        { fields: ["CodigoArticulo"] },
      ],
    }
  );

  // Asociaciones para PreventaCabeza
  PreventaCabeza.belongsTo(Cliente, {
    foreignKey: "ClienteCodigo",
    targetKey: "Codigo",
  });

  PreventaCabeza.belongsTo(Vendedor, {
    foreignKey: "VendedorCodigo",
    targetKey: "Codigo",
  });

  // Asociaciones para PreventaItem - corregida para claves compuestas
  PreventaItem.belongsTo(PreventaCabeza, {
    foreignKey: "DocumentoTipo",
    targetKey: "DocumentoTipo",
  });

  PreventaItem.belongsTo(PreventaCabeza, {
    foreignKey: "DocumentoSucursal",
    targetKey: "DocumentoSucursal",
  });

  PreventaItem.belongsTo(PreventaCabeza, {
    foreignKey: "DocumentoNumero",
    targetKey: "DocumentoNumero",
  });

  PreventaItem.belongsTo(Articulo, {
    foreignKey: "CodigoArticulo",
    targetKey: "Codigo",
  });

  // Definir modelo Configuracion
  const Configuracion = sequelize.define('Configuracion', {
    Codigo: {
      type: DataTypes.STRING(200),
      primaryKey: true,
      allowNull: false
    },
    Descripcion: {
      type: DataTypes.STRING(200),
      allowNull: true
    },
    ValorConfig: {
      type: DataTypes.TEXT,
      allowNull: false
    },
    pasar_a_ipaqs: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false
    }
  }, {
    timestamps: false,
    freezeTableName: true,
    tableName: 't_configuracion'
  });
  
  // Definir modelo TipoDePago
  const TipoDePago = sequelize.define('TipoDePago', {
    Codigo: {
      type: DataTypes.STRING(3),
      primaryKey: true,
      allowNull: false,
    },
    Descripcion: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    Activo: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: true,
    },
    aplicaSaldo: {
      type: DataTypes.BOOLEAN,
      allowNull: true,
      defaultValue: false,
    },
    recargoPorcentaje: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
      defaultValue: 0,
    },
  }, {
    tableName: 't_tiposdepago',
    timestamps: false,
  });

  // Definir modelo ReciboItem
  console.log('Definiendo modelo ReciboItem...');
  const ReciboItem = sequelize.define('ReciboItem', {
    DocumentoTipo: {
      type: DataTypes.STRING(3),
      allowNull: false,
      primaryKey: true
    },
    DocumentoSucursal: {
      type: DataTypes.STRING(4),
      allowNull: false,
      primaryKey: true
    },
    DocumentoNumero: {
      type: DataTypes.STRING(8),
      allowNull: false,
      primaryKey: true
    },
    FacturaTipo: {
      type: DataTypes.STRING(3),
      allowNull: false,
      primaryKey: true
    },
    FacturaSucursal: {
      type: DataTypes.STRING(4),
      allowNull: false,
      primaryKey: true
    },
    FacturaNumero: {
      type: DataTypes.STRING(8),
      allowNull: false,
      primaryKey: true
    },
    ImportePagado: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: false,
      defaultValue: 0.000
    }
  }, {
    tableName: 'recibositems',
    timestamps: false
  });
  console.log('ReciboItem definido:', ReciboItem ? 'Sí' : 'No');

  // Definir modelo ReciboValor
  console.log('Definiendo modelo ReciboValor...');
  const ReciboValor = sequelize.define('ReciboValor', {
    DocumentoTipo: {
      type: DataTypes.STRING(3),
      allowNull: false,
      primaryKey: true
    },
    DocumentoSucursal: {
      type: DataTypes.STRING(4),
      allowNull: false,
      primaryKey: true
    },
    DocumentoNumero: {
      type: DataTypes.STRING(8),
      allowNull: false,
      primaryKey: true
    },
    ValorCodigo: {
      type: DataTypes.STRING(4),
      allowNull: false
    },
    ValorFecha: {
      type: DataTypes.DATEONLY,
      allowNull: true
    },
    ValorSucursal: {
      type: DataTypes.STRING(4),
      allowNull: true
    },
    ValorNumero: {
      type: DataTypes.STRING(50),
      allowNull: true
    },
    ValorBanco: {
      type: DataTypes.STRING(4),
      allowNull: true
    },
    ValorImporte: {
      type: DataTypes.DOUBLE(15, 3),
      allowNull: true
    }
  }, {
    tableName: 'recibosvalores',
    timestamps: false
  });
  console.log('ReciboValor definido:', ReciboValor ? 'Sí' : 'No');

  // --- Modelos Compras y Proveedores (cuenta corriente, recibos, NC, ND) ---
  const ComprasCabeza = sequelize.define('ComprasCabeza', {
    DocumentoTipo: { type: DataTypes.CHAR(3), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    Fecha: { type: DataTypes.DATEONLY, allowNull: true },
    FechaDePago: { type: DataTypes.DATEONLY, allowNull: true },
    ProveedorCodigo: { type: DataTypes.STRING(8), allowNull: false },
    TipoPago: { type: DataTypes.CHAR(2), allowNull: true },
    ImporteBruto: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ImporteBonificado: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ImporteNeto: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ImporteAdicional: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ImporteIva1: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ImporteIva2: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    Percepcion: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ImporteTotal: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ImportePagado: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    Observacion: { type: DataTypes.STRING(300), allowNull: true },
    ObservacionAnula: { type: DataTypes.STRING(500), allowNull: true },
    RemitoNro: { type: DataTypes.STRING(20), allowNull: true },
    OrdenCompraNro: { type: DataTypes.STRING(8), allowNull: true },
    FechaAnulacion: { type: DataTypes.DATE, allowNull: true },
    Anulado: { type: DataTypes.TINYINT(1), allowNull: true, defaultValue: 0 },
    IngresosBrutos: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    OtrosImpuestos1: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    OtrosImpuestos2: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    OtrosImpuestos3: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 }
  }, { tableName: 'comprascabeza', timestamps: false });

  const ComprasItem = sequelize.define('ComprasItem', {
    DocumentoTipo: { type: DataTypes.CHAR(3), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    ProveedorCodigo: { type: DataTypes.STRING(7), allowNull: true },
    CodigoArticulo: { type: DataTypes.STRING(13), primaryKey: true, allowNull: false },
    Cantidad: { type: DataTypes.DOUBLE, allowNull: true },
    PrecioCostoUnitario: { type: DataTypes.DOUBLE, allowNull: true }
  }, { tableName: 'comprasitems', timestamps: false });

  const ProveedoresReciboCabeza = sequelize.define('ProveedoresReciboCabeza', {
    DocumentoTipo: { type: DataTypes.CHAR(3), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    Fecha: { type: DataTypes.DATEONLY, allowNull: false },
    ProveedorCodigo: { type: DataTypes.STRING(8), allowNull: false },
    ImporteTotal: { type: DataTypes.DOUBLE(15, 2), allowNull: true },
    FechaAnulacion: { type: DataTypes.DATE, allowNull: true },
    VendedorCodigo: { type: DataTypes.STRING(20), allowNull: true }
  }, { tableName: 'proveedoresreciboscabeza', timestamps: false });

  const ProveedoresReciboItem = sequelize.define('ProveedoresReciboItem', {
    DocumentoTipo: { type: DataTypes.STRING(3), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    FacturaTipo: { type: DataTypes.CHAR(4), primaryKey: true, allowNull: false },
    FacturaSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    FacturaNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    ProveedorCodigo: { type: DataTypes.STRING(8), allowNull: true },
    ImportePagado: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 }
  }, { tableName: 'proveedoresrecibositems', timestamps: false });

  const ProveedoresReciboValor = sequelize.define('ProveedoresReciboValor', {
    DocumentoTipo: { type: DataTypes.STRING(3), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    ValorCodigo: { type: DataTypes.STRING(4), allowNull: false },
    ValorFecha: { type: DataTypes.DATEONLY, allowNull: true },
    ValorSucursal: { type: DataTypes.STRING(4), allowNull: true },
    ValorNumero: { type: DataTypes.STRING(50), allowNull: true },
    Valorbanco: { type: DataTypes.STRING(4), allowNull: true },
    ValorImporte: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ChequeCodigo: { type: DataTypes.INTEGER, allowNull: true },
    ValorObservaciones: { type: DataTypes.STRING(254), allowNull: true }
  }, { tableName: 'proveedoresrecibosvalores', timestamps: false });

  const ProveedoresNotaCreditoCabeza = sequelize.define('ProveedoresNotaCreditoCabeza', {
    DocumentoTipo: { type: DataTypes.CHAR(4), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    CodigoProveedor: { type: DataTypes.STRING(8), allowNull: false },
    Fecha: { type: DataTypes.DATEONLY, allowNull: false },
    ImporteTotal: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ImporteUtilizado: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    FechaAnulacion: { type: DataTypes.DATE, allowNull: true },
    ImporteNeto: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 }
  }, { tableName: 'proveedoresnotacreditocabeza', timestamps: false });

  const ProveedoresNotaCreditoItem = sequelize.define('ProveedoresNotaCreditoItem', {
    DocumentoTipo: { type: DataTypes.CHAR(4), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    ProveedorCodigo: { type: DataTypes.STRING(7), allowNull: true },
    CodigoArticulo: { type: DataTypes.STRING(13), primaryKey: true, allowNull: false },
    Cantidad: { type: DataTypes.DOUBLE, allowNull: true },
    PrecioCostoUnitario: { type: DataTypes.DOUBLE, allowNull: true }
  }, { tableName: 'proveedoresnotacreditoitems', timestamps: false });

  const ProveedoresNotaCreditoValor = sequelize.define('ProveedoresNotaCreditoValor', {
    DocumentoTipo: { type: DataTypes.CHAR(4), allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), allowNull: false },
    ValorCodigo: { type: DataTypes.STRING(4), allowNull: false },
    ValorFecha: { type: DataTypes.DATEONLY, allowNull: true },
    ValorNumero: { type: DataTypes.STRING(50), allowNull: true },
    Valorbanco: { type: DataTypes.STRING(4), allowNull: true },
    ValorImporte: { type: DataTypes.DOUBLE(15, 3), allowNull: true },
    ChequeCodigo: { type: DataTypes.INTEGER, allowNull: true }
  }, { tableName: 'proveedoresnotacreditovalores', timestamps: false });

  const ProveedoresNotaDebitoCabeza = sequelize.define('ProveedoresNotaDebitoCabeza', {
    DocumentoTipo: { type: DataTypes.CHAR(4), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    ProveedorCodigo: { type: DataTypes.STRING(8), allowNull: false },
    Fecha: { type: DataTypes.DATEONLY, allowNull: false },
    ImporteTotal: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 },
    ImportePagado: { type: DataTypes.DOUBLE, allowNull: true, defaultValue: 0 },
    FechaAnulacion: { type: DataTypes.DATEONLY, allowNull: true },
    ImporteNeto: { type: DataTypes.DOUBLE(15, 2), allowNull: true, defaultValue: 0 }
  }, { tableName: 'proveedoresnotadebitocabeza', timestamps: false });

  const ProveedoresNotaDebitoItem = sequelize.define('ProveedoresNotaDebitoItem', {
    DocumentoTipo: { type: DataTypes.CHAR(4), allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), allowNull: false },
    Descripcion: { type: DataTypes.STRING(254), allowNull: false },
    Importe: { type: DataTypes.DOUBLE(15, 2), allowNull: true }
  }, { tableName: 'proveedoresnotadebitoitems', timestamps: false });

  // Órdenes de compra (prv_orden_compra)

  const OrdenCompraCabeza = sequelize.define('OrdenCompraCabeza', {
    DocumentoTipo: { type: DataTypes.CHAR(3), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    Fecha: { type: DataTypes.DATEONLY, allowNull: true },
    FechaDeEntrega: { type: DataTypes.DATEONLY, allowNull: true },
    ProveedorCodigo: { type: DataTypes.STRING(8), allowNull: false },
    TipoPago: { type: DataTypes.CHAR(2), allowNull: true },
    ImporteBruto: { type: DataTypes.DOUBLE(15, 2), allowNull: true, defaultValue: 0 },
    ImporteNeto: { type: DataTypes.DOUBLE(15, 2), allowNull: true, defaultValue: 0 },
    ImporteAdicional: { type: DataTypes.DOUBLE(15, 2), allowNull: true, defaultValue: 0 },
    ImporteIva1: { type: DataTypes.DOUBLE(15, 2), allowNull: true, defaultValue: 0 },
    ImporteIva2: { type: DataTypes.DOUBLE(15, 2), allowNull: true, defaultValue: 0 },
    Percepcion: { type: DataTypes.DOUBLE(15, 2), allowNull: true, defaultValue: 0 },
    ImporteTotal: { type: DataTypes.DOUBLE(15, 2), allowNull: true, defaultValue: 0 },
    Observacion: { type: DataTypes.STRING(1000), allowNull: true },
    ObservacionAnula: { type: DataTypes.STRING(1000), allowNull: true },
    RemitoNro: { type: DataTypes.STRING(20), allowNull: true },
    FechaAnulacion: { type: DataTypes.DATEONLY, allowNull: true }
  }, { tableName: 'prv_orden_compra', timestamps: false });

  const OrdenCompraItem = sequelize.define('OrdenCompraItem', {
    DocumentoTipo: { type: DataTypes.CHAR(3), primaryKey: true, allowNull: false },
    DocumentoSucursal: { type: DataTypes.STRING(4), primaryKey: true, allowNull: false },
    DocumentoNumero: { type: DataTypes.STRING(8), primaryKey: true, allowNull: false },
    ProveedorCodigo: { type: DataTypes.STRING(7), allowNull: true },
    CodigoArticulo: { type: DataTypes.STRING(13), primaryKey: true, allowNull: false },
    Cantidad: { type: DataTypes.DOUBLE(15, 2), allowNull: true, defaultValue: 0 },
    CantidadProveedor: { type: DataTypes.DOUBLE(15, 4), allowNull: true, defaultValue: null },
    PrecioCostoUnitario: { type: DataTypes.DOUBLE(15, 3), allowNull: true, defaultValue: 0 }
  }, { tableName: 'prv_orden_compra_items', timestamps: false });

  // Asociaciones Compras / Proveedores
  ComprasCabeza.belongsTo(Proveedor, { foreignKey: 'ProveedorCodigo', targetKey: 'Codigo', as: 'ProveedorRelacion' });
  ComprasCabeza.hasMany(ComprasItem, {
    foreignKey: ['DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero']
  });
  ComprasItem.belongsTo(ComprasCabeza, {
    foreignKey: ['DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero']
  });
  ComprasItem.belongsTo(Articulo, {
    foreignKey: 'CodigoArticulo',
    targetKey: 'Codigo',
    as: 'Articulo'
  });

  ProveedoresReciboCabeza.belongsTo(Proveedor, { foreignKey: 'ProveedorCodigo', targetKey: 'Codigo', as: 'ProveedorRelacion' });
  ProveedoresReciboCabeza.hasMany(ProveedoresReciboItem, {
    foreignKey: ['DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero']
  });
  ProveedoresReciboCabeza.hasMany(ProveedoresReciboValor, {
    foreignKey: ['DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero']
  });

  ProveedoresNotaCreditoCabeza.belongsTo(Proveedor, { foreignKey: 'CodigoProveedor', targetKey: 'Codigo', as: 'ProveedorRelacion' });
  ProveedoresNotaCreditoCabeza.hasMany(ProveedoresNotaCreditoItem, {
    foreignKey: ['DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero']
  });

  ProveedoresNotaDebitoCabeza.belongsTo(Proveedor, { foreignKey: 'ProveedorCodigo', targetKey: 'Codigo', as: 'ProveedorRelacion' });
  ProveedoresNotaDebitoCabeza.hasMany(ProveedoresNotaDebitoItem, {
    foreignKey: ['DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero']
  });

  // Asociaciones Órdenes de compra
  OrdenCompraCabeza.belongsTo(Proveedor, { foreignKey: 'ProveedorCodigo', targetKey: 'Codigo', as: 'ProveedorRelacion' });
  OrdenCompraCabeza.hasMany(OrdenCompraItem, {
    foreignKey: ['DocumentoTipo', 'DocumentoSucursal', 'DocumentoNumero']
  });
  // No definir belongsTo(OrdenCompraCabeza) en OrdenCompraItem: Sequelize genera columnas
  // inexistentes (OrdenCompraCabezaDocumentoTipo, etc.) con claves compuestas.
  OrdenCompraItem.belongsTo(Articulo, {
    foreignKey: 'CodigoArticulo',
    targetKey: 'Codigo',
    as: 'Articulo'
  });

  // Establecer las asociaciones
  NotaCreditoCabeza.belongsTo(Cliente, {
    foreignKey: "CodigoCliente",
    targetKey: "Codigo",
  });

  NotaCreditoItem.belongsTo(Articulo, {
    foreignKey: "CodigoArticulo",
    targetKey: "Codigo",
  });

  ReciboCabeza.belongsTo(Cliente, {
    foreignKey: "ClienteCodigo",
    targetKey: "Codigo",
    as: 'ClienteRelacion'
  });

  // Establecer relaciones de NotaDebitoCabeza
  NotaDebitoCabeza.belongsTo(Cliente, {
    foreignKey: "ClienteCodigo",
    targetKey: "Codigo",
    as: 'ClienteRelacion'
  });

  NotaDebitoCabeza.belongsTo(Vendedor, {
    foreignKey: "VendedorCodigo",
    targetKey: "Codigo",
    as: 'VendedorRelacion'
  });

  // Relación entre NotaDebitoCabeza y NotaDebitoItem
  // Nota: Sequelize no soporta bien foreign keys compuestas en hasMany,
  // pero podemos definir la relación para que funcione con include
  NotaDebitoItem.removeAttribute('id');
  NotaDebitoCabeza.hasMany(NotaDebitoItem, {
    foreignKey: 'DocumentoTipo',
    sourceKey: 'DocumentoTipo',
    as: 'Items'
  });

  // Asociaciones de caja (necesarias para arqueo/resumen cuando se usa modelInitializer)
  CajaMovimientos.belongsTo(TipoDePago, {
    foreignKey: 'MetodoPago',
    targetKey: 'Codigo',
    as: 'TipoPago'
  });
  CajaMovimientos.belongsTo(Vendedor, {
    foreignKey: 'UsuarioId',
    targetKey: 'Codigo',
    as: 'Usuario'
  });
  CajaMovimientos.belongsTo(CajaCabeza, { foreignKey: 'CajaCabezaId', as: 'Caja' });
  CajaCabeza.belongsTo(Vendedor, {
    foreignKey: 'VendedorId',
    targetKey: 'Codigo',
    as: 'CajaVendedor'
  });
  CajaArqueoDetalle.belongsTo(CajaCabeza, { foreignKey: 'CajaCabezaId', as: 'Caja' });
  CajaArqueoDetalle.belongsTo(TipoDePago, {
    foreignKey: 'MetodoPago',
    targetKey: 'Codigo',
    as: 'TipoPago'
  });

  // Crear el objeto de modelos
  const modelos = {
    Cliente,
    Vendedor,
    Recibo: ReciboCabeza,
    ReciboItem,
    ReciboValor,
    ReciboCabeza,
    // Otros modelos necesarios
    Articulo,
    ArticuloCostoHistorial,
    Proveedor,
    Rubro,
    DatosEmpresa,
    Provincia,
    Localidad,
    CategoriaIva,
    FacturaCabeza,
    FacturaItem,
    NotaCredito: NotaCreditoCabeza,
    NotaCreditoCabeza,
    NotaCreditoItem,
    NotaDebito: NotaDebitoCabeza,
    NotaDebitoCabeza,
    NotaDebitoItem,
    MovimientoStock,
    NumerosControl,
    PreventaCabeza,
    PreventaItem,
    Configuracion,
    TipoDePago,
    RelacionArticuloProveedor,
    // Modelos de caja
    CajaCabeza,
    CajaMovimientos,
    CajaArqueoDetalle,
    // Compras y proveedores (cuenta corriente, recibos, NC, ND)
    ComprasCabeza,
    ComprasItem,
    ProveedoresReciboCabeza,
    ProveedoresReciboItem,
    ProveedoresReciboValor,
    ProveedoresNotaCreditoCabeza,
    ProveedoresNotaCreditoItem,
    ProveedoresNotaCreditoValor,
    ProveedoresNotaDebitoCabeza,
    ProveedoresNotaDebitoItem,
    OrdenCompraCabeza,
    OrdenCompraItem
  };

  return modelos;
};

module.exports = initializeModels; 