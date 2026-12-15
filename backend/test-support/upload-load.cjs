"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { accessSync, constants, existsSync, writeFileSync } = require("node:fs");
const { mkdtemp, rm, statfs } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { dirname, join, resolve } = require("node:path");
const { performance } = require("node:perf_hooks");
const { S3Client } = require("@aws-sdk/client-s3");
const { parseArgs } = require("node:util");
const sharp = require("sharp");
const { createApp } = require("../src/app");
const { createPool } = require("../src/db/pool");
const { runMigrations } = require("../src/db/migrate");
const { verifyObject } = require("../src/object-transfer");
const { makeDerivatives, processNext } = require("../src/processing");
const { createStorage } = require("../src/storage");
const { createClient, uploadGuests, round, summary } = require("./upload-load-client.cjs");
const { listen, startStorage } = require("./upload-load-storage.cjs");

const { guestLevels, photosPerGuest: photoLimit, maxFileBytes, makeFixtures, makePhotos } = require("./upload-load-fixtures.cjs");
const { runBackup, auditBackups, beforeBackup, checkGallery } = require("./upload-load-jobs.cjs");
const databaseName = "og_load_test";
const databaseUser = "og_load";
const defaultDatabase = "postgres://og_load:og_load@127.0.0.1:55436/og_load_test";
const MiB = 2 ** 20;

function settings(args, env = process.env) {
  const { values } = parseArgs({ args, options: {
    guests: { type: "string", default: "10" },
    output: { type: "string" },
    "error-rate": { type: "string", default: "0.10" },
    "worker-sample": { type: "string", default: "12" },
    "stop-file": { type: "string" }
  } });
  assert.ok(guestLevels.map(String).includes(values.guests), "Choisir --guests 5, 10, 25, 50, 100 ou 200.");
  const workerSample = Number(values["worker-sample"]);
  assert.ok(Number.isInteger(workerSample) && workerSample >= 4 && workerSample <= 30, "Échantillon worker entre 4 et 30.");
  const errorRate = Number(values["error-rate"]);
  assert.ok(errorRate >= .01 && errorRate <= .25, "Choisir un taux d’erreurs compris entre 0,01 et 0,25.");
  assert.ok(env.NODE_USE_ENV_PROXY !== "1" && !process.execArgv.includes("--use-env-proxy") &&
    !/(?:^|\s)--use-env-proxy(?:$|\s|=)/.test(env.NODE_OPTIONS ?? ""),
    "Le banc requiert des connexions de boucle locale directes.");
  let target;
  try {
    target = new URL(env.LOAD_TEST_DATABASE_URL ?? defaultDatabase);
  } catch {
    throw new Error("URL PostgreSQL locale de test invalide.");
  }
  assert.ok(["postgres:", "postgresql:"].includes(target.protocol) &&
    ["127.0.0.1", "localhost"].includes(target.hostname) && target.port &&
    target.pathname === "/" + databaseName && target.username === databaseUser &&
    target.password === databaseUser && !target.search && !target.hash,
  "PostgreSQL doit être local, sur un port explicite, avec og_load_test et le compte synthétique og_load.");
  target.hostname = "127.0.0.1";

  return {
    guests: Number(values.guests), errorRate, databaseUrl: target, workerSample,
    stopFile: values["stop-file"] && resolve(values["stop-file"]),
    output: resolve(values.output ?? "charge-" + values.guests + ".json"),
    workDir: resolve(env.LOAD_TEST_WORK_DIR || tmpdir())
  };
}

async function phase(pool, operation, journal, name) {
  const start = performance.now();
  const cpu = process.cpuUsage();
  let peakRss = process.memoryUsage.rss();
  const pg = { open: 0, busy: 0, waiting: 0 };
  const sample = () => {
    peakRss = Math.max(peakRss, process.memoryUsage.rss());
    pg.open = Math.max(pg.open, pool.totalCount);
    pg.busy = Math.max(pg.busy, pool.totalCount - pool.idleCount);
    pg.waiting = Math.max(pg.waiting, pool.waitingCount);
  };
  sample();
  const timer = setInterval(sample, 50);
  try {
    return await operation();
  } finally {
    clearInterval(timer);
    sample();
    const usage = process.cpuUsage(cpu);
    const ms = performance.now() - start;
    const cpuMs = (usage.user + usage.system) / 1000;
    journal[name] = { wallMs: round(ms), nodeCpuMs: round(cpuMs),
      nodeCpuPercentSingleCore: round(cpuMs / ms * 100), peakNodeRssMiB: round(peakRss / MiB), pg };
  }
}

async function checkStage(pool, photos, results, desiredStatus) {
  const { rows } = await pool.query(`
    SELECT id, idempotency_key, status, original_object_key, original_sha256, original_size_bytes,
      consultation_object_key, thumbnail_object_key, processing_attempts, original_stored_at, original_mime_type
    FROM photos
  `);
  assert.equal(rows.length, photos.length);
  const expected = new Map(photos.map((photo) => [photo.key, photo.proof]));
  for (const [field, label] of [
    ["idempotency_key", "idempotence"], ["original_object_key", "objets"], ["original_sha256", "empreintes"]
  ]) {
    assert.equal(new Set(rows.map((row) => row[field])).size, photos.length, "Doublons : " + label);
  }
  for (const row of rows) {
    const proof = expected.get(row.idempotency_key);
    assert.ok(proof, "Clé d’idempotence inconnue.");
    assert.equal(row.id, results.get(row.idempotency_key).photoId);
    assert.ok(desiredStatus.includes(row.status), "Statut inattendu : " + row.status);
    assert.equal(row.original_object_key, "originals/" + row.id + "/" + proof.sha256);
    assert.equal(row.original_sha256, proof.sha256);
    assert.equal(Number(row.original_size_bytes), proof.sizeBytes);
  }
  return rows;
}

async function run(config, controller, report) {
  const { signal } = controller;
  const schema = "og_load_" + randomUUID().replaceAll("-", "");
  const makePool = (url) => createPool({ databaseUrl: url.href, poolMax: 3, databaseSsl: false });
  // The only SQL outside the generated schema is creating and dropping that same schema.
  const isolated = new URL(config.databaseUrl);
  isolated.searchParams.set("options", "-c search_path=" + schema);
  isolated.searchParams.set("application_name", schema);
  const rootUrl = new URL(config.databaseUrl);
  rootUrl.searchParams.set("options", "-c search_path=pg_catalog");
  const root = makePool(rootUrl);
  const pool = makePool(isolated);
  const directory = await mkdtemp(join(config.workDir, "og-load-"));
  let schemaCreated = false;
  let gateway;
  let api;
  let client;
  let s3;
  const workerSampleSize = config.workerSample;
  try {
    const { rows: [identity] } = await root.query("SELECT current_database() AS database, current_user AS role, version()");
    assert.equal(identity.database, databaseName);
    assert.equal(identity.role, databaseUser);
    report.postgresql = identity.version;
    await root.query('CREATE SCHEMA "' + schema + '"');
    schemaCreated = true;
    await runMigrations(pool);

    const fixtures = await makeFixtures();
    const byGuest = makePhotos(fixtures, config.guests, report.runId, { injectFault: true });
    const photos = byGuest.flat();
    const totalBytes = photos.reduce((sum, photo) => sum + photo.proof.sizeBytes, 0);
    const volumeLimit = Math.max(totalBytes + config.guests * maxFileBytes, totalBytes * 2) + 128 * MiB;
    report.fixtures = fixtures.map(({ width, height, bytes, contentType }) => ({ width, height, bytes: bytes.length, contentType }));
    report.formats = Object.fromEntries([...new Set(photos.map((photo) => photo.contentType))]
      .map((type) => [type, photos.filter((photo) => photo.contentType === type).length]));
    report.expectedBytes = totalBytes;
    report.storageLimitBytes = volumeLimit;
    const free = await statfs(directory);
    assert.ok(free.bavail * free.bsize >= volumeLimit + 128 * MiB,
      "Espace libre insuffisant pour le stockage jetable. Choisir LOAD_TEST_WORK_DIR sur un autre disque.");
    gateway = await startStorage(directory, { maxObjectBytes: maxFileBytes, volumeLimit,
      trafficLimit: totalBytes * 3 + 512 * MiB, signal });
    const storageConfig = {
      endpoint: gateway.origin, region: "fr-par", bucket: gateway.bucket, pathStyle: true,
      accessKeyId: "local-test", secretAccessKey: "synthetic-local-password"
    };
    const storage = createStorage(storageConfig);
    s3 = new S3Client({ endpoint: gateway.origin, region: "fr-par", forcePathStyle: true, maxAttempts: 1,
      credentials: { accessKeyId: storageConfig.accessKeyId, secretAccessKey: storageConfig.secretAccessKey } });
    let injected503 = false;
    const app = createApp({ pool, storage, corsOrigins: ["http://127.0.0.1"],
      maxUploadBytes: maxFileBytes, finalizeConcurrency: 1 });
    api = await listen((request, response) => {
      if (!injected503 && request.method === "POST" && request.url === "/v1/photos/uploads" &&
          request.headers["idempotency-key"] === photos[0].key) {
        injected503 = true;
        request.resume();
        response.writeHead(503, { "Content-Type": "application/json", "Retry-After": "3" });
        return response.end('{"error":{"code":"LOAD_TEST_INJECTED"}}');
      }
      app(request, response);
    });
    client = createClient({ api: api.origin, storageOrigin: gateway.origin, controller, errorRate: config.errorRate });
    const results = new Map();
    const photoTimes = [];
    let lastProgress = performance.now();
    const progress = setInterval(() => {
      console.log("Originaux sécurisés %d/%d", results.size, photos.length);
      if (performance.now() - lastProgress > 65_000) controller.abort(new Error("Aucun nouvel original sécurisé depuis 65 secondes"));
    }, 5000);
    console.log("Envoi : %d invités, %d photos, %d Mo", config.guests, photos.length, round(totalBytes / 1e6));
    try {
      await phase(pool, () => uploadGuests(byGuest, client, controller, async (photo, result) => {
        results.set(photo.key, result);
        photoTimes.push(result.elapsedMs);
        report.counts.secured = results.size;
        report.securedBytes += photo.proof.sizeBytes;
        lastProgress = performance.now();
        await storage.deleteStage(result.grant);
      }), report.phases, "upload");
    } finally {
      clearInterval(progress);
      const seconds = report.phases.upload.wallMs / 1000;
      report.upload = { photosPerMinute: round(results.size * 60 / seconds), MBPerSecond: round(report.securedBytes / 1e6 / seconds),
        perPhoto: summary(photoTimes) };
    }
    const stored = await checkStage(pool, photos, results, ["stored"]);
    report.counts.reserved = stored.length;
    report.counts.storedBeforeWorker = stored.length;
    assert.ok(client.metrics().injected503Seen && client.metrics().injectedTransportSeen);
    assert.equal(gateway.metrics().droppedAcks, 1);
    assert.equal(client.metrics().stages.put.http[412], 1);
    await client.verifyReplay(photos[0], results.get(photos[0].key).photoId);

    const renderMs = [];
    const itemMs = [];
    const readyLag = [];
    const readyFormats = {};
    const photosById = new Map(stored.map((row) => [row.id, row]));
    console.log("Worker : échantillon de %d originaux sur %d", workerSampleSize, stored.length);
    try {
      await phase(pool, async () => {
        for (let count = 0; count < workerSampleSize; count++) {
          signal.throwIfAborted();
          const started = performance.now();
          const item = await processNext({ pool, storage, concurrency: 1, async render(file) {
            const start = performance.now();
            try {
              return await makeDerivatives(file);
            } finally {
              renderMs.push(performance.now() - start);
            }
          } });
          itemMs.push(performance.now() - started);
          if (item.status !== "ready") throw new Error("Résultat worker inattendu : " + item.status);
          report.counts.ready++;
          const row = photosById.get(item.photoId);
          readyLag.push(Date.now() - row.original_stored_at.getTime());
          readyFormats[row.original_mime_type] = (readyFormats[row.original_mime_type] ?? 0) + 1;
        }
      }, report.phases, "worker");
    } finally {
      report.worker = { render: summary(renderMs), perPhoto: summary(itemMs), storedToReady: summary(readyLag), readyFormats };
    }

    await beforeBackup(pool, api.origin, report.runId, signal);
    report.backup = await phase(pool, () =>
      runBackup(pool, storageConfig, gateway.backupBucket, s3, totalBytes, photos.length, signal), report.phases, "backup");
    report.counts.backedUp = report.backup.verified;
    report.gallery = await phase(pool, () => checkGallery(api.origin, gateway.origin, report.runId,
      Math.min(config.guests, 20), workerSampleSize, signal), report.phases, "gallery");

    await phase(pool, async () => {
      const expected = await checkStage(pool, photos, results, ["stored", "ready"]);
      const ready = expected.filter((row) => row.status === "ready");
      assert.equal(ready.length, workerSampleSize);
      report.counts.storedAfterWorker = expected.length - ready.length;
      const keys = await auditBackups(pool, s3, photos.length, signal);
      report.counts.verifiedBackupVersions = keys.size;
      for (const row of expected) {
        signal.throwIfAborted();
        assert.equal(row.processing_attempts, row.status === "ready" ? 1 : 0);
        assert.equal(await verifyObject(storage, row.original_object_key, Number(row.original_size_bytes), row.original_sha256), true);
        keys.add(row.original_object_key);
        if (row.status === "ready") {
          keys.add(row.consultation_object_key);
          keys.add(row.thumbnail_object_key);
        }
        report.counts.verifiedOriginals++;
      }
      const objects = await gateway.inventory();
      assert.equal(keys.size, photos.length * 2 + ready.length * 2);
      assert.deepEqual(objects.sort(), [...keys].sort(), "Inventaire des objets inattendu");
      report.counts.originalObjects = photos.length;
      report.counts.derivativeObjects = ready.length * 2;
      report.duplicates = { idempotencyKeys: 0, originalKeys: 0, originalDigests: 0, extraObjects: 0 };
      for (const row of ready.slice(0, 3)) {
        for (const [key, format, width] of [[row.consultation_object_key, "jpeg", 2000], [row.thumbnail_object_key, "webp", 480]]) {
          const { stream } = await storage.openRead(key);
          const chunks = [];
          for await (const chunk of stream) chunks.push(chunk);
          const meta = await sharp(Buffer.concat(chunks)).metadata();
          assert.equal(meta.format, format);
          assert.equal(meta.width, width);
        }
      }
      signal.throwIfAborted();
    }, report.phases, "audit");
  } finally {
    if (client) report.requests = client.metrics();
    if (gateway) report.storage = gateway.metrics();
    s3?.destroy();
    await api?.close();
    await gateway?.close();
    await pool.end();
    try {
      if (schemaCreated) await root.query('DROP SCHEMA "' + schema + '" CASCADE');
    } finally {
      await root.end();
      await rm(directory, { recursive: true, force: true });
    }
  }
}

async function main() {
  const config = settings(process.argv.slice(2));
  accessSync(dirname(config.output), constants.W_OK);
  assert.ok(!existsSync(config.output), "Le rapport existe déjà. Choisir un autre --output.");
  assert.ok(!config.stopFile || !existsSync(config.stopFile), "Arrêt demandé avant le départ.");
  const report = { version: 2, runId: randomUUID().slice(0, 8), startedAt: new Date().toISOString(), node: process.version,
    guests: config.guests, photosPerGuest: photoLimit, concurrencyPerGuest: 1, finalizeConcurrency: 1,
    processingConcurrency: 1, workerSampleSize: config.workerSample, pgPoolMax: 3, uploadUnexpectedErrorRateLimit: config.errorRate,
    counts: { requested: config.guests * photoLimit, secured: 0, ready: 0, verifiedOriginals: 0 }, securedBytes: 0,
    phases: {}, success: false };
  const started = performance.now();
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("Interruption demandée"));
  const stopPoll = config.stopFile && setInterval(() => { if (existsSync(config.stopFile)) stop(); }, 100);
  const soft = setTimeout(() => controller.abort(new Error("Délai de travail maximal atteint")), 575_000);
  const save = () => {
    report.totalMs = round(performance.now() - started);
    writeFileSync(config.output, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  };
  const hard = setTimeout(() => {
    report.error = "Arrêt à dix minutes. Le nettoyage local a pu être interrompu.";
    save();
    process.exit(1);
  }, 600_000);
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  try {
    await run(config, controller, report);
    controller.signal.throwIfAborted();
    report.success = true;
  } catch (error) {
    report.error = controller.signal.reason?.message ?? error.message;
    process.exitCode = 1;
  } finally {
    clearInterval(stopPoll);
    clearTimeout(soft);
    clearTimeout(hard);
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    save();
    console.log("%s — %s", report.success ? "Palier validé" : report.error, config.output);
  }
}

if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; });

module.exports = { settings };
