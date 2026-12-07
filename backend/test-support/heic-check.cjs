"use strict";

const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { performance } = require("node:perf_hooks");
const sharp = require("sharp");
const { makeDerivatives } = require("../src/processing");
const { inspectImage } = require("../src/image-info");

(async () => {
  for (const file of process.argv.slice(2)) {
    const bytes = await readFile(file);
    const dimensions = await inspectImage(bytes, "image/heic");
    assert.deepEqual(await inspectImage(bytes, "image/heif"), dimensions);
    let rss = process.memoryUsage().rss;
    const began = performance.now();
    const timer = setInterval(() => { rss = Math.max(rss, process.memoryUsage().rss); }, 10);
    try {
      const results = await makeDerivatives(bytes);
      const full = await sharp(results.consultation).metadata();
      const thumb = await sharp(results.thumbnail).metadata();
      assert.equal(full.format, "jpeg");
      assert.equal(thumb.format, "webp");
      assert.equal(Math.max(thumb.width, thumb.height), Math.min(480, Math.max(dimensions.width, dimensions.height)));
      assert.equal(full.exif, undefined);
      console.log(JSON.stringify({ dimensions, elapsedMs: Math.round(performance.now() - began),
        peakMiB: Math.round(rss / 2 ** 20), inputBytes: bytes.length }));
    } finally {
      clearInterval(timer);
    }
  }
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
