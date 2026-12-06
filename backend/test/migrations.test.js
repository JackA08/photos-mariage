"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { Pool } = require("pg");
const { runMigrations } = require("../src/db/migrate");

function getLocalTestDatabaseUrl(value) {
  if (!value) {
    return null;
  }

  let parsed;

  try {
    parsed = new URL(value);
  } catch {
    throw new Error("TEST_DATABASE_URL must be a valid PostgreSQL URL.");
  }

  const databaseName = decodeURIComponent(parsed.pathname.slice(1));
  const isLoopback = [
    "localhost",
    "127.0.0.1",
    "::1",
    "[::1]"
  ].includes(parsed.hostname);

  if (!isLoopback || !/(^test$|_test$)/i.test(databaseName)) {
    throw new Error(
      "TEST_DATABASE_URL must target a local database named test or ending in _test."
    );
  }

  return value;
}

test("PostgreSQL test URL guard rejects remote and non-test databases", () => {
  assert.throws(
    () => getLocalTestDatabaseUrl("postgres://user:pass@db.example.invalid/og_mariage_test"),
    /must target a local database/
  );
  assert.throws(
    () => getLocalTestDatabaseUrl("postgres://user:pass@127.0.0.1/production"),
    /must target a local database/
  );
});

const testDatabaseUrl = getLocalTestDatabaseUrl(
  process.env.TEST_DATABASE_URL
);

test(
  "PostgreSQL migrations are isolated, idempotent and enforce photo invariants",
  { skip: !testDatabaseUrl },
  async () => {
    const rootPool = new Pool({
      connectionString: testDatabaseUrl,
      max: 1
    });
    const schemaName = `lot1_test_${randomUUID().replace(/-/g, "")}`;
    let schemaCreated = false;
    let schemaPool;

    try {
      await rootPool.query(`CREATE SCHEMA "${schemaName}"`);
      schemaCreated = true;
      schemaPool = new Pool({
        connectionString: testDatabaseUrl,
        max: 2,
        options: `-c search_path=${schemaName}`
      });

      const firstRun = await runMigrations(schemaPool);
      const secondRun = await runMigrations(schemaPool);
      const tables = await schemaPool.query(`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = current_schema()
      `);
      const migrationRows = await schemaPool.query(
        "SELECT name FROM schema_migrations"
      );
      const tableNames = new Set(
        tables.rows.map((row) => row.table_name)
      );

      assert.deepEqual(firstRun, ["001_initial_schema.sql"]);
      assert.deepEqual(secondRun, []);
      assert.ok(tableNames.has("photos"));
      assert.ok(tableNames.has("gallery_settings"));
      assert.ok(tableNames.has("admin_sessions"));
      assert.equal(migrationRows.rows.length, 1);

      const idempotencyKey = randomUUID();
      const requestFingerprint = "b".repeat(64);
      const inserted = await schemaPool.query(
        `
          INSERT INTO photos (
            idempotency_key,
            request_fingerprint_sha256,
            guest_first_name,
            guest_last_name,
            guest_search_key
          )
          VALUES ($1, $2, 'Ada', 'Lovelace', 'ada lovelace')
          RETURNING id
        `,
        [idempotencyKey, requestFingerprint]
      );
      const photoId = inserted.rows[0].id;

      await assert.rejects(
        schemaPool.query(
          `
            INSERT INTO photos (
              idempotency_key,
              request_fingerprint_sha256,
              guest_first_name,
              guest_last_name,
              guest_search_key
            )
            VALUES ($1, $2, 'Ada', 'Lovelace', 'ada lovelace')
          `,
          [idempotencyKey, requestFingerprint]
        ),
        (error) => error.code === "23505"
      );

      await assert.rejects(
        schemaPool.query(
          "UPDATE photos SET status = 'stored' WHERE id = $1",
          [photoId]
        ),
        (error) => error.code === "23514"
      );

      await schemaPool.query(
        `
          UPDATE photos
          SET status = 'stored',
              original_object_key = 'private/original-1',
              original_sha256 = $2,
              original_size_bytes = 1024,
              original_mime_type = 'image/jpeg',
              original_stored_at = now()
          WHERE id = $1
        `,
        [photoId, "a".repeat(64)]
      );

      await assert.rejects(
        schemaPool.query(
          "UPDATE photos SET original_sha256 = $2 WHERE id = $1",
          [photoId, "c".repeat(64)]
        ),
        (error) => error.code === "23514"
      );

      await schemaPool.query(
        `
          UPDATE photos
          SET status = 'processing',
              processing_attempts = 1,
              processing_lease_expires_at = now() + interval '1 minute'
          WHERE id = $1
        `,
        [photoId]
      );
      await schemaPool.query(
        `
          UPDATE photos
          SET status = 'ready',
              processing_lease_expires_at = NULL,
              width = 1600,
              height = 1200,
              consultation_object_key = 'private/consultation-1',
              consultation_version = 1,
              thumbnail_object_key = 'private/thumbnail-1',
              thumbnail_version = 1
          WHERE id = $1
        `,
        [photoId]
      );

      await assert.rejects(
        schemaPool.query(
          "UPDATE photos SET status = 'processing' WHERE id = $1",
          [photoId]
        ),
        (error) => error.code === "23514"
      );

      await assert.rejects(
        schemaPool.query(
          "UPDATE photos SET request_fingerprint_sha256 = $2 WHERE id = $1",
          [photoId, "d".repeat(64)]
        ),
        (error) => error.code === "23514"
      );
    } finally {
      if (schemaPool) {
        await schemaPool.end();
      }

      if (schemaCreated) {
        await rootPool.query(`DROP SCHEMA "${schemaName}" CASCADE`);
      }

      await rootPool.end();
    }
  }
);
