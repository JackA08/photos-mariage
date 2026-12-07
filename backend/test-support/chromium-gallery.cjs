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
  const fixtures = await Promise.all(["#6d4033", "#9d734d", "#61705b", "#b88964"].map((color) =>
    sharp({ create: { width: 300, height: 260, channels: 3, background: color } }).jpeg().toBuffer()));
  let state = { opened: false, forcedLocked: false, opensAt: "2027-01-01T07:00:00.000Z" };
  const photos = Array.from({ length: 41 }, (_, index) => ({
    id: randomUUID(), fileName: `photo-${index}.jpg`, createdAt: new Date().toISOString(),
    guestName: index % 2 ? "Ada Test" : "Mina Test"
  }));
  const items = new Map(photos.map((photo, index) => [photo.id, index]));
  let token = null;
  let receivedVariant;
  const fixture = await browserFixture({
    async handle(req, res, path) {
      const url = new URL(req.url, fixture.origin);
      if (path === "/v1/gallery/status") return json(res, state);
      if (path === "/v1/photos") {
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
          assert.equal(opensAt, "2027-05-01T06:30:00.000Z");
          state = { opened: false, forcedLocked: false, opensAt };
        }
        if (path.endsWith("/open")) state = { ...state, opened: true, forcedLocked: false };
        if (path.endsWith("/lock")) state = { ...state, opened: false, forcedLocked: true };
        return json(res, state);
      }
      return false;
    }
  });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    for (const [width, height] of [[320, 568], [390, 844], [430, 932]]) {
      const context = await browser.newContext({ viewport: { width, height }, locale: "fr-FR", acceptDownloads: true });
      const page = await context.newPage();
      const shot = (name) => capture && width === 390 ? page.screenshot({ path: join(capture, name + ".png") }) : Promise.resolve();
      const contentFits = async () => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      state.opened = false;
      state.forcedLocked = false;
      state.opensAt = "2027-01-01T07:00:00.000Z";
      await page.goto(fixture.origin);
      await page.getByRole("button", { name: "Ajouter des photos" }).waitFor();
      await contentFits();
      await shot("01-accueil");
      await page.getByRole("button", { name: "Ajouter des photos" }).click();
      await page.locator("#prenom").fill("Ada");
      await page.locator("#nom").fill("Test");
      await contentFits();
      await shot("02-identification");
      await page.locator("#identityForm button").click();
      await page.getByRole("heading", { name: "Ajout des photos" }).waitFor();
      assert.equal(await page.locator("#camera").getAttribute("capture"), "environment");
      assert.equal(await page.locator("#phototheque").getAttribute("multiple"), "");
      await contentFits();
      await shot("03-ajout");
      await page.getByRole("button", { name: "Suivi des envois" }).click();
      await contentFits();
      await shot("04-suivi");
      await page.locator("#suivi .retour-button").click();
      await page.locator("#application .retour-button").click();
      await page.getByRole("button", { name: "Voir la galerie" }).click();
      await page.getByText("01/01/2027 à 8H").waitFor();
      await contentFits();
      await shot("05-galerie-verrouillee");

      const admin = await context.newPage();
      await admin.goto(fixture.origin + "/?admin=1");
      await admin.locator("#adminPassword").fill("local test password");
      await admin.getByRole("button", { name: "Se connecter" }).click();
      await admin.locator("#adminDate").fill("2027-05-01T08:30");
      await admin.getByRole("button", { name: "Enregistrer la date" }).click();
      await admin.getByText("Date enregistrée.").waitFor();
      assert.equal(await admin.evaluate(() => Object.values(localStorage).some((value) => value.includes("local test password"))), false);
      if (capture && width === 390) await admin.screenshot({ path: join(capture, "08-administration.png") });
      await admin.getByRole("button", { name: "Ouvrir maintenant" }).click();
      await admin.getByText("Galerie ouverte.").waitFor();

      await page.locator("#galerieVerrouillee .retour-button").click();
      await page.getByRole("button", { name: "Voir la galerie" }).click();
      await page.waitForFunction(() => document.querySelectorAll(".gallery-item").length === 40);
      await page.locator(".gallery-item img").first().evaluate((image) => image.decode());
      await contentFits();
      await shot("06-galerie");
      await page.getByRole("button", { name: "Page suivante" }).click();
      await page.waitForFunction(() => document.querySelectorAll(".gallery-item").length === 1);
      await page.getByRole("button", { name: "Mes Photos" }).click();
      await page.waitForFunction(() => document.querySelectorAll(".gallery-item").length === 20);
      await shot("07-mes-photos");
      await page.locator("#rechercheGalerie").fill("Mina");
      await page.getByText("Aucune photo trouvée.").waitFor();
      await page.getByRole("button", { name: "Toutes les photos" }).click();
      await page.waitForFunction(() => document.querySelectorAll(".gallery-item").length === 21);
      await page.locator(".gallery-item").first().click();
      await page.getByRole("button", { name: "Télécharger l’original" }).waitFor();
      assert.equal(receivedVariant, "consultation");
      const downloading = page.waitForEvent("download");
      await page.getByRole("button", { name: "Télécharger l’original" }).click();
      const downloaded = await downloading;
      assert.equal(downloaded.suggestedFilename(), "photo.jpg");
      assert.equal(receivedVariant, "original");
      await page.keyboard.press("Escape");

      await admin.getByRole("button", { name: "Reverrouiller la galerie" }).click();
      await admin.getByText("Galerie verrouillée.").waitFor();
      await page.getByRole("button", { name: "Actualiser" }).click();
      await page.getByText("L’heure de réouverture sera annoncée ici.").waitFor();
      await admin.getByRole("button", { name: "Se déconnecter" }).click();
      await admin.getByText("Vous êtes déconnecté(e).").waitFor();
      await context.close();
    }
    console.log("Chromium : parcours galerie et administration à 320×568, 390×844 et 430×932.");
  } finally {
    await browser.close();
    await fixture.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
