"use strict";

const sharp = require("sharp");
const { ApiError, sha256 } = require("./http");
const { options } = require("./image-info");
const { transaction } = require("./uploads");

const ATTEMPTS = 3;

async function claimPhoto(pool, concurrency) {
  return transaction(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(80321743)");
    await db.query(`
      UPDATE photos SET status = CASE WHEN processing_attempts >= $1 THEN 'rejected' ELSE 'stored' END,
        processing_lease_expires_at = NULL, processing_error = 'PROCESSING_INTERRUPTED'
      WHERE status = 'processing' AND processing_lease_expires_at < clock_timestamp()
    `, [ATTEMPTS]);

    const { rows } = await db.query(`
      WITH candidate AS (
        SELECT id FROM photos WHERE status = 'stored' AND processing_retry_at <= now()
          AND (SELECT count(*) FROM photos WHERE status = 'processing') < $1
        ORDER BY processing_retry_at, created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE photos AS p SET status = 'processing', processing_attempts = processing_attempts + 1,
        processing_lease_expires_at = clock_timestamp() + interval '10 minutes', processing_error = NULL
      FROM candidate WHERE p.id = candidate.id RETURNING p.*
    `, [concurrency]);
    return rows[0] ?? null;
  });
}

async function makeDerivatives(bytes) {
  const output = (size) => sharp(bytes, options).timeout({ seconds: 90 }).autoOrient()
    .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true });

  const consultation = await output(2000).flatten({ background: "#ffffff" })
    .jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  const thumbnail = await output(480).webp({ quality: 76 }).toBuffer();
  return { consultation, thumbnail };
}

async function processNext({ pool, storage, concurrency = 1, render = makeDerivatives }) {
  const photo = await claimPhoto(pool, concurrency);
  if (!photo) return { status: "idle" };

  let code;
  let permanent = false;
  const attempt = photo.processing_attempts;
  const prefix = `derivatives/${photo.id}/${attempt}`;
  try {
    const bytes = await storage.read(photo.original_object_key, Number(photo.original_size_bytes));
    if (!bytes || sha256(bytes) !== photo.original_sha256) {
      code = "ORIGINAL_INTEGRITY";
      throw new Error("Original unavailable or invalid.");
    }

    let rendered;
    try {
      rendered = await render(bytes);
    } catch (error) {
      permanent = !/timeout/i.test(error.message);
      code = permanent ? "IMAGE_DECODE_FAILED" : "IMAGE_TIMEOUT";
      throw error;
    }
    await storage.write(`${prefix}/consultation.jpg`, rendered.consultation, "image/jpeg");
    await storage.write(`${prefix}/thumbnail.webp`, rendered.thumbnail, "image/webp");
  } catch {
    const status = permanent || attempt >= ATTEMPTS ? "rejected" : "stored";
    const updated = await pool.query(`
      UPDATE photos SET status = $3, processing_error = $4, processing_lease_expires_at = NULL,
        processing_retry_at = now() + ($2 * interval '30 seconds')
      WHERE id = $1 AND status = 'processing' AND processing_attempts = $2
        AND processing_lease_expires_at > clock_timestamp()
    `, [photo.id, attempt, status, code ?? "DERIVATIVE_STORAGE_FAILED"]);
    return { status: updated.rowCount ? status : "lease_expired", photoId: photo.id };
  }

  const updated = await pool.query(`
    UPDATE photos SET status = 'ready', consultation_object_key = $3, thumbnail_object_key = $4,
      consultation_version = 1, thumbnail_version = 1, processing_lease_expires_at = NULL
    WHERE id = $1 AND status = 'processing' AND processing_attempts = $2
      AND processing_lease_expires_at > clock_timestamp()
  `, [photo.id, attempt, `${prefix}/consultation.jpg`, `${prefix}/thumbnail.webp`]);
  return { status: updated.rowCount ? "ready" : "lease_expired", photoId: photo.id };
}

function installProcessing(app, config) {
  if (!config.workerTokenHash) return;
  const { timingSafeEqual } = require("node:crypto");
  const expected = Buffer.from(config.workerTokenHash, "hex");
  app.post("/v1/internal/jobs/process", async (request, response) => {
    const authorization = request.get("Authorization");
    if (!authorization?.startsWith("Bearer ") ||
        !timingSafeEqual(expected, Buffer.from(sha256(authorization.slice(7)), "hex"))) {
      throw new ApiError(401, "WORKER_UNAUTHORIZED", "Authentification de traitement requise.");
    }
    response.json(await processNext(config));
  });
}

module.exports = { installProcessing, makeDerivatives, processNext };
