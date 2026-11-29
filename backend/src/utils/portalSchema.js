const { DataTypes } = require('sequelize');

async function addColumnIfMissing(sequelize, sql) {
  try {
    await sequelize.query(sql);
  } catch (error) {
    const msg = String(error?.message || error);
    if (!/duplicate column|ER_DUP_FIELDNAME/i.test(msg)) {
      throw error;
    }
  }
}

async function ensurePortalSchema(sequelize) {
  if (!sequelize || sequelize.__portalSchemaOk) return;
  if (!sequelize.__portalSchemaPromise) {
    sequelize.__portalSchemaPromise = (async () => {
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS portal_pedidos (
          id INT NOT NULL AUTO_INCREMENT,
          cliente_codigo VARCHAR(8) NOT NULL,
          estado VARCHAR(16) NOT NULL DEFAULT 'borrador',
          importe_bruto DOUBLE(15,3) NOT NULL DEFAULT 0,
          importe_neto DOUBLE(15,3) NOT NULL DEFAULT 0,
          importe_total DOUBLE(15,3) NOT NULL DEFAULT 0,
          lista_numero TINYINT UNSIGNED NULL,
          enviado_at DATETIME NULL,
          documento_tipo CHAR(3) NULL,
          documento_sucursal VARCHAR(4) NULL,
          documento_numero VARCHAR(8) NULL,
          documentos TEXT NULL,
          created_at DATETIME NOT NULL,
          updated_at DATETIME NOT NULL,
          PRIMARY KEY (id),
          KEY idx_portal_pedidos_cliente_estado (cliente_codigo, estado)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8
      `);
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS portal_pedido_items (
          id INT NOT NULL AUTO_INCREMENT,
          pedido_id INT NOT NULL,
          codigo_articulo VARCHAR(20) NOT NULL,
          descripcion VARCHAR(100) NULL,
          cantidad DOUBLE(15,3) NOT NULL DEFAULT 0,
          precio_unitario DOUBLE(15,3) NOT NULL DEFAULT 0,
          precio_lista DOUBLE(15,3) NOT NULL DEFAULT 0,
          porcentaje_bonificacion DOUBLE(15,2) NOT NULL DEFAULT 0,
          PRIMARY KEY (id),
          KEY idx_portal_pedido_items_pedido (pedido_id),
          CONSTRAINT portal_pedido_items_pedido_fk
            FOREIGN KEY (pedido_id) REFERENCES portal_pedidos(id)
            ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8
      `);
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS portal_pedido_eventos (
          id INT NOT NULL AUTO_INCREMENT,
          pedido_id INT NOT NULL,
          accion VARCHAR(16) NOT NULL,
          codigo_articulo VARCHAR(20) NOT NULL,
          descripcion VARCHAR(100) NULL,
          cantidad_anterior DOUBLE(15,3) NULL,
          cantidad_nueva DOUBLE(15,3) NULL,
          created_at DATETIME NOT NULL,
          PRIMARY KEY (id),
          KEY idx_portal_pedido_eventos_pedido (pedido_id),
          CONSTRAINT portal_pedido_eventos_pedido_fk
            FOREIGN KEY (pedido_id) REFERENCES portal_pedidos(id)
            ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8
      `);
      await addColumnIfMissing(sequelize, 'ALTER TABLE portal_pedidos ADD COLUMN documentos TEXT NULL');
      await addColumnIfMissing(
        sequelize,
        "ALTER TABLE portal_pedidos ADD COLUMN origen VARCHAR(16) NOT NULL DEFAULT 'cliente'"
      );
      await addColumnIfMissing(
        sequelize,
        'ALTER TABLE portal_pedidos ADD COLUMN vendedor_codigo VARCHAR(20) NULL'
      );
      sequelize.__portalSchemaOk = true;
    })().catch((error) => {
      sequelize.__portalSchemaPromise = null;
      throw error;
    });
  }
  await sequelize.__portalSchemaPromise;
}

function definePortalModels(sequelize) {
  if (sequelize.models.PortalPedido) {
    return {
      PortalPedido: sequelize.models.PortalPedido,
      PortalPedidoItem: sequelize.models.PortalPedidoItem,
      PortalPedidoEvento: sequelize.models.PortalPedidoEvento
    };
  }

  const PortalPedido = sequelize.define(
    'PortalPedido',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      cliente_codigo: { type: DataTypes.STRING(8), allowNull: false },
      estado: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'borrador' },
      importe_bruto: { type: DataTypes.DOUBLE(15, 3), defaultValue: 0 },
      importe_neto: { type: DataTypes.DOUBLE(15, 3), defaultValue: 0 },
      importe_total: { type: DataTypes.DOUBLE(15, 3), defaultValue: 0 },
      lista_numero: { type: DataTypes.TINYINT.UNSIGNED, allowNull: true },
      enviado_at: { type: DataTypes.DATE, allowNull: true },
      documento_tipo: { type: DataTypes.CHAR(3), allowNull: true },
      documento_sucursal: { type: DataTypes.STRING(4), allowNull: true },
      documento_numero: { type: DataTypes.STRING(8), allowNull: true },
      documentos: { type: DataTypes.TEXT, allowNull: true },
      origen: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'cliente' },
      vendedor_codigo: { type: DataTypes.STRING(20), allowNull: true }
    },
    {
      tableName: 'portal_pedidos',
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at'
    }
  );

  const PortalPedidoItem = sequelize.define(
    'PortalPedidoItem',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      pedido_id: { type: DataTypes.INTEGER, allowNull: false },
      codigo_articulo: { type: DataTypes.STRING(20), allowNull: false },
      descripcion: { type: DataTypes.STRING(100), allowNull: true },
      cantidad: { type: DataTypes.DOUBLE(15, 3), defaultValue: 0 },
      precio_unitario: { type: DataTypes.DOUBLE(15, 3), defaultValue: 0 },
      precio_lista: { type: DataTypes.DOUBLE(15, 3), defaultValue: 0 },
      porcentaje_bonificacion: { type: DataTypes.DOUBLE(15, 2), defaultValue: 0 }
    },
    {
      tableName: 'portal_pedido_items',
      timestamps: false
    }
  );

  const PortalPedidoEvento = sequelize.define(
    'PortalPedidoEvento',
    {
      id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
      pedido_id: { type: DataTypes.INTEGER, allowNull: false },
      accion: { type: DataTypes.STRING(16), allowNull: false },
      codigo_articulo: { type: DataTypes.STRING(20), allowNull: false },
      descripcion: { type: DataTypes.STRING(100), allowNull: true },
      cantidad_anterior: { type: DataTypes.DOUBLE(15, 3), allowNull: true },
      cantidad_nueva: { type: DataTypes.DOUBLE(15, 3), allowNull: true }
    },
    {
      tableName: 'portal_pedido_eventos',
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: false
    }
  );

  PortalPedido.hasMany(PortalPedidoItem, { foreignKey: 'pedido_id', as: 'items' });
  PortalPedidoItem.belongsTo(PortalPedido, { foreignKey: 'pedido_id' });
  PortalPedido.hasMany(PortalPedidoEvento, { foreignKey: 'pedido_id', as: 'eventos' });
  PortalPedidoEvento.belongsTo(PortalPedido, { foreignKey: 'pedido_id' });

  return { PortalPedido, PortalPedidoItem, PortalPedidoEvento };
}

async function attachPortalModels(sequelize, models) {
  await ensurePortalSchema(sequelize);
  const portal = definePortalModels(sequelize);
  Object.assign(models, portal);
  return portal;
}

module.exports = {
  ensurePortalSchema,
  definePortalModels,
  attachPortalModels
};
