/**
 * Unidades por bulto: NULL = consultar.
 * Extrae de descripciones tipo "X 12 U", "12 X 25 G", "9 UNIDADES".
 */
function extraerUnidadesPorBulto(descripcion) {
  const d = String(descripcion || '')
    .toUpperCase()
    .replace(/,/g, '.')
    .replace(/\s+/g, ' ')
    .trim();
  if (!d) return null;

  const porU = [];
  const reXU = /\bX\s*(\d{1,4})\s*(?:UNIDADES|UNIDAD|UNID\.?|U\b)/g;
  let m;
  while ((m = reXU.exec(d))) {
    const n = parseInt(m[1], 10);
    if (n >= 2 && n <= 400) porU.push(n);
  }
  if (porU.length) return porU[porU.length - 1];

  m = d.match(/\b(\d{1,3})\s*(?:UNIDADES|UNIDAD|UNID\.?|U)\s*$/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 2 && n <= 200) return n;
  }

  // 6X4 UNID / 60X6UNIDAD: el primer número es el bulto
  m = d.match(/(?:^|[^A-Z0-9-])(\d{1,3})\s*[xX]\s*\d{1,4}\s*(?:UNIDADES|UNIDAD|UNID\.?|U\b)/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 2 && n <= 200) return n;
  }

  // 28X100G, 96X60CC, también pegado (FRUTILLA15X26G). No WD-40 X 155 G.
  m = d.match(/(?:^|[^A-Z0-9-])(\d{1,3})\s*[xX]\s*\d+(?:[.,]\d+)?\s*(?:G|GR|GRS|KG|ML|CC|CM3|L|LT)\b/);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 2 && n <= 200) return n;
  }

  return null;
}

function normalizarUnidadesPorBulto(valor) {
  if (valor == null || valor === '') return null;
  const n = parseInt(String(valor), 10);
  if (!Number.isFinite(n) || n < 1) return null;
  return n;
}

async function ensureUnidadesPorBultoSchema(sequelize) {
  if (!sequelize || sequelize.__unidadesPorBultoOk) return;
  if (!sequelize.__unidadesPorBultoPromise) {
    sequelize.__unidadesPorBultoPromise = (async () => {
      try {
        await sequelize.query(
          'ALTER TABLE t_articulos ADD COLUMN UnidadesPorBulto INT NULL'
        );
      } catch (error) {
        const msg = String(error?.message || error);
        if (!/duplicate column|ER_DUP_FIELDNAME/i.test(msg)) {
          throw error;
        }
      }
      sequelize.__unidadesPorBultoOk = true;
    })().catch((error) => {
      sequelize.__unidadesPorBultoPromise = null;
      throw error;
    });
  }
  await sequelize.__unidadesPorBultoPromise;
}

module.exports = {
  extraerUnidadesPorBulto,
  normalizarUnidadesPorBulto,
  ensureUnidadesPorBultoSchema
};
