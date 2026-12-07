"use strict";

const { parentPort, workerData } = require("node:worker_threads");
const { readFile } = require("node:fs/promises");
const decode = require("heic-decode");
const { MAX_EDGE, MAX_PIXELS } = require("./image-info");
const { renderDerivatives } = require("./render-derivatives");

async function createImages() {
  const { input, primary, orientation } = workerData;
  const bytes = typeof input === "string" ? await readFile(input) : input;
  const images = await decode.all({ buffer: bytes });
  let rgba;
  try {
    const image = images[primary];
    if (!image || Math.max(image.width, image.height) > MAX_EDGE || image.width * image.height > MAX_PIXELS) throw new Error("HEIC dimensions exceed the limit.");
    rgba = await image.decode();
  } finally {
    images.dispose();
  }
  const { width, height, data } = rgba;
  return renderDerivatives(Buffer.from(data.buffer, data.byteOffset, data.byteLength),
    { width, height, channels: 4 }, orientation);
}

createImages().then(
  (images) => parentPort.postMessage(images),
  () => parentPort.postMessage(null)
);
