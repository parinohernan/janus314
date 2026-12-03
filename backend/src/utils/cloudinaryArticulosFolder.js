const { sanitizeEmpresaIdSegment } = require('./cloudinaryRemitosFolder');

function sanitizeArticuloCodigoSegment(codigo) {
  const seg = String(codigo || '')
    .trim()
    .replace(/[^\w.-]/g, '_')
    .slice(0, 40);
  return seg || null;
}

function articulosFolderFromEmpresaId(empresaId, codigoArticulo) {
  const empresa = sanitizeEmpresaIdSegment(empresaId);
  const articulo = sanitizeArticuloCodigoSegment(codigoArticulo);
  if (!empresa || !articulo) return null;
  return `articulos/${empresa}/${articulo}`;
}

module.exports = {
  sanitizeArticuloCodigoSegment,
  articulosFolderFromEmpresaId
};
