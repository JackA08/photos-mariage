"use strict";

const { scrypt, timingSafeEqual, randomBytes } = require("node:crypto");
const { promisify } = require("node:util");
const { ApiError, sha256, invalid, photoId } = require("./http");
const { galleryStatus } = require("./gallery");
const { transaction } = require("./uploads");

const derive = promisify(scrypt);
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024 };
const passwordHashPattern = /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/;
const unauthorized = () => new ApiError(401, "ADMIN_UNAUTHORIZED", "Connexion administrateur requise.");

async function passwordHash(password, salt = randomBytes(16).toString("hex")) {
  const hash = await derive(password, Buffer.from(salt, "hex"), 64, scryptOptions);
  return `scrypt$${salt}$${hash.toString("hex")}`;
}

async function passwordMatches(password, storedHash) {
  const [, salt, hash] = storedHash.split("$");
  const actual = await derive(password, Buffer.from(salt, "hex"), 64, scryptOptions);
  return timingSafeEqual(actual, Buffer.from(hash, "hex"));
}

function adminSessionHash(request) {
  const auth = request.get("Authorization");
  if (!auth || !/^Bearer [A-Za-z0-9_-]{43}$/.test(auth)) throw unauthorized();
  return sha256(auth.slice(7));
}

async function withAdmin(pool, request, operation) {
  const hash = adminSessionHash(request);
  return transaction(pool, async (db) => {
    const session = await db.query(`
      SELECT 1 FROM admin_sessions
      WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > clock_timestamp()
      FOR SHARE
    `, [hash]);
    if (session.rowCount === 0) throw unauthorized();
    return operation(db);
  });
}

function validateOpening(value) {
  const match = typeof value === "string" && /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
  const local = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const millis = Date.parse(value);
  if (!Number.isFinite(millis) || local.getUTCFullYear() !== year ||
      local.getUTCMonth() !== month - 1 || local.getUTCDate() !== day ||
      local.getUTCHours() !== hour || local.getUTCMinutes() !== minute ||
      local.getUTCSeconds() !== second || year < 2026 || year > 2100) return null;
  return new Date(millis);
}

async function audit(db, action, settings = {}) {
  await db.query("INSERT INTO admin_audit (action, opens_at, forced_locked) VALUES ($1,$2,$3)",
    [action, settings.opensAt ?? null, settings.forcedLocked ?? null]);
}

function installAdmin(app, { pool, adminPasswordHash, corsOrigins }) {
  if (!adminPasswordHash) return;
  let verifying = false;
  app.use("/v1/admin", (request, _response, next) => {
    const origin = request.get("Origin");
    if (origin && !corsOrigins.includes(origin)) {
      throw new ApiError(403, "ORIGIN_DENIED", "Origine non autorisée.");
    }
    next();
  });

  app.post("/v1/admin/sessions", async (request, response) => {
    const password = request.body?.password;
    if (typeof password !== "string" || password.length === 0 || Buffer.byteLength(password) > 1024) throw invalid();
    const limited = () => new ApiError(429, "ADMIN_RATE_LIMITED", "Trop de tentatives. Réessayez dans quelques minutes.");
    if (verifying) throw limited();
    verifying = true;
    try {
      const rate = await pool.query(`
        INSERT INTO admin_login_window (id, window_start, attempts) VALUES (1, clock_timestamp(), 1)
        ON CONFLICT (id) DO UPDATE SET
          window_start = CASE WHEN admin_login_window.window_start < clock_timestamp() - interval '5 minutes'
            THEN clock_timestamp() ELSE admin_login_window.window_start END,
          attempts = CASE WHEN admin_login_window.window_start < clock_timestamp() - interval '5 minutes'
            THEN 1 ELSE admin_login_window.attempts + 1 END
        WHERE admin_login_window.window_start < clock_timestamp() - interval '5 minutes'
          OR admin_login_window.attempts < 20
        RETURNING attempts
      `);
      if (rate.rowCount === 0) throw limited();
      if (!await passwordMatches(password, adminPasswordHash)) throw unauthorized();
    } finally {
      verifying = false;
    }

    const token = randomBytes(32).toString("base64url");
    const result = await transaction(pool, async (db) => {
      const { rows } = await db.query(`
        INSERT INTO admin_sessions (token_hash, expires_at) VALUES ($1, now() + interval '2 hours')
        RETURNING expires_at AS "expiresAt"
      `, [sha256(token)]);
      await audit(db, "login");
      return rows[0];
    });
    response.status(201).json({ token, expiresAt: result.expiresAt });
  });

  app.delete("/v1/admin/sessions/current", async (request, response) => {
    const hash = adminSessionHash(request);
    await transaction(pool, async (db) => {
      const result = await db.query(`
        UPDATE admin_sessions SET revoked_at = clock_timestamp()
        WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > clock_timestamp()
      `, [hash]);
      if (result.rowCount === 0) throw unauthorized();
      await audit(db, "logout");
    });
    response.status(204).end();
  });

  app.get("/v1/admin/gallery", async (request, response) => {
    response.json(await withAdmin(pool, request, (db) => galleryStatus(db)));
  });

  app.post("/v1/admin/photos/:photoId/restore", async (request, response) => {
    await withAdmin(pool, request, async (db) => {
      const id = photoId(request);
      const result = await db.query(`
        UPDATE photos SET hidden_at = NULL, withdrawal_nonce = gen_random_uuid()
        WHERE id = $1 AND hidden_at IS NOT NULL
      `, [id]);
      if (!result.rowCount) throw new ApiError(404, "PHOTO_NOT_FOUND", "Photo retirée introuvable.");
      await db.query("INSERT INTO visibility_audit(photo_id,action) VALUES ($1,'restore')", [id]);
    });
    response.sendStatus(204);
  });

  async function changeGallery(request, response, action) {
    const changed = await withAdmin(pool, request, async (db) => {
      if (action === "schedule") {
        const date = validateOpening(request.body?.opensAt);
        if (!date) throw new ApiError(422, "INVALID_OPENING_DATE", "Date et fuseau horaire invalides.");
        await db.query(`
          UPDATE gallery_settings SET opens_at = $1, opened_at = NULL,
            forced_locked = false, updated_at = clock_timestamp() WHERE id = 1
        `, [date]);
      } else {
        const lock = action === "lock";
        await db.query(`
          UPDATE gallery_settings SET opened_at = CASE WHEN $1 THEN NULL ELSE clock_timestamp() END,
            forced_locked = $1, updated_at = clock_timestamp() WHERE id = 1
        `, [lock]);
      }
      const state = await galleryStatus(db);
      if (action !== "lock" && !state.opened && (action === "open" || state.opensAt <= new Date())) {
        throw new ApiError(423, "BACKUP_REQUIRED", "Sauvegarde vérifiée requise.");
      }
      await audit(db, action, state);
      return state;
    });
    response.json(changed);
  }

  app.patch("/v1/admin/gallery", (req, res) => changeGallery(req, res, "schedule"));
  app.post("/v1/admin/gallery/open", (req, res) => changeGallery(req, res, "open"));
  app.post("/v1/admin/gallery/lock", (req, res) => changeGallery(req, res, "lock"));
}

module.exports = { installAdmin, passwordHash, passwordHashPattern, withAdmin, validateOpening };
