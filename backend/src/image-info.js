"use strict";

const { open } = require("node:fs/promises");
const sharp = require("sharp");

const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
const MAX_PIXELS = 48_100_000;
const MAX_EDGE = 16_384;
const options = Object.freeze({ limitInputPixels: MAX_PIXELS, failOn: "warning", sequentialRead: true });

sharp.concurrency(1);
sharp.cache(false);

async function inspectImage(bytes, type) {
  const info = await sharp(bytes, options).metadata();
  const detected = info.format === "heif" && info.compression === "hevc"
    ? ["image/heic", "image/heif"]
    : [`image/${info.format}`];
  if (!detected.includes(type) || (info.format === "heif" && info.compression !== "hevc") ||
      !info.width || !info.height || Math.max(info.width, info.height) > MAX_EDGE || info.width * info.height > MAX_PIXELS ||
      (info.format !== "heif" && info.pages > 1)) {
    throw new Error("Unsupported format or dimensions.");
  }
  return { width: info.width, height: info.height };
}

async function inspectUpload(file, type, size) {
  const descriptor = await open(file, "r");
  try {
    if (size < 16) throw new Error("Missing image header.");
    const header = Buffer.alloc(16);
    await descriptor.read(header, 0, header.length, 0);

    if (type === "image/jpeg") {
      const tail = Buffer.alloc(Math.min(size, 65_536));
      await descriptor.read(tail, 0, tail.length, size - tail.length);
      if (header.subarray(0, 3).toString("hex") !== "ffd8ff" || !tail.includes(Buffer.from([0xff, 0xd9]))) {
        throw new Error("Invalid JPEG markers.");
      }
    } else if (type === "image/png") {
      const tail = Buffer.alloc(12);
      await descriptor.read(tail, 0, tail.length, size - tail.length);
      if (header.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
          tail.toString("hex") !== "0000000049454e44ae426082") throw new Error("Invalid PNG framing.");
    } else if (type === "image/webp") {
      if (header.toString("ascii", 0, 4) !== "RIFF" || header.toString("ascii", 8, 12) !== "WEBP" ||
          header.readUInt32LE(4) + 8 !== size) throw new Error("Invalid WebP framing.");
    } else {
      if (header.toString("ascii", 4, 8) !== "ftyp") throw new Error("Invalid HEIF header.");
      await checkHeifBoxes(descriptor, size);
    }
  } finally {
    await descriptor.close();
  }
  return inspectImage(file, type);
}

async function checkHeifBoxes(descriptor, size) {
  const box = Buffer.alloc(16);
  let offset = 0;
  let count = 0;
  let hasImageData = false;
  while (offset < size) {
    if (++count > 512 || size - offset < 8) throw new Error("Invalid HEIF box.");
    const { bytesRead } = await descriptor.read(box, 0, Math.min(16, size - offset), offset);
    let boxSize = box.readUInt32BE(0);
    if (boxSize === 1) {
      if (bytesRead < 16) throw new Error("Truncated HEIF box.");
      boxSize = Number(box.readBigUInt64BE(8));
      if (boxSize < 16) throw new Error("Invalid HEIF extended box.");
    } else if (boxSize === 0) {
      boxSize = size - offset;
    }
    if (!Number.isSafeInteger(boxSize) || boxSize < 8 || boxSize > size - offset) {
      throw new Error("Truncated HEIF payload.");
    }
    hasImageData ||= box.toString("ascii", 4, 8) === "mdat";
    offset += boxSize;
  }
  // Some HEIF files embed pixels in the meta box, whose structure sharp validates.
  if (!hasImageData && count === 1) throw new Error("Missing HEIF image data.");
}

module.exports = { IMAGE_TYPES, inspectImage, inspectUpload, options, MAX_PIXELS, MAX_EDGE };
