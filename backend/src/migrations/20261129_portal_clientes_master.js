'use strict';

/**
 * BD maestra (EMPRESAS_DB_NAME). No se ejecuta sola contra tenants.
 *
 * SQL equivalente (correr en janus314empresas):
 *
 * ALTER TABLE empresas
 *   ADD COLUMN portal_slug VARCHAR(40) NULL AFTER estado;
 * CREATE UNIQUE INDEX empresas_portal_slug_unique ON empresas (portal_slug);
 *
 * CREATE TABLE accesos_clientes (
 *   id VARCHAR(36) NOT NULL,
 *   empresa_id VARCHAR(255) NOT NULL,
 *   cliente VARCHAR(8) NOT NULL,
 *   passwordcifrada VARCHAR(255) NOT NULL,
 *   isActivo TINYINT(1) NOT NULL DEFAULT 1,
 *   ultimoIngreso DATETIME NULL,
 *   createdAt DATETIME NOT NULL,
 *   updatedAt DATETIME NOT NULL,
 *   PRIMARY KEY (id),
 *   UNIQUE KEY accesos_clientes_empresa_cliente (empresa_id, cliente),
 *   CONSTRAINT accesos_clientes_empresa_fk
 *     FOREIGN KEY (empresa_id) REFERENCES empresas(id)
 *     ON UPDATE CASCADE ON DELETE RESTRICT
 * ) ENGINE=InnoDB DEFAULT CHARSET=utf8;
 */

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const desc = await queryInterface.describeTable('empresas');
    if (!desc.portal_slug) {
      await queryInterface.addColumn('empresas', 'portal_slug', {
        type: Sequelize.STRING(40),
        allowNull: true
      });
    }

    const indexes = await queryInterface.showIndex('empresas');
    const hasSlugIndex = indexes.some((idx) => idx.name === 'empresas_portal_slug_unique');
    if (!hasSlugIndex) {
      await queryInterface.addIndex('empresas', ['portal_slug'], {
        unique: true,
        name: 'empresas_portal_slug_unique'
      });
    }

    await queryInterface.createTable('accesos_clientes', {
      id: {
        type: Sequelize.STRING(36),
        primaryKey: true,
        allowNull: false
      },
      empresa_id: {
        type: Sequelize.STRING,
        allowNull: false,
        references: {
          model: 'empresas',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT'
      },
      cliente: {
        type: Sequelize.STRING(8),
        allowNull: false
      },
      passwordcifrada: {
        type: Sequelize.STRING(255),
        allowNull: false
      },
      isActivo: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true
      },
      ultimoIngreso: {
        type: Sequelize.DATE,
        allowNull: true
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false
      }
    });

    await queryInterface.addIndex('accesos_clientes', ['empresa_id', 'cliente'], {
      unique: true,
      name: 'accesos_clientes_empresa_cliente'
    });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('accesos_clientes');
    await queryInterface.removeIndex('empresas', 'empresas_portal_slug_unique').catch(() => {});
    await queryInterface.removeColumn('empresas', 'portal_slug');
  }
};
