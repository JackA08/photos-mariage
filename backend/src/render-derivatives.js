"use strict";

const sharp = require("sharp");
const { options } = require("./image-info");

function identifyOrientation(image, orientation) {
  switch (orientation) {
    case 2: return image.flop();
    case 3: return image.rotate(180);
    case 4: return image.flip();
    case 5: return image.flip().rotate(90);
    case 6: return image.rotate(90);
    case 7: return image.flop().rotate(90);
    case 8: return image.rotate(270);
    default: return image;
  }
}

async function renderDerivatives(bytes, raw, orientation) {
  const source = sharp(bytes, { ...options, raw }).timeout({ seconds: 90 });
  const upright = raw ? identifyOrientation(source, orientation) : source.autoOrient();
  const { data, info } = await upright.resize({
    width: 2000, height: 2000, fit: "inside", withoutEnlargement: true
  }).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const reduced = () => sharp(data, { ...options, raw: {
    width: info.width, height: info.height, channels: info.channels
  } }).timeout({ seconds: 90 });

  const consultation = await reduced().flatten({ background: "#ffffff" })
    .jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  const thumbnail = await reduced().resize({
    width: 480, height: 480, fit: "inside", withoutEnlargement: true
  }).webp({ quality: 76 }).toBuffer();
  return { consultation, thumbnail };
}

module.exports = { renderDerivatives };
