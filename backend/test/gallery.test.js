"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { fileDisposition } = require("../src/gallery");
const { databaseUrl, localDatabase, memoryStorage, serve } = require("../test-support/local-services");

test("attachment uses a safe fallback and preserves names encoded as UTF-8", () => {
  assert.match(fileDisposition("Été \"photo\".heic"), /filename\*\=UTF-8''%C3%89t%C3%A9%20%22photo%22.heic/);
  assert.match(fileDisposition("Été \"photo\".heic"), /filename="_t_ _photo_.heic"/);
});

test("gallery locks every read variant and paginates at microsecond precision across filters", { skip: !databaseUrl }, async (t) => {
  const pool = await localDatabase(t);
  const storage = memoryStorage();
  const api = await serve(t, createApp({ pool, storage, corsOrigins: ["https://photos.example"] }));
  const { rows } = await pool.query(`
    INSERT INTO photos (idempotency_key, request_fingerprint_sha256, guest_first_name, guest_last_name,
      guest_search_key, original_file_name, expected_sha256, expected_size_bytes, expected_mime_type, status, original_object_key, original_sha256, original_size_bytes,
      original_mime_type, original_stored_at, width, height, consultation_object_key, consultation_version,
      thumbnail_object_key, thumbnail_version, created_at)
    SELECT gen_random_uuid(), repeat('a',64), CASE WHEN n > 3 THEN 'Ada' ELSE 'Élodie' END, 'Martin',
      CASE WHEN n > 3 THEN 'ada martin' ELSE 'elodie martin' END, n || '.png', repeat('b',64), 100, 'image/png', 'ready', 'originals/' || n,
      repeat('b',64), 100, 'image/png', now(), 10, 10, 'consultations/' || n, 1, 'thumbnails/' || n, 1,
      TIMESTAMPTZ '2026-01-01 01:01:01.000001+00' + (n * interval '1 microsecond')
      FROM generate_series(1,8) n RETURNING id
  `);
  await pool.query("UPDATE gallery_settings SET forced_locked = true");
  const status = await (await fetch(api + "/v1/gallery/status")).json();
  assert.equal(status.opened, false);
  assert.equal(status.opensAt, "2027-01-01T07:00:00.000Z");
  assert.equal((await fetch(api + "/v1/photos")).status, 423);
  for (const variant of ["thumbnail", "consultation", "original"]) {
    assert.equal((await fetch(`${api}/v1/photos/${rows[0].id}/access-url?variant=${variant}`)).status, 423);
  }
  await pool.query("UPDATE gallery_settings SET opened_at = now(), forced_locked = false");

  let cursor;
  const found = [];
  do {
    const parameter = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
    const response = await fetch(`${api}/v1/photos?limit=2${parameter}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    const page = await response.json();
    found.push(...page.photos.map((photo) => photo.id));
    cursor = page.nextCursor;
  } while (cursor);
  assert.deepEqual(found, rows.map((row) => row.id).reverse());

  const matches = await (await fetch(api + "/v1/photos?guest=martin%20elodie&mine=%C3%89lodie%20Martin")).json();
  assert.equal(matches.photos.length, 3);
  assert.equal(matches.photos[0].fileName, "3.png");
  assert.match(matches.photos[0].thumbnailUrl, /thumbnails\/3$/);
  const original = await (await fetch(`${api}/v1/photos/${rows[0].id}/access-url?variant=original`)).json();
  assert.match(original.url, /originals\/1$/);
  assert.equal(original.fileName, "1.png");
  await pool.query("UPDATE gallery_settings SET forced_locked = true");
  assert.equal((await fetch(api + "/v1/photos")).status, 423);
});
