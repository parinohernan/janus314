const cloudinary = require('cloudinary').v2;

function articulosCloudinaryConfig() {
  const cloud_name = String(process.env.CLOUDINARY_ARTICULOS_CLOUD_NAME || '').trim();
  const api_key = String(process.env.CLOUDINARY_ARTICULOS_API_KEY || '').trim();
  const api_secret = String(process.env.CLOUDINARY_ARTICULOS_API_SECRET || '').trim();
  if (!cloud_name || !api_key || !api_secret) return null;
  return { cloud_name, api_key, api_secret };
}

function isArticulosCloudinaryConfigured() {
  return Boolean(articulosCloudinaryConfig());
}

function uploadArticuloImagen(buffer, folder) {
  const creds = articulosCloudinaryConfig();
  if (!creds) {
    const err = new Error(
      'Falta la cuenta Cloudinary de artículos (CLOUDINARY_ARTICULOS_CLOUD_NAME, CLOUDINARY_ARTICULOS_API_KEY, CLOUDINARY_ARTICULOS_API_SECRET)'
    );
    err.status = 503;
    return Promise.reject(err);
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        ...creds,
        folder,
        resource_type: 'image',
        unique_filename: true,
        overwrite: false
      },
      (err, uploadResult) => {
        if (err) reject(err);
        else resolve(uploadResult);
      }
    );
    stream.end(buffer);
  });
}

async function destroyArticuloImagen(publicId) {
  const creds = articulosCloudinaryConfig();
  if (!creds || !publicId) return;
  await cloudinary.uploader.destroy(publicId, creds);
}

module.exports = {
  articulosCloudinaryConfig,
  isArticulosCloudinaryConfigured,
  uploadArticuloImagen,
  destroyArticuloImagen
};
