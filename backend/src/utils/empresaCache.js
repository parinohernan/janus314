const TTL_MS = 5 * 60 * 1000;
const cache = new Map();

function leer(empresaId) {
  const item = cache.get(String(empresaId));
  if (!item) return null;
  if (item.expira <= Date.now()) {
    cache.delete(String(empresaId));
    return null;
  }
  return item.datos;
}

function guardar(empresa) {
  const datos = typeof empresa.get === 'function'
    ? empresa.get({ plain: true })
    : { ...empresa };
  cache.set(String(datos.id), { datos, expira: Date.now() + TTL_MS });
  return datos;
}

function invalidar(empresaId) {
  cache.delete(String(empresaId));
}

module.exports = { leer, guardar, invalidar };
