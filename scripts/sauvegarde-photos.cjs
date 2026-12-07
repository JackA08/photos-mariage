"use strict";

const { createHash, randomUUID } = require("node:crypto");
const { createReadStream, createWriteStream } = require("node:fs");
const fs = require("node:fs/promises");
const path = require("node:path");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { emitKeypressEvents } = require("node:readline");

const manifestName = "manifeste-originaux.json";
const reportName = "rapport-sauvegarde.json";
const maxPhotoBytes = 52_428_800;
const workers = 3;

function address(value) {
  const url = new URL(value);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
    throw new Error("Utilisez une adresse HTTPS (HTTP est permis uniquement en local).");
  }
  return url;
}

function requestError(status, code) {
  return Object.assign(new Error(`Requête refusée (HTTP ${status}).`), { status, code });
}

async function jsonRequest(url, options = {}) {
  const result = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(30_000) });
  if (!result.ok) {
    const data = await result.json().catch(() => null);
    throw requestError(result.status, data?.error?.code);
  }
  if (result.status !== 204) return result.json();
}

function authenticate(api, password) {
  let session;
  let inFlight;
  return {
    async request(resource, method = "GET") {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!session || Date.parse(session.expiresAt) < Date.now() + 15_000) {
          inFlight ??= jsonRequest(new URL("/v1/admin/sessions", api), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password })
          }).then((result) => { session = result; }).finally(() => { inFlight = null; });
          await inFlight;
        }

        const token = session.token;
        try {
          return await jsonRequest(new URL(resource, api), {
            method, headers: { Authorization: "Bearer " + token }
          });
        } catch (error) {
          if (error.status !== 401 || attempt !== 0) throw error;
          if (session?.token === token) session = null;
        }
      }
    },
    async revoke() {
      if (!session) return;
      await jsonRequest(new URL("/v1/admin/sessions/current", api), {
        method: "DELETE", headers: { Authorization: "Bearer " + session.token }
      }).catch(() => {});
      session = null;
    }
  };
}

function cleanComponent(value, limit, fallback) {
  let clean = String(value).normalize("NFC").replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, "_")
    .trim().replace(/[. ]+$/, "");
  clean = Array.from(clean).slice(0, limit).join("").replace(/[. ]+$/, "");
  if (!clean || clean === "." || clean === "..") return fallback;
  if (/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(clean)) clean = "_" + clean;
  return clean;
}

function validateEntry(entry) {
  if (!entry || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(entry.photoId) ||
      !/^[0-9a-f]{64}$/.test(entry.sha256) || !Number.isSafeInteger(entry.sizeBytes) ||
      entry.sizeBytes < 1 || entry.sizeBytes > maxPhotoBytes ||
      ![entry.fileName, entry.firstName, entry.lastName].every((field) => typeof field === "string" && field.isWellFormed())) {
    throw new Error("Le manifeste contient une entrée invalide.");
  }
}

function relativePhoto(entry) {
  const guest = cleanComponent(`${entry.firstName} ${entry.lastName}`, 45, "Invité");
  const suffix = path.extname(entry.fileName);
  const ext = /^\.[a-z0-9]{1,10}$/i.test(suffix) ? suffix : "";
  const stem = ext ? entry.fileName.slice(0, -ext.length) : entry.fileName;
  return ["Originaux", guest, entry.photoId, cleanComponent(stem, 70, "Photo") + ext];
}

function verifyManifest(manifest) {
  if (manifest.version !== 1 || !Array.isArray(manifest.originals) || !manifest.totals ||
      typeof manifest.snapshot !== "string") throw new Error("Format de manifeste invalide.");
  let total = 0;
  const seen = new Set();
  for (const entry of manifest.originals) {
    validateEntry(entry);
    if (seen.has(entry.photoId)) throw new Error("Un identifiant est répété dans le manifeste.");
    seen.add(entry.photoId);
    total += entry.sizeBytes;
  }
  if (seen.size !== manifest.totals.count || total !== manifest.totals.bytes) {
    throw new Error("La liste ne correspond pas au nombre ou au volume attendu. Relancez l’inventaire.");
  }
  return manifest;
}

async function loadInventory(client) {
  let cursor;
  let snapshot;
  let totals;
  const originals = [];

  do {
    const query = new URLSearchParams({ limit: "500" });
    if (snapshot) query.set("snapshot", snapshot);
    if (cursor) query.set("cursor", cursor);
    const page = await client.request("/v1/admin/backup?" + query);
    snapshot ??= page.snapshot;
    totals ??= page.totals;
    if (page.snapshot !== snapshot || !totals || !Array.isArray(page.originals) ||
        (page.nextCursor && page.nextCursor === cursor)) {
      throw new Error("L’inventaire a changé pendant sa lecture.");
    }
    cursor = page.nextCursor;
    originals.push(...page.originals);
    if (originals.length > totals.count) throw new Error("L’inventaire dépasse le total attendu. Relancez le téléchargement.");
  } while (cursor);

  return verifyManifest({ version: 1, snapshot, totals, originals });
}

async function statOrMissing(file) {
  try {
    return await fs.lstat(file);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function ensureSafeDirectory(root, parts, create) {
  let directory = root;
  for (const part of parts) {
    directory = path.join(directory, part);
    if (create) {
      await fs.mkdir(directory, { mode: 0o700 }).catch((error) => {
        if (error.code !== "EEXIST") throw error;
      });
    }
    const stat = await statOrMissing(directory);
    if (!stat && !create) return null;
    if (!stat?.isDirectory() || stat.isSymbolicLink()) throw new Error("Dossier de sauvegarde non valide.");
  }
  return directory;
}

async function checkLocal(file, entry) {
  const info = await statOrMissing(file);
  if (!info) return "manquant";
  if (!info.isFile() || info.isSymbolicLink()) throw new Error("Le chemin de sauvegarde ne désigne pas un fichier ordinaire.");
  if (info.size !== entry.sizeBytes) return "corrompu";
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex") === entry.sha256 ? "valide" : "corrompu";
}

async function downloadFile(client, entry, destination) {
  const partial = path.join(path.dirname(destination), `.${randomUUID()}.part`);
  let finished = false;

  try {
    const grant = await client.request(`/v1/admin/backup/${entry.photoId}/access-url`);
    const url = address(grant.url);
    const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(180_000) });
    if (!response.ok || !response.body) {
      if (response.status === 404) throw Object.assign(new Error("Objet absent du stockage."), { status: 404 });
      throw requestError(response.status);
    }
    const digest = createHash("sha256");
    let size = 0;
    const verify = new Transform({
      transform(chunk, _encoding, callback) {
        size += chunk.length;
        if (size > entry.sizeBytes) {
          callback(Object.assign(new Error("L’objet distant dépasse la taille attendue."), { mismatch: true }));
          return;
        }
        digest.update(chunk);
        callback(null, chunk);
      }
    });
    await pipeline(Readable.fromWeb(response.body), verify, createWriteStream(partial, { flags: "wx", mode: 0o600 }));
    if (size !== entry.sizeBytes || digest.digest("hex") !== entry.sha256) {
      throw Object.assign(new Error("L’empreinte ou la taille de l’objet distant ne correspond pas."), { mismatch: true });
    }

    const output = await fs.open(partial, "r+");
    try {
      await output.sync();
    } finally {
      await output.close();
    }

    // Preserve any existing file. A corrupted copy remains available for review.
    if (await statOrMissing(destination)) {
      await fs.rename(destination, destination + ".invalide-" + randomUUID());
    }
    await fs.rename(partial, destination);
    finished = true;
  } finally {
    if (!finished) await fs.unlink(partial).catch(() => {});
  }
}

async function atomicFile(root, basename, content) {
  const file = path.join(root, basename);
  const temp = path.join(root, `.${randomUUID()}.json`);
  try {
    await fs.writeFile(temp, content, { flag: "wx", mode: 0o600 });
    await fs.rename(temp, file);
  } finally {
    await fs.unlink(temp).catch(() => {});
  }
}

function atomicJson(root, name, value) {
  return atomicFile(root, name, JSON.stringify(value, null, 2) + "\n");
}

function metadataCsv(manifest) {
  const csv = (raw) => {
    let value = String(raw ?? "");
    if (typeof raw === "string" && /^[\s]*[=+@-]/.test(value)) value = "'" + value;
    return '"' + value.replaceAll('"', '""') + '"';
  };
  const labels = ["Identifiant", "Prénom", "Nom", "Nom du fichier", "Octets", "SHA-256",
    "Type", "Réservation", "Stocké le", "Ancienne compression", "Chemin relatif"];
  const lines = manifest.originals.map((row) => [row.photoId, row.firstName, row.lastName, row.fileName,
    row.sizeBytes, row.sha256, row.contentType, row.createdAt, row.storedAt,
    row.legacyCompressed ? "Oui" : "Non", relativePhoto(row).join("/")].map(csv).join(";"));
  return "\uFEFF" + [labels.map(csv).join(";"), ...lines].join("\r\n") + "\r\n";
}

async function backup({ api, password, destination, verifyOnly = false, log = console.log }) {
  const root = path.resolve(destination);
  if (!verifyOnly) await fs.mkdir(root, { recursive: true, mode: 0o700 });
  const dir = await fs.lstat(root);
  if (!dir.isDirectory() || dir.isSymbolicLink()) throw new Error("Choisissez un dossier ordinaire sur le support de sauvegarde.");
  const client = verifyOnly ? null : authenticate(address(api), password);
  try {
    const manifest = client ? await loadInventory(client)
      : verifyManifest(JSON.parse(await fs.readFile(path.join(root, manifestName), "utf8")));
    if (client) {
      await atomicJson(root, manifestName, manifest);
      await atomicFile(root, "inventaire-originaux.csv", metadataCsv(manifest));
    }

    let index = 0;
    let validCount = 0;
    let validBytes = 0;
    let recoveredCount = 0;
    const failures = [];
    async function worker() {
      while (index < manifest.originals.length) {
        const entry = manifest.originals[index++];
        const components = relativePhoto(entry);
        const fileName = components.pop();
        let status = "manquant";
        try {
          const directory = await ensureSafeDirectory(root, components, !!client);
          if (directory) {
            const file = path.join(directory, fileName);
            status = await checkLocal(file, entry);
            if (client && status !== "valide") {
              try {
                await downloadFile(client, entry, file);
              } catch (error) {
                if (error.status === 404 || error.mismatch) throw error;
                // Obtain a new authorization for one transient failure.
                await downloadFile(client, entry, file);
              }
              status = "valide";
              recoveredCount++;
            }
          }
        } catch (error) {
          if (error.mismatch) status = "corrompu";
          else if (error.status === 404) status = "manquant";
          failures.push({ photoId: entry.photoId, fileName: entry.fileName, status,
            error: error.mismatch ? "objet_distant_invalide" : error.status === 404 ? "objet_distant_absent" : "lecture_ou_écriture_interrompue" });
          continue;
        }
        if (status === "valide") {
          validCount++;
          validBytes += entry.sizeBytes;
          if (validCount % 100 === 0) log(`${validCount} originaux vérifiés.`);
        } else {
          failures.push({ photoId: entry.photoId, fileName: entry.fileName, status });
        }
      }
    }

    await Promise.all(Array.from({ length: workers }, () => worker()));
    const currentTotals = client ? await client.request("/v1/admin/backup?limit=1").then((result) => result.totals)
      .catch(() => null) : null;
    const completeSnapshot = failures.length === 0 && validCount === manifest.totals.count && validBytes === manifest.totals.bytes;
    const inventoryUnchanged = !!currentTotals && currentTotals.count === manifest.totals.count &&
      currentTotals.bytes === manifest.totals.bytes;
    const report = { checkedAt: new Date().toISOString(), snapshot: manifest.snapshot,
      completeSnapshot, checkedLatestInventory: !!currentTotals, inventoryUnchanged,
      expectedCount: manifest.totals.count, expectedBytes: manifest.totals.bytes, validCount, validBytes,
      downloadedCount: recoveredCount,
      pendingReservations: currentTotals?.pendingReservations ?? manifest.totals.pendingReservations,
      originalsWithoutDerivatives: currentTotals?.originalsWithoutDerivatives ?? manifest.totals.originalsWithoutDerivatives,
      failures };
    await atomicJson(root, reportName, report);
    log(`${validCount}/${report.expectedCount} originaux valides (${validBytes} octets).`);
    if (client && !inventoryUnchanged) log("L’inventaire final diffère ou reste indisponible. Relancez le téléchargement.");
    if (report.pendingReservations) log(`${report.pendingReservations} réservation(s) sans original confirmé à examiner.`);
    return report;
  } finally {
    await client?.revoke();
  }
}

function readPassword() {
  if (!process.stdin.isTTY) {
    return Promise.reject(new Error("Ouvrez un terminal interactif pour saisir le mot de passe sans l’afficher."));
  }
  const input = process.stdin;
  emitKeypressEvents(input);
  const raw = input.isRaw;
  return new Promise((resolve, reject) => {
    let password = "";
    process.stdout.write("Mot de passe administrateur (masqué) : ");
    function onKey(text, key) {
      if (key.name === "return" || (key.ctrl && key.name === "c")) {
        input.off("keypress", onKey);
        input.setRawMode(raw);
        input.pause();
        process.stdout.write("\n");
        if (key.name === "return" && password) resolve(password);
        else reject(new Error("Saisie interrompue."));
      } else if (key.name === "backspace") {
        password = Array.from(password).slice(0, -1).join("");
      } else if (!key.ctrl && !key.meta && text && Buffer.byteLength(password + text) <= 1024) {
        password += text;
      }
    }
    input.on("keypress", onKey);
    input.setRawMode(true);
    input.resume();
  });
}

async function main([command, first, second, ...extra]) {
  const download = command === "telecharger" && first && second && !extra.length;
  const verify = command === "verifier" && first && !second && !extra.length;
  if (!download && !verify) {
    throw new Error("Utilisation : sauvegarde-photos.cjs telecharger URL_API DOSSIER, ou sauvegarde-photos.cjs verifier DOSSIER");
  }
  const report = await backup(download
    ? { api: first, destination: second, password: await readPassword() }
    : { destination: first, verifyOnly: true });

  if (!report.completeSnapshot || (download && !report.inventoryUnchanged)) process.exitCode = 2;
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`Sauvegarde interrompue. ${error.code === "ENOENT" ? "Dossier ou manifeste introuvable." : error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { backup, relativePhoto };
