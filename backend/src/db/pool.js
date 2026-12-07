"use strict";

const { readFileSync } = require("node:fs");
const { Pool } = require("pg");

function buildPoolOptions(config) {
  return {
    connectionString: config.databaseUrl,
    max: config.poolMax,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
    query_timeout: 6000,
    statement_timeout: 5000,
    idle_in_transaction_session_timeout: 15000,
    ssl: config.databaseSsl
      ? {
          rejectUnauthorized: true,
          ...(config.databaseCaFile && { ca: readFileSync(config.databaseCaFile, "utf8") })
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
