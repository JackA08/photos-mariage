"use strict";

const { ApiError, invalid, normalizeGuest, photoId, sha256, shaPattern, textField, uuidPattern } = require("./http");
const { IMAGE_TYPES, inspectUpload } = require("./image-info");
const { integrityError, withTemporaryOriginal, verifyObject } = require("./object-transfer");

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const GRANT_SECONDS = 900;
const STAGE_RECOVERY_HOURS = 48;
const notFound = () => new ApiError(404, "PHOTO_NOT_FOUND", "Envoi introuvable.");
const missing = () => new ApiError(409, "UPLOAD_NOT_FOUND", "L’envoi est absent ou incomplet.");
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

async function reserve(pool, input, grantBytesPerMinute) {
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
      SELECT * FROM upload_grants WHERE photo_id = $1 AND invalidated_at IS NULL AND expires_at > clock_timestamp() + interval '10 seconds'
      ORDER BY expires_at DESC LIMIT 1
    `, [row.id]);
    let grant = existing.rows[0];
    if (!grant) {
      const { rows: [recent] } = await db.query(`
        SELECT coalesce(sum(p.expected_size_bytes), 0)::text AS bytes,
          count(*)::int AS issued, count(*) FILTER (WHERE p.id = $1)::int AS same_photo
        FROM upload_grants g JOIN photos p ON g.photo_id = p.id
        WHERE g.created_at > now() - interval '1 minute'
      `, [row.id]);
      if (Number(recent.bytes) + input.size > grantBytesPerMinute || recent.issued >= 1500 || recent.same_photo >= 6) {
        throw busy();
      }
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

async function findStagedOriginal(pool, storage, row, file, size, digest) {
  const { rows } = await pool.query(`
    SELECT id FROM upload_grants WHERE photo_id = $1 AND invalidated_at IS NULL
      AND expires_at > now() - $2 * interval '1 hour'
    ORDER BY expires_at DESC, created_at DESC LIMIT 3
  `, [row.id, STAGE_RECOVERY_HOURS]);
  let failed;
  for (const grant of rows) {
    try {
      if (await verifyObject(storage, `stage/${grant.id}`, size, digest, file)) return { found: true };
    } catch (error) {
      if (error.code !== "UPLOAD_INTEGRITY_MISMATCH" && error.code !== "STORAGE_READ_DENIED") throw error;
      failed ??= error;
      if (error.code === "UPLOAD_INTEGRITY_MISMATCH") {
        await pool.query("UPDATE upload_grants SET invalidated_at = now() WHERE id = $1 AND invalidated_at IS NULL", [grant.id]);
      }
    }
  }
  return { found: false, failed };
}

function installUploads(app, { pool, storage, maxUploadBytes = MAX_UPLOAD_BYTES, finalizeConcurrency = 1, grantBytesPerMinute = 4 * 1024 ** 3 }) {
  let finalizing = 0;

  app.post("/v1/photos/uploads", async (request, response) => {
    const input = reservationInput(request, maxUploadBytes);
    const result = await reserve(pool, input, grantBytesPerMinute);
    if (result.durable) return response.json(result.durable);
    const { row, grant, created } = result;
    const seconds = Math.floor((grant.expires_at.getTime() - Date.now()) / 1000);
    if (seconds < 1) throw busy();
    const url = await storage.signUpload(`stage/${grant.id}`, { size: input.size, type: input.type, seconds });
    response.status(created ? 201 : 200).json({
      photoId: row.id, uploadGrantId: grant.id, uploadUrl: url,
      uploadHeaders: { "Content-Type": input.type, "If-None-Match": "*" },
      expiresAt: grant.expires_at, durable: false
    });
  });

  app.post("/v1/photos/:photoId/confirm", async (request, response) => {
    const row = await ownedPhoto(pool, request);
    const { sha256: digest, sizeBytes: size } = request.body ?? {};
    if (digest !== row.expected_sha256 || size !== Number(row.expected_size_bytes)) throw integrityError();
    if (row.original_object_key) return response.json(durableResponse(row));
    if (finalizing >= finalizeConcurrency) throw busy();

    finalizing++;
    try {
      const finalKey = `originals/${row.id}/${digest}`;
      const dimensions = await withTemporaryOriginal(async (file) => {
        const staged = await findStagedOriginal(pool, storage, row, file, size, digest);
        if (!staged.found) {
          let persisted;
          try {
            persisted = await verifyObject(storage, finalKey, size, digest, file);
          } catch (error) {
            if (error.code !== "STORAGE_READ_DENIED") throw error;
            if (staged.failed) throw staged.failed;
            throw error;
          }
          if (!persisted) throw staged.failed ?? missing();
        }
        let dimensions;
        try {
          dimensions = await inspectUpload(file, row.expected_mime_type, size);
        } catch {
          throw new ApiError(415, "INVALID_IMAGE", "Le format, l’intégrité structurelle ou les dimensions de la photo sont invalides.");
        }
        if (staged.found) {
          await storage.writeOriginal(finalKey, file, size, row.expected_mime_type);
          if (!await verifyObject(storage, finalKey, size, digest)) throw integrityError();
        }
        return dimensions;
      });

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

async function pruneUploadGrants(pool) {
  const { rowCount } = await pool.query(`
    WITH due AS (
      SELECT id FROM upload_grants WHERE expires_at <= now() - $1 * interval '1 hour'
      ORDER BY expires_at LIMIT 2000 FOR UPDATE SKIP LOCKED
    )
    DELETE FROM upload_grants g USING due WHERE g.id = due.id
  `, [STAGE_RECOVERY_HOURS]);
  return rowCount;
}

async function cleanExpiredGrants(pool, storage) {
  // Break-glass cleanup for installations without a bucket lifecycle policy.
  const { rows } = await pool.query(`
    SELECT id FROM upload_grants WHERE expires_at <= now() - $1 * interval '1 hour'
    ORDER BY expires_at LIMIT 100
  `, [STAGE_RECOVERY_HOURS]);
  for (const { id } of rows) {
    await storage.deleteStage(id);
    await pool.query("DELETE FROM upload_grants WHERE id = $1", [id]);
  }
  return rows.length;
}

module.exports = { installUploads, cleanExpiredGrants, pruneUploadGrants, MAX_UPLOAD_BYTES, transaction };
