"use strict";

const { loadConfig } = require("./config");
const { createPool } = require("./db/pool");
const { createStorage } = require("./storage");
const { processNext } = require("./processing");

async function main() {
  const config = loadConfig();
  const limit = Number(process.argv[2] ?? "10");
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("Specify a batch size between 1 and 1000.");
  if (!config.storage) throw new Error("S3 configuration is required.");
  const pool = createPool(config);
  const storage = createStorage(config.storage);
  try {
    const counts = {};
    for (let index = 0; index < limit; index++) {
      const { status } = await processNext({ pool, storage, concurrency: config.processingConcurrency });
      if (status === "idle") break;
      counts[status] = (counts[status] ?? 0) + 1;
    }
    console.log("Processing outcomes.", counts);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Photo processing failed.", { code: error.code || "UNKNOWN" });
  process.exitCode = 1;
});
