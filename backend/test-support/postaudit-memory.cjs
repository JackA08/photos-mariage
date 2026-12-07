"use strict";

const assert = require("node:assert/strict");
const { mkdir } = require("node:fs/promises");
const { basename, join } = require("node:path");
const { spawnSync } = require("node:child_process");
const { performance } = require("node:perf_hooks");
const sharp = require("sharp");
const { makeDerivatives } = require("../src/processing");

async function generate(directory) {
  await mkdir(directory, { recursive: true });
  for (const [width, height] of [[4000, 3000], [6000, 4000], [8000, 6000]]) {
    const source = Buffer.from(`<svg width="${width}" height="${height}"><defs>
      <linearGradient id="gradient"><stop stop-color="#33594b"/><stop offset="1" stop-color="#b93569"/></linearGradient>
      <pattern id="grid" width="79" height="61" patternUnits="userSpaceOnUse"><circle cx="23" cy="29" r="20" fill="#eee" fill-opacity="0.5"/></pattern>
      </defs><rect width="100%" height="100%" fill="url(#gradient)"/><rect width="100%" height="100%" fill="url(#grid)"/></svg>`);
    for (const format of ["jpeg", "png", "webp"]) {
      await sharp(source)[format]().toFile(join(directory, `synthetic-${width}.${format}`));
    }
  }
}

async function measure(file, repeats = 3) {
  assert.ok(Number.isInteger(repeats) && repeats >= 1 && repeats <= 40);
  const size = await sharp(file).metadata();
  const peaks = [];
  const timings = [];
  const cpuTimes = [];
  for (let run = 0; run < repeats; run++) {
    let peak = process.memoryUsage.rss();
    const timer = setInterval(() => { peak = Math.max(peak, process.memoryUsage.rss()); }, 5);
    const start = performance.now();
    const cpu = process.cpuUsage();
    let result;
    try {
      result = await makeDerivatives(file);
      peak = Math.max(peak, process.memoryUsage.rss());
      timings.push(Math.round(performance.now() - start));
      const spent = process.cpuUsage(cpu);
      cpuTimes.push(Math.round((spent.user + spent.system) / 1000));
    } finally {
      clearInterval(timer);
    }
    const preview = await sharp(result.consultation).metadata();
    const thumb = await sharp(result.thumbnail).metadata();
    assert.equal(Math.max(preview.width, preview.height), 2000);
    assert.equal(Math.max(thumb.width, thumb.height), 480);
    assert.equal(preview.exif ?? thumb.exif, undefined);
    peaks.push(Math.round(peak / 2 ** 20));
  }
  console.log(JSON.stringify({ file: basename(file), width: size.width, height: size.height, peaksMiB: peaks,
    wallMs: timings, cpuMs: cpuTimes, errorCount: 0 }));
}

async function main([mode, ...files]) {
  if (mode === "generate") return generate(files[0]);
  if (mode === "measure") return measure(files[0], Number(process.env.POSTAUDIT_REPEATS ?? "3"));
  for (const file of files) {
    // Separate fixture generation from measurement and each format from the others.
    const child = spawnSync(process.execPath, [__filename, "measure", file], { stdio: "inherit" });
    if (child.status !== 0) process.exitCode = 1;
  }
}

main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });
