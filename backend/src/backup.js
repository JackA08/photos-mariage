"use strict";

const { withAdmin } = require("./admin");
const { ApiError, invalid, photoId, uuidPattern } = require("./http");
const { fileDisposition, READ_SECONDS } = require("./gallery");

const extensions = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp",
  "image/heic": "heic", "image/heif": "heif" };

function originalName(row) {
  return row.original_file_name || `${row.id}.${extensions[row.original_mime_type] ?? "bin"}`;
}

function parseBackupPage(query) {
  const { snapshot, cursor } = query;
  const limit = query.limit === undefined ? 200 : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500 || Array.isArray(query.limit)) throw invalid();
  if (cursor !== undefined && (typeof cursor !== "string" || !uuidPattern.test(cursor) || !snapshot)) throw invalid();
  let time = null;
  if (snapshot !== undefined) {
    if (typeof snapshot !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(snapshot)) throw invalid();
    time = new Date(snapshot);
    if (!Number.isFinite(time.getTime()) || time.toISOString() !== snapshot || time.getTime() > Date.now()) throw invalid();
  }
  return { cursor: cursor ?? null, limit, time };
}

function installBackup(app, { pool, storage, adminPasswordHash }) {
  if (!adminPasswordHash) return;

  app.get("/v1/admin/backup", async (request, response) => {
    const result = await withAdmin(pool, request, async (db) => {
      const { cursor, limit, time } = parseBackupPage(request.query);
      const snapshot = time ?? (await db.query("SELECT date_trunc('milliseconds', statement_timestamp()) AS time")).rows[0].time;
      let totals;
      if (!cursor) {
        const { rows } = await db.query(`
          SELECT count(*) FILTER (WHERE original_stored_at <= $1)::int AS count,
            coalesce(sum(original_size_bytes) FILTER (WHERE original_stored_at <= $1), 0)::text AS bytes,
            count(*) FILTER (WHERE status = 'reserved')::int AS "pendingReservations",
            count(*) FILTER (WHERE status = 'rejected' AND original_stored_at <= $1)::int AS "originalsWithoutDerivatives"
          FROM photos
        `, [snapshot]);
        totals = { ...rows[0], bytes: Number(rows[0].bytes) };
      }

      const { rows } = await db.query(`
        SELECT id, guest_first_name, guest_last_name, original_file_name, original_size_bytes, original_mime_type,
          original_sha256, created_at, original_stored_at, hidden_at, legacy_compressed, b.verified_at, b.last_error, b.attempts
        FROM photos LEFT JOIN s3_backups b ON b.photo_id = photos.id
        WHERE original_object_key IS NOT NULL AND original_stored_at <= $1 AND ($2::uuid IS NULL OR id > $2)
        ORDER BY id LIMIT $3
      `, [snapshot, cursor, limit + 1]);

      return {
        snapshot, ...(totals && { totals }),
        nextCursor: rows.length > limit ? rows[limit - 1].id : null,
        originals: rows.slice(0, limit).map((row) => ({
          photoId: row.id, firstName: row.guest_first_name, lastName: row.guest_last_name,
          fileName: originalName(row), sizeBytes: Number(row.original_size_bytes), sha256: row.original_sha256,
          contentType: row.original_mime_type, createdAt: row.created_at, storedAt: row.original_stored_at, hiddenAt: row.hidden_at,
          backupVerifiedAt: row.verified_at, backupError: row.last_error, backupAttempts: row.attempts ?? 0,
          legacyCompressed: row.legacy_compressed
        }))
      };
    });
    response.json(result);
  });

  app.get("/v1/admin/backup/:photoId/access-url", async (request, response) => {
    const access = await withAdmin(pool, request, async (db) => {
      const { rows } = await db.query(`
        SELECT id, original_object_key, original_file_name, original_mime_type FROM photos
        WHERE id = $1 AND original_object_key IS NOT NULL
      `, [photoId(request)]);
      const row = rows[0];
      if (!row) throw new ApiError(404, "PHOTO_NOT_FOUND", "Original indisponible.");
      return {
        url: await storage.signRead(row.original_object_key, {
          seconds: READ_SECONDS, disposition: fileDisposition(originalName(row))
        }),
        expiresAt: new Date(Date.now() + READ_SECONDS * 1000)
      };
    });
    response.json(access);
  });
}

module.exports = { installBackup };
