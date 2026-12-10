const sequelize = require("../config/database");
const { Op } = require("sequelize");
const XLSX = require("xlsx");
const multer = require('multer');
const path = require('path');
const { alicuotaIvaArticulo } = require('../utils/ivaArticulo');
const { registrarCostoSiCambio, ultimosCostos, ultimosCostosPorCodigos, ensureCostoHistorialSchema, redondearCosto, preciosAnterioresPorCodigos } = require('../utils/costoHistorial');
const { registrarAjusteExistencia, registrarAjustesEnBloque } = require('../utils/ajusteExistencia');
const {
  prepararActualizacionPreciosStock,
  OBSERVACION_AJUSTE,
} = require('../utils/actualizarPreciosStock');
const { analizarCatalogoCsv } = require('../utils/importarCatalogoCsv');
const { formatearFecha } = require('../utils/formatters');
const { normalizarUnidadesPorBulto } = require('../utils/unidadesPorBulto');

// Configurar multer
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, '/tmp/');
  },
  filename: function (req, file, cb) {
    cb(null, file.fieldname + '-' + Date.now() + path.extname(file.originalname));
  }
});

const upload = multer({
  storage: storage,
  fileFilter: function (req, file, cb) {
    if (!file.originalname.match(/\.(xls|xlsx)$/)) {
      return cb(new Error('Solo se permiten archivos Excel'));
    }
    cb(null, true);
  },
  limits: {
    fileSize: 50 * 1024 * 1024 // 50MB
  }
}).single('archivo');

/** Alineado a t_articulos: valores si el cliente no los envía en el alta. */
const ARTICULO_CREATE_DEFAULTS = {
  Existencia: 0,
  ExistenciaMinima: 0,
  ExistenciaMaxima: 0,
  PrecioCosto: 0,
  PrecioCostoMasImp: 0,
  PorcentajeIVA1: 0,
  PorcentajeIVA2: 0,
  Lista1: 0,
  Lista2: 0,
  Lista3: 0,
  Lista4: 0,
  Lista5: 0,
  Peso: 0,
  SiempreSeDescarga: 0,
  Iva2SobreNeto: 0,
  PorcentajeVendedor: 0,
  DescuentoXCantidad: '0',
  SeVende: 1,
  Activo: 1,
  EnviadoACentral: 0,
  RequiereFrio: 0,
  EsCompuesto: 0,
  ProveedorArticuloCodigo: ' ',
};

/** En actualización: si el cuerpo no trae la clave, se persiste este valor (columnas que el front suele omitir). */
const ARTICULO_UPDATE_DEFAULTS_IF_ABSENT = {
  SiempreSeDescarga: 0,
  Iva2SobreNeto: 0,
  DescuentoXCantidad: '0',
  EnviadoACentral: 0,
  RequiereFrio: 0,
  EsCompuesto: 0,
};

function mergeArticuloUpdateDefaults(body) {
  const articuloData = { ...body };
  for (const [k, v] of Object.entries(ARTICULO_UPDATE_DEFAULTS_IF_ABSENT)) {
    if (!Object.prototype.hasOwnProperty.call(articuloData, k)) {
      articuloData[k] = v;
    }
  }
  return articuloData;
}

// Obtener todos los artículos para listado de precios (sin paginación)
exports.getAllArticulosForPricing = async (req, res) => {
  try {
    const { Articulo, Proveedor, Rubro } = req.models;
    const {
      activo = 1,
      proveedor = "",
      rubro = "",
      proveedores = "",
      rubros = ""
    } = req.query;

    // Configurar opciones de búsqueda
    const whereClause = {};
    
    // Filtrar por estado activo/inactivo
    if (parseInt(activo) !== -1) {
      whereClause.Activo = parseInt(activo) === 1 ? 1 : 0;
    }
    
    // Filtrar por proveedor
    if (proveedor) {
      whereClause.ProveedorCodigo = proveedor;
    }
    
    // Filtrar por rubro
    if (rubro) {
      whereClause.RubroCodigo = rubro;
    }

    // Filtrar por múltiples proveedores
    if (proveedores) {
      whereClause.ProveedorCodigo = {
        [Op.in]: proveedores.split(',')
      };
    }

    // Filtrar por múltiples rubros
    if (rubros) {
      whereClause.RubroCodigo = {
        [Op.in]: rubros.split(',')
      };
    }

    // Criterio de ordenamiento: por defecto rubro+descripción (listado por rubro).
    // "proveedor" ordena por ProveedorCodigo y luego por Descripcion (listado por proveedor).
    const ordenarPor = req.query.ordenarPor === "proveedor" ? "proveedor" : "rubro";
    const order = ordenarPor === "proveedor"
      ? [["ProveedorCodigo", "ASC"], ["Descripcion", "ASC"]]
      : [["RubroCodigo", "ASC"], ["Descripcion", "ASC"]];

    // Obtener todos los registros sin paginación
    const articulos = await Articulo.findAll({
      where: whereClause,
      order,
      include: [
        {
          model: Proveedor,
          as: "Proveedor",
          attributes: ["Codigo", "Descripcion"],
          required: false
        },
        {
          model: Rubro,
          as: "Rubro",
          attributes: ["Codigo", "Descripcion"],
          required: false
        }
      ]
    });

    const anteriores = await preciosAnterioresPorCodigos(
      req.db,
      articulos.map((articulo) => articulo.Codigo)
    );
    const items = articulos.map((articulo) => {
      const plano = articulo.toJSON();
      const anterior = anteriores.get(String(articulo.Codigo).trim());
      plano.PrecioAnterior = anterior === undefined ? null : anterior;
      return plano;
    });

    return res.status(200).json({
      items,
      total: items.length
    });

  } catch (error) {
    console.error("Error al obtener artículos para listado de precios:", error);
    return res.status(500).json({
      success: false,
      message: "Error al obtener artículos",
      error: error.message
    });
  }
};

// Obtener todos los artículos (con filtros y paginación)
exports.getAllArticulos = async (req, res) => {
  try {
    const { Articulo, Proveedor, Rubro } = req.models;
    const {
      page = 1,
      limit = 10,
      search = "",
      field = "Descripcion",
      order = "ASC",
      activo = 1,
      proveedor = "",
      rubro = "",
      proveedores = "",
      rubros = ""
    } = req.query;

    // Calcular offset para paginación
    const offset = (page - 1) * limit;

    // Configurar opciones de búsqueda
    const whereClause = {};
    
    // Filtrar por estado activo/inactivo
    if (parseInt(activo) !== -1) {
      whereClause.Activo = parseInt(activo) === 1 ? 1 : 0;
    }
    
    // Filtrar por proveedor
    if (proveedor) {
      whereClause.ProveedorCodigo = proveedor;
    }
    
    // Filtrar por rubro
    if (rubro) {
      whereClause.RubroCodigo = rubro;
    }

    // Filtrar por múltiples proveedores
    if (proveedores) {
      whereClause.ProveedorCodigo = {
        [Op.in]: proveedores.split(',')
      };
    }

    // Filtrar por múltiples rubros
    if (rubros) {
      whereClause.RubroCodigo = {
        [Op.in]: rubros.split(',')
      };
    }
    
    if (search) {
      whereClause[Op.or] = [
        { Codigo: { [Op.like]: `%${search}%` } },
        { Descripcion: { [Op.like]: `%${search}%` } },
        { CodigoBarras: { [Op.like]: `%${search}%` } }
      ];
    }

    // Validar campo de ordenamiento
    const validFields = ["Codigo", "Descripcion", "PrecioCosto", "Existencia"];
    const sortField = validFields.includes(field) ? field : "Descripcion";

    // Obtener total de registros
    const count = await Articulo.count({ where: whereClause });

    // Obtener registros paginados
    const articulos = await Articulo.findAll({
      where: whereClause,
      order: [[sortField, order]],
      limit: parseInt(limit),
      offset: parseInt(offset),
      include: [
        {
          model: Proveedor,
          as: "Proveedor",
          attributes: ["Codigo", "Descripcion"],
          required: false
        },
        {
          model: Rubro,
          as: "Rubro",
          attributes: ["Codigo", "Descripcion"],
          required: false
        }
      ]
    });

    // Calcular páginas totales
    const totalPages = Math.ceil(count / limit);

    return res.status(200).json({
      items: articulos,
      meta: {
        totalItems: count,
        itemsPerPage: parseInt(limit),
        currentPage: parseInt(page),
        totalPages: totalPages
      }
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error al obtener los artículos" });
  }
};
// Buscar artículo de la empresa por código de proveedor y código de artículo del proveedor
exports.getArticuloByProveedorYCodigoProveedor = async (req, res) => {
  try {
    const { Articulo } = req.models;
    const { proveedorCodigo, codigoProveedor } = req.query;

    if (!proveedorCodigo || !codigoProveedor) {
      return res.status(400).json({
        success: false,
        message: 'proveedorCodigo y codigoProveedor son requeridos'
      });
    }

    const articulo = await Articulo.findOne({
      where: {
        ProveedorCodigo: proveedorCodigo.trim(),
        ProveedorArticuloCodigo: (codigoProveedor + '').trim()
      },
      attributes: ['Codigo', 'Descripcion', 'ProveedorCodigo', 'ProveedorArticuloCodigo', 'Existencia']
    });

    if (!articulo) {
      return res.status(404).json({ message: 'Artículo no encontrado para ese proveedor y código' });
    }

    return res.status(200).json(articulo);
  } catch (error) {
    console.error('Error al buscar artículo por proveedor/código proveedor:', error);
    return res.status(500).json({
      success: false,
      message: 'Error al buscar artículo',
      error: error.message
    });
  }
};
// Obtener un artículo por Código
exports.getArticuloById = async (req, res) => {
  try {
    const { Articulo, Proveedor, Rubro } = req.models;
    const articulo = await Articulo.findByPk(req.params.id, {
      include: [
        {
          model: Proveedor,
          as: "Proveedor",
          attributes: ["Descripcion"],
        },
        {
          model: Rubro,
          as: "Rubro",
          attributes: ["Descripcion"],
        },
      ],
    });

    if (!articulo) {
      return res.status(404).json({ message: "Artículo no encontrado" });
    }

    return res.status(200).json(articulo);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error al obtener el artículo" });
  }
};

exports.getCostoHistoricoArticulo = async (req, res) => {
  try {
    const historial = await ultimosCostos(req.db, req.params.id, 3);
    return res.status(200).json({ historial });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error al obtener el historial de costo" });
  }
};

exports.getCostoHistorico = async (req, res) => {
  try {
    const { Articulo } = req.models;
    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const search = String(req.query.search || '').trim();
    const offset = (page - 1) * limit;

    const whereClause = {};
    if (search) {
      whereClause[Op.or] = [
        { Codigo: { [Op.like]: `%${search}%` } },
        { Descripcion: { [Op.like]: `%${search}%` } },
      ];
    }

    const totalItems = await Articulo.count({ where: whereClause });
    const articulos = await Articulo.findAll({
      where: whereClause,
      attributes: ['Codigo', 'Descripcion', 'FechaActualizacionCosto', 'PrecioCosto'],
      order: [['Descripcion', 'ASC']],
      limit,
      offset,
    });

    const porCodigo = await ultimosCostosPorCodigos(
      req.db,
      articulos.map((articulo) => articulo.Codigo),
      3
    );

    return res.status(200).json({
      items: articulos.map((articulo) => ({
        Codigo: articulo.Codigo,
        Descripcion: articulo.Descripcion,
        FechaActualizacionCosto: articulo.FechaActualizacionCosto,
        PrecioCosto: articulo.PrecioCosto,
        historial: porCodigo.get(articulo.Codigo) || [],
      })),
      meta: {
        totalItems,
        itemsPerPage: limit,
        currentPage: page,
        totalPages: Math.ceil(totalItems / limit) || 0,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error al obtener el historial de costos" });
  }
};

// Crear nuevo artículo
exports.createArticulo = async (req, res) => {
  try {
    const { Articulo } = req.models;
    // Validar campos obligatorios
    if (!req.body.Codigo || !req.body.Descripcion) {
      return res.status(400).json({
        message: "Los campos Código y Descripción son obligatorios",
      });
    }

    // Verificar si ya existe un artículo con ese código
    const existingArticulo = await Articulo.findByPk(req.body.Codigo);
    if (existingArticulo) {
      return res.status(400).json({
        message: "Ya existe un artículo con ese código",
      });
    }

    const articuloData = { ...ARTICULO_CREATE_DEFAULTS, ...req.body };
    articuloData.UnidadesPorBulto = normalizarUnidadesPorBulto(articuloData.UnidadesPorBulto);

    // Convertir cadenas vacías a NULL para campos que son claves foráneas
    if (articuloData.ProveedorCodigo === "") {
      articuloData.ProveedorCodigo = null;
    }

    if (articuloData.RubroCodigo === "") {
      articuloData.RubroCodigo = null;
    }

    if (articuloData.FamiliaCodigo === "") {
      articuloData.FamiliaCodigo = null;
    }

    if (articuloData.SubFamiliaCodigo === "") {
      articuloData.SubFamiliaCodigo = null;
    }

    delete articuloData.FechaActualizacionCosto;

    const transaction = await req.db.transaction();
    try {
      const nuevoArticulo = await Articulo.create(articuloData, { transaction });
      await registrarCostoSiCambio({
        sequelize: req.db,
        Historial: req.models.ArticuloCostoHistorial,
        articulo: nuevoArticulo,
        costoAnterior: null,
        costoNuevo: articuloData.PrecioCosto,
        transaction,
      });
      await transaction.commit();
      return res.status(201).json(nuevoArticulo);
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error(error);

    // Si hay un error de clave foránea, proporcionar un mensaje más específico
    if (error.name === "SequelizeForeignKeyConstraintError") {
      return res.status(400).json({
        message: `Error de clave foránea: No existe el valor proporcionado en la tabla ${
          error.table
        } para el campo ${error.fields.join(", ")}`,
      });
    }

    return res.status(500).json({ message: "Error al crear el artículo" });
  }
};

// Actualizar artículo
exports.updateArticulo = async (req, res) => {
  try {
    const { Articulo } = req.models;
    // Validar campos obligatorios
    if (!req.body.Descripcion) {
      return res.status(400).json({
        message: "El campo Descripción es obligatorio",
      });
    }

    // Buscar el artículo a actualizar
    const articulo = await Articulo.findByPk(req.params.id);
    if (!articulo) {
      return res.status(404).json({ message: "Artículo no encontrado" });
    }

    const articuloData = mergeArticuloUpdateDefaults(req.body);
    articuloData.UnidadesPorBulto = normalizarUnidadesPorBulto(articuloData.UnidadesPorBulto);
    delete articuloData.FechaActualizacionCosto;
    const costoAnterior = articulo.PrecioCosto;
    const existenciaAnterior = articulo.Existencia;

    // Convertir cadenas vacías a NULL para campos que son claves foráneas
    if (articuloData.ProveedorCodigo === "") {
      articuloData.ProveedorCodigo = null;
    }

    if (articuloData.RubroCodigo === "") {
      articuloData.RubroCodigo = null;
    }

    if (articuloData.FamiliaCodigo === "") {
      articuloData.FamiliaCodigo = null;
    }

    if (articuloData.SubFamiliaCodigo === "") {
      articuloData.SubFamiliaCodigo = null;
    }

    const transaction = await req.db.transaction();
    try {
      await articulo.update(articuloData, { transaction });
      await registrarCostoSiCambio({
        sequelize: req.db,
        Historial: req.models.ArticuloCostoHistorial,
        articulo,
        costoAnterior,
        costoNuevo: articuloData.PrecioCosto,
        transaction,
      });
      await registrarAjusteExistencia({
        models: req.models,
        articulo,
        existenciaAnterior,
        existenciaNueva: articuloData.Existencia,
        transaction,
      });
      await transaction.commit();
      return res.status(200).json(articulo);
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error(error);

    // Si hay un error de clave foránea, proporcionar un mensaje más específico
    if (error.name === "SequelizeForeignKeyConstraintError") {
      return res.status(400).json({
        message: `Error de clave foránea: No existe el valor proporcionado en la tabla ${
          error.table
        } para el campo ${error.fields.join(", ")}`,
      });
    }

    return res.status(500).json({ message: "Error al actualizar el artículo" });
  }
};

// Eliminar artículo
exports.deleteArticulo = async (req, res) => {
  try {
    const articulo = await req.models.Articulo.findByPk(req.params.id);

    if (!articulo) {
      return res.status(404).json({ message: "Artículo no encontrado" });
    }

    await articulo.destroy();

    return res
      .status(200)
      .json({ message: "Artículo eliminado correctamente" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error al eliminar el artículo" });
  }
};

// Asociar código de barras a un artículo
exports.asociarCodigoBarras = async (req, res) => {
  try {
    const { codigoArticulo, codigoBarras } = req.body;

    if (!codigoArticulo || !codigoBarras) {
      return res.status(400).json({
        message: "Se requieren el código del artículo y el código de barras"
      });
    }

    // Buscar el artículo
    const articulo = await req.models.Articulo.findByPk(codigoArticulo);
    if (!articulo) {
      return res.status(404).json({
        message: "Artículo no encontrado"
      });
    }

    // Verificar si el código de barras ya está asociado a otro artículo
    const articuloExistente = await req.models.Articulo.findOne({
      where: {
        CodigoBarras: codigoBarras,
        Codigo: { [Op.ne]: codigoArticulo }
      }
    });

    if (articuloExistente) {
      return res.status(400).json({
        message: `El código de barras ${codigoBarras} ya está asociado al artículo ${articuloExistente.Codigo} - ${articuloExistente.Descripcion}`
      });
    }

    // Actualizar el artículo con el nuevo código de barras
    await articulo.update({ CodigoBarras: codigoBarras });

    return res.status(200).json({
      message: "Código de barras asociado correctamente",
      articulo: {
        Codigo: articulo.Codigo,
        Descripcion: articulo.Descripcion,
        CodigoBarras: codigoBarras
      }
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      message: "Error al asociar el código de barras"
    });
  }
};

// Actualizar precios de artículos
exports.actualizarPrecios = async (req, res) => {
  const transaction = await req.db.transaction();
  
  try {
    const { articulos, porcentaje } = req.body;

    if (!articulos || !Array.isArray(articulos) || articulos.length === 0) {
      return res.status(400).json({ message: "Debe proporcionar una lista de artículos" });
    }

    if (!porcentaje || isNaN(porcentaje)) {
      return res.status(400).json({ message: "Debe proporcionar un porcentaje válido" });
    }

    // Obtener los artículos a actualizar
    const articulosToUpdate = await req.models.Articulo.findAll({
      where: {
        Codigo: {
          [Op.in]: articulos
        }
      },
      transaction
    });

    // Actualizar cada artículo
    for (const articulo of articulosToUpdate) {
      const costoAnterior = articulo.PrecioCosto;
      const precioCosto = Number(costoAnterior) || 0;
      const nuevoPrecioCosto = precioCosto * (1 + (porcentaje / 100));
      
      await articulo.update({
        PrecioCosto: nuevoPrecioCosto,
        PrecioCostoMasImp: nuevoPrecioCosto * (1 + (articulo.PorcentajeIVA1 || 0) / 100)
      }, { transaction });
      await registrarCostoSiCambio({
        sequelize: req.db,
        Historial: req.models.ArticuloCostoHistorial,
        articulo,
        costoAnterior,
        costoNuevo: nuevoPrecioCosto,
        transaction,
      });
    }

    await transaction.commit();

    return res.status(200).json({
      message: "Precios actualizados correctamente",
      articulosActualizados: articulosToUpdate.length
    });

  } catch (error) {
    await transaction.rollback();
    console.error("Error al actualizar precios:", error);
    return res.status(500).json({ message: "Error al actualizar los precios" });
  }
};

// Obtener artículos con stock bajo (existencia menor que existenciaMinima)
exports.getStockBajo = async (req, res) => {
  try {
    const { Articulo, Proveedor, Rubro } = req.models;
    const {
      page = 1,
      limit = 10,
      search = "",
      field = "Descripcion",
      order = "ASC",
      proveedor = ""
    } = req.query;

    // Calcular offset para paginación
    const offset = (page - 1) * limit;

    // Configurar opciones de búsqueda
    const whereClause = {
      Activo: 1,
      ExistenciaMinima: { 
        [Op.gt]: 0
      },
      Existencia: {
        [Op.lt]: req.db.col('ExistenciaMinima')
      }
    };
    
    // Filtrar por proveedor si se especifica
    if (proveedor && proveedor !== 'todos') {
      whereClause.ProveedorCodigo = proveedor;
    }
    
    if (search) {
      whereClause[Op.and] = [
        {
          [Op.or]: [
            { Codigo: { [Op.like]: `%${search}%` } },
            { Descripcion: { [Op.like]: `%${search}%` } },
            { CodigoBarras: { [Op.like]: `%${search}%` } }
          ]
        }
      ];
    }

    // Validar campo de ordenamiento
    const validFields = ["Codigo", "Descripcion", "Existencia", "ExistenciaMinima"];
    const sortField = validFields.includes(field) ? field : "Descripcion";

    // Obtener total de registros
    const count = await Articulo.count({ where: whereClause });

    // Obtener registros paginados
    const articulos = await Articulo.findAll({
      attributes: [
        'Codigo', 'Descripcion', 'PrecioCosto', 'Existencia', 
        'ExistenciaMinima', // Añadir este campo explícitamente
        'Activo', 'PorcentajeIVA1', 'Lista1', 'Lista2', 
        'Lista3', 'Lista4', 'Lista5', 'ProveedorCodigo', 'RubroCodigo'
      ],
      where: whereClause,
      order: [[sortField, order]],
      limit: parseInt(limit),
      offset: parseInt(offset),
      include: [
        {
          model: Proveedor,
          as: "Proveedor",
          attributes: ["Codigo", "Descripcion"],
          required: false
        },
        {
          model: Rubro,
          as: "Rubro",
          attributes: ["Codigo", "Descripcion"],
          required: false
        }
      ]
    });

    // Calcular páginas totales
    const totalPages = Math.ceil(count / limit);

    return res.status(200).json({
      items: articulos,
      totalItems: count,
      itemsPerPage: parseInt(limit),
      currentPage: parseInt(page),
      totalPages: totalPages
    });
  } catch (error) {
    console.error("Error al obtener artículos con stock bajo:", error);
    return res.status(500).json({ message: "Error al obtener los artículos con stock bajo" });
  }
};

// Procesar lista de precios desde Excel
exports.procesarListaPrecios = async (req, res) => {
  try {
    const { Articulo } = req.models;
    
    // Log detallado de la solicitud
    console.log('\n=== Inicio de procesamiento de lista de precios ===');
    console.log('Headers completos:', req.headers);
    console.log('Method:', req.method);
    console.log('URL:', req.url);
    console.log('Body:', req.body);
    console.log('File:', req.file);
    
    // Verificar si hay archivo
    if (!req.file) {
      console.log('No se encontró archivo en la solicitud');
      return res.status(400).json({ 
        message: "No se ha proporcionado ningún archivo"
      });
    }

    // Verificar datos del formulario
    const formData = {
      proveedorCodigo: req.body.proveedorCodigo,
      columnaCodigoArticulo: req.body.columnaCodigoArticulo,
      columnaPrecioCosto: req.body.columnaPrecioCosto,
      porcentajeAjuste: req.body.porcentajeAjuste
    };

    console.log('Datos del formulario:', formData);

    // Validar datos requeridos
    if (!formData.proveedorCodigo) {
      return res.status(400).json({ 
        message: "El código de proveedor es requerido"
      });
    }

    if (!formData.columnaCodigoArticulo) {
      return res.status(400).json({ 
        message: "La columna de código de artículo es requerida"
      });
    }

    if (!formData.columnaPrecioCosto) {
      return res.status(400).json({ 
        message: "La columna de precio de costo es requerida"
      });
    }

    let workbook;
    try {
      console.log('Intentando leer archivo Excel desde:', req.file.path);
      workbook = XLSX.readFile(req.file.path);
    } catch (err) {
      console.error('Error al leer archivo Excel:', err);
      return res.status(400).json({ 
        message: "Error al leer el archivo Excel. Asegúrese de que es un archivo Excel válido.",
        error: err.message
      });
    }

    if (!workbook.SheetNames.length) {
      return res.status(400).json({ message: "El archivo Excel no contiene hojas" });
    }

    console.log('Hojas disponibles:', workbook.SheetNames);
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const datos = XLSX.utils.sheet_to_json(worksheet);

    if (!datos || datos.length === 0) {
      return res.status(400).json({ message: "El archivo Excel está vacío o no tiene el formato esperado" });
    }

    console.log('Primera fila del Excel:', datos[0]);
    console.log('Columnas disponibles:', Object.keys(datos[0]));

    // Verificar que las columnas existan en el Excel
    if (!datos.length || !(formData.columnaCodigoArticulo in datos[0])) {
      return res.status(400).json({ 
        message: `La columna "${formData.columnaCodigoArticulo}" no existe en el archivo Excel`,
        columnasDisponibles: Object.keys(datos[0])
      });
    }

    if (!(formData.columnaPrecioCosto in datos[0])) {
      return res.status(400).json({ 
        message: `La columna "${formData.columnaPrecioCosto}" no existe en el archivo Excel`,
        columnasDisponibles: Object.keys(datos[0])
      });
    }

    // Obtener los códigos de artículos del Excel
    const codigosArticulos = datos
      .map(row => row[formData.columnaCodigoArticulo]?.toString().trim())
      .filter(Boolean);

    console.log(`Códigos de artículos encontrados: ${codigosArticulos.length}`);

    if (codigosArticulos.length === 0) {
      return res.status(400).json({ message: "No se encontraron códigos de artículos válidos en el archivo" });
    }

    // Buscar artículos en la base de datos usando ProveedorArticuloCodigo
    const articulos = await Articulo.findAll({
      where: {
        ProveedorArticuloCodigo: { [Op.in]: codigosArticulos },
        ProveedorCodigo: formData.proveedorCodigo
      }
    });

    console.log(`Artículos encontrados en la base de datos: ${articulos.length}`);

    if (articulos.length === 0) {
      return res.status(400).json({ 
        message: "No se encontraron artículos en la base de datos que coincidan con los códigos del archivo y el proveedor seleccionado" 
      });
    }

    // Crear mapa de precios del Excel
    const preciosExcel = {};
    datos.forEach(row => {
      const codigo = row[formData.columnaCodigoArticulo]?.toString().trim();
      const precio = parseFloat(row[formData.columnaPrecioCosto]);
      if (codigo && !isNaN(precio)) {
        preciosExcel[codigo] = precio;
      }
    });

    // Preparar lista de artículos para actualizar usando ProveedorArticuloCodigo
    const articulosParaActualizar = articulos.map(articulo => {
      const precioCostoNuevo = preciosExcel[articulo.ProveedorArticuloCodigo];
      const precioCostoAjustado = precioCostoNuevo * (1 + (parseFloat(formData.porcentajeAjuste) || 0) / 100);
      
      return {
        Codigo: articulo.Codigo,
        Descripcion: articulo.Descripcion,
        PrecioCostoActual: articulo.PrecioCosto,
        PrecioCostoNuevo: precioCostoAjustado,
        Incluir: true
      };
    }).filter(a => !isNaN(a.PrecioCostoNuevo));

    console.log(`Artículos preparados para actualizar: ${articulosParaActualizar.length}`);

    if (articulosParaActualizar.length === 0) {
      return res.status(400).json({ message: "No se encontraron precios válidos para actualizar" });
    }

    return res.status(200).json({
      articulos: articulosParaActualizar
    });

  } catch (error) {
    console.error("Error al procesar lista de precios:", error);
    return res.status(500).json({ 
      message: "Error al procesar la lista de precios",
      error: error.message 
    });
  }
};

// Actualizar precios desde lista
exports.actualizarPreciosLista = async (req, res) => {
  try {
    const { Articulo } = req.models;
    // Obtener la conexión de la empresa
    const connection = req.db;
    
    // Crear transacción usando la conexión de la empresa específica
    const transaction = await connection.transaction();
    
    try {
      const { articulos } = req.body;

      if (!articulos || !Array.isArray(articulos) || articulos.length === 0) {
        return res.status(400).json({ message: "Debe proporcionar una lista de artículos" });
      }

      // Actualizar cada artículo
      for (const articuloData of articulos) {
        const articulo = await Articulo.findByPk(articuloData.Codigo, { transaction });
        
        if (articulo) {
          const costoAnterior = articulo.PrecioCosto;
          await articulo.update({
            PrecioCosto: articuloData.PrecioCostoNuevo,
            PrecioCostoMasImp: articuloData.PrecioCostoNuevo * (1 + (articulo.PorcentajeIVA1 || 0) / 100)
          }, { transaction });
          await registrarCostoSiCambio({
            sequelize: connection,
            Historial: req.models.ArticuloCostoHistorial,
            articulo,
            costoAnterior,
            costoNuevo: articuloData.PrecioCostoNuevo,
            transaction,
          });
        }
      }

      await transaction.commit();

      return res.status(200).json({
        message: "Precios actualizados correctamente",
        articulosActualizados: articulos.length
      });

    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error("Error al actualizar precios desde lista:", error);
    return res.status(500).json({ message: "Error al actualizar los precios" });
  }
};

// Actualizar precios manualmente (PrecioCosto y/o Lista1-5 por artículo)
exports.actualizarPreciosManual = async (req, res) => {
  try {
    const { Articulo } = req.models;
    const connection = req.db;
    const transaction = await connection.transaction();

    try {
      const { articulos } = req.body;

      if (!articulos || !Array.isArray(articulos) || articulos.length === 0) {
        return res.status(400).json({ message: "Debe proporcionar una lista de artículos" });
      }

      for (const item of articulos) {
        const { Codigo, PrecioCosto, PrecioCostoMasImp, Lista1, Lista2, Lista3, Lista4, Lista5 } = item;
        if (!Codigo) continue;

        const articulo = await Articulo.findByPk(Codigo, { transaction });
        if (!articulo) continue;

        const costoAnterior = articulo.PrecioCosto;
        const updates = {};
        const iva = articulo.PorcentajeIVA1 || 0;

        if (PrecioCosto !== undefined && PrecioCosto !== null && !isNaN(Number(PrecioCosto))) {
          const costo = Number(PrecioCosto);
          updates.PrecioCosto = costo;
          updates.PrecioCostoMasImp = costo * (1 + iva / 100);
        }
        if (PrecioCostoMasImp !== undefined && PrecioCostoMasImp !== null && !isNaN(Number(PrecioCostoMasImp))) {
          const costoMasImp = Number(PrecioCostoMasImp);
          updates.PrecioCostoMasImp = costoMasImp;
          updates.PrecioCosto = costoMasImp / (1 + iva / 100);
        }
        if (Lista1 !== undefined && Lista1 !== null && !isNaN(Number(Lista1))) updates.Lista1 = Number(Lista1);
        if (Lista2 !== undefined && Lista2 !== null && !isNaN(Number(Lista2))) updates.Lista2 = Number(Lista2);
        if (Lista3 !== undefined && Lista3 !== null && !isNaN(Number(Lista3))) updates.Lista3 = Number(Lista3);
        if (Lista4 !== undefined && Lista4 !== null && !isNaN(Number(Lista4))) updates.Lista4 = Number(Lista4);
        if (Lista5 !== undefined && Lista5 !== null && !isNaN(Number(Lista5))) updates.Lista5 = Number(Lista5);

        if (Object.keys(updates).length > 0) {
          await articulo.update(updates, { transaction });
        }
        if (Object.prototype.hasOwnProperty.call(updates, 'PrecioCosto')) {
          await registrarCostoSiCambio({
            sequelize: connection,
            Historial: req.models.ArticuloCostoHistorial,
            articulo,
            costoAnterior,
            costoNuevo: updates.PrecioCosto,
            transaction,
          });
        }
      }

      await transaction.commit();

      return res.status(200).json({
        message: "Precios actualizados correctamente",
        articulosActualizados: articulos.length
      });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error("Error al actualizar precios manual:", error);
    return res.status(500).json({ message: "Error al actualizar los precios" });
  }
};

exports.actualizarPreciosStock = async (req, res) => {
  const { articulos } = req.body;
  if (!articulos || !Array.isArray(articulos) || articulos.length === 0) {
    return res.status(400).json({ message: "Debe proporcionar una lista de artículos" });
  }

  let transaction = null;
  try {
    const { Articulo, ArticuloCostoHistorial } = req.models;
    await ensureCostoHistorialSchema(req.db);

    const errores = [];
    const porItem = new Map();
    for (const item of articulos) {
      const codigo = String(item?.Codigo || "").trim();
      if (!codigo) {
        errores.push({ codigo: "", mensaje: "Código de artículo requerido" });
        continue;
      }
      porItem.set(codigo, item);
    }

    transaction = await req.db.transaction();
    const encontrados = porItem.size
      ? await Articulo.findAll({
          where: { Codigo: { [Op.in]: [...porItem.keys()] } },
          transaction,
        })
      : [];
    const porArticulo = new Map(encontrados.map((articulo) => [articulo.Codigo, articulo]));

    const preparados = [];
    for (const [codigo, item] of porItem) {
      const articulo = porArticulo.get(codigo);
      if (!articulo) {
        errores.push({ codigo, mensaje: "Artículo no encontrado" });
        continue;
      }
      const prep = prepararActualizacionPreciosStock(articulo, item);
      if (!prep.ok) {
        errores.push({ codigo, mensaje: prep.error });
        continue;
      }
      if (prep.noop) continue;
      preparados.push({ articulo, prep });
    }

    const ahora = new Date();
    const historial = [];
    const ajustes = [];
    for (const { articulo, prep } of preparados) {
      if (prep.registrarCosto) {
        prep.updates.FechaActualizacionCosto = ahora;
        historial.push({
          ArticuloCodigo: articulo.Codigo,
          Fecha: ahora,
          PrecioCosto: redondearCosto(prep.updates.PrecioCosto),
        });
      }
      await articulo.update(prep.updates, { transaction });
      if (prep.ajuste) {
        ajustes.push({
          codigo: articulo.Codigo,
          cantidad: prep.ajuste.cantidad,
          movimientoTipo: prep.ajuste.movimientoTipo,
        });
      }
    }

    if (historial.length) {
      await ArticuloCostoHistorial.bulkCreate(historial, { transaction });
    }

    const bloques = await registrarAjustesEnBloque({
      models: req.models,
      lineas: ajustes,
      transaction,
      observacion: OBSERVACION_AJUSTE,
    });

    await transaction.commit();
    transaction = null;

    const movimientosCreados = (bloques.ingreso ? 1 : 0) + (bloques.egreso ? 1 : 0);
    return res.status(200).json({
      message: "Actualización de precios y stock aplicada",
      actualizados: preparados.length,
      movimientosCreados,
      ingreso: bloques.ingreso,
      egreso: bloques.egreso,
      errores,
    });
  } catch (error) {
    if (transaction) await transaction.rollback();
    console.error("Error al actualizar precios y stock:", error);
    return res.status(500).json({ message: "Error al actualizar precios y stock" });
  }
};

// Generar listado de precios en PDF
exports.generarListadoPreciosPDF = async (req, res) => {
  try {
    const PDFDocument = require('pdfkit');
    const { empresa, fecha, listaPrecio, mostrarExistencia, articulosPorRubro, rubros, ordenRubros } = req.body;

    // Crear documento PDF
    const doc = new PDFDocument({
      size: 'A4',
      margin: 30
    });

    // Configurar headers para PDF
    res.setHeader('Content-Type', 'application/pdf');
    const nombreEmpresa = empresa?.RazonSocial || 'Empresa';
    const nombreArchivo = `${nombreEmpresa}_listade_precios_${fecha}.pdf`;
    res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);

    // Pipe el PDF a la respuesta
    doc.pipe(res);
    
    // Configurar fuente para soporte Unicode
    doc.font('Helvetica');

    // Función para obtener precio según lista
    const getPrecioLista = (articulo) => {
      const precioCosto = articulo.PrecioCosto || 0;
      let porcentajeLista = 0;
      
      // Obtener el porcentaje de la lista seleccionada
      switch (listaPrecio) {
        case 1: porcentajeLista = articulo.PorcentajeLista1 || 0; break;
        case 2: porcentajeLista = articulo.PorcentajeLista2 || 0; break;
        case 3: porcentajeLista = articulo.PorcentajeLista3 || 0; break;
        case 4: porcentajeLista = articulo.PorcentajeLista4 || 0; break;
        case 5: porcentajeLista = articulo.PorcentajeLista5 || 0; break;
        default: porcentajeLista = articulo.PorcentajeLista1 || 0; break;
      }
      
      // Calcular precio de lista: precio de costo + porcentaje
      return precioCosto * (1 + porcentajeLista / 100);
    };

    // Función para obtener precio con IVA
    const getPrecioConIva = (articulo) => {
      const precioLista = getPrecioLista(articulo);
      const porcentajeIva = alicuotaIvaArticulo(articulo);
      return precioLista * (1 + porcentajeIva / 100);
    };

    // Función para obtener nivel de existencia
    const getNivelExistencia = (articulo) => {
      if (!mostrarExistencia) return '';
      
      const existencia = articulo.Existencia || 0;
      const existenciaMinima = articulo.ExistenciaMinima || 0;
      
      if (existencia === 0) return 'X'; // Sin stock
      if (existencia <= existenciaMinima) return '!'; // Stock bajo
      return 'OK'; // Stock alto
    };

    // Función para obtener nombre del rubro
    const getNombreRubro = (codigo) => {
      if (codigo === 'SIN_RUBRO') return 'Sin Rubro';
      const rubro = rubros.find(r => r.Codigo === codigo);
      return rubro ? rubro.Descripcion : `Rubro ${codigo}`;
    };

    // Encabezado
    doc.fontSize(20).font('Helvetica-Bold').text(empresa?.RazonSocial || 'Empresa', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(16).font('Helvetica').text(`Listado de Precios - Lista ${listaPrecio}`, { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(12).text(`Fecha: ${formatearFecha(fecha)}`, { align: 'center' });
    doc.moveDown(2);

    let yPosition = doc.y;
    const pageHeight = doc.page.height - 60;
    const margin = 30;

    // Ordenar rubros según el orden proporcionado
    const rubrosOrdenados = ordenRubros && Array.isArray(ordenRubros) 
      ? ordenRubros.filter(codigo => articulosPorRubro[codigo])
      : Object.keys(articulosPorRubro);

    // Iterar por cada rubro en el orden correcto
    for (const rubroCodigo of rubrosOrdenados) {
      const articulos = articulosPorRubro[rubroCodigo];
      const nombreRubro = getNombreRubro(rubroCodigo);
      
      // Verificar si necesitamos nueva página
      if (yPosition > pageHeight - 100) {
        doc.addPage();
        yPosition = margin;
      }

      // Título del rubro
      doc.fontSize(14).font('Helvetica-Bold').text(nombreRubro, { ellipsis: true });
      doc.moveDown(0.5);
      // Reposicionar cursor a la izquierda después del título
      doc.x = margin;
    

      // Tabla de artículos
      const tableTop = doc.y;
      const tableLeft = margin;
      const columnWidth = {
        codigo: 70,
        descripcion: 280,
        precioLista: 70,
        precioConIva: 70
      };

      if (mostrarExistencia) {
        columnWidth.existencia = 50;
      }

      // Encabezados de tabla
      doc.fontSize(10).font('Helvetica-Bold');
      let x = tableLeft;
      doc.text('Código', x, tableTop, { width: columnWidth.codigo, ellipsis: true });
      x += columnWidth.codigo;
      doc.text('Descripción', x, tableTop, { width: columnWidth.descripcion, ellipsis: true });
      x += columnWidth.descripcion;
      doc.text('Precio', x, tableTop, { width: columnWidth.precioLista, align: 'right' });
      x += columnWidth.precioLista;
      doc.text('Precio+IVA', x, tableTop, { width: columnWidth.precioConIva, align: 'right' });
      
      if (mostrarExistencia) {
        x += columnWidth.precioConIva;
        doc.text('Stock', x, tableTop, { width: columnWidth.existencia, align: 'center' });
      }

      doc.moveDown(0.5);
      // Reposicionar cursor a la izquierda después de los encabezados
      doc.x = margin;

      // Línea separadora
      doc.strokeColor('#000000').moveTo(tableLeft, doc.y).lineTo(tableLeft + Object.values(columnWidth).reduce((a, b) => a + b, 0), doc.y).stroke();
      doc.moveDown(0.5);
      // Reposicionar cursor a la izquierda después de la línea separadora
      doc.x = margin;

      // Artículos del rubro
      doc.fontSize(9).font('Helvetica');
      
      for (const articulo of articulos) {
        // Verificar si necesitamos nueva página
        if (doc.y > pageHeight - 50) {
          doc.addPage();
          yPosition = margin;
        }

        const currentY = doc.y;
        x = tableLeft;
        doc.text(articulo.Codigo || '', x, currentY, { width: columnWidth.codigo, ellipsis: true });
        x += columnWidth.codigo;
        doc.text(articulo.Descripcion || '', x, currentY, { width: columnWidth.descripcion, ellipsis: true });
        x += columnWidth.descripcion;
        doc.text(`$${getPrecioLista(articulo).toFixed(2)}`, x, currentY, { width: columnWidth.precioLista, align: 'right' });
        x += columnWidth.precioLista;
        doc.text(`$${getPrecioConIva(articulo).toFixed(2)}`, x, currentY, { width: columnWidth.precioConIva, align: 'right' });
        
        if (mostrarExistencia) {
          x += columnWidth.precioConIva;
          const nivelExistencia = getNivelExistencia(articulo);
          doc.text(nivelExistencia, x, currentY, { width: columnWidth.existencia, align: 'center' });
        }

        // Mover a la siguiente línea sin saltos adicionales
        doc.y = currentY + 15; // Espacio fijo entre líneas
        // Reposicionar cursor a la izquierda
        doc.x = margin;
      }

      doc.moveDown(1);
      yPosition = doc.y;
    }

    // Pie de página
    doc.moveDown(2);
    doc.fontSize(10).font('Helvetica').text(`Total de artículos: ${Object.values(articulosPorRubro).flat().length}`, { align: 'center', ellipsis: true });
    doc.moveDown(0.5);
    doc.text(`Generado el ${fecha}`, { align: 'center', ellipsis: true });
    
    // Leyenda de stock si está habilitada
    if (mostrarExistencia) {
      doc.moveDown(1);
      doc.fontSize(8).font('Helvetica').text('Leyenda Stock: OK Alto | ! Bajo | X Sin stock', { align: 'center' });
    }

    // Finalizar PDF
    doc.end();

  } catch (error) {
    console.error('Error al generar PDF:', error);
    res.status(500).json({
      success: false,
      message: 'Error al generar PDF',
      error: error.message
    });
  }
};

// Generar resumen de existencia en PDF
exports.generarResumenExistenciaPDF = async (req, res) => {
  try {
    const PDFDocument = require('pdfkit');
    const { empresa, fecha, agrupamiento, gruposOrdenados } = req.body;
    // gruposOrdenados: [{ nombre: string, articulos: [{ Codigo, Descripcion, Existencia, ExistenciaMinima }] }]

    const doc = new PDFDocument({
      size: 'A4',
      margin: 30
    });

    res.setHeader('Content-Type', 'application/pdf');
    const nombreEmpresa = empresa?.RazonSocial || 'Empresa';
    const nombreArchivo = `${nombreEmpresa}_resumen_existencia_${fecha}.pdf`;
    res.setHeader('Content-Disposition', `attachment; filename="${nombreArchivo}"`);

    doc.pipe(res);
    doc.font('Helvetica');

    const margin = 30;
    const pageWidth = doc.page.width - margin * 2;
    const pageHeight = doc.page.height - 60;

    const getEstado = (articulo) => {
      const existencia = articulo.Existencia || 0;
      const minima = articulo.ExistenciaMinima || 0;
      if (existencia === 0) return 'SIN STOCK';
      if (existencia <= minima) return 'BAJO';
      return 'OK';
    };

    // Contadores globales
    let totalArticulos = 0;
    let totalOk = 0;
    let totalBajo = 0;
    let totalSinStock = 0;

    for (const grupo of gruposOrdenados) {
      for (const art of grupo.articulos) {
        totalArticulos++;
        const estado = getEstado(art);
        if (estado === 'OK') totalOk++;
        else if (estado === 'BAJO') totalBajo++;
        else totalSinStock++;
      }
    }

    // Encabezado
    doc.fontSize(20).font('Helvetica-Bold').text(empresa?.RazonSocial || 'Empresa', { align: 'center' });
    doc.moveDown(0.5);
    const etiquetaAgrupamiento = agrupamiento === 'rubro' ? 'Rubro' : 'Proveedor';
    doc.fontSize(16).font('Helvetica').text(`Resumen de Existencia - por ${etiquetaAgrupamiento}`, { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(11).text(`Fecha: ${formatearFecha(fecha)}`, { align: 'center' });
    doc.moveDown(0.5);

    // Resumen rápido
    doc.fontSize(10).font('Helvetica');
    const resumenTexto = `Total: ${totalArticulos}  |  Stock OK: ${totalOk}  |  Stock Bajo: ${totalBajo}  |  Sin Stock: ${totalSinStock}`;
    doc.text(resumenTexto, { align: 'center' });
    doc.moveDown(1.5);

    const columnWidth = {
      codigo: 80,
      descripcion: pageWidth - 80 - 80 - 80,
      existencia: 80,
      minima: 80
    };

    const drawTableHeader = () => {
      const headerY = doc.y;
      let x = margin;
      doc.fontSize(9).font('Helvetica-Bold');
      doc.text('Codigo', x, headerY, { width: columnWidth.codigo, ellipsis: true });
      x += columnWidth.codigo;
      doc.text('Descripcion', x, headerY, { width: columnWidth.descripcion, ellipsis: true });
      x += columnWidth.descripcion;
      doc.text('Existencia', x, headerY, { width: columnWidth.existencia, align: 'right' });
      x += columnWidth.existencia;
      doc.text('Minima', x, headerY, { width: columnWidth.minima, align: 'right' });

      doc.moveDown(0.5);
      doc.x = margin;
      doc.strokeColor('#000000').moveTo(margin, doc.y).lineTo(margin + pageWidth, doc.y).stroke();
      doc.moveDown(0.4);
      doc.x = margin;
    };

    for (const grupo of gruposOrdenados) {
      if (doc.y > pageHeight - 80) {
        doc.addPage();
      }

      doc.fontSize(13).font('Helvetica-Bold').text(`${grupo.nombre}`, margin);
      doc.fontSize(9).font('Helvetica').text(`${grupo.articulos.length} articulos`, margin);
      doc.moveDown(0.5);
      doc.x = margin;

      drawTableHeader();

      doc.fontSize(8).font('Helvetica');

      for (const articulo of grupo.articulos) {
        if (doc.y > pageHeight - 30) {
          doc.addPage();
          drawTableHeader();
          doc.fontSize(8).font('Helvetica');
        }

        const currentY = doc.y;
        let x = margin;
        doc.text(articulo.Codigo || '', x, currentY, { width: columnWidth.codigo, ellipsis: true });
        x += columnWidth.codigo;
        doc.text(articulo.Descripcion || '', x, currentY, { width: columnWidth.descripcion, ellipsis: true });
        x += columnWidth.descripcion;

        const existencia = articulo.Existencia || 0;
        const minima = articulo.ExistenciaMinima || 0;
        doc.text(String(existencia), x, currentY, { width: columnWidth.existencia, align: 'right' });
        x += columnWidth.existencia;
        doc.text(String(minima), x, currentY, { width: columnWidth.minima, align: 'right' });

        doc.y = currentY + 14;
        doc.x = margin;
      }

      doc.moveDown(1);
    }

    // Pie de página
    if (doc.y > pageHeight - 60) {
      doc.addPage();
    }
    doc.moveDown(1);
    doc.fontSize(9).font('Helvetica').text(resumenTexto, { align: 'center' });
    doc.moveDown(0.3);
    doc.text(`Generado el ${fecha}`, { align: 'center' });

    doc.end();

  } catch (error) {
    console.error('Error al generar PDF de existencia:', error);
    res.status(500).json({
      success: false,
      message: 'Error al generar PDF de existencia',
      error: error.message
    });
  }
};

const {
  POS_VARIOS_ARTICULOS,
  ensureDescripcionLibreColumn,
} = require("../utils/posVarios");

function articuloActivo(articulo) {
  if (!articulo) return false;
  const activo = articulo.Activo;
  if (activo === 0 || activo === "0" || activo === false) return false;
  return true;
}

// Match exacto para caja POS: código de barras, luego código interno.
exports.lookupArticulo = async (req, res) => {
  try {
    const { Articulo } = req.models;
    const code = String(req.query.code || "").trim();
    if (!code) {
      return res.status(400).json({ message: "Debe indicar un código" });
    }

    let articulo = await Articulo.findOne({
      where: { CodigoBarras: code },
    });

    if (!articulo) {
      articulo = await Articulo.findOne({
        where: { Codigo: code },
      });
    }

    if (!articulo || !articuloActivo(articulo)) {
      return res.status(404).json({
        success: false,
        message: "Producto no encontrado",
      });
    }

    return res.status(200).json({
      success: true,
      data: articulo,
    });
  } catch (error) {
    console.error("Error en lookup de artículo:", error);
    return res.status(500).json({
      success: false,
      message: "Error al buscar el artículo",
    });
  }
};

const CAMPOS_CATALOGO_POS = [
  "Codigo",
  "CodigoBarras",
  "Descripcion",
  "PrecioCosto",
  "Lista1",
  "Lista2",
  "Lista3",
  "Lista4",
  "Lista5",
  "PorcentajeIVA1",
  "Existencia",
  "Activo",
];

exports.catalogoPos = async (req, res) => {
  try {
    const { Articulo } = req.models;
    const articulos = await Articulo.findAll({
      attributes: CAMPOS_CATALOGO_POS,
      where: {
        [Op.or]: [{ Activo: { [Op.is]: null } }, { Activo: { [Op.ne]: 0 } }],
      },
      raw: true,
    });

    return res.status(200).json({
      success: true,
      data: articulos,
    });
  } catch (error) {
    console.error("Error al armar catálogo POS:", error);
    return res.status(500).json({
      success: false,
      message: "Error al cargar el catálogo del punto de venta",
    });
  }
};

// Crea los 6 artículos dummy de rubro si faltan, y asegura DescripcionLibre.
exports.ensurePosVarios = async (req, res) => {
  try {
    const { Articulo } = req.models;
    await ensureDescripcionLibreColumn(req.db);

    const creados = [];
    const existentes = [];

    for (const item of POS_VARIOS_ARTICULOS) {
      const actual = await Articulo.findByPk(item.Codigo);
      if (actual) {
        existentes.push(item.Codigo);
        continue;
      }

      await Articulo.create({
        ...ARTICULO_CREATE_DEFAULTS,
        Codigo: item.Codigo,
        Descripcion: item.Descripcion,
        PorcentajeIVA1: item.PorcentajeIVA1,
        PorcentajeIVA2: 0,
        PrecioCosto: 0,
        Lista1: 0,
        Activo: 1,
        SeVende: 1,
        Existencia: 0,
      });
      creados.push(item.Codigo);
    }

    return res.status(200).json({
      success: true,
      creados,
      existentes,
    });
  } catch (error) {
    console.error("Error al asegurar artículos Varios del POS:", error);
    return res.status(500).json({
      success: false,
      message: "Error al preparar artículos de rubro",
      error: error.message,
    });
  }
};

const CAMPOS_IMPORTACION = [
  'Descripcion',
  'PorcentajeIVA1',
  'PrecioCosto',
  'PrecioCostoMasImp',
  'Lista1',
  'Lista2',
  'Lista3',
  'Lista4',
  'Lista5',
  'CodigoBarras',
  'ProveedorCodigo',
];

function enBloques(lista, tamano) {
  const bloques = [];
  for (let i = 0; i < lista.length; i += tamano) {
    bloques.push(lista.slice(i, i + tamano));
  }
  return bloques;
}

async function codigosExistentes(Articulo, codigos) {
  const mapa = new Map();
  for (const bloque of enBloques(codigos, 500)) {
    if (!bloque.length) continue;
    const filas = await Articulo.findAll({
      attributes: ['Codigo', 'PrecioCosto'],
      where: { Codigo: { [Op.in]: bloque } },
      raw: true,
    });
    for (const fila of filas) mapa.set(fila.Codigo, fila);
  }
  return mapa;
}

async function codigosProveedorExistentes(Proveedor, codigos) {
  const existentes = new Set();
  for (const bloque of enBloques(codigos, 500)) {
    if (!bloque.length) continue;
    const filas = await Proveedor.findAll({
      attributes: ['Codigo'],
      where: { Codigo: { [Op.in]: bloque } },
      raw: true,
    });
    for (const fila of filas) existentes.add(fila.Codigo);
  }
  return existentes;
}

function resumenImportacion(analisis, porCodigo, proveedoresNuevos) {
  let nuevos = 0;
  let actualizar = 0;
  for (const articulo of analisis.validos) {
    if (porCodigo.has(articulo.Codigo)) actualizar += 1;
    else nuevos += 1;
  }
  return {
    filas: analisis.validos.length + analisis.errores.length,
    nuevos,
    actualizar,
    omitidos: analisis.errores.length,
    proveedoresNuevos: proveedoresNuevos.map((p) => ({
      codigo: p.codigo,
      descripcion: p.descripcion,
    })),
    barrasDuplicadas: analisis.barrasDuplicadas.slice(0, 50),
    barrasDuplicadasTotal: analisis.barrasDuplicadas.length,
    errores: analisis.errores.slice(0, 50),
    erroresTotal: analisis.errores.length,
  };
}

exports.importarCatalogo = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No se ha proporcionado ningún archivo' });
    }
    const nombre = req.file.originalname || '';
    if (!nombre.toLowerCase().endsWith('.csv')) {
      return res.status(400).json({ message: 'Solo se permiten archivos CSV' });
    }

    const confirmar = String(req.body.confirmar || '').toLowerCase() === 'true';
    const analisis = analizarCatalogoCsv(req.file.buffer.toString('utf8'));
    if (analisis.errorArchivo) {
      return res.status(400).json({ message: analisis.errorArchivo });
    }
    if (!analisis.validos.length) {
      return res.status(400).json({
        message: 'No hay filas válidas para importar',
        errores: analisis.errores.slice(0, 50),
        erroresTotal: analisis.errores.length,
      });
    }

    const { Articulo, Proveedor, ArticuloCostoHistorial } = req.models;
    const porCodigo = await codigosExistentes(
      Articulo,
      analisis.validos.map((a) => a.Codigo)
    );
    const proveedoresArchivo = [...analisis.proveedores.values()];
    const yaExistentes = await codigosProveedorExistentes(
      Proveedor,
      proveedoresArchivo.map((p) => p.codigo)
    );
    const proveedoresNuevos = proveedoresArchivo.filter((p) => !yaExistentes.has(p.codigo));
    const resumen = resumenImportacion(analisis, porCodigo, proveedoresNuevos);

    if (!confirmar) {
      return res.status(200).json({ success: true, confirmado: false, ...resumen });
    }

    await ensureCostoHistorialSchema(req.db);
    const transaction = await req.db.transaction();
    const ahora = new Date();
    try {
      if (proveedoresNuevos.length) {
        await Proveedor.bulkCreate(
          proveedoresNuevos.map((p) => ({
            Codigo: p.codigo,
            Descripcion: p.descripcion,
            ImporteDeuda: 0,
            Enviado: 0,
            SaldoNTCNoAplicado: 0,
            Activo: true,
          })),
          { transaction }
        );
      }

      const historial = [];
      let creados = 0;
      let actualizados = 0;
      const filas = analisis.validos.map((articulo) => {
        const actual = porCodigo.get(articulo.Codigo);
        if (actual) actualizados += 1;
        else creados += 1;
        const costoAnterior = actual ? actual.PrecioCosto : null;
        if (redondearCosto(costoAnterior) !== redondearCosto(articulo.PrecioCosto)) {
          historial.push({
            ArticuloCodigo: articulo.Codigo,
            Fecha: ahora,
            PrecioCosto: redondearCosto(articulo.PrecioCosto),
          });
        }
        return {
          ...ARTICULO_CREATE_DEFAULTS,
          ...articulo,
          Existencia: 0,
          PorcentajeIVA2: 0,
          Activo: 1,
          SeVende: 1,
        };
      });

      for (const bloque of enBloques(filas, 200)) {
        await Articulo.bulkCreate(bloque, {
          updateOnDuplicate: CAMPOS_IMPORTACION,
          transaction,
        });
      }

      for (const bloque of enBloques(historial, 500)) {
        await ArticuloCostoHistorial.bulkCreate(bloque, { transaction });
      }
      const codigosConCosto = historial.map((h) => h.ArticuloCodigo);
      for (const bloque of enBloques(codigosConCosto, 500)) {
        await Articulo.update(
          { FechaActualizacionCosto: ahora },
          { where: { Codigo: { [Op.in]: bloque } }, transaction }
        );
      }

      await transaction.commit();
      return res.status(200).json({
        success: true,
        confirmado: true,
        ...resumen,
        creados,
        actualizados,
      });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error('Error al importar catálogo:', error);
    if (error.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(400).json({
        message: 'No se pudo grabar por una referencia inexistente en la base',
      });
    }
    return res.status(500).json({
      message: error.message || 'Error al importar el catálogo',
    });
  }
};

const articuloSubproductoService = require('../services/articuloSubproducto.service');

exports.getSubproductos = async (req, res) => {
  try {
    const codigo = String(req.params.id || '').trim();
    const reglas = await articuloSubproductoService.listarPorPadre(req.db, codigo);
    res.json({ success: true, data: reglas });
  } catch (error) {
    console.error('Error al listar subproductos:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error al listar subproductos',
    });
  }
};

exports.putSubproductos = async (req, res) => {
  let t = null;
  try {
    const codigo = String(req.params.id || '').trim();
    const { Articulo } = req.models;
    t = await req.db.transaction();
    const reglas = await articuloSubproductoService.guardarPorPadre(
      req.db,
      codigo,
      req.body?.reglas || req.body?.items || [],
      Articulo,
      t
    );
    await t.commit();
    res.json({ success: true, data: reglas });
  } catch (error) {
    if (t) await t.rollback();
    console.error('Error al guardar subproductos:', error);
    res.status(400).json({
      success: false,
      message: error.message || 'Error al guardar subproductos',
    });
  }
};

exports.subproductosPorPadres = async (req, res) => {
  try {
    const codigos = req.body?.codigos || [];
    const payload = await articuloSubproductoService.listarPorPadres(req.db, codigos);
    res.json({ success: true, ...payload });
  } catch (error) {
    console.error('Error al listar subproductos por padres:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error al listar subproductos',
    });
  }
};
