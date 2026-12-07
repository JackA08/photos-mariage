"use strict";

const { createApp } = require("./app");
const { loadConfig } = require("./config");
const { createStorage } = require("./storage");
const { createPool } = require("./db/pool");

const config = loadConfig();
if (config.nodeEnv === "production" && !config.storage) {
  throw new Error("S3 configuration is mandatory for the production API.");
}
const pool = createPool(config);
const app = createApp({
  pool,
  ...config,
  storage: config.storage && createStorage(config.storage)
});

const server = app.listen(config.port, "0.0.0.0", () => {
  console.log(`API listening on port ${config.port}.`);
});

server.headersTimeout = 10_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 5000;

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.log(`Received ${signal}; shutting down.`);

  const timeout = setTimeout(() => {
    console.error("Graceful shutdown timed out.");
    process.exitCode = 1;
    server.closeAllConnections();
  }, 10000);

  timeout.unref();

  server.close(async (error) => {
    clearTimeout(timeout);

    if (error) {
      console.error("HTTP server shutdown failed.", { code: error.code || "UNKNOWN" });
      process.exitCode = 1;
    }

    try {
      await pool.end();
    } catch (poolError) {
      console.error("Database pool shutdown failed.", { code: poolError.code || "UNKNOWN" });
      process.exitCode = 1;
    }
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
