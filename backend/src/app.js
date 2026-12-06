"use strict";

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");

function createApp({ pool, corsOrigins }) {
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
      methods: ["GET", "HEAD", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"]
    })
  );
  app.use(express.json({ limit: "16kb", strict: true }));

  app.get("/healthz", (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  app.get("/readyz", async (_request, response) => {
    try {
      await pool.query("SELECT 1");
      response.status(200).json({ status: "ready" });
    } catch (error) {
      console.error("Readiness check failed.", error);
      response.status(503).json({ status: "not_ready" });
    }
  });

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

    const status =
      Number.isInteger(error.status) &&
      error.status >= 400 &&
      error.status < 500
        ? error.status
        : 500;

    if (status === 500) {
      console.error("Unhandled API error.", error);
    }

    response.status(status).json({
      error: {
        code: status === 400 ? "INVALID_REQUEST" : "INTERNAL_ERROR",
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
