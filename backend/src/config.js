"use strict";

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

  return Object.freeze({
    nodeEnv,
    port: parseInteger("PORT", env.PORT, 3000, 1, 65535),
    databaseUrl,
    databaseSsl,
    poolMax: parseInteger("PG_POOL_MAX", env.PG_POOL_MAX, 3, 1, 20),
    corsOrigins: parseOrigins(
      env.CORS_ORIGINS || "http://localhost:8000"
    )
  });
}

module.exports = {
  loadConfig
};
