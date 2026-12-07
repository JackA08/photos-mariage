"use strict";

const sharp = require("sharp");

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const MAX_PIXELS = 48_100_000;
const options = Object.freeze({ limitInputPixels: MAX_PIXELS, failOn: "warning", sequentialRead: true });

sharp.concurrency(1);
sharp.cache(false);

async function inspectImage(bytes, type) {
  const info = await sharp(bytes, options).metadata();
  const detected = info.format === "heif" && info.compression === "hevc"
    ? ["image/heic", "image/heif"]
    : [`image/${info.format}`];
  if (!detected.includes(type) || (info.format === "heif" && info.compression !== "hevc") ||
      !info.width || !info.height || info.width * info.height > MAX_PIXELS ||
      (info.format !== "heif" && info.pages > 1)) {
    throw new Error("Unsupported format or dimensions.");
  }
  return { width: info.width, height: info.height };
}

module.exports = { IMAGE_TYPES, inspectImage, options, MAX_PIXELS };
