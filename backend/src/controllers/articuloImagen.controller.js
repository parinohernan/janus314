const { articulosFolderFromEmpresaId } = require('../utils/cloudinaryArticulosFolder');
const { attachArticuloImagenes } = require('../utils/articuloImagenesSchema');
const {
  isArticulosCloudinaryConfigured,
  uploadArticuloImagen,
  destroyArticuloImagen
} = require('../utils/cloudinaryArticulos');

const MAX_IMAGENES = 8;
const MIME_PERMITIDOS = new Set(['image/jpeg', 'image/png', 'image/webp']);

function serializar(row) {
  const json = row.toJSON ? row.toJSON() : row;
  return {
    id: json.id,
    codigoArticulo: json.codigo_articulo,
    url: json.url,
    publicId: json.public_id,
    orden: json.orden,
    esPrincipal: Number(json.es_principal) === 1,
    createdAt: json.created_at
  };
}

async function conModelo(req) {
  await attachArticuloImagenes(req.db || req.dbConnection, req.models);
  return req.models.ArticuloImagen;
}

async function obtenerArticulo(req, codigo) {
  const articulo = await req.models.Articulo.findByPk(codigo);
  if (!articulo) {
    const err = new Error('Artículo no encontrado');
    err.status = 404;
    throw err;
  }
  return articulo;
}


exports.listar = async (req, res) => {
  try {
    const codigo = String(req.params.id || '').trim();
    await obtenerArticulo(req, codigo);
    const ArticuloImagen = await conModelo(req);
    const rows = await ArticuloImagen.findAll({
      where: { codigo_articulo: codigo },
      order: [
        ['es_principal', 'DESC'],
        ['orden', 'ASC'],
        ['id', 'ASC']
      ]
    });
    return res.json({ success: true, data: rows.map(serializar), max: MAX_IMAGENES });
  } catch (error) {
    console.error('Error listar imágenes artículo:', error);
    return res.status(error.status || 500).json({
      success: false,
      error: error.message || 'Error al listar imágenes'
    });
  }
};

exports.subir = async (req, res) => {
  try {
    if (!isArticulosCloudinaryConfigured()) {
      return res.status(503).json({
        success: false,
        error:
          'Falta configurar la cuenta Cloudinary de artículos (CLOUDINARY_ARTICULOS_CLOUD_NAME, API_KEY y API_SECRET)'
      });
    }

    const codigo = String(req.params.id || '').trim();
    await obtenerArticulo(req, codigo);

    if (!req.file?.buffer) {
      return res.status(400).json({ success: false, error: 'No se envió ninguna imagen' });
    }
    if (!MIME_PERMITIDOS.has(req.file.mimetype)) {
      return res.status(400).json({ success: false, error: 'Solo se permiten JPG, PNG o WebP' });
    }

    const ArticuloImagen = await conModelo(req);
    const cantidad = await ArticuloImagen.count({ where: { codigo_articulo: codigo } });
    if (cantidad >= MAX_IMAGENES) {
      return res.status(400).json({
        success: false,
        error: `Máximo ${MAX_IMAGENES} imágenes por producto`
      });
    }

    const folder = articulosFolderFromEmpresaId(req.userData?.empresaId, codigo);
    if (!folder) {
      return res.status(401).json({ success: false, error: 'No se pudo determinar la carpeta de la empresa' });
    }

    const uploaded = await uploadArticuloImagen(req.file.buffer, folder);
    const esPrincipal = cantidad === 0 ? 1 : 0;
    const row = await ArticuloImagen.create({
      codigo_articulo: codigo,
      url: uploaded.secure_url,
      public_id: uploaded.public_id,
      orden: cantidad,
      es_principal: esPrincipal
    });

    return res.status(201).json({ success: true, data: serializar(row) });
  } catch (error) {
    console.error('Error subir imagen artículo:', error);
    return res.status(error.status || 500).json({
      success: false,
      error: error.message || 'Error al subir la imagen'
    });
  }
};

exports.marcarPrincipal = async (req, res) => {
  try {
    const codigo = String(req.params.id || '').trim();
    const imagenId = parseInt(req.params.imagenId, 10);
    await obtenerArticulo(req, codigo);
    const ArticuloImagen = await conModelo(req);
    const imagen = await ArticuloImagen.findOne({
      where: { id: imagenId, codigo_articulo: codigo }
    });
    if (!imagen) {
      return res.status(404).json({ success: false, error: 'Imagen no encontrada' });
    }

    await ArticuloImagen.update({ es_principal: 0 }, { where: { codigo_articulo: codigo } });
    await imagen.update({ es_principal: 1 });

    const rows = await ArticuloImagen.findAll({
      where: { codigo_articulo: codigo },
      order: [
        ['es_principal', 'DESC'],
        ['orden', 'ASC'],
        ['id', 'ASC']
      ]
    });
    return res.json({ success: true, data: rows.map(serializar) });
  } catch (error) {
    console.error('Error marcar principal imagen artículo:', error);
    return res.status(error.status || 500).json({
      success: false,
      error: error.message || 'Error al marcar la imagen principal'
    });
  }
};

exports.eliminar = async (req, res) => {
  try {
    const codigo = String(req.params.id || '').trim();
    const imagenId = parseInt(req.params.imagenId, 10);
    await obtenerArticulo(req, codigo);
    const ArticuloImagen = await conModelo(req);
    const imagen = await ArticuloImagen.findOne({
      where: { id: imagenId, codigo_articulo: codigo }
    });
    if (!imagen) {
      return res.status(404).json({ success: false, error: 'Imagen no encontrada' });
    }

    const eraPrincipal = Number(imagen.es_principal) === 1;
    const publicId = imagen.public_id;

    if (publicId) {
      try {
        await destroyArticuloImagen(publicId);
      } catch (err) {
        console.error('Cloudinary destroy imagen artículo:', err.message || err);
      }
    }

    await imagen.destroy();

    if (eraPrincipal) {
      const siguiente = await ArticuloImagen.findOne({
        where: { codigo_articulo: codigo },
        order: [
          ['orden', 'ASC'],
          ['id', 'ASC']
        ]
      });
      if (siguiente) await siguiente.update({ es_principal: 1 });
    }

    const rows = await ArticuloImagen.findAll({
      where: { codigo_articulo: codigo },
      order: [
        ['es_principal', 'DESC'],
        ['orden', 'ASC'],
        ['id', 'ASC']
      ]
    });
    return res.json({ success: true, data: rows.map(serializar) });
  } catch (error) {
    console.error('Error eliminar imagen artículo:', error);
    return res.status(error.status || 500).json({
      success: false,
      error: error.message || 'Error al eliminar la imagen'
    });
  }
};

exports.MAX_IMAGENES = MAX_IMAGENES;
