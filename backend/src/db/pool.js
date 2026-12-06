"use strict";

const { Pool } = require("pg");

function buildPoolOptions(config) {
  return {
    connectionString: config.databaseUrl,
    max: config.poolMax,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    query_timeout: 5000,
    ssl: config.databaseSsl
      ? {
          rejectUnauthorized: true
        }
      : false
  };
}

function createPool(config, logger = console) {
  const pool = new Pool(buildPoolOptions(config));

  pool.on("error", (error) => {
    logger.error("Unexpected PostgreSQL idle client error.", {
      code: error.code || "UNKNOWN"
    });
  });

  return pool;
}

module.exports = {
  buildPoolOptions,
  createPool
};
