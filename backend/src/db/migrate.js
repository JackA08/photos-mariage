"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { loadConfig } = require("../config");
const { createPool } = require("./pool");

const MIGRATION_LOCK_ID = 80321741;
const DEFAULT_MIGRATIONS_DIR = path.join(__dirname, "..", "..", "migrations");

async function runMigrations(pool, migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  const client = await pool.connect();
  let lockAcquired = false;
  let transactionOpen = false;

  try {
    await client.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
    lockAcquired = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const entries = await fs.readdir(migrationsDir);
    const migrationNames = entries
      .filter((name) => /^\d{3}_[a-z0-9_-]+\.sql$/.test(name))
      .sort();
    const appliedResult = await client.query(
      "SELECT name FROM schema_migrations"
    );
    const applied = new Set(
      appliedResult.rows.map((row) => row.name)
    );
    const newlyApplied = [];

    for (const name of migrationNames) {
      if (applied.has(name)) {
        continue;
      }

      const sql = await fs.readFile(
        path.join(migrationsDir, name),
        "utf8"
      );

      await client.query("BEGIN");
      transactionOpen = true;
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations (name) VALUES ($1)",
        [name]
      );
      await client.query("COMMIT");
      transactionOpen = false;
      newlyApplied.push(name);
    }

    return newlyApplied;
  } catch (error) {
    if (transactionOpen) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Migration rollback failed.", { code: rollbackError.code || "UNKNOWN" });
      }
    }

    throw error;
  } finally {
    if (lockAcquired) {
      try {
        await client.query("SELECT pg_advisory_unlock($1)", [
          MIGRATION_LOCK_ID
        ]);
      } catch (unlockError) {
        console.error("Migration lock release failed.", { code: unlockError.code || "UNKNOWN" });
      }
    }

    client.release();
  }
}

async function main() {
  const config = loadConfig();
  const pool = createPool(config);

  try {
    const applied = await runMigrations(pool);

    if (applied.length === 0) {
      console.log("Database schema is already up to date.");
    } else {
      console.log(`Applied migrations: ${applied.join(", ")}`);
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error("Database migration failed.", { code: error.code || "UNKNOWN" });
    process.exitCode = 1;
  });
}

module.exports = {
  runMigrations
};
