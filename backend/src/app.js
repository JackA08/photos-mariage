"use strict";

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

const { installBackup } = require("./backup");
const { installAdmin } = require("./admin");
const { ApiError } = require("./http");
const { installGallery } = require("./gallery");
const { installProcessing } = require("./processing");
const { installUploads } = require("./uploads");

function createApp({ pool, corsOrigins, storage, maxUploadBytes, finalizeConcurrency, workerTokenHash, processingConcurrency, adminPasswordHash, grantBytesPerMinute }) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("A PostgreSQL pool must be provided.");
  }

  if (!Array.isArray(corsOrigins) || corsOrigins.length === 0) {
    throw new TypeError("At least one explicit CORS origin is required.");
  }

  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigins,
      methods: ["GET", "HEAD", "OPTIONS", "POST", "PATCH", "DELETE"],
      allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"]
    })
  );
  app.use("/v1", (_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "16kb", strict: true }));

  app.get("/healthz", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  let storageCheck;
  let storageCheckedUntil = 0;
  async function checkStorage() {
    if (!storage?.check || Date.now() < storageCheckedUntil) return;
    if (!storageCheck) {
      storageCheck = storage.check().then(() => {
        storageCheckedUntil = Date.now() + 30_000;
      }).finally(() => { storageCheck = null; });
    }
    await storageCheck;
  }

  app.get("/readyz", async (_request, response) => {
    try {
      if (storage) {
        const { rows } = await pool.query(`
          SELECT EXISTS (SELECT 1 FROM gallery_settings WHERE id = 1)
            AND EXISTS (SELECT 1 FROM schema_migrations WHERE name = '008_gallery_protection.sql')
            AS schema_current
        `);
        if (!rows[0]?.schema_current) throw new Error("The application schema is incomplete.");
        await checkStorage();
      } else {
        await pool.query("SELECT 1");
      }
      response.status(200).json({ status: "ready" });
    } catch (error) {
      console.error("Readiness check failed.", { code: error.code || "UNKNOWN" });
      response.status(503).json({ status: "not_ready" });
    }
  });

  installAdmin(app, { pool, adminPasswordHash, corsOrigins });

  if (storage) {
    installGallery(app, { pool, storage, corsOrigins });
    installBackup(app, { pool, storage, adminPasswordHash });
    installUploads(app, { pool, storage, maxUploadBytes, finalizeConcurrency, grantBytesPerMinute });
    installProcessing(app, { pool, storage, workerTokenHash, concurrency: processingConcurrency });
  }

  app.use((_request, response) => {
    response.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "Route not found."
      }
    });
  });

  app.use((error, _request, response, next) => {
    if (response.headersSent) {
      next(error);
      return;
    }

    if (error instanceof ApiError) {
      if (error.status === 429) response.set("Retry-After", "3");
      response.status(error.status).json({ error: { code: error.code, message: error.message } });
      return;
    }

    const status =
      Number.isInteger(error.status) &&
      error.status >= 400 &&
      error.status < 500
        ? error.status
        : 500;

    if (status === 500) {
      console.error("Unhandled API error.", { code: error.code || "UNKNOWN" });
    }

    response.status(status).json({
      error: {
        code: status < 500 ? "INVALID_REQUEST" : "INTERNAL_ERROR",
        message:
          status === 400
            ? "The request body is invalid."
            : "An internal error occurred."
      }
    });
  });

  return app;
}

module.exports = {
  createApp
};
