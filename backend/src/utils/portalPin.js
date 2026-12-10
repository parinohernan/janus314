const crypto = require('crypto');
const bcrypt = require('bcrypt');
const BCRYPT_ROUNDS = 12;

const PIN_PEPPER = 'janus314';
const SLUG_REGEX = /^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$|^[a-z0-9]$/;

const RESERVED_SLUGS = new Set([
  'login',
  'admin',
  'arca',
  'articulos',
  'ayuda',
  'caja',
  'clientes',
  'compras',
  'configuracion',
  'desarrollador',
  'empresa',
  'localidades',
  'notascredito',
  'productos',
  'provincias',
  'rubros',
  'sincronizacion',
  'tablas',
  'ventas',
  'api',
  'health',
  'favicon'
]);

function generatePin(empresaId, clienteCodigo) {
  const hmac = crypto
    .createHmac('sha256', PIN_PEPPER)
    .update(`${empresaId}|${String(clienteCodigo).trim()}`)
    .digest('hex');
  const n = BigInt(`0x${hmac.slice(0, 16)}`);
  return (n % 100000000n).toString().padStart(8, '0');
}

async function hashPin(pin) {
  return bcrypt.hash(pin, BCRYPT_ROUNDS);
}

async function verifyPin(pin, hash) {
  if (!pin || !hash) return false;
  return bcrypt.compare(String(pin), hash);
}

function normalizeSlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase();
}

function validateSlug(slug) {
  const normalized = normalizeSlug(slug);
  if (!normalized) {
    return { ok: false, error: 'El slug es obligatorio' };
  }
  if (!SLUG_REGEX.test(normalized) || normalized.length > 40) {
    return {
      ok: false,
      error: 'Usá solo minúsculas, números y guiones (máx. 40 caracteres)'
    };
  }
  if (RESERVED_SLUGS.has(normalized)) {
    return { ok: false, error: 'Ese slug está reservado por el sistema' };
  }
  if (normalized.endsWith('-2')) {
    return { ok: false, error: 'El slug no puede terminar en -2 (queda reservado para el portal de la empresa)' };
  }
  return { ok: true, slug: normalized };
}

function precioLista(articulo, listaPrecio) {
  const costo = Number(articulo.PrecioCosto) || 0;
  const n = String(listaPrecio || '1').replace(/\D/g, '') || '1';
  const campo = `Lista${n}`;
  const porcentaje = Number(articulo[campo]) || 0;
  return Math.round(costo * (1 + porcentaje / 100) * 1000) / 1000;
}

module.exports = {
  PIN_PEPPER,
  generatePin,
  hashPin,
  verifyPin,
  normalizeSlug,
  validateSlug,
  RESERVED_SLUGS,
  precioLista
};
