const { DataTypes, Op } = require('sequelize');

async function ensureArticuloImagenesSchema(sequelize) {
  if (!sequelize || sequelize.__articuloImagenesOk) return;
  if (!sequelize.__articuloImagenesPromise) {
    sequelize.__articuloImagenesPromise = (async () => {
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS articulo_imagenes (
          id INT NOT NULL AUTO_INCREMENT,
          codigo_articulo VARCHAR(20) NOT NULL,
          url VARCHAR(1000) NOT NULL,
          public_id VARCHAR(255) NOT NULL,
          orden INT NOT NULL DEFAULT 0,
          es_principal TINYINT NOT NULL DEFAULT 0,
          created_at DATETIME NOT NULL,
          PRIMARY KEY (id),
          KEY idx_articulo_imagenes_codigo (codigo_articulo),
          KEY idx_articulo_imagenes_principal (codigo_articulo, es_principal)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8
      `);
      sequelize.__articuloImagenesOk = true;
    })().catch((error) => {
      sequelize.__articuloImagenesPromise = null;
      throw error;
    });
  }
  await sequelize.__articuloImagenesPromise;
}

function defineArticuloImagen(sequelize) {
  if (sequelize.models.ArticuloImagen) {
    return sequelize.models.ArticuloImagen;
  }

  return sequelize.define(
    'ArticuloImagen',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      codigo_articulo: { type: DataTypes.STRING(20), allowNull: false },
      url: { type: DataTypes.STRING(1000), allowNull: false },
      public_id: { type: DataTypes.STRING(255), allowNull: false },
      orden: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      es_principal: { type: DataTypes.TINYINT, allowNull: false, defaultValue: 0 },
      created_at: { type: DataTypes.DATE, allowNull: false }
    },
    {
      tableName: 'articulo_imagenes',
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: false
    }
  );
}

async function attachArticuloImagenes(sequelize, models) {
  await ensureArticuloImagenesSchema(sequelize);
  const ArticuloImagen = defineArticuloImagen(sequelize);
  if (models) {
    models.ArticuloImagen = ArticuloImagen;
    if (models.Articulo && !models.Articulo.associations?.imagenes) {
      models.Articulo.hasMany(ArticuloImagen, {
        foreignKey: 'codigo_articulo',
        sourceKey: 'Codigo',
        as: 'imagenes',
        constraints: false
      });
      ArticuloImagen.belongsTo(models.Articulo, {
        foreignKey: 'codigo_articulo',
        targetKey: 'Codigo',
        as: 'articulo',
        constraints: false
      });
    }
  }
  return ArticuloImagen;
}

async function urlsPrincipalesPorCodigos(models, codigos) {
  const map = new Map();
  const lista = [...new Set((codigos || []).map((c) => String(c || '').trim()).filter(Boolean))];
  if (!models?.ArticuloImagen || !lista.length) return map;

  const rows = await models.ArticuloImagen.findAll({
    where: { codigo_articulo: { [Op.in]: lista } },
    order: [
      ['es_principal', 'DESC'],
      ['orden', 'ASC'],
      ['id', 'ASC']
    ]
  });
  for (const row of rows) {
    const codigo = row.codigo_articulo;
    if (!map.has(codigo)) map.set(codigo, row.url);
  }
  return map;
}

async function galeriaPorCodigos(models, codigos) {
  const map = new Map();
  const lista = [...new Set((codigos || []).map((c) => String(c || '').trim()).filter(Boolean))];
  if (!models?.ArticuloImagen || !lista.length) return map;

  const rows = await models.ArticuloImagen.findAll({
    where: { codigo_articulo: { [Op.in]: lista } },
    order: [
      ['es_principal', 'DESC'],
      ['orden', 'ASC'],
      ['id', 'ASC']
    ]
  });
  for (const row of rows) {
    const codigo = row.codigo_articulo;
    if (!map.has(codigo)) map.set(codigo, []);
    map.get(codigo).push({
      id: row.id,
      url: row.url,
      esPrincipal: Number(row.es_principal) === 1
    });
  }
  return map;
}

module.exports = {
  ensureArticuloImagenesSchema,
  defineArticuloImagen,
  attachArticuloImagenes,
  urlsPrincipalesPorCodigos,
  galeriaPorCodigos
};
