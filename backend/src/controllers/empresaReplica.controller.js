const { Sequelize, QueryTypes } = require('sequelize');
const Empresa = require('../models/Empresa');
const DBManager = require('../utils/DBManager');
const empresaCache = require('../utils/empresaCache');

const SONDEO_MS = 15000;

function datosConexion(empresa) {
  return {
    id: empresa.id,
    nombre: empresa.nombre,
    estado: empresa.estado,
    db_name: empresa.db_name,
    db_host: empresa.db_host,
    db_port: empresa.db_port,
    usar_replica_lectura: Number(empresa.usar_replica_lectura) === 1 ? 1 : 0,
    db_replica_host: empresa.db_replica_host || null,
    db_replica_port: empresa.db_replica_port || null,
    db_replica_user: empresa.db_replica_user || null,
    tiene_clave_replica: Boolean(empresa.db_replica_password)
  };
}

function credencialesReplica(empresa, override = {}) {
  const userOverride = override.user !== undefined ? String(override.user || '').trim() : null;
  const userReplica = userOverride !== null
    ? userOverride
    : String(empresa.db_replica_user || '').trim();
  const user = userReplica || empresa.db_user;
  const claveReplica = override.password !== undefined && String(override.password) !== ''
    ? String(override.password)
    : (empresa.db_replica_password || '');
  const password = userReplica ? (claveReplica || empresa.db_password) : empresa.db_password;
  return { user, password };
}

function flagActivo(valor) {
  return valor === true || valor === 1 || valor === '1';
}

function puertoDe(valor, porDefecto) {
  if (valor === undefined || valor === null || valor === '') return porDefecto;
  const puerto = parseInt(valor, 10);
  if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) return null;
  return puerto;
}

function sinPermisoReplicacion(error) {
  const msg = String(error?.message || error);
  return /access denied|REPLICATION CLIENT|ER_SPECIFIC_ACCESS_DENIED|command denied/i.test(msg);
}

async function leerAtraso(sequelize) {
  const consultas = [
    {
      sql: 'SHOW SLAVE STATUS',
      io: 'Slave_IO_Running',
      sqlRunning: 'Slave_SQL_Running',
      atraso: 'Seconds_Behind_Master'
    },
    {
      sql: 'SHOW REPLICA STATUS',
      io: 'Replica_IO_Running',
      sqlRunning: 'Replica_SQL_Running',
      atraso: 'Seconds_Behind_Source'
    }
  ];

  let ultimoError = null;
  for (const consulta of consultas) {
    try {
      const filas = await sequelize.query(consulta.sql, { type: QueryTypes.SELECT });
      const fila = filas[0];
      if (!fila) {
        return { disponible: true, configurada: false };
      }
      return {
        disponible: true,
        configurada: true,
        ioRunning: fila[consulta.io],
        sqlRunning: fila[consulta.sqlRunning],
        secondsBehind: fila[consulta.atraso] === null || fila[consulta.atraso] === undefined
          ? null
          : Number(fila[consulta.atraso])
      };
    } catch (error) {
      ultimoError = error;
      if (sinPermisoReplicacion(error)) {
        return { disponible: false, motivo: 'sin permiso' };
      }
    }
  }

  return {
    disponible: false,
    motivo: 'no se pudo leer',
    detalle: ultimoError ? String(ultimoError.message || ultimoError) : null
  };
}

async function sondear({ database, user, password, host, port, conAtraso }) {
  const sequelize = new Sequelize(database, user, password, {
    host,
    port,
    dialect: 'mysql',
    logging: false,
    pool: { max: 1, min: 0, idle: 500, acquire: SONDEO_MS },
    dialectOptions: { connectTimeout: SONDEO_MS, timezone: '-03:00' },
    timezone: '-03:00'
  });

  try {
    const [fila] = await sequelize.query(
      'SELECT @@hostname AS hostname, @@port AS port, @@server_id AS serverId, @@read_only AS readOnly, @@version AS version',
      { type: QueryTypes.SELECT }
    );
    const resultado = {
      ok: true,
      host,
      port,
      hostname: fila.hostname,
      serverId: Number(fila.serverId),
      readOnly: Number(fila.readOnly) === 1,
      version: fila.version
    };
    if (conAtraso) {
      resultado.atraso = await leerAtraso(sequelize);
    }
    return resultado;
  } catch (error) {
    return { ok: false, host, port, error: error.message };
  } finally {
    try { await sequelize.close(); } catch (_) { /* ya estaba cerrada */ }
  }
}

exports.listarConexiones = async (req, res) => {
  try {
    const empresas = await Empresa.findAll({
      attributes: [
        'id', 'nombre', 'estado', 'db_name', 'db_host', 'db_port',
        'usar_replica_lectura', 'db_replica_host', 'db_replica_port',
        'db_replica_user', 'db_replica_password'
      ],
      order: [['nombre', 'ASC']]
    });
    res.json({
      success: true,
      data: empresas.map(datosConexion)
    });
  } catch (error) {
    console.error('Error al listar conexiones de empresas:', error);
    res.status(500).json({
      success: false,
      error: 'Error al listar las empresas'
    });
  }
};

exports.actualizarReplica = async (req, res) => {
  try {
    const empresa = await Empresa.findByPk(req.params.id);
    if (!empresa) {
      return res.status(404).json({ success: false, error: 'Empresa no encontrada' });
    }

    const usar = flagActivo(req.body.usar_replica_lectura);
    const host = String(req.body.db_replica_host || '').trim();
    const puerto = puertoDe(req.body.db_replica_port, usar ? 3306 : null);
    const usuarioReplica = String(req.body.db_replica_user || '').trim();
    const claveNueva = req.body.db_replica_password !== undefined && String(req.body.db_replica_password) !== ''
      ? String(req.body.db_replica_password)
      : null;

    if (usar && !host) {
      return res.status(400).json({
        success: false,
        error: 'El host de la réplica es obligatorio cuando la lectura está activada'
      });
    }
    if (req.body.db_replica_port !== undefined && req.body.db_replica_port !== null && req.body.db_replica_port !== '' && puerto === null) {
      return res.status(400).json({
        success: false,
        error: 'El puerto de la réplica tiene que estar entre 1 y 65535'
      });
    }
    if (usuarioReplica && !claveNueva && !empresa.db_replica_password) {
      return res.status(400).json({
        success: false,
        error: 'Indicá la contraseña del usuario de la réplica'
      });
    }

    const cambios = {
      usar_replica_lectura: usar ? 1 : 0,
      db_replica_host: host || null,
      db_replica_port: puerto,
      db_replica_user: usuarioReplica || null
    };
    if (claveNueva) cambios.db_replica_password = claveNueva;

    await empresa.update(cambios);
    empresaCache.invalidar(empresa.id);
    await DBManager.closeConnectionForEmpresa(empresa.id);

    res.json({ success: true, data: datosConexion(empresa) });
  } catch (error) {
    console.error('Error al guardar la réplica:', error);
    res.status(500).json({
      success: false,
      error: 'No se pudo guardar la configuración de la réplica'
    });
  }
};

exports.probarReplica = async (req, res) => {
  try {
    const empresa = await Empresa.findByPk(req.params.id);
    if (!empresa) {
      return res.status(404).json({ success: false, error: 'Empresa no encontrada' });
    }

    const host = String(
      req.body.db_replica_host !== undefined ? req.body.db_replica_host : (empresa.db_replica_host || '')
    ).trim();
    const puerto = puertoDe(
      req.body.db_replica_port !== undefined ? req.body.db_replica_port : empresa.db_replica_port,
      3306
    );

    if (!host) {
      return res.status(400).json({
        success: false,
        error: 'Indicá el host de la réplica para probarla'
      });
    }
    if (puerto === null) {
      return res.status(400).json({
        success: false,
        error: 'El puerto de la réplica tiene que estar entre 1 y 65535'
      });
    }

    const replicaAuth = credencialesReplica(empresa, {
      user: req.body.db_replica_user,
      password: req.body.db_replica_password
    });
    const [master, replica] = await Promise.all([
      sondear({
        database: empresa.db_name,
        user: empresa.db_user,
        password: empresa.db_password,
        host: empresa.db_host,
        port: empresa.db_port || 3306
      }),
      sondear({
        database: empresa.db_name,
        user: replicaAuth.user,
        password: replicaAuth.password,
        host,
        port: puerto,
        conAtraso: true
      })
    ]);

    res.json({
      success: master.ok && replica.ok,
      master,
      replica
    });
  } catch (error) {
    console.error('Error al probar la réplica:', error);
    res.status(500).json({
      success: false,
      error: 'No se pudo probar la conexión'
    });
  }
};
