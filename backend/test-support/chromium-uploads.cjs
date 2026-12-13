"use strict";

const assert = require("node:assert/strict");
const { createHash, randomUUID } = require("node:crypto");
const { chromium } = require("playwright-core");
const sharp = require("sharp");
const { body, browserFixture, json } = require("./browser-fixture.cjs");

async function checkGas(browser, png) {
  const submitted = [];
  const fixture = await browserFixture({
    adapter: "gas",
    async handle(req, res, path) {
      if (path !== "/" || req.method !== "POST") return false;
      assert.equal(req.headers["content-type"], "text/plain;charset=utf-8");
      const payload = JSON.parse(await body(req));
      assert.ok(payload.photos.length <= 5 && payload.photos.length > 0);
      submitted.push(...payload.photos);
      return json(res, { ok: true });
    }
  });
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.goto(fixture.origin);
    await page.getByRole("button", { name: "Ajouter des photos" }).click();
    await page.locator("#prenom").fill("Ada");
    await page.locator("#nom").fill("Test");
    await page.locator("#identityForm button").click();
    await page.locator("#phototheque").setInputFiles(Array.from({ length: 6 }, (_, index) =>
      ({ name: `legacy-${index}.png`, mimeType: "image/png", buffer: png })));
    await page.waitForFunction(() => document.getElementById("envoyees").textContent === "6");
    assert.equal(submitted.length, 6);
    for (const photo of submitted) {
      assert.match(photo.nom, /\.jpg$/);
      assert.match(photo.data, /^data:image\/jpeg;base64,/);
    }
    console.log("Chromium : format, compression et gestion des lots Apps Script simulés.");
  } finally {
    await context.close();
    await fixture.close();
  }
}

async function run() {
  const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: "blue" } }).png().toBuffer();
  const url = `data:image/png;base64,${png.toString("base64")}`;
  const reservations = new Map();
  let puts = 0;
  let activePuts = 0;
  let highWater = 0;
  let acceptProof = false;
  let interrupted = false;
  let lostAcknowledgement = false;
  let conditionalRefusals = 0;
  let releaseProgressCheck;
  const progressChecked = new Promise((resolve) => { releaseProgressCheck = resolve; });
  const fixture = await browserFixture({
    async handle(req, res, path) {
      if (path === "/v1/photos/uploads") {
        const input = JSON.parse(await body(req));
        const key = req.headers["idempotency-key"];
        assert.equal(input.idempotencyKey, key);
        for (const value of reservations.values()) {
          if (value.key === key) return json(res, value.reply);
        }
        const photoId = randomUUID();
        const reply = { photoId, uploadGrantId: randomUUID(), uploadUrl: fixture.origin + "/objects/" + photoId,
          uploadHeaders: { "Content-Type": input.original.contentType, "If-None-Match": "*" }, durable: false };
        reservations.set(photoId, { key, input, reply });
        return json(res, reply, 201);
      }
      if (path.startsWith("/objects/") && req.method === "PUT") {
        puts++;
        activePuts++;
        highWater = Math.max(highWater, activePuts);
        const row = reservations.get(path.split("/").pop());
        if (row.input.original.fileName === "original-0.png" && !interrupted) {
          interrupted = true;
          req.once("data", () => req.socket.destroy());
          activePuts--;
          return true;
        }
        assert.equal(req.headers["if-none-match"], "*");
        if (row.bytes) {
          await body(req);
          conditionalRefusals++;
          activePuts--;
          res.writeHead(412).end();
          return true;
        }
        row.bytes = await body(req);
        assert.equal(Number(req.headers["content-length"]), row.input.original.sizeBytes);
        if (row.input.original.fileName === "original-1.png" && !lostAcknowledgement) {
          lostAcknowledgement = true;
          activePuts--;
          req.socket.destroy();
          return true;
        }
        if (acceptProof) await progressChecked;
        activePuts--;
        res.writeHead(200).end();
        return true;
      }
      if (path.endsWith("/confirm")) {
        const id = path.split("/")[3];
        const row = reservations.get(id);
        const digest = createHash("sha256").update(row.bytes).digest("hex");
        const confirm = JSON.parse(await body(req));
        assert.equal(req.headers["idempotency-key"], row.key);
        assert.equal(confirm.sha256, digest);
        return json(res, { photoId: id, status: "stored", durable: true,
          sha256: acceptProof ? digest : "0".repeat(64), sizeBytes: row.bytes.length });
      }
      if (path.endsWith("/processing")) return json(res, { status: "ready", durable: true });
      return false;
    }
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await page.route(fixture.origin + "/seed", (route) => route.fulfill({ contentType: "text/html", body: "<title>Seed</title>" }));
    await page.goto(fixture.origin + "/seed");
    await page.evaluate((legacy) => new Promise((resolve, reject) => {
      const open = indexedDB.open("PhotosInvitesDB", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("photos", { keyPath: "id", autoIncrement: true });
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("photos", "readwrite");
        tx.objectStore("photos").add({ photo: legacy, nom: "ancienne.png", prenom: "Ada", nomUtilisateur: "Test" });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => reject(tx.error);
      };
      open.onerror = () => reject(open.error);
    }), url);
    await page.goto(fixture.origin);
    await page.getByRole("button", { name: "Ajouter des photos" }).click();
    await page.locator("#prenom").fill("Ada");
    await page.locator("#nom").fill("Test");
    await page.locator("#identification button.start-button").click();
    await page.waitForFunction(() => /déjà compressée/.test(document.querySelector("#uploadDetails").textContent));
    await page.waitForFunction(() => /photo est conservée/.test(document.querySelector("#info").textContent));
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);
    await page.locator("#application").waitFor();
    await page.locator("#phototheque").setInputFiles(Array.from({ length: 4 }, (_, n) =>
      ({ name: `original-${n}.png`, mimeType: "image/png", buffer: png })));
    await page.waitForFunction(() => document.querySelector("#attente").textContent === "5");
    assert.equal(puts, 1);
    await page.reload();
    await page.waitForFunction(() => document.querySelector("#attente").textContent === "5");
    await page.locator("#application").waitFor();
    await page.getByRole("button", { name: "Suivi des envois" }).click();
    await page.getByText("Hors connexion", { exact: false }).filter({ visible: true }).waitFor();
    acceptProof = true;
    await context.setOffline(false);
    await page.locator("#uploadMeter").waitFor();
    const percentage = await page.locator("#uploadProgress").evaluate((progress) => Math.floor(progress.position * 100));
    assert.equal(await page.locator("#uploadPercent").textContent(), percentage + " %");
    if (process.argv[2]) await page.screenshot({ path: process.argv[2] });
    releaseProgressCheck();
    await page.waitForFunction(() => document.querySelector("#attente").textContent === "0", undefined, { timeout: 25_000 });
    assert.equal(highWater, 1);
    assert.equal(interrupted, true);
    assert.equal(lostAcknowledgement, true);
    assert.ok(conditionalRefusals >= 1);
    assert.equal(puts, 7);
    assert.equal(reservations.size, 5);
    const receipts = await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open("PhotosInvitesDB", 3);
      open.onsuccess = () => {
        const db = open.result;
        const read = db.transaction("receipts").objectStore("receipts").getAll();
        read.onsuccess = () => { db.close(); resolve(read.result); };
        read.onerror = reject;
      };
      open.onerror = reject;
    }));
    assert.equal(receipts.length, 5);
    assert.ok(receipts.every(r => reservations.get(r.photoId)?.key === r.uploadId));
    for (const row of reservations.values()) assert.deepEqual(row.bytes, png);
    assert.equal([...reservations.values()].filter((row) => row.input.legacyCompressed).length, 1);
    console.log("Chromium : migration préservée, preuve incorrecte refusée, hors ligne et rechargement, progression mesurée, reprise et PUT séquentiels et conservation des reçus.");
    await context.close();
    await checkGas(browser, png);
  } finally {
    releaseProgressCheck();
    await browser.close();
    await fixture.close();
  }
}

run().catch((error) => { console.error(error); process.exitCode = 1; });
