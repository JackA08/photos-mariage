"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { randomUUID } = require("node:crypto");
const { mkdtemp, readFile, writeFile, rm, cp, readdir } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createApp } = require("../src/app");
const { passwordHash } = require("../src/admin");
const { sha256 } = require("../src/http");
const { backup, relativePhoto } = require("../../scripts/sauvegarde-photos.cjs");
const { databaseUrl, localDatabase, memoryStorage, serve } = require("../test-support/local-services");

test("portable paths preserve normal names and isolate collisions by photo ID", () => {
  const id = randomUUID();
  const entry = { photoId: id, firstName: "Ada", lastName: "Lovelace", fileName: "Été.heic" };
  assert.deepEqual(relativePhoto(entry), ["Originaux", "Ada Lovelace", id, "Été.heic"]);
  assert.equal(relativePhoto({ ...entry, fileName: "CON.jpg" }).at(-1), "_CON.jpg");
  assert.notDeepEqual(relativePhoto(entry), relativePhoto({ ...entry, photoId: randomUUID() }));
});

test("backup inventories stored and rejected originals, detects damage and resumes only invalid files",
  { skip: !databaseUrl }, async (t) => {
    const pool = await localDatabase(t);
    const storage = memoryStorage();
    const password = "Mot de passe synthétique";
    const dir = await mkdtemp(join(tmpdir(), "og-backup-test-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const objectApp = express();
    const accesses = [];
    objectApp.get("/local/:id", (request, response) => {
      const file = storage.objects.get(`originals/${request.params.id}`);
      accesses.push(request.params.id);
      if (!file) return response.status(404).end();
      response.type("application/octet-stream").send(file);
    });
    const objectOrigin = await serve(t, objectApp);
    storage.signRead = async (key) => objectOrigin + "/local/" + key.split("/").at(-1);
    const api = await serve(t, createApp({ pool, storage, adminPasswordHash: await passwordHash(password),
      corsOrigins: ["https://photos.example"] }));
    const sample = Buffer.from("original de synthèse");
    const entryId = randomUUID();
    const otherId = randomUUID();
    for (const [id, status] of [[entryId, "stored"], [otherId, "rejected"]]) {
      await pool.query(`
        INSERT INTO photos (id, idempotency_key, request_fingerprint_sha256, guest_first_name,
          guest_last_name, guest_search_key, status, original_object_key, original_sha256, original_size_bytes,
          original_mime_type, original_stored_at, original_file_name, expected_sha256,
          expected_size_bytes, expected_mime_type)
        VALUES ($1,$2,$3,'Ada','Test','ada test',$4,$5,$3,$6,'image/jpeg',now() - interval '1 second',
          'même nom.jpg',$3,$6,'image/jpeg')
      `, [id, randomUUID(), sha256(sample), status, `originals/${id}`, sample.length]);
      storage.objects.set(`originals/${id}`, sample);
    }
    await pool.query(`INSERT INTO photos (idempotency_key, request_fingerprint_sha256,
      guest_first_name, guest_last_name, guest_search_key) VALUES ($1,$2,'A','B','a b')`, [randomUUID(), sha256(sample)]);
    assert.equal((await fetch(api + "/v1/admin/backup")).status, 401);

    const destination = join(dir, "copie-A");
    const args = { api, password, destination, log: () => {} };
    const saved = await backup(args);
    assert.deepEqual([saved.validCount, saved.validBytes, saved.downloadedCount], [2, sample.length * 2, 2]);
    assert.equal(saved.pendingReservations, 1);
    assert.equal(saved.originalsWithoutDerivatives, 1);
    assert.equal(saved.completeSnapshot && saved.inventoryUnchanged, true);
    assert.equal(accesses.length, 2);
    const manifest = JSON.parse(await readFile(join(destination, "manifeste-originaux.json"), "utf8"));
    assert.ok(manifest.originals.every((entry) => !entry.url));
    assert.match(await readFile(join(destination, "inventaire-originaux.csv"), "utf8"), /même nom\.jpg/);
    const entry = manifest.originals.find((photo) => photo.photoId === entryId);
    const path = relativePhoto(entry);
    const affected = join(destination, ...path);
    await writeFile(affected, Buffer.alloc(sample.length, 2));
    const verification = await backup({ destination, verifyOnly: true, log: () => {} });
    assert.equal(verification.completeSnapshot, false);
    assert.equal(verification.failures[0].status, "corrompu");
    const resumed = await backup(args);
    assert.equal(resumed.downloadedCount, 1);
    assert.equal(accesses.at(-1), entryId);
    assert.equal(accesses.length, 3);
    assert.deepEqual(await readFile(affected), sample);
    const files = await readdir(join(destination, ...path.slice(0, -1)));
    assert.ok(files.some((name) => name.includes(".invalide-")));

    const second = join(dir, "copie-B");
    await cp(destination, second, { recursive: true });
    const independent = await backup({ destination: second, verifyOnly: true, log: () => {} });
    assert.equal(independent.completeSnapshot, true);
    assert.equal(independent.validBytes, sample.length * 2);

    storage.objects.delete(`originals/${entryId}`);
    const missing = await backup({ ...args, destination: join(dir, "copie-C") });
    assert.equal(missing.completeSnapshot, false);
    assert.equal(missing.failures[0].status, "manquant");

    const login = await fetch(api + "/v1/admin/sessions", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password })
    });
    const { token } = await login.json();
    const headers = { Authorization: "Bearer " + token };
    const first = await (await fetch(api + "/v1/admin/backup?limit=1", { headers })).json();
    assert.equal(first.originals.length, 1);
    const next = new URL("/v1/admin/backup", api);
    next.searchParams.set("limit", 1);
    next.searchParams.set("cursor", first.nextCursor);
    next.searchParams.set("snapshot", first.snapshot);
    const page = await (await fetch(next, { headers })).json();
    assert.equal(page.originals.length, 1);
    assert.notEqual(page.originals[0].photoId, first.originals[0].photoId);
    assert.equal(page.nextCursor, null);
  });
