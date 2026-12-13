"use strict";

const { randomUUID } = require("node:crypto");
const { loadConfig } = require("./config");
const { createPool } = require("./db/pool");
const { backupStore } = require("./backup-store");

const auditAt = new Date("2027-01-01T07:00:00+01:00");
const start = new Date("2026-12-31T00:00:00+01:00");
const acceptedErrors = new Set(["VERSION_MISSING", "NO_VERSION", "INVALID_SIZE", "VERSION_MISMATCH",
  "RETENTION_INVALID", "UPLOAD_INTEGRITY_MISMATCH", "STORAGE_READ_INTERRUPTED"]);

async function archive(pool, store, end, now = new Date(), windowStart = start) {
  if (!(end > new Date("2027-01-03T20:00:00+01:00"))) throw new Error("BACKUP_END_AT required");
  if (now < windowStart || now >= end) return { outcome: "inactive" };
  const id = randomUUID();
  const began = Date.now();
  const audit = now >= auditAt;
  const stats = { id, audit, copiedBytes: 0, readBytes: 0, verified: 0, failures: 0 };
  // Atomic compare-and-set. No session lock or open transaction during S3 I/O.
  const lease = await pool.query(`
    UPDATE backup_lease SET holder=$1, expires_at=clock_timestamp()+interval '15 minutes'
    WHERE singleton AND (holder IS NULL OR expires_at <= clock_timestamp())
  `, [id]);
  if (!lease.rowCount) return { outcome: "busy" };
  try {
    // A hard timeout bypasses finally. Only the new exclusive holder can recover runs.
    await pool.query(`UPDATE backup_runs SET outcome='interrupted', finished_at=clock_timestamp()
      WHERE outcome='running' AND EXISTS (SELECT FROM backup_lease WHERE holder=$1)`, [id]);
    await pool.query("INSERT INTO backup_runs(id,audit_due) VALUES ($1,$2)", [id, audit]);
    const { rows } = await pool.query(`
      SELECT p.id, p.original_object_key, p.original_sha256, p.original_size_bytes,
        b.bucket, b.object_key, b.version_id, b.verified_at, b.digest, b.bytes, b.last_error
      FROM photos p LEFT JOIN s3_backups b ON b.photo_id=p.id
      WHERE p.original_object_key IS NOT NULL AND (
        b.verified_at IS NULL OR b.last_error IS NOT NULL OR b.bucket <> $1 OR b.protection <> $2
        OR ($3::boolean AND b.checked_at < $4)
      )
      ORDER BY b.last_attempt NULLS FIRST, p.id
    `, [store.bucket, store.mode, audit, auditAt]);
    let cursor = 0;
    async function worker() {
      while (cursor < rows.length && Date.now() - began < 210_000) {
        const row = rows[cursor++];
        const key = `originals/${row.id}/${row.original_sha256}`;
        let proof;
        let error = null;
        try {
          proof = await store.check(row, key, now, stats);
          stats.verified++;
        } catch (err) {
          error = acceptedErrors.has(err.code) ? err.code :
            err.$metadata?.httpStatusCode === 403 ? "ACCESS_DENIED" : "S3_ERROR";
          stats.failures++;
        }
        // Keep prior evidence during transient outages. An unverified object never
        // acquires a version or timestamp from a failed attempt.
        const saved = await pool.query(`
          INSERT INTO s3_backups(photo_id,bucket,object_key,version_id,digest,bytes,protection,
            retain_until,verified_at,checked_at,attempts,last_error,run_id)
          SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$9,1,$10,$11
          FROM backup_lease WHERE holder=$11 AND expires_at > clock_timestamp()
          ON CONFLICT(photo_id) DO UPDATE SET
            previously_public=s3_backups.previously_public OR (
              s3_backups.verified_at IS NOT NULL AND excluded.last_error IS NOT NULL AND EXISTS (
                SELECT FROM photos p, gallery_settings g WHERE p.id=excluded.photo_id AND g.id=1
                  AND p.status='ready' AND p.hidden_at IS NULL AND NOT g.forced_locked
                  AND (g.opened_at IS NOT NULL OR g.opens_at <= gallery_time())
              )
            ),
            attempts=s3_backups.attempts+1, last_attempt=clock_timestamp(),
            last_error=excluded.last_error, run_id=excluded.run_id,
            bucket=CASE WHEN excluded.last_error IS NULL THEN excluded.bucket ELSE s3_backups.bucket END,
            object_key=CASE WHEN excluded.last_error IS NULL THEN excluded.object_key ELSE s3_backups.object_key END,
            version_id=coalesce(excluded.version_id,s3_backups.version_id),
            digest=coalesce(excluded.digest,s3_backups.digest),
            bytes=coalesce(excluded.bytes,s3_backups.bytes),
            protection=coalesce(excluded.protection,s3_backups.protection),
            retain_until=CASE WHEN excluded.last_error IS NULL THEN excluded.retain_until ELSE s3_backups.retain_until END,
            verified_at=CASE WHEN excluded.last_error IS NOT NULL AND
              (s3_backups.bucket <> excluded.bucket OR s3_backups.protection IS DISTINCT FROM $12)
              THEN NULL WHEN excluded.last_error IN ('VERSION_MISSING','RETENTION_INVALID','INVALID_SIZE','VERSION_MISMATCH',
              'NO_VERSION','UPLOAD_INTEGRITY_MISMATCH') THEN NULL
              ELSE coalesce(excluded.verified_at,s3_backups.verified_at) END,
            checked_at=coalesce(excluded.checked_at,s3_backups.checked_at)
        `, [row.id, store.bucket, proof?.key ?? key, proof?.version, proof && row.original_sha256,
          proof && row.original_size_bytes, proof?.mode, proof?.until, proof && now, error, id, store.mode]);
        if (saved.rowCount !== 1) throw new Error("Lease expired");
      }
    }
    const workers = await Promise.allSettled(Array.from({ length: 6 }, worker));
    const failed = workers.find(w => w.status === "rejected");
    if (failed) throw failed.reason;
    const { rows: [counts] } = await pool.query(`
      SELECT count(*) FILTER (WHERE b.verified_at IS NULL OR b.bucket <> $3 OR b.protection <> $4)::int AS pending,
        count(*) FILTER (WHERE b.last_error IS NOT NULL OR ($1 AND b.checked_at < $2))::int AS outstanding
      FROM photos p LEFT JOIN s3_backups b ON b.photo_id=p.id WHERE p.original_object_key IS NOT NULL
    `, [audit, auditAt, store.bucket, store.mode]);
    const outcome = counts.pending || counts.outstanding || cursor < rows.length ? "partial" : "success";
    const finished = await pool.query(`UPDATE backup_runs SET finished_at=clock_timestamp(),outcome=$2,
      copied_bytes=$3,verified=$4,failures=$5,pending=$6 WHERE id=$1 AND outcome='running'
      AND EXISTS (SELECT FROM backup_lease WHERE holder=$1 AND expires_at > clock_timestamp())`,
    [id, outcome, stats.copiedBytes, stats.verified, stats.failures, counts.pending]);
    if (!finished.rowCount) throw new Error("Lease expired");
    return { ...stats, ...counts, outcome, durationMs: Date.now() - began };
  } catch (err) {
    await pool.query("UPDATE backup_runs SET finished_at=clock_timestamp(),outcome='failed' WHERE id=$1 AND outcome='running'", [id]);
    throw err;
  } finally {
    await pool.query("UPDATE backup_lease SET holder=NULL, expires_at=NULL WHERE holder=$1", [id]);
  }
}

async function main(env) {
  const config = loadConfig({ ...env, S3_ACCESS_KEY_ID: env.BACKUP_ACCESS_KEY_ID,
    S3_SECRET_ACCESS_KEY: env.BACKUP_SECRET_ACCESS_KEY });
  const store = backupStore(config.storage, env);
  if (!/(Z|[+-]\d\d:\d\d)$/.test(env.BACKUP_END_AT)) throw new Error("Explicit timezone required");
  // An earlier start permits a real pre-wedding rehearsal. This changes neither
  // the audit deadline nor the gallery clock, and cannot postpone the first run.
  const windowStart = env.BACKUP_START_AT ? new Date(env.BACKUP_START_AT) : start;
  if (!(windowStart <= start) || (env.BACKUP_START_AT && !/(Z|[+-]\d\d:\d\d)$/.test(env.BACKUP_START_AT))) {
    throw new Error("Invalid start");
  }
  const pool = createPool(config);
  try {
    const result = await archive(pool, store, new Date(env.BACKUP_END_AT), new Date(), windowStart);
    console.log(JSON.stringify(result));
    if (result.failures) process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) main(process.env).catch(() => {
  console.error("Échec du Job de sauvegarde. Vérifier la configuration et la connexion SQL.");
  process.exitCode = 1;
});
module.exports = { archive };
