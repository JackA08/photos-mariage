"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { buildPoolOptions, createPool } = require("../src/db/pool");

test("pool handles idle-client errors without logging connection details", async () => {
  const calls = [];
  const logger = {
    error(...args) {
      calls.push(args);
    }
  };
  const pool = createPool(
    {
      databaseUrl: "postgres://test:test@127.0.0.1:5432/og_mariage_test",
      poolMax: 1,
      databaseSsl: true
    },
    logger
  );

  try {
    const error = new Error("connection details must not be logged");
    error.code = "ECONNRESET";

    assert.doesNotThrow(() => pool.emit("error", error, {}));
    assert.deepEqual(calls, [
      [
        "Unexpected PostgreSQL idle client error.",
        { code: "ECONNRESET" }
      ]
    ]);
  } finally {
    await pool.end();
  }
});

test("PostgreSQL TLS verifies the server certificate", () => {
  const options = buildPoolOptions({
    databaseUrl: "postgres://test:test@127.0.0.1:5432/og_mariage_test",
    poolMax: 1,
    databaseSsl: true
  });

  assert.deepEqual(options.ssl, { rejectUnauthorized: true });
  assert.equal(options.query_timeout, 6000);
  assert.equal(options.statement_timeout, 5000);
});
