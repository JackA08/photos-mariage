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
  const output = (size) => {
    const source = sharp(bytes, { ...options, raw }).timeout({ seconds: 90 });
    const upright = raw ? identifyOrientation(source, orientation) : source.autoOrient();
    return upright.resize({ width: size, height: size, fit: "inside", withoutEnlargement: true });
  };

  const consultation = await output(2000).flatten({ background: "#ffffff" })
    .jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  const thumbnail = await output(480).webp({ quality: 76 }).toBuffer();
  return { consultation, thumbnail };
}

module.exports = { renderDerivatives };
