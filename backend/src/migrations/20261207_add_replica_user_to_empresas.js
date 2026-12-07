'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('empresas', 'db_replica_user', {
      type: Sequelize.STRING,
      allowNull: true,
      after: 'db_replica_port'
    });
    await queryInterface.addColumn('empresas', 'db_replica_password', {
      type: Sequelize.STRING,
      allowNull: true,
      after: 'db_replica_user'
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('empresas', 'db_replica_password');
    await queryInterface.removeColumn('empresas', 'db_replica_user');
  }
};
