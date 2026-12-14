"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../../api-client");

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    }
  };
}

test("the default client preserves the Google Apps Script wire format", async () => {
  const calls = [];
  const client = create({
    baseUrl: "https://gas.example/exec",
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return jsonResponse({ ok: true, ouverte: true });
    }
  });
  const photos = [{ nom: "guest_photo.jpg", data: "data:image/jpeg;base64,AA==" }];

  assert.deepEqual(await client.uploadPhotos(photos), {
    ok: true,
    ouverte: true
  });
  assert.equal(calls[0].url, "https://gas.example/exec");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(
    calls[0].options.headers["Content-Type"],
    "text/plain;charset=utf-8"
  );
  assert.deepEqual(JSON.parse(calls[0].options.body), { photos });

  await client.getGalleryStatus();
  await client.listPhotos();
  await client.getPhoto("photo-1");

  const requests = calls.slice(1).map(({ url }) => new URL(url));
  assert.deepEqual(
    requests.map((url) => [url.searchParams.get("action"), url.searchParams.get("id")]),
    [
      ["statutGalerie", null],
      ["liste", null],
      ["photo", "photo-1"]
    ]
  );
});

test("mock adapter follows durable upload and gallery contract semantics", async () => {
  const client = create({
    provider: "mock",
    mockOptions: {
      galleryOpen: false,
      photos: [
        {
          id: "00000000-0000-4000-8000-000000000001",
          fileName: "ready.jpg"
        }
      ]
    }
  });
  const reservationRequest = {
    idempotencyKey: "5a93b714-98a3-4ee9-a6e9-0afc0524ca6b",
    guest: { firstName: "Ada", lastName: "Lovelace" },
    original: {
      fileName: "photo.heic",
      contentType: "image/heic",
      sizeBytes: 1200,
      sha256: "a".repeat(64)
    }
  };

  assert.deepEqual(await client.getGalleryStatus(), {
    ok: true,
    ouverte: false,
    opened: false,
    opensAt: "2027-01-01T07:00:00.000Z"
  });

  const first = await client.reserveUpload(reservationRequest);
  const retry = await client.reserveUpload(reservationRequest);
  assert.deepEqual(retry, first);

  await assert.rejects(
    client.reserveUpload({
      ...reservationRequest,
      original: { ...reservationRequest.original, sizeBytes: 1201 }
    }),
    (error) => error.status === 409 && error.code === "IDEMPOTENCY_CONFLICT"
  );

  await assert.rejects(
    client.confirmStored(first.photoId, {
      sha256: "c".repeat(64),
      sizeBytes: reservationRequest.original.sizeBytes
    }),
    (error) => error.status === 409 && error.code === "UPLOAD_INTEGRITY_MISMATCH"
  );

  const confirmation = {
    sha256: "a".repeat(64),
    sizeBytes: reservationRequest.original.sizeBytes
  };
  assert.deepEqual(await client.confirmStored(first.photoId, confirmation), {
    photoId: first.photoId,
    status: "stored",
    durable: true
  });
  assert.equal(
    (await client.getProcessingStatus(first.photoId)).status,
    "stored"
  );
  await assert.rejects(
    client.listGallery({ limit: 10 }),
    (error) => error.status === 423 && error.code === "GALLERY_LOCKED"
  );

  await assert.rejects(
    client.getPhotoAccess("00000000-0000-4000-8000-000000000001"),
    (error) => error.status === 423 && error.code === "GALLERY_LOCKED"
  );

  await client.createAdminSession("mock-password");
  await client.openAdminGallery();
  assert.equal((await client.listGallery({ limit: 10 })).photos.length, 1);
  assert.equal(
    (
      await client.getPhotoAccess(
        "00000000-0000-4000-8000-000000000001"
      )
    ).fileName,
    "ready.jpg"
  );
});

test("Scaleway adapter uses individual upload operations", async () => {
  const calls = [];
  const client = create({
    provider: "scaleway",
    baseUrl: "https://api.example.invalid",
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), options });

      if (String(url).endsWith("/v1/gallery/status")) {
        return jsonResponse({ opened: false, opensAt: "2027-01-01T07:00:00Z" });
      }

      return jsonResponse({ photos: [], nextCursor: null });
    }
  });

  assert.deepEqual(await client.getGalleryStatus(), {
    ok: true,
    ouverte: false,
    opened: false,
    opensAt: "2027-01-01T07:00:00Z"
  });
  assert.deepEqual(await client.listGallery({ limit: 20 }), {
    photos: [],
    nextCursor: null
  });
  await assert.rejects(
    client.uploadPhotos([]),
    /individual direct-upload queue/
  );

  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/v1\/gallery\/status$/);
  assert.match(calls[1].url, /\/v1\/photos\?limit=20$/);
});

test("Scaleway writes bind idempotency and bearer credentials to headers", async () => {
  const calls = [];
  const client = create({
    provider: "scaleway",
    baseUrl: "https://api.example.invalid",
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return jsonResponse({
        photoId: "00000000-0000-4000-8000-000000000001"
      });
    }
  });
  const upload = {
    idempotencyKey: "5a93b714-98a3-4ee9-a6e9-0afc0524ca6b",
    guest: { firstName: "Ada", lastName: "Lovelace" },
    original: {
      fileName: "photo.jpg",
      contentType: "image/jpeg",
      sizeBytes: 100,
      sha256: "a".repeat(64)
    }
  };

  await client.reserveUpload(upload);
  await client.getAdminGallery("admin-token");

  assert.equal(calls[0].options.method, "POST");
  assert.equal(
    calls[0].options.headers["Idempotency-Key"],
    upload.idempotencyKey
  );
  assert.deepEqual(JSON.parse(calls[0].options.body), upload);
  assert.equal(
    calls[1].options.headers.Authorization,
    "Bearer admin-token"
  );
});

test("non-HTTPS remote API URLs are rejected", () => {
  assert.throws(
    () =>
      create({
        provider: "scaleway",
        baseUrl: "http://api.example.invalid",
        fetchImpl: async () => jsonResponse({})
      }),
    /must use HTTPS/
  );
});

test("admin withdrawals use authenticated, uncached requests and handle restore 204", async () => {
  const calls = [];
  const client = create({
    provider: "scaleway", baseUrl: "https://api.example.invalid",
    fetchImpl: async (url, opts) => {
      calls.push([new URL(url), opts]);
      return opts.method === "GET" ? jsonResponse({ photos: [], next: null }) : new Response(null, { status: 204 });
    }
  });
  assert.deepEqual(await client.getWithdrawals("token", "cursor"), { photos: [], next: null });
  await client.restorePhoto("photo", "token");
  assert.equal(calls[0][0].pathname, "/v1/admin/withdrawals");
  assert.equal(calls[0][0].search, "?after=cursor");
  assert.equal(calls[1][0].pathname, "/v1/admin/photos/photo/restore");
  assert.equal(calls[1][1].method, "POST");
  for (const [, opts] of calls) {
    assert.equal(opts.headers.Authorization, "Bearer token");
    assert.equal(opts.cache, "no-store");
  }
});
