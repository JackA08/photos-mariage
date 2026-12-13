"use strict";

const { Readable } = require("node:stream");
const { backupStore } = require("../src/backup-store");
const { archive } = require("../src/archive");

const paris = time => new Date("2027-01-01T" + time + "+01:00");
const end = new Date("2027-01-04T12:00:00+01:00");
function fixture(storage, mode = "COMPLIANCE") {
  const versions = new Map();
  const options = { denied: new Set(), copies: 0, reads: 0, mode: "COMPLIANCE" };
  const error = status => Object.assign(new Error(), { $metadata: { httpStatusCode: status } });
  const client = {
    async send(command) {
      const { Bucket, Key, CopySource, VersionId } = command.input;
      if (Bucket !== "private-backup") throw error(403);
      const op = command.constructor.name;
      if (op === "CopyObjectCommand") {
        const source = CopySource.slice("primary/".length);
        if (options.denied.has(source)) throw error(403);
        if (!storage.objects.has(source)) throw error(404);
        const id = "version-" + ++options.copies;
        const bytes = Buffer.from(storage.objects.get(source));
        versions.set(Key, { id, bytes });
        if (options.lost) throw error(503);
        return { VersionId: id };
      }
      const row = versions.get(Key);
      if (!row || (VersionId && VersionId !== row.id)) throw error(404);
      const meta = { VersionId: row.id, ContentLength: row.bytes.length, LastModified: paris("00:00") };
      if (op === "HeadObjectCommand") return meta;
      if (VersionId !== row.id) throw error(403);
      if (op === "GetObjectRetentionCommand") {
        return { Retention: { Mode: options.mode, RetainUntilDate: new Date("2027-01-04T00:00Z") } };
      }
      if (op !== "GetObjectCommand") throw error(403);
      options.reads++;
      return { ...meta, VersionId: options.wrongVersion ? "other" : row.id,
        Body: Readable.from([options.corrupt ? Buffer.alloc(row.bytes.length, 7) : row.bytes]) };
    }
  };
  const store = backupStore({ bucket: "primary" }, {
    BACKUP_BUCKET: "private-backup", BACKUP_MODE: mode, BACKUP_RETENTION_DAYS: "1"
  }, client);
  return { options, versions, store, run: (pool, time = "06:00") => archive(pool, store, end, paris(time)) };
}

async function setTime(pool, time) {
  const instant = paris(time).toISOString();
  await pool.query(`CREATE OR REPLACE FUNCTION gallery_time() RETURNS timestamptz LANGUAGE sql STABLE
    AS $$ SELECT TIMESTAMPTZ '${instant}' $$`);
}

module.exports = { fixture, setTime, paris, end };
