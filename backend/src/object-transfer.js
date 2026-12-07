"use strict";

const { createHash } = require("node:crypto");
const { createWriteStream } = require("node:fs");
const { mkdtemp, rm } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { Transform, Writable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { ApiError } = require("./http");

function integrityError() {
  return new ApiError(409, "UPLOAD_INTEGRITY_MISMATCH", "La taille ou l’empreinte de l’objet ne correspond pas à la réservation.");
}

async function withTemporaryOriginal(operation) {
  const directory = await mkdtemp(join(tmpdir(), "photos-og-"));
  try {
    return await operation(join(directory, "original"));
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}

async function verifyObject(storage, key, size, expectedDigest, file) {
  const source = await storage.openRead(key);
  if (!source) return false;
  const { stream, size: actualSize, signal } = source;
  if (actualSize !== size) {
    stream.destroy();
    throw integrityError();
  }

  const hash = createHash("sha256");
  let length = 0;
  const verify = new Transform({
    transform(chunk, _encoding, done) {
      length += chunk.length;
      if (length > size) {
        done(integrityError());
        return;
      }
      hash.update(chunk);
      done(null, chunk);
    }
  });

  const destination = file ? createWriteStream(file, { mode: 0o600 })
    : new Writable({ write(_chunk, _encoding, done) { done(); } });
  try {
    await pipeline(stream, verify, destination, { signal });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.code === "ENOSPC") {
      throw new ApiError(503, "TEMPORARY_STORAGE_FULL", "L’espace temporaire est indisponible.");
    }
    throw new ApiError(503, "STORAGE_READ_INTERRUPTED", "La lecture de l’objet a été interrompue.");
  }
  if (length !== size || hash.digest("hex") !== expectedDigest) throw integrityError();
  return true;
}

module.exports = { integrityError, withTemporaryOriginal, verifyObject };
