const { Op } = require("sequelize");
const sequelize = require("sequelize");
const pool = require("../config/database");
const { v4: uuidv4 } = require('uuid');
const {
  resolverLocalidadDesdeCodigoPostal,
  aplicarLocalidadDesdeCodigoPostal,
  enriquecerLocalidadEnClientes,
} = require("../utils/clienteLocalidad.util");
const {
  prepararDatosCliente,
  describirErrorCliente,
} = require("../utils/clientePersistencia.util");
const { ensureClienteConsumidorFinal } = require("../utils/posVarios");
const {
  categoriaEsConsumidorFinal,
  validarDocumentoCliente,
} = require("../utils/documentoCliente");
const { analizarClientesCsv, normalizarNombre } = require("../utils/importarClientesCsv");

// Obtener todos los clientes (con filtros y paginación)
const getAllClientes = async (req, res) => {
  try {
    const { Cliente, CategoriaIva, Localidad } = req.models;
    const {
      page = 1,
      limit = 10,
      search = "",
      field = "Descripcion",
      order = "ASC",
      Activo,
      activo,
      localidad,
    } = req.query;

    // Calcular offset para paginación
    const offset = (page - 1) * limit;

    // Configurar opciones de búsqueda
    const whereClause = {};
    if (search) {
      // Permitir búsqueda en múltiples campos
      whereClause[Op.or] = [
        { Codigo: { [Op.like]: `%${search}%` } },
        { Descripcion: { [Op.like]: `%${search}%` } },
        { Cuit: { [Op.like]: `%${search}%` } },
        { NombreFantasia: { [Op.like]: `%${search}%` } },
        // { Localidad: { [Op.like]: `%${search}%` } },
      ];
    }

    // Agregar filtro por localidad si se proporciona
    if (localidad && String(localidad).trim() !== "") {
      whereClause.Localidad = { [Op.like]: `%${String(localidad).trim()}%` };
    }

    // Activos por defecto. 0 = inactivos, -1 = todos.
    const activoParam = activo !== undefined ? activo : Activo;
    const activoFiltro =
      activoParam === undefined || activoParam === ""
        ? 1
        : parseInt(String(activoParam), 10);
    if (!Number.isNaN(activoFiltro) && activoFiltro !== -1) {
      whereClause.Activo = activoFiltro === 1 ? 1 : 0;
    }

    // Validar campo de ordenamiento para evitar inyección SQL
    const validFields = [
      "Codigo",
      "Descripcion",
      "NombreFantasia",
      "ImporteDeuda",
      "Activo",
      "CategoriaIva",
    ];
    const sortField = validFields.includes(field) ? field : "Descripcion";
    const sortOrder = order === "DESC" ? "DESC" : "ASC";

    // Obtener total de registros para metadata de paginación
    const count = await Cliente.count({ where: whereClause });

    // Obtener registros paginados
    const clientes = await Cliente.findAll({
      where: whereClause,
      order: [[sortField, sortOrder]],
      limit: parseInt(limit),
      offset: parseInt(offset),
      include: [
        {
          model: CategoriaIva,
          as: "CategoriaIvaRelacion",
          attributes: ["Descripcion"],
        },
      ],
      attributes: [
        "Codigo",
        "Descripcion",
        "NombreFantasia",
        "Cuit",
        "Telefono",
        "Localidad",
        "ImporteDeuda",
        "Activo",
        "CategoriaIva",
        "ListaPrecio",
        "CodigoVendedor",
        "CodigoPostal",
        "PorcentajeBonificacionGeneral",
        "TipoDocumento",
      ],
    });

    await enriquecerLocalidadEnClientes(clientes, Localidad);

    // Calcular páginas totales y devolver con metadatos de paginación
    const totalPages = Math.ceil(count / limit);

    return res.status(200).json({
      items: clientes,
      meta: {
        totalItems: count,
        itemsPerPage: parseInt(limit),
        currentPage: parseInt(page),
        totalPages: totalPages,
      },
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error al obtener los clientes" });
  }
};

// Obtener localidades distintas de clientes (para filtros)
const getLocalidadesDistinct = async (req, res) => {
  try {
    const { Cliente } = req.models;
    const clientes = await Cliente.findAll({
      attributes: ["Localidad"],
      where: {
        Localidad: {
          [Op.and]: [{ [Op.ne]: null }, { [Op.ne]: "" }],
        },
      },
      group: ["Localidad"],
      order: [["Localidad", "ASC"]],
      raw: true,
    });
    const localidades = clientes
      .map((c) => c.Localidad)
      .filter(Boolean)
      .sort();
    return res.status(200).json(localidades);
  } catch (error) {
    console.error(error);
    return res
      .status(500)
      .json({ message: "Error al obtener las localidades de clientes" });
  }
};

// Obtener un cliente por Código
const getClienteById = async (req, res) => {
  try {
    const { Cliente, CategoriaIva, Localidad } = req.models;
    const cliente = await Cliente.findByPk(req.params.id, {
      include: [
        {
          model: CategoriaIva,
          as: "CategoriaIvaRelacion",
          attributes: ["Descripcion"],
        },
      ],
    });

    if (!cliente) {
      return res.status(404).json({ message: "Cliente no encontrado" });
    }

    const descripcion = await resolverLocalidadDesdeCodigoPostal(
      cliente.CodigoPostal,
      Localidad
    );
    if (descripcion) {
      cliente.set("Localidad", descripcion);
    }

    return res.status(200).json(cliente);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error al obtener el cliente" });
  }
};

// Función auxiliar para generar código único de 8 caracteres
function generarCodigoUnico() {
  // Usar los primeros 8 caracteres de un UUID v4 (sin guiones)
  return uuidv4().replace(/-/g, '').substring(0, 8).toUpperCase();
}

async function aplicarDocumentoCliente(clienteData, CategoriaIva) {
  const codigo = clienteData.CategoriaIva;
  let descripcion = "";
  if (CategoriaIva && codigo) {
    const categoria = await CategoriaIva.findByPk(codigo);
    descripcion = categoria?.Descripcion || "";
  }
  const documento = validarDocumentoCliente({
    tipoDocumento: clienteData.TipoDocumento,
    cuit: clienteData.Cuit,
    esConsumidorFinal: categoriaEsConsumidorFinal(codigo, descripcion),
  });
  if (!documento.ok) {
    return documento;
  }
  clienteData.TipoDocumento = documento.tipoDocumento;
  clienteData.Cuit = documento.cuit;
  return null;
}

// Crear nuevo cliente
const createCliente = async (req, res) => {
  try {
    const { Cliente, Localidad, CategoriaIva } = req.models;
    const clienteData = { ...req.body };

    // Validar campos obligatorios
    if (!clienteData.Descripcion) {
      return res.status(400).json({ message: "La razón social es obligatoria" });
    }
    if (!clienteData.CategoriaIva) {
      return res.status(400).json({ message: "La categoría de IVA es obligatoria" });
    }
    const errorDocumento = await aplicarDocumentoCliente(clienteData, CategoriaIva);
    if (errorDocumento) {
      return res.status(400).json({
        message: errorDocumento.message,
        campo: errorDocumento.campo,
      });
    }

    let codigo = (clienteData.Codigo || '').trim().toUpperCase();

    if (codigo) {
      if (codigo.length > 8) {
        return res.status(400).json({ message: 'El código no puede superar 8 caracteres' });
      }
      const existente = await Cliente.findByPk(codigo);
      if (existente) {
        return res.status(400).json({ message: 'Ya existe un cliente con ese código' });
      }
    } else {
      let codigoGenerado;
      let clienteExistente;
      do {
        codigoGenerado = generarCodigoUnico();
        clienteExistente = await Cliente.findByPk(codigoGenerado);
      } while (clienteExistente);
      codigo = codigoGenerado;
    }

    clienteData.Codigo = codigo;

    await aplicarLocalidadDesdeCodigoPostal(clienteData, Localidad);

    if (clienteData.PorcentajeBonificacionGeneral !== undefined) {
      const n = parseFloat(clienteData.PorcentajeBonificacionGeneral);
      clienteData.PorcentajeBonificacionGeneral = Number.isFinite(n) ? n : 0;
    }

    Object.assign(clienteData, prepararDatosCliente(clienteData));

    const nuevoCliente = await Cliente.create(clienteData);
    return res.status(201).json(nuevoCliente);
  } catch (error) {
    console.error('Error al crear cliente:', error);
    const { status, message, campo, detalle } = describirErrorCliente(error, 'crear');
    return res.status(status).json({ message, campo, detalle });
  }
};

// Actualizar cliente
const updateCliente = async (req, res) => {
  try {
    const { Cliente, Localidad, CategoriaIva } = req.models;
    const cliente = await Cliente.findByPk(req.params.id);

    if (!cliente) {
      return res.status(404).json({ message: "Cliente no encontrado" });
    }

    // Validar campos obligatorios
    if (!req.body.Descripcion) {
      return res.status(400).json({
        message: "El campo Descripción es obligatorio",
      });
    }

    const clienteData = { ...req.body };
    const errorDocumento = await aplicarDocumentoCliente(clienteData, CategoriaIva);
    if (errorDocumento) {
      return res.status(400).json({
        message: errorDocumento.message,
        campo: errorDocumento.campo,
      });
    }

    // Procesar los datos para manejar correctamente campos vacíos que son claves foráneas
    Object.assign(clienteData, prepararDatosCliente(clienteData));

    await aplicarLocalidadDesdeCodigoPostal(clienteData, Localidad);

    if (clienteData.PorcentajeBonificacionGeneral !== undefined) {
      const n = parseFloat(clienteData.PorcentajeBonificacionGeneral);
      clienteData.PorcentajeBonificacionGeneral = Number.isFinite(n) ? n : 0;
    }

    // Actualizar los campos con los datos procesados
    await cliente.update(clienteData);
    await cliente.reload();

    return res.status(200).json(cliente);
  } catch (error) {
    console.error('Error al actualizar cliente:', error);
    const { status, message, campo, detalle } = describirErrorCliente(error, 'actualizar');
    return res.status(status).json({ message, campo, detalle });
  }
};

// Eliminar cliente
const toggleActivoCliente = async (req, res) => {
  try {
    const { Cliente } = req.models;
    const cliente = await Cliente.findByPk(req.params.id);

    if (!cliente) {
      return res.status(404).json({ message: "Cliente no encontrado" });
    }

    // Cambiar el estado activo (toggle)
    const nuevoEstado = cliente.Activo === 1 ? 0 : 1;

    await cliente.update({ Activo: nuevoEstado });

    return res.status(200).json({
      message:
        nuevoEstado === 1
          ? "Cliente activado correctamente"
          : "Cliente desactivado correctamente",
      activo: nuevoEstado,
    });
  } catch (error) {
    console.error(error);
    return res
      .status(500)
      .json({ message: "Error al cambiar el estado del cliente" });
  }
};

// Obtener cuentas corrientes de clientes
const getCuentasCorrientes = async (req, res) => {
  try {
    const { Cliente } = req.models;
    const {
      page = 1,
      limit = 10,
      search = "",
      field = "Descripcion",
      order = "ASC",
    } = req.query;

    const offset = (page - 1) * limit;

    const whereClause = {};
    if (search) {
      whereClause[Op.or] = [
        { Codigo: { [Op.like]: `%${search}%` } },
        { Descripcion: { [Op.like]: `%${search}%` } },
      ];
    }

    const validFields = ["Codigo", "Descripcion", "Saldo"];
    const sortField = validFields.includes(field) ? field : "Descripcion";
    const sortOrder = order === "DESC" ? "DESC" : "ASC";

    // Obtener clientes con sus saldos
    const clientes = await Cliente.findAll({
      where: whereClause,
      order: [[sortField, sortOrder]],
      limit: parseInt(limit),
      offset: parseInt(offset),
      attributes: [
        "Codigo",
        "Descripcion",
        [sequelize.literal('COALESCE(ImporteDeuda, 0) - COALESCE(SaldoNTCNoAplicado, 0)'), 'Saldo']
      ],
    });

    // Obtener el total de registros para la paginación
    const total = await Cliente.count({ where: whereClause });

    return res.status(200).json({
      items: clientes,
      meta: {
        totalItems: total,
        itemsPerPage: parseInt(limit),
        currentPage: parseInt(page),
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Error al obtener cuentas corrientes:", error);
    return res.status(500).json({
      success: false,
      message: "Error al obtener las cuentas corrientes",
      error: error.message,
    });
  }
};

// Obtener comprobantes de un cliente
const getComprobantesCliente = async (req, res) => {
  try {
    const { Cliente, FacturaCabeza, NotaCredito, NotaDebito, Recibo } = req.models;
    const { id } = req.params;
    const { page = 1, limit = 10 } = req.query;
    
    // Verificar que el cliente existe
    const cliente = await Cliente.findByPk(id);
    if (!cliente) {
      return res.status(404).json({ message: "Cliente no encontrado" });
    }

    let comprobantes = [];
    
    // Obtener facturas (excluyendo las anuladas)
    const facturas = await FacturaCabeza.findAll({
      where: { 
        ClienteCodigo: id,
        FechaAnulacion: null // ✅ Excluir facturas anuladas
      },
      attributes: [
        'Fecha',
        'DocumentoTipo',
        'DocumentoSucursal',
        'DocumentoNumero',
        'ImporteTotal',
        'ImportePagado',
        'PagoTipo',
        'FechaAnulacion'
      ],
      order: [['Fecha', 'DESC']],
      raw: true
    });

    // Formatear facturas
    const facturasFormateadas = facturas.map(factura => ({
      Fecha: factura.Fecha,
      Detalle: `${factura.DocumentoTipo} - ${factura.DocumentoSucursal} - ${factura.DocumentoNumero}`,
      Debitos: factura.ImporteTotal,
      Creditos: factura.ImportePagado,
      Saldo: factura.PagoTipo === 'CC' ? 
        factura.ImporteTotal : 
        (factura.ImporteTotal - factura.ImportePagado),
      TipoComprobante: 'FAC',
      PagoTipo: factura.PagoTipo || null
    }));

    // Obtener notas de crédito (excluyendo las anuladas)
    const notasCredito = await NotaCredito.findAll({
      where: { 
        CodigoCliente: id,
        FechaAnulacion: null // ✅ Excluir NC anuladas
      },
      attributes: [
        'Fecha',
        'DocumentoTipo',
        'DocumentoSucursal',
        'DocumentoNumero',
        'ImporteTotal',
        'ImporteUtilizado'
      ],
      order: [['Fecha', 'DESC']],
      raw: true
    });

    // Formatear notas de crédito
    const notasCreditoFormateadas = notasCredito.map(nota => ({
      Fecha: nota.Fecha,
      Detalle: `${nota.DocumentoTipo} - ${nota.DocumentoSucursal} - ${nota.DocumentoNumero}`,
      Debitos: nota.ImporteUtilizado,
      Creditos: nota.ImporteTotal,
      Saldo: -1 * nota.ImporteTotal + nota.ImporteUtilizado,
      TipoComprobante: 'NC'
    }));

    // Obtener notas de débito (excluyendo las anuladas)
    const notasDebito = await NotaDebito.findAll({
      where: { 
        ClienteCodigo: id,
        FechaAnulacion: null // ✅ Excluir ND anuladas
      },
      attributes: [
        'Fecha',
        'DocumentoTipo',
        'DocumentoSucursal',
        'DocumentoNumero',
        'ImporteTotal',
        'ImportePagado'
      ],
      order: [['Fecha', 'DESC']],
      raw: true
    });

    // Formatear notas de débito
    const notasDebitoFormateadas = notasDebito.map(nota => ({
      Fecha: nota.Fecha,
      Detalle: `${nota.DocumentoTipo} - ${nota.DocumentoSucursal} - ${nota.DocumentoNumero}`,
      Debitos: nota.ImporteTotal || 0,
      Creditos: 0,
      Saldo: nota.ImporteTotal || 0,
      TipoComprobante: 'ND'
    }));

    // Obtener recibos
    const recibos = await Recibo.findAll({
      where: { 
        ClienteCodigo: id,
        FechaAnulacion: null
      },
      attributes: [
        'Fecha',
        'DocumentoTipo',
        'DocumentoSucursal',
        'DocumentoNumero',
        'ImporteTotal'
      ],
      order: [['Fecha', 'DESC']],
      raw: true
    });

    // Formatear recibos
    const recibosFormateados = recibos.map(recibo => ({
      Fecha: recibo.Fecha,
      Detalle: `${recibo.DocumentoTipo} - ${recibo.DocumentoSucursal} - ${recibo.DocumentoNumero}`,
      Debitos: 0,
      Creditos: recibo.ImporteTotal,
      Saldo: -1 * recibo.ImporteTotal,
      TipoComprobante: 'REC'
    }));

    // Combinar todos los comprobantes
    comprobantes = [
      ...facturasFormateadas,
      ...notasCreditoFormateadas,
      ...notasDebitoFormateadas,
      ...recibosFormateados
    ];

    // Ordenar por fecha descendente
    comprobantes.sort((a, b) => new Date(b.Fecha) - new Date(a.Fecha));

    // Calcular saldos acumulados
    let saldoAcumulado = 0;
    for (let i = comprobantes.length - 1; i >= 0; i--) {
      saldoAcumulado += comprobantes[i].Saldo;
      comprobantes[i].Saldo = saldoAcumulado;
    }

    // Implementar paginación
    const totalItems = comprobantes.length;
    const totalPages = Math.ceil(totalItems / limit);
    const offset = (page - 1) * limit;
    const paginatedComprobantes = comprobantes.slice(offset, offset + parseInt(limit));

    return res.status(200).json({
      items: paginatedComprobantes,
      meta: {
        totalItems,
        itemsPerPage: parseInt(limit),
        currentPage: parseInt(page),
        totalPages
      }
    });

  } catch (error) {
    console.error("Error en getComprobantesCliente:", error);
    return res.status(500).json({ 
      message: "Error al obtener los comprobantes del cliente"
    });
  }
};

// Obtener saldo del cliente
const obtenerSaldoCliente = async (req, res) => {
  try {
    const { codigo } = req.params;
    const { FacturaCabeza } = req.models;
    
    // Usar Sequelize para obtener el saldo
    const result = await FacturaCabeza.findOne({
      attributes: [
        [
          sequelize.fn(
            'COALESCE',
            sequelize.fn('SUM', 
              sequelize.literal('ImporteTotal - ImportePagado')
            ),
            0
          ),
          'Saldo'
        ]
      ],
      where: {
        ClienteCodigo: codigo,
        PagoTipo: 'CC'
      }
    });
    
    res.json({
      saldo: result?.getDataValue('Saldo') || 0
    });
  } catch (error) {
    console.error('Error al obtener saldo del cliente:', error);
    res.status(500).json({ 
      error: 'Error al obtener saldo del cliente',
      details: error.message 
    });
  }
};

// Actualizar saldo del cliente
const actualizarSaldoCliente = async (req, res) => {
  try {
    const { Cliente } = req.models;
    const cliente = await Cliente.findByPk(req.params.id);

    if (!cliente) {
      return res.status(404).json({ message: "Cliente no encontrado" });
    }

    // Actualizar solo el saldo
    await cliente.update({
      ImporteDeuda: parseFloat(req.body.ImporteDeuda)
    });

    return res.status(200).json(cliente);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Error al actualizar el saldo del cliente" });
  }
};

const ensurePosCf = async (req, res) => {
  try {
    const { Cliente, CategoriaIva } = req.models;
    const cliente = await ensureClienteConsumidorFinal(Cliente, CategoriaIva);
    return res.status(200).json({
      success: true,
      data: cliente,
    });
  } catch (error) {
    console.error("Error al asegurar Consumidor Final:", error);
    return res.status(500).json({
      success: false,
      message: "No se pudo preparar el cliente Consumidor Final",
      error: error.message,
    });
  }
};

const CAMPOS_IMPORTACION_CLIENTE = [
  "Descripcion",
  "Calle",
  "Localidad",
  "CodigoPostal",
  "ProvinciaCodigo",
  "Telefono",
  "Mail",
  "Cuit",
  "CategoriaIva",
  "TipoDocumento",
  "Activo",
];

function enBloques(lista, tamano) {
  const bloques = [];
  for (let i = 0; i < lista.length; i += tamano) {
    bloques.push(lista.slice(i, i + tamano));
  }
  return bloques;
}

async function clientesExistentes(Cliente, codigos) {
  const existentes = new Set();
  for (const bloque of enBloques(codigos, 500)) {
    if (!bloque.length) continue;
    const filas = await Cliente.findAll({
      attributes: ["Codigo"],
      where: { Codigo: { [Op.in]: bloque } },
      raw: true,
    });
    for (const fila of filas) existentes.add(fila.Codigo);
  }
  return existentes;
}

async function provinciasPorNombre(Provincia) {
  const mapa = new Map();
  if (!Provincia) return mapa;
  const filas = await Provincia.findAll({ attributes: ["Codigo", "Descripcion"], raw: true });
  for (const fila of filas) {
    if (String(fila.Codigo || "").length > 3) continue;
    mapa.set(normalizarNombre(fila.Descripcion), fila.Codigo);
  }
  return mapa;
}

async function provinciasPorCodigoPostal(Localidad, codigosPostales) {
  const mapa = new Map();
  if (!Localidad) return mapa;
  for (const bloque of enBloques(codigosPostales, 500)) {
    if (!bloque.length) continue;
    const filas = await Localidad.findAll({
      attributes: ["Codigo", "Provincia"],
      where: { Codigo: { [Op.in]: bloque } },
      raw: true,
    });
    for (const fila of filas) {
      if (fila.Provincia && String(fila.Provincia).length <= 3) {
        mapa.set(fila.Codigo, fila.Provincia);
      }
    }
  }
  return mapa;
}

async function tiposDocumentoExistentes(db) {
  try {
    const [filas] = await db.query("SELECT Codigo FROM t_tiposdedocumento");
    return new Set(filas.map((f) => String(f.Codigo || "").trim()).filter(Boolean));
  } catch (error) {
    return new Set();
  }
}

const importarClientes = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: "No se ha proporcionado ningún archivo" });
    }
    const nombre = req.file.originalname || "";
    if (!nombre.toLowerCase().endsWith(".csv")) {
      return res.status(400).json({ message: "Solo se permiten archivos CSV" });
    }

    const confirmar = String(req.body.confirmar || "").toLowerCase() === "true";
    const analisis = analizarClientesCsv(req.file.buffer.toString("utf8"));
    if (analisis.errorArchivo) {
      return res.status(400).json({ message: analisis.errorArchivo });
    }

    const { Cliente, CategoriaIva, Provincia, Localidad } = req.models;
    const [existentes, porNombre, categorias, tiposDocumento] = await Promise.all([
      clientesExistentes(Cliente, analisis.validos.map((c) => c.Codigo)),
      provinciasPorNombre(Provincia),
      CategoriaIva.findAll({ attributes: ["Codigo"], raw: true }),
      tiposDocumentoExistentes(req.db),
    ]);
    const codigosPostales = [
      ...new Set(analisis.validos.map((c) => c.CodigoPostal).filter(Boolean)),
    ];
    const porCodigoPostal = await provinciasPorCodigoPostal(Localidad, codigosPostales);
    const categoriasExistentes = new Set(categorias.map((c) => c.Codigo));

    const errores = [...analisis.errores];
    const avisos = [...analisis.avisos];
    const clientes = [];
    let crearCategoriaF = false;

    for (const cliente of analisis.validos) {
      const { Provincia: nombreProvincia, fila, ...datos } = cliente;
      if (!categoriasExistentes.has(datos.CategoriaIva)) {
        if (datos.CategoriaIva === "F") {
          crearCategoriaF = true;
        } else {
          errores.push({
            fila,
            codigo: datos.Codigo,
            mensaje: `La categoría de IVA ${datos.CategoriaIva} no existe en la base`,
          });
          continue;
        }
      }

      let provinciaCodigo = nombreProvincia ? porNombre.get(nombreProvincia) : null;
      if (!provinciaCodigo && datos.CodigoPostal) {
        provinciaCodigo = porCodigoPostal.get(datos.CodigoPostal) || null;
      }
      if (!provinciaCodigo && nombreProvincia) {
        avisos.push({
          fila,
          codigo: datos.Codigo,
          mensaje: `Provincia no encontrada: ${nombreProvincia}`,
        });
      }

      if (datos.TipoDocumento && !tiposDocumento.has(datos.TipoDocumento)) {
        datos.TipoDocumento = null;
      }

      clientes.push({ ...datos, ProvinciaCodigo: provinciaCodigo || null });
    }

    errores.sort((a, b) => (a.fila || 0) - (b.fila || 0));
    const nuevos = clientes.filter((c) => !existentes.has(c.Codigo)).length;
    const resumen = {
      filas: analisis.validos.length + analisis.errores.length,
      nuevos,
      actualizar: clientes.length - nuevos,
      omitidos: errores.length,
      errores: errores.slice(0, 50),
      erroresTotal: errores.length,
      avisos: avisos.slice(0, 50),
      avisosTotal: avisos.length,
    };

    if (!clientes.length) {
      return res.status(400).json({ message: "No hay filas válidas para importar", ...resumen });
    }
    if (!confirmar) {
      return res.status(200).json({ success: true, confirmado: false, ...resumen });
    }

    const transaction = await req.db.transaction();
    const hoy = new Date().toISOString().slice(0, 10);
    try {
      if (crearCategoriaF) {
        await CategoriaIva.create(
          { Codigo: "F", Descripcion: "Consumidor Final" },
          { transaction }
        );
      }

      const filas = clientes.map((c) => ({
        ...c,
        Activo: 1,
        ListaPrecio: "1",
        ImporteDeuda: 0,
        SaldoNTCNoAplicado: 0,
        LimiteCredito: 0,
        PorcentajeBonificacionGeneral: 0,
        FechaDeAlta: hoy,
      }));
      for (const bloque of enBloques(filas, 200)) {
        await Cliente.bulkCreate(bloque, {
          updateOnDuplicate: CAMPOS_IMPORTACION_CLIENTE,
          transaction,
        });
      }

      await transaction.commit();
      return res.status(200).json({
        success: true,
        confirmado: true,
        ...resumen,
        creados: resumen.nuevos,
        actualizados: resumen.actualizar,
      });
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  } catch (error) {
    console.error("Error al importar clientes:", error);
    if (error.name === "SequelizeForeignKeyConstraintError") {
      return res.status(400).json({
        message: "No se pudo grabar por una referencia inexistente en la base",
      });
    }
    return res.status(500).json({
      message: error.message || "Error al importar clientes",
    });
  }
};

module.exports = {
  importarClientes,
  getAllClientes,
  getLocalidadesDistinct,
  getClienteById,
  createCliente,
  updateCliente,
  toggleActivoCliente,
  getCuentasCorrientes,
  getComprobantesCliente,
  obtenerSaldoCliente,
  actualizarSaldoCliente,
  ensurePosCf,
};
