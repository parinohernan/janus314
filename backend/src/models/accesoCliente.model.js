const { Model, DataTypes } = require('sequelize');
const masterDB = require('../config/masterDB');
const Empresa = require('./Empresa');

class AccesoCliente extends Model {
  toJSON() {
    const values = { ...this.get() };
    delete values.passwordcifrada;
    return values;
  }
}

AccesoCliente.init(
  {
    id: {
      type: DataTypes.STRING(36),
      primaryKey: true,
      allowNull: false
    },
    empresa_id: {
      type: DataTypes.STRING,
      allowNull: false,
      references: {
        model: 'empresas',
        key: 'id'
      }
    },
    cliente: {
      type: DataTypes.STRING(8),
      allowNull: false
    },
    passwordcifrada: {
      type: DataTypes.STRING(255),
      allowNull: false
    },
    isActivo: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    },
    ultimoIngreso: {
      type: DataTypes.DATE,
      allowNull: true
    }
  },
  {
    sequelize: masterDB.getConnection(),
    modelName: 'AccesoCliente',
    tableName: 'accesos_clientes',
    timestamps: true,
    indexes: [{ unique: true, fields: ['empresa_id', 'cliente'] }]
  }
);

if (!AccesoCliente.associations.empresa) {
  AccesoCliente.belongsTo(Empresa, { foreignKey: 'empresa_id', as: 'empresa' });
}
if (!Empresa.associations.accesosClientes) {
  Empresa.hasMany(AccesoCliente, { foreignKey: 'empresa_id', as: 'accesosClientes' });
}

module.exports = AccesoCliente;
