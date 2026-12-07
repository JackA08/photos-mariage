"use strict";

const { passwordHashPattern } = require("./admin");

const DATABASE_URL_TLS_OPTIONS = new Set([
  "ssl",
  "sslmode",
  "sslcert",
  "sslkey",
  "sslrootcert",
  "sslpassword",
  "sslnegotiation",
  "uselibpqcompat"
]);

function parseInteger(name, value, fallback, minimum, maximum) {
  const parsed = value === undefined ? fallback : Number(value);

  if (
    !Number.isInteger(parsed) ||
    parsed < minimum ||
    parsed > maximum
  ) {
    throw new Error(
      `${name} must be an integer between ${minimum} and ${maximum}.`
    );
  }

  return parsed;
}

function parseBoolean(name, value, fallback) {
  if (value === undefined) {
    return fallback;
  }

  if (value === "true") {
    return true;
  }

  if (value === "false") {
    return false;
  }

  throw new Error(`${name} must be "true" or "false".`);
}

function parseOrigins(value) {
  const origins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (origins.length === 0) {
    throw new Error("CORS_ORIGINS must contain at least one origin.");
  }

  for (const origin of origins) {
    if (origin === "*") {
      throw new Error("CORS_ORIGINS must not contain wildcard origins.");
    }

    let parsed;

    try {
      parsed = new URL(origin);
    } catch {
      throw new Error(`CORS_ORIGINS contains an invalid origin: ${origin}`);
    }

    const isLocalHttp =
      parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(parsed.hostname);

    if (
      parsed.origin !== origin ||
      (parsed.protocol !== "https:" && !isLocalHttp)
    ) {
      throw new Error(
        `CORS_ORIGINS must contain exact HTTPS origins (HTTP is allowed for localhost): ${origin}`
      );
    }
  }

  return [...new Set(origins)];
}

function validateDatabaseUrl(value) {
  let parsed;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL URL.");
  }

  if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
    throw new Error("DATABASE_URL must use the PostgreSQL protocol.");
  }

  for (const parameter of parsed.searchParams.keys()) {
    if (DATABASE_URL_TLS_OPTIONS.has(parameter.toLowerCase())) {
      throw new Error(
        "DATABASE_URL must not contain TLS options; configure TLS with DATABASE_SSL."
      );
    }
  }
}

function loadStorageConfig(env, production) {
  const values = [env.S3_ENDPOINT, env.S3_BUCKET, env.S3_ACCESS_KEY_ID, env.S3_SECRET_ACCESS_KEY];
  if (values.every((value) => value === undefined)) return null;
  if (!values.every((value) => value?.trim())) {
    throw new Error("Provide all four S3 configuration variables.");
  }

  let endpoint;
  try {
    endpoint = new URL(env.S3_ENDPOINT);
  } catch {
    throw new Error("Invalid S3 endpoint.");
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if (endpoint.username || endpoint.password || endpoint.origin !== endpoint.href.slice(0, -1) ||
      (endpoint.protocol !== "https:" && (production || !loopback || endpoint.protocol !== "http:"))) {
    throw new Error("S3_ENDPOINT must be an HTTPS origin (loopback HTTP is allowed for development).");
  }
  return {
    endpoint: endpoint.origin,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    pathStyle: parseBoolean("S3_PATH_STYLE", env.S3_PATH_STYLE, true),
    region: env.S3_REGION || "fr-par"
  };
}

function loadConfig(env = process.env) {
  const nodeEnv = env.NODE_ENV || "development";
  const databaseUrl = env.DATABASE_URL;

  if (!databaseUrl || !databaseUrl.trim()) {
    throw new Error("DATABASE_URL is required.");
  }

  validateDatabaseUrl(databaseUrl);

  const databaseSsl = parseBoolean(
    "DATABASE_SSL",
    env.DATABASE_SSL,
    nodeEnv === "production"
  );

  if (nodeEnv === "production" && !databaseSsl) {
    throw new Error("DATABASE_SSL must be true in production.");
  }

  if (env.ADMIN_PASSWORD_HASH && !passwordHashPattern.test(env.ADMIN_PASSWORD_HASH)) {
    throw new Error("ADMIN_PASSWORD_HASH must be a hash from hash-password.js.");
  }

  if (env.WORKER_TOKEN_SHA256 && !/^[0-9a-f]{64}$/.test(env.WORKER_TOKEN_SHA256)) {
    throw new Error("WORKER_TOKEN_SHA256 must be a lowercase SHA-256 digest.");
  }

  return Object.freeze({
    nodeEnv,
    port: parseInteger("PORT", env.PORT, 3000, 1, 65535),
    databaseUrl,
    databaseSsl,
    databaseCaFile: env.DATABASE_CA_FILE || null,
    storage: loadStorageConfig(env, nodeEnv === "production"),
    maxUploadBytes: parseInteger("MAX_UPLOAD_BYTES", env.MAX_UPLOAD_BYTES, 52_428_800, 1, 52_428_800),
    adminPasswordHash: env.ADMIN_PASSWORD_HASH || null,
    workerTokenHash: env.WORKER_TOKEN_SHA256 || null,
    processingJobLimit: parseInteger("PROCESSING_JOB_LIMIT", env.PROCESSING_JOB_LIMIT, 100, 1, 1000),
    processingJobWindowMs: parseInteger("PROCESSING_JOB_WINDOW_MS", env.PROCESSING_JOB_WINDOW_MS, 120_000, 1000, 480_000),
    processingPollMs: parseInteger("PROCESSING_POLL_MS", env.PROCESSING_POLL_MS, 2000, 250, 60_000),
    processingConcurrency: parseInteger("PROCESSING_CONCURRENCY", env.PROCESSING_CONCURRENCY, 1, 1, 4),
    finalizeConcurrency: parseInteger("FINALIZE_CONCURRENCY", env.FINALIZE_CONCURRENCY, 1, 1, 4),
    grantBytesPerMinute: parseInteger("UPLOAD_GRANT_BYTES_PER_MINUTE", env.UPLOAD_GRANT_BYTES_PER_MINUTE, 4 * 1024 ** 3, 52_428_800, 64 * 1024 ** 3),
    poolMax: parseInteger("PG_POOL_MAX", env.PG_POOL_MAX, 3, 1, 20),
    corsOrigins: parseOrigins(
      env.CORS_ORIGINS || "http://localhost:8000"
    )
  });
}

module.exports = {
  loadConfig
};
