"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadConfig } = require("../src/config");

const baseEnv = {
  DATABASE_URL: "postgres://test:test@localhost:5432/test",
  CORS_ORIGINS: "https://example.github.io"
};

test("loads valid configuration and restricts CORS to exact origins", () => {
  const config = loadConfig({
    ...baseEnv,
    PG_POOL_MAX: "4",
    DATABASE_SSL: "true",
    CORS_ORIGINS: "https://example.github.io,https://admin.example.org"
  });

  assert.equal(config.port, 3000);
  assert.equal(config.poolMax, 4);
  assert.equal(config.databaseSsl, true);
  assert.deepEqual(config.corsOrigins, [
    "https://example.github.io",
    "https://admin.example.org"
  ]);
});

test("production requires PostgreSQL TLS and enables it by default", () => {
  const productionConfig = loadConfig({
    ...baseEnv,
    NODE_ENV: "production"
  });

  assert.equal(productionConfig.databaseSsl, true);
  assert.throws(
    () =>
      loadConfig({
        ...baseEnv,
        NODE_ENV: "production",
        DATABASE_SSL: "false"
      }),
    /DATABASE_SSL must be true in production/
  );
});

test("DATABASE_URL cannot override PostgreSQL TLS settings", () => {
  for (const option of ["sslmode=no-verify", "ssl=0", "sslrootcert=%2Ftmp%2Fca.pem"]) {
    assert.throws(
      () =>
        loadConfig({
          ...baseEnv,
          DATABASE_URL: `${baseEnv.DATABASE_URL}?${option}`
        }),
      /DATABASE_URL must not contain TLS options/
    );
  }

  assert.throws(
    () =>
      loadConfig({
        ...baseEnv,
        DATABASE_URL: "https://example.invalid/database"
      }),
    /must use the PostgreSQL protocol/
  );
});

test("rejects a missing database URL", () => {
  assert.throws(
    () => loadConfig({ CORS_ORIGINS: "https://example.github.io" }),
    /DATABASE_URL is required/
  );
});

test("rejects wildcard and non-local insecure CORS origins", () => {
  assert.throws(
    () => loadConfig({ ...baseEnv, CORS_ORIGINS: "*" }),
    /must not contain wildcard/
  );

  assert.throws(
    () => loadConfig({ ...baseEnv, CORS_ORIGINS: "http://example.org" }),
    /exact HTTPS origins/
  );
});

test("rejects invalid pool limits and boolean values", () => {
  assert.throws(
    () => loadConfig({ ...baseEnv, PG_POOL_MAX: "0" }),
    /PG_POOL_MAX must be an integer/
  );

  assert.throws(
    () => loadConfig({ ...baseEnv, DATABASE_SSL: "yes" }),
    /DATABASE_SSL must be/
  );
});
