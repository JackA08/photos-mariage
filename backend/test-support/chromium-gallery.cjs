"use strict";

const assert = require("node:assert/strict");
const { mkdir } = require("node:fs/promises");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright-core");
const sharp = require("sharp");
const { body, browserFixture, json } = require("./browser-fixture.cjs");

async function main() {
  const capture = process.argv[2];
  if (capture) await mkdir(capture, { recursive: true });
  const contactSheet = process.argv[3];
  let fixtures;
  if (contactSheet) {
    const { width, height } = await sharp(contactSheet).metadata();
    const tile = { width: Math.floor(width / 2), height: Math.floor(height / 2) };
    fixtures = await Promise.all([0, 1, 2, 3].map((index) => sharp(contactSheet)
      .extract({ ...tile, left: index % 2 * tile.width, top: Math.floor(index / 2) * tile.height })
      .resize(600, 450, { fit: "cover" }).jpeg().toBuffer()));
  } else {
    fixtures = await Promise.all(["#6d4033", "#9d734d", "#61705b", "#b88964"].map((color) =>
      sharp({ create: { width: 300, height: 260, channels: 3, background: color } }).jpeg().toBuffer()));
  }
  let state = { opened: false, forcedLocked: false, opensAt: "2027-01-01T07:00:00.000Z" };
  const photos = Array.from({ length: 41 }, (_, index) => ({
    id: randomUUID(), fileName: `photo-${index}.jpg`, createdAt: new Date().toISOString(),
    guestName: index % 2 ? "Ada Test" : "Mina Test"
  }));
  const items = new Map(photos.map((photo, index) => [photo.id, index]));
  const key = randomUUID();
  const nonce = randomUUID();
  let withdrawals = 0;
  let token = null;
  let receivedVariant;
  let galleryGate;
  let releaseGallery;
  const fixture = await browserFixture({
    async handle(req, res, path) {
      const url = new URL(req.url, fixture.origin);
      if (path === "/v1/gallery/status") return json(res, state);
      if (path === `/v1/photos/${photos[0].id}/ownership` && req.headers["idempotency-key"] === key) {
        return json(res, { nonce });
      }
      if (path === `/v1/photos/${photos[0].id}/withdraw` && req.headers["idempotency-key"] === key) {
        assert.equal(JSON.parse(await body(req)).nonce, nonce);
        withdrawals++;
        res.writeHead(204).end();
        return true;
      }
      if (path === "/v1/photos") {
        await galleryGate;
        if (!state.opened) return json(res, { error: { code: "GALLERY_LOCKED" } }, 423);
        const guest = url.searchParams.get("guest")?.toLowerCase();
        const mine = url.searchParams.get("mine");
        const matches = photos.filter((photo) => (!guest || photo.guestName.toLowerCase().includes(guest)) &&
          (!mine || photo.guestName.toLowerCase() === mine.toLowerCase()));
        const offset = Number(url.searchParams.get("cursor") ?? 0);
        const page = matches.slice(offset, offset + 40);
        return json(res, { photos: page.map((photo) => ({ ...photo, thumbnailUrl: fixture.origin + "/objects/" + photo.id })),
          nextCursor: matches.length > offset + 40 ? String(offset + 40) : null });
      }
      if (path.endsWith("/access-url")) {
        if (!state.opened) return json(res, { error: { code: "GALLERY_LOCKED" } }, 423);
        receivedVariant = url.searchParams.get("variant");
        return json(res, { url: fixture.origin + "/objects/" + path.split("/")[3] + "?variant=" + receivedVariant,
          fileName: "photo.jpg", contentType: "image/jpeg" });
      }
      if (path.startsWith("/objects/")) {
        const headers = { "Content-Type": "image/jpeg", "Cache-Control": "no-store" };
        if (url.searchParams.get("variant") === "original") headers["Content-Disposition"] = "attachment; filename=photo.jpg";
        res.writeHead(200, headers).end(fixtures[items.get(path.split("/").pop()) % fixtures.length]);
        return true;
      }
      if (path === "/v1/admin/sessions") {
        const { password } = JSON.parse(await body(req));
        assert.equal(password, "local test password");
        token = randomUUID();
        return json(res, { token, expiresAt: new Date(Date.now() + 7200000) }, 201);
      }
      if (path.startsWith("/v1/admin/")) {
        assert.equal(req.headers.authorization, "Bearer " + token);
        if (path.endsWith("/current")) {
          token = null;
          res.writeHead(204).end();
          return true;
        }
        if (req.method === "PATCH") {
          const { opensAt } = JSON.parse(await body(req));
          assert.ok(["2027-01-01T07:00:00.000Z", "2027-05-01T06:30:00.000Z"].includes(opensAt));
          state = { opened: false, forcedLocked: false, opensAt };
        }
        if (path.endsWith("/open")) state = { ...state, opened: true, forcedLocked: false };
        if (path.endsWith("/lock")) state = { ...state, opened: false, forcedLocked: true };
        return json(res, { ...state, backup: { pending: 2, errors: 1, lastRun: null } });
      }
      return false;
    }
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    for (const [width, height] of [[320, 568], [390, 844], [430, 932], [1280, 800]]) {
      const mobile = width <= 430;
      const context = await browser.newContext({
        viewport: { width, height }, locale: "fr-FR", acceptDownloads: true, isMobile: mobile, hasTouch: mobile
      });
      const page = await context.newPage();
      const screenErrors = [];
      page.on("pageerror", (error) => screenErrors.push(error.message));
      const shot = async (name, screen = page) => {
        if (!capture || (width !== 390 && width !== 320)) return;
        const folder = width === 320 ? join(capture, "320x568") : capture;
        await mkdir(folder, { recursive: true });
        await screen.evaluate(() => document.fonts.ready);
        await screen.screenshot({ path: join(folder, name + ".png") });
      };
      const contentFits = async (screen = page) =>
        assert.equal(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      state.opened = false;
      state.forcedLocked = false;
      state.opensAt = "2027-01-01T07:00:00.000Z";
      await page.goto(fixture.origin);
      const shell = await page.evaluate(async () => {
        const { active } = await navigator.serviceWorker.ready;
        if (active.state !== "activated") await new Promise(resolve => active.addEventListener("statechange", resolve, { once: true }));
        const cache = await caches.open("photos-mariage-v2-23-sauvegarde");
        const files = await cache.keys();
        return active.state === "activated" && ["botanique.webp", "cmunrm.ttf", "GreatVibes-Regular.ttf"]
          .every((name) => files.some(({ url }) => url.endsWith("/assets/identite/" + name)));
      });
      assert.equal(shell, true);
      assert.equal(await page.evaluate(async () => {
        const fonts = await Promise.all([document.fonts.load('16px "CMU Serif"'), document.fonts.load('16px "Great Vibes"')]);
        return fonts.every((faces) => faces.some(({ status }) => status === "loaded"));
      }), true);
      await page.getByRole("button", { name: "Ajouter des photos" }).waitFor();
      await contentFits();
      await shot("01-accueil");
      await page.keyboard.press("Tab");
      assert.equal(await page.locator("[data-action='start']").evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press("Enter");
      assert.equal(await page.locator("#identification-title").evaluate((node) => node === document.activeElement), true);
      await contentFits();
      await page.locator("#identification-title").evaluate((node) => node.blur());
      await shot("02-identification");
      if (width === 390) {
        const cdp = await context.newCDPSession(page);
        await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 44, right: 12, bottom: 34, left: 12 } });
        assert.equal(await page.locator("#identification").evaluate((node) => getComputedStyle(node).paddingBottom), "34px");
        await contentFits();
        await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 0, right: 0, bottom: 0, left: 0 } });
        await page.setViewportSize({ width, height: 420 });
        await page.locator("#identification-title").focus();
        await page.keyboard.press("Tab");
        assert.equal(await page.locator("#prenom").evaluate((node) => node === document.activeElement), true);
        await page.locator("#nom").scrollIntoViewIfNeeded();
        await contentFits();
        await shot("02-identification-hauteur-reduite");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        assert.equal(await page.locator("#identityForm button").evaluate((node) =>
          node === document.activeElement && node.getBoundingClientRect().bottom <= innerHeight), true);
        await page.setViewportSize({ width, height });
      }
      await page.locator("#prenom").fill("Ada");
      await page.locator("#nom").fill("Test");
      await page.locator("#identityForm button").click();
      await page.getByRole("heading", { name: "Ajout des photos" }).waitFor();
      assert.equal(await page.locator("#camera").getAttribute("capture"), "environment");
      assert.equal(await page.locator("#phototheque").getAttribute("multiple"), "");
      await contentFits();
      await shot("03-ajout");
      await page.getByRole("button", { name: "Suivi des envois" }).click();
      await contentFits();
      await shot("04-suivi");
      await page.locator("#suivi [data-action=addition]").click();
      await page.locator("#application .retour-button").click();
      await page.getByRole("button", { name: "Voir la galerie" }).click();
      await page.getByText("01/01/2027 à 8H").waitFor();
      await contentFits();
      await shot("05-galerie-verrouillee");

      const admin = await context.newPage();
      await admin.goto(fixture.origin + "/?admin=1");
      await admin.locator("#adminPassword").fill("local test password");
      await admin.getByRole("button", { name: "Se connecter" }).click();
      await admin.locator("#adminDate").waitFor();
      await admin.getByText(/Sauvegarde à contrôler/).waitFor();
      assert.equal(await admin.locator("#adminDate").inputValue(), "2027-01-01T08:00");
      assert.equal(await admin.evaluate(() => Object.values(localStorage).some((value) => value.includes("local test password"))), false);
      await contentFits(admin);
      await shot("07-administration", admin);
      await admin.getByRole("button", { name: "Ouvrir maintenant" }).click();
      await admin.getByText("Galerie ouverte.").waitFor();

      await page.locator("#galerieVerrouillee .retour-button").click();
      galleryGate = new Promise((resolve) => { releaseGallery = resolve; });
      await page.getByRole("button", { name: "Voir la galerie" }).click();
      await page.getByText("Chargement des photos…").waitFor();
      releaseGallery();
      await page.waitForFunction(() => document.querySelectorAll(".gallery-item").length === 40);
      await page.locator(".gallery-item img").first().evaluate((image) => image.decode());
      await contentFits();
      await shot("06-galerie");
      await page.getByRole("button", { name: "Page suivante" }).click();
      await page.waitForFunction(() => document.querySelectorAll(".gallery-item").length === 1);
      await page.getByRole("button", { name: "Mes Photos" }).click();
      await page.waitForFunction(() => document.querySelectorAll(".gallery-item").length === 20);
      await shot("06-galerie-mes-photos");
      await page.locator("#rechercheGalerie").fill("Mina");
      await page.getByText("Aucune photo trouvée.").waitFor();
      await page.getByRole("button", { name: "Toutes les photos" }).click();
      await page.waitForFunction(() => document.querySelectorAll(".gallery-item").length === 21);
      const firstPhoto = page.locator(".gallery-item").first();
      await firstPhoto.focus();
      await page.keyboard.press("Enter");
      assert.equal(await page.getByRole("button", { name: "Fermer la photo" }).evaluate((node) => node === document.activeElement), true);
      await page.getByRole("button", { name: "Télécharger l’original" }).waitFor();
      assert.equal(receivedVariant, "consultation");
      assert.equal(await page.locator("#withdrawPhoto").isHidden(), true);
      const downloading = page.waitForEvent("download");
      await page.getByRole("button", { name: "Télécharger l’original" }).click();
      const downloaded = await downloading;
      assert.equal(downloaded.suggestedFilename(), "photo.jpg");
      assert.equal(receivedVariant, "original");
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal(await firstPhoto.evaluate((node) => node === document.activeElement), true);

      // Each private context starts without receipts. Simulate a durable upload, then local data loss.
      const receipt = (remove) => page.evaluate(({ id, key, remove }) => new Promise((resolve, reject) => {
        const open = indexedDB.open("PhotosInvitesDB", 3);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("receipts", "readwrite");
          const store = tx.objectStore("receipts");
          if (remove) store.delete(id);
          else store.put({ photoId: id, uploadId: key, status: "ready" });
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onabort = reject;
        };
      }), { id: photos[0].id, key, remove });
      await receipt(false);
      await firstPhoto.click();
      const withdraw = page.locator("#withdrawPhoto");
      await withdraw.waitFor();
      const before = withdrawals;
      page.once("dialog", dialog => dialog.dismiss());
      await withdraw.click();
      assert.equal(withdrawals, before);
      await receipt(true);
      page.once("dialog", dialog => dialog.accept());
      await withdraw.click();
      await page.getByText(/Retrait impossible/).waitFor();
      assert.equal(withdrawals, before);
      await page.keyboard.press("Escape");
      await receipt(false);
      await firstPhoto.click();
      page.once("dialog", dialog => dialog.accept());
      await withdraw.click();
      await page.getByRole("dialog").waitFor({ state: "hidden" });
      assert.equal(withdrawals, before + 1);

      await admin.getByRole("button", { name: "Reverrouiller la galerie" }).click();
      await admin.getByText("Galerie verrouillée.").waitFor();
      await page.getByRole("button", { name: "Actualiser" }).click();
      await page.getByText("L’heure de réouverture sera annoncée ici.").waitFor();
      await admin.locator("#adminDate").fill("2027-05-01T08:30");
      await admin.getByRole("button", { name: "Enregistrer la date" }).click();
      await admin.getByText("Date enregistrée.").waitFor();
      assert.equal(state.forcedLocked, false);
      await page.locator("#galerieVerrouillee .retour-button").click();
      await page.getByRole("button", { name: "Voir la galerie" }).click();
      await page.getByText("01/05/2027 à 8H30").waitFor();
      await admin.getByRole("button", { name: "Se déconnecter" }).click();
      await admin.getByText("Vous êtes déconnecté(e).").waitFor();
      assert.deepEqual(screenErrors, []);
      await context.close();
      console.log(`Chromium : parcours validé à ${width}×${height}.`);
    }
  } finally {
    // Release a pending fixture request even if the loading assertion fails.
    releaseGallery?.();
    await browser.close();
    await fixture.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
