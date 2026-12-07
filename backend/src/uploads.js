"use strict";

const { ApiError, invalid, normalizeGuest, photoId, sha256, shaPattern, textField, uuidPattern } = require("./http");
const { IMAGE_TYPES, inspectImage } = require("./image-info");

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const GRANT_SECONDS = 900;
const notFound = () => new ApiError(404, "PHOTO_NOT_FOUND", "Envoi introuvable.");
const mismatch = () => new ApiError(409, "UPLOAD_INTEGRITY_MISMATCH", "L’empreinte du fichier ne correspond pas à la réservation.");
const busy = () => new ApiError(429, "UPLOAD_BUSY", "Trop d’envois simultanés. Réessayez dans quelques instants.");

function readKey(request) {
  const key = request.get("Idempotency-Key");
  if (typeof key !== "string" || !uuidPattern.test(key)) throw invalid("Clé d’envoi invalide.");
  return key.toLowerCase();
}

function reservationInput(request, maxBytes) {
  const key = readKey(request);
  const { guest, original, idempotencyKey, legacyCompressed = false } = request.body ?? {};
  if (typeof idempotencyKey !== "string" || idempotencyKey.toLowerCase() !== key ||
      typeof legacyCompressed !== "boolean") throw invalid();

  const first = textField(guest?.firstName, 100);
  const last = textField(guest?.lastName, 100);
  const name = textField(original?.fileName, 255);
  const { contentType: type, sizeBytes: size, sha256: digest } = original ?? {};
  if (!Number.isSafeInteger(size) || size < 1 || typeof digest !== "string" ||
      !shaPattern.test(digest) || /[/\\]/.test(name)) throw invalid();
  if (size > maxBytes) throw new ApiError(413, "UPLOAD_TOO_LARGE", "Cette photo dépasse la taille maximale.");
  if (!IMAGE_TYPES.has(type)) throw new ApiError(415, "UNSUPPORTED_FORMAT", "Format de photo non pris en charge.");

  const fingerprint = sha256(JSON.stringify([first, last, name, type, size, digest, legacyCompressed]));
  return { key, first, last, name, type, size, digest, fingerprint, legacyCompressed };
}

function durableResponse(row) {
  return {
    photoId: row.id,
    status: row.status,
    durable: true,
    sha256: row.original_sha256,
    sizeBytes: Number(row.original_size_bytes)
  };
}

async function transaction(pool, operation) {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      releaseError = rollbackError;
    }
    throw error;
  } finally {
    client.release(releaseError);
  }
}

async function reserve(pool, input) {
  return transaction(pool, async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(80321742)");
    const previous = await db.query("SELECT * FROM photos WHERE idempotency_key = $1", [input.key]);
    let row = previous.rows[0];
    const created = !row;

    if (!row) {
      const guestKey = normalizeGuest(`${input.first} ${input.last}`);
      const rate = await db.query(`
        SELECT count(*)::int AS global, count(*) FILTER (WHERE guest_search_key = $1)::int AS guest
        FROM photos WHERE created_at > now() - interval '1 minute'
      `, [guestKey]);
      if (rate.rows[0].global >= 1500 || rate.rows[0].guest >= 60) throw busy();
      const inserted = await db.query(`
        INSERT INTO photos (idempotency_key, request_fingerprint_sha256, guest_first_name,
          guest_last_name, guest_search_key, original_file_name, expected_sha256,
          expected_size_bytes, expected_mime_type, legacy_compressed)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *
      `, [input.key, input.fingerprint, input.first, input.last, guestKey,
        input.name, input.digest, input.size, input.type, input.legacyCompressed]);
      row = inserted.rows[0];
    }
    if (row.request_fingerprint_sha256 !== input.fingerprint) {
      throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "Cette clé est déjà associée à un autre fichier.");
    }
    if (row.original_object_key) return { durable: durableResponse(row) };

    const existing = await db.query(`
      SELECT * FROM upload_grants WHERE photo_id = $1 AND expires_at > clock_timestamp() + interval '10 seconds'
      ORDER BY expires_at DESC LIMIT 1
    `, [row.id]);
    let grant = existing.rows[0];
    if (!grant) {
      // The advisory lock also serializes grant renewal for the same reservation.
      const inserted = await db.query(`
        INSERT INTO upload_grants (photo_id, expires_at)
        VALUES ($1, date_trunc('second', clock_timestamp()) + $2 * interval '1 second')
        RETURNING *
      `, [row.id, GRANT_SECONDS]);
      grant = inserted.rows[0];
    }
    return { row, grant, created };
  });
}

async function ownedPhoto(pool, request) {
  const { rows } = await pool.query("SELECT * FROM photos WHERE id = $1 AND idempotency_key = $2",
    [photoId(request), readKey(request)]);
  const row = rows[0];
  if (!row) throw notFound();
  return row;
}

function installUploads(app, { pool, storage, maxUploadBytes = MAX_UPLOAD_BYTES, finalizeConcurrency = 2 }) {
  let finalizing = 0;

  app.post("/v1/photos/uploads", async (request, response) => {
    const input = reservationInput(request, maxUploadBytes);
    const result = await reserve(pool, input);
    if (result.durable) return response.json(result.durable);
    const { row, grant, created } = result;
    const seconds = Math.floor((grant.expires_at.getTime() - Date.now()) / 1000);
    if (seconds < 1) throw busy();
    const url = await storage.signUpload(`stage/${grant.id}`, { size: input.size, type: input.type, seconds });
    response.status(created ? 201 : 200).json({
      photoId: row.id, uploadUrl: url, uploadHeaders: { "Content-Type": input.type },
      expiresAt: grant.expires_at, durable: false
    });
  });

  app.post("/v1/photos/:photoId/confirm", async (request, response) => {
    const row = await ownedPhoto(pool, request);
    const { sha256: digest, sizeBytes: size } = request.body ?? {};
    if (digest !== row.expected_sha256 || size !== Number(row.expected_size_bytes)) throw mismatch();
    if (row.original_object_key) return response.json(durableResponse(row));
    if (finalizing >= finalizeConcurrency) throw busy();

    finalizing++;
    try {
      const finalKey = `originals/${row.id}/${digest}`;
      let bytes = await storage.read(finalKey, size);
      const previouslyWritten = bytes !== null;
      if (!bytes) {
        const { rows } = await pool.query(`
          SELECT id FROM upload_grants WHERE photo_id = $1 ORDER BY expires_at DESC LIMIT 1
        `, [row.id]);
        if (rows[0]) bytes = await storage.read(`stage/${rows[0].id}`, size);
      }
      if (!bytes) throw new ApiError(409, "UPLOAD_NOT_FOUND", "L’envoi est absent ou incomplet.");
      if (sha256(bytes) !== digest) throw mismatch();

      let dimensions;
      try {
        dimensions = await inspectImage(bytes, row.expected_mime_type);
      } catch {
        throw new ApiError(415, "INVALID_IMAGE", "Le contenu de la photo est illisible ou ses dimensions dépassent la limite.");
      }

      if (!previouslyWritten) {
        // Every writer verifies the same SHA-256 before using this server-only key.
        await storage.write(finalKey, bytes, row.expected_mime_type);
        bytes = null;
        const persisted = await storage.read(finalKey, size);
        if (!persisted || sha256(persisted) !== digest) throw mismatch();
      }

      const stored = await pool.query(`
        UPDATE photos SET status = 'stored', original_object_key = $2, original_sha256 = $3,
          original_size_bytes = $4, original_mime_type = expected_mime_type,
          original_stored_at = clock_timestamp(), width = $5, height = $6
        WHERE id = $1 AND status = 'reserved' AND original_object_key IS NULL RETURNING *
      `, [row.id, finalKey, digest, size, dimensions.width, dimensions.height]);
      response.json(durableResponse(stored.rows[0] ?? await ownedPhoto(pool, request)));
    } finally {
      finalizing--;
    }
  });

  app.get("/v1/photos/:photoId/processing", async (request, response) => {
    const row = await ownedPhoto(pool, request);
    response.json({
      photoId: row.id, status: row.status, attempts: row.processing_attempts,
      durable: Boolean(row.original_object_key), errorCode: row.processing_error ?? null
    });
  });
}

async function cleanExpiredGrants(pool, storage) {
  // A grant is never renewed in place. The grace period also protects ongoing confirmations.
  const { rows } = await pool.query(`
    SELECT id FROM upload_grants WHERE expires_at < now() - interval '1 day'
    ORDER BY expires_at LIMIT 100
  `);
  for (const { id } of rows) {
    await storage.deleteStage(id);
    await pool.query("DELETE FROM upload_grants WHERE id = $1", [id]);
  }
  return rows.length;
}

module.exports = { installUploads, cleanExpiredGrants, MAX_UPLOAD_BYTES, transaction };
