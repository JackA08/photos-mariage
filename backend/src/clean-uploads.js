"use strict";

const { loadConfig } = require("./config");
const { createPool } = require("./db/pool");
const { createStorage } = require("./storage");
const { cleanExpiredGrants } = require("./uploads");

async function main() {
  const config = loadConfig();
  if (!config.storage) throw new Error("S3 configuration is required.");
  const pool = createPool(config);
  try {
    const cleaned = await cleanExpiredGrants(pool, createStorage(config.storage));
    console.log(`Expired upload grants removed: ${cleaned}`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Temporary upload cleanup failed.", { code: error.code || "UNKNOWN" });
  process.exitCode = 1;
});
