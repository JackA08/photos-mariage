"use strict";

const assert = require("node:assert/strict");
const { createCipheriv, createHash } = require("node:crypto");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const sharp = require("sharp");

const guestLevels = Object.freeze([5, 10, 25, 50, 100, 200]);
const photosPerGuest = 10;
const maxFileBytes = 10_000_000;
const profiles = [[2000, 1500, 82], [3000, 2000, 85], [4000, 3000, 86]];

async function makeFixtures() {
  const fixtures = [];
  for (const [width, height, quality] of profiles) {
    const noise = createCipheriv("aes-128-ctr", Buffer.alloc(16, 42), Buffer.alloc(16, width % 251));
    const pixels = noise.update(Buffer.alloc(width * height));
    const bytes = await sharp(pixels, { raw: { width, height, channels: 1 } })
      .toColourspace("b-w").jpeg({ quality }).toBuffer();
    fixtures.push({ width, height, bytes, extension: "jpg", contentType: "image/jpeg" });
  }
  const bytes = await readFile(join(__dirname, "fixtures", "og-load-12mp.heic"));
  const info = await sharp(bytes).metadata();
  assert.equal(info.format, "heif");
  assert.equal(info.compression, "hevc");
  fixtures.push({ width: info.width, height: info.height, bytes, extension: "heic", contentType: "image/heic" });
  assert.ok(fixtures.every((item) => item.bytes.length > 50_000 && item.bytes.length < maxFileBytes - 128));
  return fixtures;
}

function photoKey(runId, guest, index) {
  const digest = createHash("sha256").update("og-load-v2/" + runId + "/" + guest + "/" + index).digest();
  digest[6] = (digest[6] & 15) | 80;
  digest[8] = (digest[8] & 63) | 128;
  const hex = digest.subarray(0, 16).toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

function makePhotos(fixtures, guests, runId, { injectFault = false } = {}) {
  return Array.from({ length: guests }, (_, guest) => Array.from({ length: photosPerGuest }, (_, index) => {
    const fixture = fixtures[(guest + index) % fixtures.length];
    const label = Buffer.from("OGLOAD " + runId + " " + guest + "/" + index);
    let parts;
    if (fixture.extension === "jpg") {
      const comment = Buffer.from([0xff, 0xfe, 0, label.length + 2]);
      parts = [fixture.bytes.subarray(0, 2), comment, label, fixture.bytes.subarray(2)];
    } else {
      const free = Buffer.from([0, 0, 0, label.length + 8, 102, 114, 101, 101]);
      parts = [fixture.bytes, free, label];
    }
    const hash = createHash("sha256");
    for (const part of parts) hash.update(part);
    return {
      key: photoKey(runId, guest, index), parts, probe: injectFault && guest === 0 && index === 0,
      guest: { firstName: "OGLOAD", lastName: runId + "-" + guest },
      fileName: "ogload-" + runId + "-" + guest + "-" + index + "." + fixture.extension,
      contentType: fixture.contentType,
      proof: { sizeBytes: parts.reduce((sum, part) => sum + part.length, 0), sha256: hash.digest("hex") }
    };
  }));
}

module.exports = { guestLevels, photosPerGuest, maxFileBytes, makeFixtures, makePhotos };
