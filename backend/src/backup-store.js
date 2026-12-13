"use strict";

const { S3Client, HeadObjectCommand, CopyObjectCommand, GetObjectCommand,
  GetObjectRetentionCommand } = require("@aws-sdk/client-s3");
const { verifyObject } = require("./object-transfer");

function failure(code) {
  return Object.assign(new Error(code), { code });
}

function backupStore(config, env, client) {
  const bucket = env.BACKUP_BUCKET;
  const mode = env.BACKUP_MODE;
  const days = Number(env.BACKUP_RETENTION_DAYS);
  if (!config || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket ?? "") ||
      bucket === config.bucket || !["VERSIONED", "COMPLIANCE"].includes(mode) ||
      (mode === "COMPLIANCE" && (!Number.isSafeInteger(days) || days < 1))) {
    throw failure("INVALID_BACKUP_CONFIG");
  }
  // These credentials belong to the Job only. Never load the API's S3 keys.
  const s3 = client ?? new S3Client({
    region: config.region, endpoint: config.endpoint, forcePathStyle: config.pathStyle,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    maxAttempts: 1
  });
  const send = command => s3.send(command, { abortSignal: AbortSignal.timeout(60_000) });

  async function check(row, key, now, stats) {
    const target = { Bucket: bucket, Key: key };
    const previous = row.bucket === bucket && row.object_key === key && row.version_id;
    let version = previous || undefined;
    let head;
    try {
      head = await send(new HeadObjectCommand({ ...target, VersionId: version }));
    } catch (error) {
      // Only a confirmed absence permits another write. A timeout or 403 is ambiguous.
      if (error.$metadata?.httpStatusCode !== 404) throw error;
      if (version) {
        try {
          return await check({ ...row, version_id: null }, key, now, stats);
        } catch {
          throw failure("VERSION_MISSING");
        }
      }
      const source = row.original_object_key.split("/").map(encodeURIComponent).join("/");
      const copy = await send(new CopyObjectCommand({
        ...target, CopySource: config.bucket + "/" + source, StorageClass: "STANDARD"
      }));
      stats.copiedBytes += Number(row.original_size_bytes);
      version = copy.VersionId;
      if (!version || version === "null") throw failure("NO_VERSION");
    }
    version ??= head?.VersionId;
    if (!version || version === "null" || (head && head.VersionId !== version)) throw failure("NO_VERSION");
    const pinned = { ...target, VersionId: version };
    const bytes = Number(row.original_size_bytes);
    if (head && head.ContentLength !== bytes) throw failure("INVALID_SIZE");
    const reuse = previous === version && row.verified_at && row.digest === row.original_sha256 &&
      Number(row.bytes) === bytes;
    let modified = head?.LastModified;
    if (!reuse) {
      const object = await send(new GetObjectCommand(pinned));
      if (object.VersionId !== version) {
        object.Body.destroy();
        throw failure("VERSION_MISMATCH");
      }
      modified = object.LastModified;
      await verifyObject({ openRead: async () => ({ stream: object.Body, size: object.ContentLength,
        signal: AbortSignal.timeout(60_000) }) }, key, bytes, row.original_sha256);
    }
    let until = null;
    if (mode === "COMPLIANCE") {
      const { Retention } = await send(new GetObjectRetentionCommand(pinned));
      until = Retention?.RetainUntilDate;
      if (Retention?.Mode !== mode || !(until > now) ||
          !(until.getTime() >= modified?.getTime() + days * 86_400_000 - 1000)) {
        throw failure("RETENTION_INVALID");
      }
    }
    if (!reuse) stats.readBytes += bytes;
    return { version, until, mode };
  }
  return {
    bucket, mode,
    async check(row, key, now, stats) {
      // A repeated integrity failure warrants a separate recovery copy. Never
      // overwrite the suspect object or create unlimited locked versions.
      const recovery = key + ".repair";
      if (row.object_key === recovery) key = recovery;
      try {
        return { ...await check(row, key, now, stats), key };
      } catch (error) {
        if (key === recovery || row.last_error !== error.code ||
            !["INVALID_SIZE", "UPLOAD_INTEGRITY_MISMATCH"].includes(error.code)) throw error;
        return { ...await check(row, recovery, now, stats), key: recovery };
      }
    }
  };
}

module.exports = { backupStore };
