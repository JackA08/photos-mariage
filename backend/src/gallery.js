"use strict";

const { ApiError, invalid, normalizeGuest, photoId, sha256, uuidPattern, textField } = require("./http");
const { transaction } = require("./uploads");

const READ_SECONDS = 300;
const defaultName = "photo";
const variantColumns = {
  thumbnail: { key: "thumbnail_object_key", type: "image/webp", extension: "webp" },
  consultation: { key: "consultation_object_key", type: "image/jpeg", extension: "jpg" },
  original: { key: "original_object_key", mimeColumn: "original_mime_type" }
};

async function galleryStatus(db, lock = false) {
  const { rows } = await db.query(`
    SELECT opens_at AS "opensAt", forced_locked AS "forcedLocked",
      EXISTS (SELECT FROM archive_health WHERE healthy) AND EXISTS (SELECT FROM archive_runs)
      AND NOT EXISTS (
        SELECT FROM photos p WHERE p.original_stored_at <= coalesce(opened_at, opens_at)
        AND NOT EXISTS (SELECT FROM archived_photos a WHERE a.photo_id = p.id)
      )
      AND NOT forced_locked AND (opened_at IS NOT NULL OR opens_at <= statement_timestamp()) AS opened
    FROM gallery_settings WHERE id = 1 ${lock ? "FOR SHARE" : ""}
  `);
  if (!rows[0]) throw new ApiError(503, "GALLERY_UNAVAILABLE", "La galerie est temporairement indisponible.");
  return rows[0];
}

async function requireOpen(db) {
  const status = await galleryStatus(db, true);
  if (!status.opened) throw new ApiError(423, "GALLERY_LOCKED", "La galerie ouvrira bientôt.");
}

function parsePage(query) {
  const limit = query.limit === undefined ? 40 : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || Array.isArray(query.limit)) throw invalid();
  const guest = query.guest ? normalizeGuest(textField(query.guest, 200)) : "";
  const mine = query.mine ? normalizeGuest(textField(query.mine, 201)) : "";
  const scope = sha256(JSON.stringify([guest, mine])).slice(0, 16);
  let date = null;
  let id = null;
  if (query.cursor !== undefined) {
    if (typeof query.cursor !== "string" || !/^[a-z0-9_-]{1,160}$/i.test(query.cursor)) throw invalid("Curseur invalide.");
    const fields = Buffer.from(query.cursor, "base64url").toString("utf8").split("|");
    [date, id] = fields;
    if (fields.length !== 3 || fields[2] !== scope || !uuidPattern.test(id) ||
        !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,6})?\+00$/.test(date) ||
        !Number.isFinite(Date.parse(date))) throw invalid("Curseur invalide.");
  }
  return { limit, guest, mine, scope, date, id };
}

function fileDisposition(name) {
  const fallback = name.replace(/[^a-zA-Z0-9 ._-]/g, "_").trim() || defaultName;
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function installGallery(app, { pool, storage, corsOrigins }) {
  // Bound memory and work even behind an untrusted reverse proxy.
  const attempts = new Map();
  let deadline = 0;
  function guard(request, _response, next) {
    const origin = request.get("Origin");
    if (origin && !corsOrigins.includes(origin)) throw new ApiError(403, "ORIGIN_DENIED", "Origine refusée.");
    if (Date.now() >= deadline) {
      deadline = Date.now() + 60_000;
      attempts.clear();
    }
    const count = attempts.get(request.ip) || 0;
    if (count >= 120 || (!count && attempts.size >= 4096)) {
      throw new ApiError(429, "RATE_LIMITED", "Réessayez dans une minute.");
    }
    attempts.set(request.ip, count + 1);
    next();
  }

  async function ownership(request, withdraw) {
    const id = photoId(request);
    const key = request.get("Idempotency-Key");
    const denied = () => new ApiError(404, "PHOTO_NOT_FOUND", "Photo indisponible.");
    if (!uuidPattern.test(key)) throw denied();
    return transaction(pool, async (db) => {
      await requireOpen(db);
      const { rows: [photo] } = await db.query(`
        SELECT hidden_at, withdrawal_nonce FROM photos
        WHERE id = $1 AND idempotency_key = $2 AND status = 'ready'
          AND EXISTS (SELECT FROM archived_photos WHERE photo_id = photos.id)
        FOR UPDATE
      `, [id, key]);
      if (!photo) throw denied();
      if (!withdraw) {
        if (photo.hidden_at) throw denied();
        return { nonce: photo.withdrawal_nonce };
      }
      if (request.body?.nonce !== photo.withdrawal_nonce) throw denied();
      if (photo.hidden_at) return;
      await db.query("UPDATE photos SET hidden_at = clock_timestamp() WHERE id = $1", [id]);
      await db.query("INSERT INTO visibility_audit(photo_id,action) VALUES ($1,'withdraw')", [id]);
    });
  }

  app.post("/v1/photos/:photoId/ownership", guard, async (req, res) => {
    res.json(await ownership(req, false));
  });
  app.post("/v1/photos/:photoId/withdraw", guard, async (req, res) => {
    await ownership(req, true);
    res.sendStatus(204);
  });

  app.get("/v1/gallery/status", async (_request, response) => response.json(await galleryStatus(pool)));

  app.get("/v1/photos", async (request, response) => {
    const page = parsePage(request.query);
    const result = await transaction(pool, async (db) => {
      await requireOpen(db);
      const { rows } = await db.query(`
        SELECT id, original_file_name, guest_first_name, guest_last_name, thumbnail_object_key, created_at,
          to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS.US') || '+00' AS cursor_date
        FROM photos
        WHERE status = 'ready' AND hidden_at IS NULL AND EXISTS (SELECT FROM archived_photos WHERE photo_id = photos.id)
          AND ($1::timestamptz IS NULL OR (created_at, id) < ($1::timestamptz, $2::uuid))
          AND ($3::text = '' OR guest_search_key = $3)
          AND NOT EXISTS (
            SELECT FROM unnest($4::text[]) AS term WHERE strpos(guest_search_key, term) = 0
          )
        ORDER BY created_at DESC, id DESC LIMIT $5 FOR SHARE
      `, [page.date, page.id, page.mine, page.guest ? page.guest.split(" ") : [], page.limit + 1]);

      const current = rows.slice(0, page.limit);
      const last = current.at(-1);
      const expiry = new Date(Date.now() + READ_SECONDS * 1000);
      const photos = await Promise.all(current.map(async (row) => ({
        id: row.id,
        fileName: row.original_file_name ?? defaultName,
        guestName: `${row.guest_first_name} ${row.guest_last_name}`,
        createdAt: row.created_at,
        thumbnailUrl: await storage.signRead(row.thumbnail_object_key, { seconds: READ_SECONDS }),
        thumbnailExpiresAt: expiry
      })));
      const nextCursor = rows.length > page.limit
        ? Buffer.from(`${last.cursor_date}|${last.id}|${page.scope}`).toString("base64url")
        : null;
      return { photos, nextCursor };
    });

    response.json(result);
  });

  app.get("/v1/photos/:photoId/access-url", async (request, response) => {
    const id = photoId(request);
    const variant = request.query.variant;
    if (typeof variant !== "string" || !Object.hasOwn(variantColumns, variant)) throw invalid("Version de photo invalide.");
    const info = variantColumns[variant];

    const access = await transaction(pool, async (db) => {
      await requireOpen(db);
      const { rows } = await db.query(`
        SELECT original_file_name, original_mime_type, original_object_key, thumbnail_object_key, consultation_object_key
        FROM photos WHERE id = $1 AND hidden_at IS NULL
          AND EXISTS (SELECT FROM archived_photos WHERE photo_id = photos.id)
          AND (status = 'ready' OR ($2 = 'original' AND original_object_key IS NOT NULL)) FOR SHARE
      `, [id, variant]);
      const row = rows[0];
      if (!row?.[info.key]) throw new ApiError(404, "PHOTO_NOT_FOUND", "Photo indisponible.");
      const name = row.original_file_name ?? defaultName;
      const fileName = info.extension ? name.replace(/\.[^.]*$/, "") + "." + info.extension : name;
      return {
        fileName,
        contentType: info.type ?? row[info.mimeColumn],
        expiresAt: new Date(Date.now() + READ_SECONDS * 1000),
        url: await storage.signRead(row[info.key], {
          seconds: READ_SECONDS, disposition: variant === "original" ? fileDisposition(fileName) : undefined
        })
      };
    });
    response.json(access);
  });
}

module.exports = { installGallery, galleryStatus, fileDisposition, READ_SECONDS };
