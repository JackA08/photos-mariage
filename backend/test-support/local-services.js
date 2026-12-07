"use strict";

const { randomUUID } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { Readable } = require("node:stream");
const { once } = require("node:events");
const { Pool } = require("pg");
const { runMigrations } = require("../src/db/migrate");
const { getLocalTestDatabaseUrl } = require("./local-database");

const databaseUrl = getLocalTestDatabaseUrl(process.env.TEST_DATABASE_URL);

async function localDatabase(t) {
  const name = `og_test_${randomUUID().replaceAll("-", "")}`;
  const root = new Pool({ connectionString: databaseUrl, max: 1 });
  t.after(() => root.end());
  await root.query(`CREATE SCHEMA "${name}"`);
  const pool = new Pool({ connectionString: databaseUrl, max: 8, options: `-c search_path=${name}` });
  t.after(async () => {
    await pool.end();
    // root and pool lifetimes are independent.
    const cleanup = new Pool({ connectionString: databaseUrl, max: 1 });
    try {
      await cleanup.query(`DROP SCHEMA "${name}" CASCADE`);
    } finally {
      await cleanup.end();
    }
  });
  await runMigrations(pool);
  return pool;
}

async function serve(t, app) {
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  return `http://127.0.0.1:${server.address().port}`;
}

function memoryStorage() {
  const objects = new Map();
  return {
    objects,
    async signUpload(key) { return `https://test.invalid/${key}`; },
    async signRead(key) { return `https://test.invalid/${key}`; },
    async openRead(key) {
      const bytes = objects.get(key);
      return bytes ? { stream: Readable.from([bytes]), size: bytes.length } : null;
    },
    async writeOriginal(key, file) {
      const bytes = await readFile(file);
      if (!objects.has(key)) objects.set(key, bytes);
    },
    async write(key, bytes) { objects.set(key, Buffer.from(bytes)); },
    async deleteStage(id) { objects.delete(`stage/${id}`); }
  };
}

module.exports = { databaseUrl, localDatabase, memoryStorage, serve };
