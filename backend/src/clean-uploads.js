"use strict";

const { loadConfig } = require("./config");
const { createPool } = require("./db/pool");
const { createStorage } = require("./storage");
const { cleanExpiredGrants, pruneUploadGrants } = require("./uploads");

async function main() {
  const config = loadConfig();
  const flag = process.argv[2];
  if (flag && flag !== "--delete-stage") throw new Error("Unknown cleanup option.");
  if (flag && !config.storage) throw new Error("S3 configuration is required for object deletion.");
  const pool = createPool(config);
  try {
    const cleaned = flag
      ? await cleanExpiredGrants(pool, createStorage(config.storage))
      : await pruneUploadGrants(pool);
    console.log(`Expired upload grants removed: ${cleaned}`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Temporary upload cleanup failed.", { code: error.code || "UNKNOWN" });
  process.exitCode = 1;
});
