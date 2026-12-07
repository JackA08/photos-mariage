"use strict";

const { loadConfig } = require("./config");
const { createPool } = require("./db/pool");
const { createStorage } = require("./storage");
const { pruneUploadGrants } = require("./uploads");
const { runProcessing } = require("./processing");

async function main() {
  const config = loadConfig();
  const argument = process.argv[2] ?? "--job";
  const watch = argument === "--watch";
  const limit = watch || argument === "--job" ? config.processingJobLimit : Number(argument);
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error("Specify --job, --watch or a batch size between 1 and 1000.");
  if (!config.storage) throw new Error("S3 configuration is required.");
  const pool = createPool(config);
  const storage = createStorage(config.storage);
  const abort = new AbortController();
  const stop = () => abort.abort();
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  try {
    const counts = await runProcessing({ pool, storage, concurrency: config.processingConcurrency }, {
      watch, limit, startWindowMs: config.processingJobWindowMs, idleDelayMs: config.processingPollMs,
      signal: abort.signal,
      maintenance: () => pruneUploadGrants(pool),
      onError: (error) => console.error("Worker retry.", { code: error.code || "UNKNOWN" })
    });
    console.log("Processing outcomes.", counts);
  } finally {
    process.removeListener("SIGTERM", stop);
    process.removeListener("SIGINT", stop);
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Photo processing failed.", { code: error.code || "UNKNOWN" });
  process.exitCode = 1;
});
