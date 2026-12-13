"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { sha256 } = require("./http");
const { transaction } = require("./uploads");
const { createStorage } = require("./storage");
const { createPool } = require("./db/pool");
const { loadConfig } = require("./config");

async function verify(file, entry) {
  if (!(await fs.lstat(file)).isFile()) throw new Error("Regular archive file required");
  const hash = createHash("sha256");
  let size = 0;
  for await (const chunk of (await fs.open(file)).createReadStream()) {
    hash.update(chunk);
    size += chunk.length;
  }
  if (size !== entry.bytes || hash.digest("hex") !== entry.sha256) throw new Error("Integrity failure");
}

// Publish without replacing a previous copy, even on overlapping runs.
async function publish(file, source, entry) {
  const temporary = file + "." + randomUUID() + ".part";
  const handle = await fs.open(temporary, "wx", 0o600);
  try {
    try {
      await handle.writeFile(source);
      await handle.chmod(0o400);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await verify(temporary, entry);
    try {
      await fs.link(temporary, file);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    await verify(file, entry);
  } finally {
    await fs.unlink(temporary);
  }
}

async function archive(pool, storage, root) {
  try {
    return await copyAndVerify(pool, storage, root);
  } catch (error) {
    await pool.query("UPDATE archive_health SET healthy = false");
    throw error;
  }
}

async function copyAndVerify(pool, storage, root) {
  if (!path.isAbsolute(root)) throw new Error("Absolute archive path required");
  if (!(await fs.lstat(path.join(root, ".archive-22"))).isFile()) throw new Error("Archive marker missing");
  const { rows } = await pool.query(`
    SELECT id, original_object_key, original_size_bytes, original_sha256
    FROM photos WHERE original_object_key IS NOT NULL ORDER BY id
  `);
  const id = randomUUID();
  const entries = [];
  let bytes = 0;
  for (const row of rows) {
    const entry = { id: row.id, bytes: Number(row.original_size_bytes), sha256: row.original_sha256 };
    const file = path.join(root, row.id);
    try {
      await verify(file, entry);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      const original = await storage.openRead(row.original_object_key);
      if (!original) throw new Error("Missing original");
      await publish(file, original.stream, entry);
    }
    bytes += entry.bytes;
    entries.push(entry);
  }
  const manifest = Buffer.from(JSON.stringify({ id, count: entries.length, bytes, entries }));
  const digest = sha256(manifest);
  await publish(path.join(root, id + ".json"), manifest, { bytes: manifest.length, sha256: digest });
  const dir = await fs.open(root);
  try { await dir.sync(); } finally { await dir.close(); }

  await transaction(pool, async (db) => {
    await db.query("UPDATE archive_health SET healthy = true");
    await db.query("INSERT INTO archive_runs(id,manifest_sha256,photo_count,total_bytes) VALUES ($1,$2,$3,$4)",
      [id, digest, entries.length, bytes]);
    await db.query(`INSERT INTO archived_photos(photo_id,run_id)
      SELECT unnest($1::uuid[]), $2 ON CONFLICT DO NOTHING`, [entries.map(e => e.id), id]);
  });
  return { id, count: entries.length, bytes, digest };
}

async function main() {
  const config = loadConfig();
  const pool = createPool(config);
  try {
    console.log(await archive(pool, createStorage(config.storage), process.env.ARCHIVE_DIR));
  } finally {
    await pool.end();
  }
}

if (require.main === module) main().catch(() => {
  console.error("Échec de la sauvegarde. Contrôler le volume, les accès et les empreintes.");
  process.exitCode = 1;
});
module.exports = { archive };
