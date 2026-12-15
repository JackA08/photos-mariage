"use strict";

const assert = require("node:assert/strict");
const { parseArgs } = require("node:util");
const { existsSync, readFileSync, writeFileSync } = require("node:fs");
const { dirname, join, resolve } = require("node:path");
const { performance } = require("node:perf_hooks");
const { guestLevels, makeFixtures, makePhotos } = require("./upload-load-fixtures.cjs");
const { createClient, uploadGuests, round, summary } = require("./upload-load-client.cjs");
const { plan, prolonged, prolongedVolumes } = require("./upload-load-capacity.cjs");

const api = "https://ogmariageapiad24f239-og-mariage-backend.functions.fnc.fr-par.scw.cloud";
const storage = "https://s3.fr-par.scw.cloud";
const objectRoot = "/og-mariage-photos";
const firstWindow = Date.parse("2026-12-19T00:00:00+01:00");
const lastWindow = Date.parse("2026-12-23T00:00:00+01:00"); // Authorized rehearsal and proposed correction days only.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function time(value) {
  assert.match(value, /^2026-12-\d\dT\d\d:\d\d:\d\d(?:Z|\+01:00)$/);
  return Date.parse(value);
}

function validateApproval(input, { now, guests, mode }) {
  assert.equal(input.confirmation, "O&G RECETTE APPROUVÉE");
  assert.equal(input.api, api);
  assert.equal(input.mode, mode);
  assert.equal(input.guests, guests);
  assert.match(input.runId, /^[0-9a-f]{8}$/);
  const starts = time(input.notBefore);
  const ends = time(input.expiresAt);
  assert.ok(starts >= firstWindow && ends <= lastWindow && now >= starts && now < ends &&
    ends - starts <= 60 * 60 * 1000, "Autorisation limitée à une heure entre le 19 et le 22 décembre, heure de Paris.");
  assert.ok(Number.isInteger(input.maxSeconds) && input.maxSeconds >= 10 && input.maxSeconds <= 600 &&
    now + input.maxSeconds * 1000 <= ends, "Fenêtre insuffisante ou durée invalide.");
  assert.ok(Number.isSafeInteger(input.maxTransferBytes) && input.maxTransferBytes > 0 &&
    input.maxTransferBytes <= (mode === "upload" ? guests * 150_000_000 : 100_000_000),
    "Plafond de trafic absent ou hors limites.");
  if (mode === "upload") {
    assert.equal(input.maxPhotos, plan(guests).photos);
    if (guests !== guestLevels[0]) assert.match(input.previousAudit, /^[-.a-zA-Z0-9_]{1,120}\.json$/);
  } else {
    assert.match(input.uploadReport, /^[-.a-zA-Z0-9_]{1,120}\.json$/);
  }
  return input;
}

function checkSignedUrl(value, path) {
  const target = new URL(value);
  assert.ok(target.origin === storage && !target.username && !target.password && !target.hash &&
    target.pathname === objectRoot + path && target.searchParams.has("X-Amz-Signature"),
    "URL S3 hors périmètre de recette.");
  return target;
}

function transferBudget(limit) {
  let total = 0;
  return {
    add(bytes) {
      assert.ok(Number.isSafeInteger(bytes) && bytes >= 0);
      if (total + bytes > limit) throw new Error("Arrêt automatique : plafond de trafic atteint.");
      total += bytes;
    },
    total: () => total
  };
}

function checkedPrior(approval, directory) {
  if (approval.mode === "gallery") {
    const previous = JSON.parse(readFileSync(join(directory, approval.uploadReport), "utf8"));
    assert.equal(previous.target, "scaleway");
    assert.equal(previous.mode, "upload");
    assert.equal(previous.runId, approval.runId);
    assert.ok(previous.success && previous.receipts.length && previous.receipts.every((r) => uuid.test(r.photoId) && r.secured));
    return previous;
  }
  if (approval.guests === guestLevels[0]) return;
  const previous = JSON.parse(readFileSync(join(directory, approval.previousAudit), "utf8"));
  assert.equal(previous.target, "scaleway");
  assert.equal(previous.guests, guestLevels[guestLevels.indexOf(approval.guests) - 1]);
  assert.match(previous.runId, /^[0-9a-f]{8}$/);
  assert.notEqual(previous.runId, approval.runId);
  const count = plan(previous.guests).photos;
  assert.ok(previous.ownerApproved === true && previous.reportSuccess === true &&
    previous.secured === count && previous.ready === count && previous.backedUp === count &&
    previous.lost === 0 && previous.duplicates === 0 && previous.errors === 0,
    "Audit du palier précédent incomplet ou non validé.");
}

async function boundedRead(url, signal, budget, maxBytes) {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]), redirect: "error" });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("Lecture de recette refusée, HTTP " + response.status);
  }
  const contentLength = response.headers.get("content-length");
  const declared = contentLength !== null && !response.headers.get("content-encoding") ? Number(contentLength) : null;
  try {
    if (declared !== null) {
      assert.ok(declared <= maxBytes);
      budget.add(declared);
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
      if (declared === null) budget.add(chunk.length);
      length += chunk.length;
      if (length > (declared ?? maxBytes)) throw new Error("Réponse de recette trop volumineuse.");
      chunks.push(chunk);
    }
    if (declared !== null) assert.equal(length, declared);
    return Buffer.concat(chunks);
  } catch (error) {
    if (!response.body?.locked) await response.body?.cancel().catch(() => {});
    throw error;
  }
}

async function runGallery(approval, prior, controller, budget, report) {
  const { signal } = controller;
  const status = JSON.parse(await boundedRead(api + "/v1/gallery/status", signal, budget, 4096));
  assert.equal(status.opened, true, "Ouvrir la galerie relève d’un accord distinct. Le banc s’arrête si elle est verrouillée.");
  const allowed = new Set(prior.receipts.map(({ photoId }) => photoId));
  const times = [];
  const thumbnailTimes = [];
  try {
    await Promise.allSettled(Array.from({ length: approval.guests }, async (_, index) => {
      try {
        signal.throwIfAborted();
        const started = performance.now();
        const page = JSON.parse(await boundedRead(api + "/v1/photos?limit=20&guest=" +
          encodeURIComponent("OGLOAD " + approval.runId), signal, budget, 128 * 1024));
        assert.ok(page.photos.length && page.photos.every((row) =>
          allowed.has(row.id) && row.guestName.startsWith("OGLOAD " + approval.runId + "-")));
        times.push(performance.now() - started);
        const row = page.photos[index % page.photos.length];
        const target = new URL(row.thumbnailUrl);
        const path = target.pathname.slice(objectRoot.length);
        const prefix = "/derivatives/" + row.id + "/";
        assert.ok(path.startsWith(prefix) && /^\d+\/thumbnail\.webp$/.test(path.slice(prefix.length)));
        const read = performance.now();
        const tile = await boundedRead(checkSignedUrl(target, path), signal, budget, 2_000_000);
        assert.equal(tile.subarray(8, 12).toString(), "WEBP");
        thumbnailTimes.push(performance.now() - read);
      } catch (error) {
        controller.abort(error);
      }
    }));
    signal.throwIfAborted();
  } finally {
    report.gallery = { list: summary(times), thumbnails: summary(thumbnailTimes) };
  }
}

async function runUpload(approval, byGuest, controller, budget, report) {
  const resume = new Map();
  const times = [];
  const confirmations = [];
  let lastProgress = performance.now();
  const client = createClient({
    api, storageOrigin: storage, controller, errorRate: .05, maxAttempts: 8,
    checkPut(url, grant) {
      assert.match(grant, uuid);
      checkSignedUrl(url, "/stage/" + grant);
    },
    admitPut: budget.add,
    onReserved(photo, photoId, grant) {
      const receipt = resume.get(photo.key) ?? { idempotencyKey: photo.key, photoId, ...photo.proof, secured: false };
      assert.equal(receipt.photoId, photoId);
      if (grant) receipt.grant = grant;
      resume.set(photo.key, receipt);
    },
    onResponse(stage, status) {
      if (stage !== "confirm") return;
      const now = performance.now();
      confirmations.push({ status, now });
      while (confirmations.length && confirmations[0].now < now - 60_000) confirmations.shift();
      if (now - lastProgress > 25_000 && confirmations.length >= 20 &&
          confirmations.filter((sample) => sample.status === 429).length / confirmations.length > .20) {
        controller.abort(new Error("Confirmation saturée : trop de 429 et aucun nouvel original depuis 25 s."));
      }
    }
  });
  const began = performance.now();
  const checkProgress = setInterval(() => {
    console.log("Originaux sécurisés %d/%d", times.length, approval.maxPhotos);
    if (performance.now() - lastProgress > 65_000) controller.abort(new Error("Aucun nouvel original sécurisé depuis 65 s."));
  }, 5000);
  try {
    await uploadGuests(byGuest, client, controller, (photo, result) => {
      resume.get(photo.key).secured = true;
      times.push(result.elapsedMs);
      lastProgress = performance.now();
    }, { staggerMs: 40, pauseMs: 250 });
    assert.equal(times.length, approval.maxPhotos);
    await client.verifyReplay(byGuest[0][0], resume.get(byGuest[0][0].key).photoId);
  } finally {
    clearInterval(checkProgress);
    report.receipts = [...resume.values()];
    report.requests = client.metrics();
    report.upload = { secured: times.length, photoLatency: summary(times),
      photosPerMinute: round(times.length * 60_000 / (performance.now() - began)) };
  }
}

async function main(args) {
  const { values } = parseArgs({ args, options: {
    plan: { type: "boolean" }, simulate: { type: "boolean" }, execute: { type: "boolean" },
    guests: { type: "string", default: "5" }, mode: { type: "string", default: "upload" },
    approval: { type: "string" }, output: { type: "string" }, "stop-file": { type: "string" }
  } });
  if (values.plan || values.simulate) {
    assert.ok(!values.execute && !values.approval, "Un plan hors ligne ne prend aucune autorisation.");
    console.log(JSON.stringify(values.simulate ? prolongedVolumes.map((n) => prolonged(n)) : guestLevels.map(plan), null, 2));
    return;
  }
  assert.ok(values.execute && values.approval && values.output && values["stop-file"],
    "Mode réseau fermé. Utiliser --plan ou --simulate. Une exécution requiert --execute, une autorisation, un rapport et un fichier d’arrêt.");
  const guests = Number(values.guests);
  assert.ok(guestLevels.includes(guests) && ["upload", "gallery"].includes(values.mode));
  assert.ok(process.env.NODE_USE_ENV_PROXY !== "1" && !process.execArgv.includes("--use-env-proxy") &&
    !/(?:^|\s)--use-env-proxy(?:$|\s|=)/.test(process.env.NODE_OPTIONS ?? ""));
  assert.notEqual(resolve(values["stop-file"]), resolve(values.output), "Le rapport et le fichier d’arrêt doivent être distincts.");
  assert.ok(!existsSync(values["stop-file"]), "Arrêt demandé avant le départ.");
  const approvalPath = resolve(values.approval);
  const input = JSON.parse(readFileSync(approvalPath, "utf8"));
  const approval = validateApproval(input, { now: Date.now(), guests, mode: values.mode });
  const prior = checkedPrior(approval, dirname(approvalPath));
  const byGuest = approval.mode === "upload" ? makePhotos(await makeFixtures(), guests, approval.runId) : null;
  if (byGuest) assert.ok(byGuest.flat().reduce((sum, photo) => sum + photo.proof.sizeBytes, 0) <= approval.maxTransferBytes,
    "Plafond inférieur au poids des originaux.");
  validateApproval(approval, { now: Date.now(), guests, mode: values.mode });
  const report = { target: "scaleway", mode: approval.mode, runId: approval.runId, guests, success: false,
    startedAt: new Date().toISOString(), approvalExpiresAt: approval.expiresAt };
  writeFileSync(values.output, JSON.stringify(report) + "\n", { flag: "wx" });
  writeFileSync(join(dirname(approvalPath), "used-" + approval.runId + "-" + approval.mode), "", { flag: "wx" });
  const budget = transferBudget(approval.maxTransferBytes);
  const controller = new AbortController();
  const stop = () => controller.abort(new Error("Arrêt opérateur, délai atteint ou autorisation expirée."));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  const poll = setInterval(() => {
    if (existsSync(values["stop-file"]) || Date.now() >= time(approval.expiresAt)) stop();
  }, 100);
  const timer = setTimeout(stop, approval.maxSeconds * 1000);
  try {
    if (approval.mode === "gallery") await runGallery(approval, prior, controller, budget, report);
    else await runUpload(approval, byGuest, controller, budget, report);
    controller.signal.throwIfAborted();
    report.success = true;
  } catch (error) {
    const cause = controller.signal.reason ?? error;
    report.error = cause instanceof assert.AssertionError ? "Échec d’un contrôle d’intégrité ou de réponse." : cause.message;
    process.exitCode = 1;
  } finally {
    clearInterval(poll);
    clearTimeout(timer);
    process.removeListener("SIGINT", stop);
    process.removeListener("SIGTERM", stop);
    report.finishedAt = new Date().toISOString();
    report.transferBudgetBytes = budget.total();
    writeFileSync(values.output, JSON.stringify(report, null, 2) + "\n");
    console.log(report.success ? "Palier terminé, audit et approbation requis." : report.error);
  }
}

if (require.main === module) main(process.argv.slice(2)).catch((error) => { console.error(error.message); process.exitCode = 1; });

module.exports = { validateApproval, checkSignedUrl, transferBudget, checkedPrior };
