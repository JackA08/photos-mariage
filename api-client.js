"use strict";

(function initializeApiClient(root, factory) {
  const apiClient = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = apiClient;
  }

  if (root) {
    root.OGApiClient = apiClient;
  }
})(typeof globalThis === "undefined" ? this : globalThis, function createApiClientModule() {
  const MOCK_IMAGE =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p7sAAAAASUVORK5CYII=";

  function makeError(status, code, message) {
    const error = new Error(message);
    error.status = status;
    error.code = code;
    return error;
  }

  function requireFetch(fetchImpl) {
    if (typeof fetchImpl !== "function") {
      throw new TypeError("A fetch implementation must be provided.");
    }

    return fetchImpl;
  }

  function requireBaseUrl(baseUrl) {
    if (typeof baseUrl !== "string" || !baseUrl.trim()) {
      throw new TypeError("An API base URL must be provided.");
    }

    let parsed;

    try {
      parsed = new URL(baseUrl);
    } catch {
      throw new TypeError("The API base URL must be an absolute URL.");
    }

    const localHttp =
      parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);

    if (parsed.protocol !== "https:" && !localHttp) {
      throw new TypeError("The API base URL must use HTTPS.");
    }

    return parsed;
  }

  async function readJsonResponse(response) {
    if (!response.ok) {
      const payload = await response.json().catch(() => null);
      throw makeError(
        response.status,
        payload?.error?.code || "HTTP_ERROR",
        payload?.error?.message || `API request failed with status ${response.status}.`
      );
    }

    if (response.status === 204) {
      return null;
    }

    return response.json();
  }

  function createGasAdapter({ baseUrl, fetchImpl }) {
    const endpoint = requireBaseUrl(baseUrl);
    const fetch = requireFetch(fetchImpl);

    function getAction(action, parameters = {}) {
      const url = new URL(endpoint);
      url.searchParams.set("action", action);

      for (const [name, value] of Object.entries(parameters)) {
        url.searchParams.set(name, value);
      }

      return fetch(url.toString()).then(readJsonResponse);
    }

    return Object.freeze({
      async uploadPhotos(photos) {
        const response = await fetch(endpoint.toString(), {
          method: "POST",
          headers: {
            "Content-Type": "text/plain;charset=utf-8"
          },
          body: JSON.stringify({ photos })
        });

        return readJsonResponse(response);
      },
      getGalleryStatus() {
        return getAction("statutGalerie");
      },
      listPhotos() {
        return getAction("liste");
      },
      getPhoto(id) {
        return getAction("photo", { id });
      }
    });
  }

  function createMockAdapter({
    photos: initialPhotos = [],
    galleryOpen = true,
    opensAt = "2027-01-01T07:00:00.000Z"
  } = {}) {
    let sequence = 0;
    let galleryIsOpen = galleryOpen;
    let galleryOpensAt = opensAt;
    let adminSessionActive = false;
    const photos = new Map();
    const reservations = new Map();
    const idempotencyKeys = new Map();

    for (const photo of initialPhotos) {
      photos.set(String(photo.id), {
        id: String(photo.id),
        nom: photo.fileName || photo.nom || `photo-${photo.id}.jpg`,
        data: photo.data || MOCK_IMAGE,
        mimeType: photo.contentType || photo.mimeType || "image/png",
        status: photo.status || "ready",
        createdAt: photo.createdAt || new Date(0).toISOString(),
        originalSizeBytes: photo.originalSizeBytes || 1,
        originalSha256: photo.originalSha256 || "a".repeat(64),
        originalObjectKey: photo.originalObjectKey || `mock/${photo.id}/original`,
        consultationObjectKey:
          photo.consultationObjectKey || `mock/${photo.id}/consultation`,
        thumbnailObjectKey:
          photo.thumbnailObjectKey || `mock/${photo.id}/thumbnail`,
        consultationVersion: photo.consultationVersion || 1,
        thumbnailVersion: photo.thumbnailVersion || 1
      });
    }

    function requirePhoto(id) {
      const photo = photos.get(String(id));

      if (!photo) {
        throw makeError(404, "PHOTO_NOT_FOUND", "Photo not found.");
      }

      return photo;
    }

    function requireAdmin() {
      if (!adminSessionActive) {
        throw makeError(401, "UNAUTHORIZED", "Admin session required.");
      }
    }

    function listReadyPhotos() {
      return [...photos.values()]
        .filter((photo) => photo.status === "ready")
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    }

    return Object.freeze({
      async uploadPhotos(uploads) {
        for (const upload of uploads) {
          const id =
            `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`;
          photos.set(id, {
            id,
            nom: upload.nom,
            data: upload.data,
            mimeType: "image/jpeg",
            status: "ready",
            createdAt: new Date().toISOString(),
            originalSizeBytes: 1,
            originalSha256: "a".repeat(64),
            originalObjectKey: `mock/${id}/original`,
            consultationObjectKey: `mock/${id}/consultation`,
            thumbnailObjectKey: `mock/${id}/thumbnail`,
            consultationVersion: 1,
            thumbnailVersion: 1
          });
        }

        return { ok: true };
      },
      async getGalleryStatus() {
        return {
          ok: true,
          ouverte: galleryIsOpen,
          opened: galleryIsOpen,
          opensAt: galleryOpensAt
        };
      },
      async listPhotos() {
        if (!galleryIsOpen) {
          return {
            ok: false,
            erreur: "Gallery is not open."
          };
        }

        return {
          ok: true,
          photos: listReadyPhotos().map(({ id, nom }) => ({ id, nom }))
        };
      },
      async getPhoto(id) {
        if (!galleryIsOpen) {
          return {
            ok: false,
            erreur: "Gallery is not open."
          };
        }

        const photo = photos.get(String(id));

        if (!photo) {
          return {
            ok: false,
            erreur: "Photo not found."
          };
        }

        return {
          ok: true,
          id: photo.id,
          nom: photo.nom,
          data: photo.data,
          mimeType: photo.mimeType
        };
      },
      async reserveUpload(request) {
        if (
          !request ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            request.idempotencyKey || ""
          ) ||
          !request.guest ||
          typeof request.guest.firstName !== "string" ||
          request.guest.firstName.trim().length === 0 ||
          typeof request.guest.lastName !== "string" ||
          request.guest.lastName.trim().length === 0 ||
          !request.original ||
          typeof request.original.fileName !== "string" ||
          request.original.fileName.length === 0 ||
          ![
            "image/jpeg",
            "image/png",
            "image/webp",
            "image/heic",
            "image/heif"
          ].includes(request.original.contentType) ||
          !Number.isInteger(request.original.sizeBytes) ||
          request.original.sizeBytes < 1 ||
          !/^[0-9a-f]{64}$/i.test(request.original.sha256 || "")
        ) {
          throw makeError(400, "INVALID_REQUEST", "Invalid upload reservation.");
        }

        const fingerprint = JSON.stringify(request);
        const previousId = idempotencyKeys.get(request.idempotencyKey);

        if (previousId) {
          const previous = reservations.get(previousId);

          if (previous.fingerprint !== fingerprint) {
            throw makeError(
              409,
              "IDEMPOTENCY_CONFLICT",
              "Idempotency key was already used with a different request."
            );
          }

          return previous.response;
        }

        const id =
          `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`;
        const response = {
          photoId: id,
          uploadUrl: `https://object-storage.invalid/mock/${id}`,
          uploadHeaders: {
            "Content-Type": request.original.contentType
          },
          expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString()
        };
        reservations.set(id, {
          fingerprint,
          response,
          original: request.original,
          status: "reserved",
          durable: false
        });
        idempotencyKeys.set(request.idempotencyKey, id);

        return response;
      },
      async confirmStored(id, confirmation) {
        const reservation = reservations.get(String(id));

        if (!reservation) {
          throw makeError(404, "PHOTO_NOT_FOUND", "Photo not found.");
        }

        if (
          !confirmation ||
          !/^[0-9a-f]{64}$/i.test(confirmation.sha256 || "") ||
          confirmation.sizeBytes !== reservation.original.sizeBytes ||
          confirmation.sha256.toLowerCase() !== reservation.original.sha256.toLowerCase()
        ) {
          throw makeError(
            409,
            "UPLOAD_INTEGRITY_MISMATCH",
            "Stored object does not match the reserved original."
          );
        }

        if (reservation.status === "reserved") {
          reservation.status = "stored";
          reservation.durable = true;
          reservation.originalSha256 = confirmation.sha256;
          reservation.originalSizeBytes = confirmation.sizeBytes;
        } else if (
          reservation.originalSha256 !== confirmation.sha256 ||
          reservation.originalSizeBytes !== confirmation.sizeBytes
        ) {
          throw makeError(
            409,
            "UPLOAD_INTEGRITY_MISMATCH",
            "Stored object confirmation does not match the original."
          );
        }

        return {
          photoId: String(id),
          status: reservation.status,
          durable: reservation.durable
        };
      },
      async getProcessingStatus(id) {
        const reservation = reservations.get(String(id));

        if (!reservation) {
          throw makeError(404, "PHOTO_NOT_FOUND", "Photo not found.");
        }

        return {
          photoId: String(id),
          status: reservation.status,
          attempts: 0,
          durable: reservation.durable
        };
      },
      async listGallery({ cursor, limit = 30 } = {}) {
        if (!galleryIsOpen) {
          throw makeError(423, "GALLERY_LOCKED", "Gallery is not open.");
        }

        const ready = listReadyPhotos();
        const offset = cursor ? Number(cursor) : 0;
        const page = ready.slice(offset, offset + limit);
        const nextOffset = offset + page.length;

        return {
          photos: page.map((photo) => ({
            id: photo.id,
            fileName: photo.nom,
            createdAt: photo.createdAt,
            thumbnailUrl: photo.data
          })),
          nextCursor: nextOffset < ready.length ? String(nextOffset) : null
        };
      },
      async getPhotoAccess(id, variant = "consultation") {
        if (!["thumbnail", "consultation", "original"].includes(variant)) {
          throw makeError(400, "INVALID_VARIANT", "Invalid photo variant.");
        }

        if (!galleryIsOpen) {
          throw makeError(423, "GALLERY_LOCKED", "Gallery is not open.");
        }

        const photo = requirePhoto(id);

        if (photo.status !== "ready") {
          throw makeError(404, "PHOTO_NOT_FOUND", "Photo not found.");
        }

        const objectKey =
          variant === "thumbnail"
            ? photo.thumbnailObjectKey
            : variant === "original"
              ? photo.originalObjectKey
              : photo.consultationObjectKey;

        return {
          url: photo.data || `https://object-storage.invalid/${objectKey}`,
          contentType: photo.mimeType,
          fileName: photo.nom,
          expiresAt: new Date(Date.now() + 60 * 1000).toISOString()
        };
      },
      async createAdminSession(password) {
        if (typeof password !== "string" || password.length === 0) {
          throw makeError(400, "INVALID_REQUEST", "Password is required.");
        }

        adminSessionActive = true;
        return {
          token: "mock-admin-session",
          expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString()
        };
      },
      async revokeAdminSession() {
        requireAdmin();
        adminSessionActive = false;
        return null;
      },
      async getAdminGallery() {
        requireAdmin();
        return {
          opened: galleryIsOpen,
          opensAt: galleryOpensAt
        };
      },
      async updateAdminGallery({ opensAt: newOpensAt }) {
        requireAdmin();

        if (!Number.isFinite(Date.parse(newOpensAt))) {
          throw makeError(400, "INVALID_REQUEST", "Invalid gallery opening date.");
        }

        galleryOpensAt = new Date(newOpensAt).toISOString();
        galleryIsOpen = Date.parse(galleryOpensAt) <= Date.now();
        return this.getAdminGallery();
      },
      async openAdminGallery() {
        requireAdmin();
        galleryIsOpen = true;
        return this.getAdminGallery();
      }
    });
  }

  function createScalewayAdapter({ baseUrl, fetchImpl }) {
    const endpoint = requireBaseUrl(baseUrl);
    const fetch = requireFetch(fetchImpl);

    function makeUrl(path, query = {}) {
      const url = new URL(path, endpoint.origin);

      for (const [name, value] of Object.entries(query)) {
        if (value !== undefined && value !== null && value !== "") {
          url.searchParams.set(name, value);
        }
      }

      return url.toString();
    }

    async function request(path, { method = "GET", body, token, headers = {} } = {}) {
      const requestHeaders = {
        Accept: "application/json",
        ...headers
      };

      if (body !== undefined) {
        requestHeaders["Content-Type"] = "application/json";
      }

      if (token) {
        requestHeaders.Authorization = `Bearer ${token}`;
      }

      const response = await fetch(makeUrl(path), {
        method,
        headers: requestHeaders,
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "omit",
        cache: "no-store",
        signal: AbortSignal.timeout(120_000)
      });

      return readJsonResponse(response);
    }

    return Object.freeze({
      async uploadPhotos() {
        throw new Error(
          "Use the individual direct-upload queue for this adapter."
        );
      },
      async getGalleryStatus() {
        const result = await request("/v1/gallery/status");
        return {
          ok: true,
          ouverte: result.opened,
          opened: result.opened,
          opensAt: result.opensAt,
          ...(typeof result.forcedLocked === "boolean" && { forcedLocked: result.forcedLocked })
        };
      },
      async listPhotos() {
        const result = await request("/v1/photos");
        return {
          ok: true,
          photos: result.photos,
          nextCursor: result.nextCursor
        };
      },
      async getPhoto(id) {
        const access = await this.getPhotoAccess(id, "consultation");
        return {
          ok: true,
          id,
          nom: access.fileName,
          data: access.url,
          mimeType: access.contentType
        };
      },
      reserveUpload(requestBody) {
        return request("/v1/photos/uploads", {
          method: "POST",
          body: requestBody,
          headers: {
            "Idempotency-Key": requestBody.idempotencyKey
          }
        });
      },
      confirmStored(id, confirmation, uploadId) {
        return request(`/v1/photos/${encodeURIComponent(id)}/confirm`, {
          method: "POST",
          body: confirmation,
          headers: { "Idempotency-Key": uploadId }
        });
      },
      ownership(id, uploadId) {
        return request(`/v1/photos/${encodeURIComponent(id)}/ownership`, {
          method: "POST", headers: { "Idempotency-Key": uploadId }
        });
      },
      withdraw(id, uploadId, nonce) {
        return request(`/v1/photos/${encodeURIComponent(id)}/withdraw`, {
          method: "POST", headers: { "Idempotency-Key": uploadId }, body: { nonce }
        });
      },
      getProcessingStatus(id, uploadId) {
        return request(`/v1/photos/${encodeURIComponent(id)}/processing`, {
          headers: { "Idempotency-Key": uploadId }
        });
      },
      listGallery(query = {}) {
        const parameters = new URLSearchParams();

        for (const [name, value] of Object.entries(query)) {
          if (value !== undefined && value !== null && value !== "") {
            parameters.set(name, value);
          }
        }

        const queryString = parameters.toString();
        return request(`/v1/photos${queryString ? `?${queryString}` : ""}`);
      },
      getPhotoAccess(id, variant = "consultation") {
        return request(
          `/v1/photos/${encodeURIComponent(id)}/access-url?variant=${encodeURIComponent(variant)}`
        );
      },
      createAdminSession(password) {
        return request("/v1/admin/sessions", {
          method: "POST",
          body: { password }
        });
      },
      revokeAdminSession(token) {
        return request("/v1/admin/sessions/current", {
          method: "DELETE",
          token
        });
      },
      getWithdrawals(token, after) {
        const query = after ? "?after=" + encodeURIComponent(after) : "";
        return request("/v1/admin/withdrawals" + query, { token });
      },
      restorePhoto(id, token) {
        return request("/v1/admin/photos/" + encodeURIComponent(id) + "/restore", { method: "POST", token });
      },
      getAdminGallery(token) {
        return request("/v1/admin/gallery", { token });
      },
      updateAdminGallery(update, token) {
        return request("/v1/admin/gallery", {
          method: "PATCH",
          body: update,
          token
        });
      },
      openAdminGallery(token) {
        return request("/v1/admin/gallery/open", { method: "POST", token });
      },
      lockAdminGallery(token) {
        return request("/v1/admin/gallery/lock", { method: "POST", token });
      }
    });
  }

  function create(options = {}) {
    const provider = options.provider || "gas";

    if (provider === "gas") {
      return createGasAdapter(options);
    }

    if (provider === "mock") {
      return createMockAdapter(options.mockOptions);
    }

    if (provider === "scaleway") {
      return createScalewayAdapter(options);
    }

    throw new TypeError(`Unknown API adapter: ${provider}.`);
  }

  return Object.freeze({
    create,
    createGasAdapter,
    createMockAdapter,
    createScalewayAdapter
  });
});
