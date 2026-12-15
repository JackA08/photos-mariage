"use strict";

const assert = require("node:assert/strict");
const { randomInt } = require("node:crypto");
const { performance } = require("node:perf_hooks");
const { Readable } = require("node:stream");
const { setTimeout: delay } = require("node:timers/promises");

const round = (value) => Number(value.toFixed(2));
const add = (counter, key) => { counter[key] = (counter[key] ?? 0) + 1; };

function summary(values) {
  if (values.length === 0) return { count: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = (fraction) => round(sorted[Math.ceil(sorted.length * fraction) - 1]);
  return {
    count: values.length,
    meanMs: round(values.reduce((sum, value) => sum + value, 0) / values.length),
    p50Ms: percentile(.5),
    p95Ms: percentile(.95),
    p99Ms: percentile(.99)
  };
}

class RequestFailure extends Error {
  constructor(stage, status, code, retryAfterMs = 0) {
    super(stage + " " + (status || "transport") + " " + code);
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

function createClient({ api, storageOrigin, controller, errorRate, maxAttempts = 20,
  checkPut, admitPut, onReserved, onResponse }) {
  const { signal } = controller;
  const stages = {};
  const window = [];
  let injectedTransportSeen = false;
  let injected503Seen = false;

  async function request(stage, url, init, { accept412 = false, fault } = {}) {
    const target = new URL(url);
    const origin = stage === "put" ? storageOrigin : api;
    if (target.origin !== origin || target.username || target.password) throw new Error("Cible HTTP non autorisée");
    const metric = stages[stage] ??= { http: {}, errors: {}, retries: 0, attempts: [], successful: [] };
    const start = performance.now();
    let status;
    let code;
    let retryAfterMs = 0;
    let payload;
    try {
      const response = await fetch(target, {
        ...init, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)])
      });
      status = response.status;
      retryAfterMs = Number(response.headers.get("retry-after")) * 1000;
      if (stage !== "put" && /(?:json|\+json)/i.test(response.headers.get("content-type") ?? "")) {
        payload = await response.json();
      } else {
        await response.arrayBuffer();
      }
      code = payload?.error?.code;
    } catch {
      signal.throwIfAborted();
      status = 0;
      code = "CONNECTION_OR_RESPONSE";
    }
    const ms = performance.now() - start;
    metric.attempts.push(ms);
    add(metric.http, status || "transport");
    onResponse?.(stage, status);
    const ok = status >= 200 && status < 300 || accept412 && status === 412;
    const injectedTransport = fault === "disconnect" && status === 0 && !injectedTransportSeen;
    const injected503 = fault === "503" && code === "LOAD_TEST_INJECTED" && !injected503Seen;
    injectedTransportSeen ||= injectedTransport;
    injected503Seen ||= injected503;
    const unexpected = !ok && status !== 429 && !injectedTransport && !injected503;
    window.push(unexpected);
    if (window.length > 40) window.shift();
    if (window.length >= 20 && window.filter(Boolean).length / window.length > errorRate) {
      controller.abort(new Error("Arrêt automatique : trop d’erreurs inattendues sur les dernières requêtes"));
    }
    if (!ok) {
      add(metric.errors, code || "HTTP_" + status);
      throw new RequestFailure(stage, status, code || "HTTP_" + status, retryAfterMs);
    }
    metric.successful.push(ms);
    return payload;
  }

  function post(stage, path, key, payload, fault) {
    return request(stage, api + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(payload)
    }, { fault });
  }

  function uploadInput(photo) {
    return { idempotencyKey: photo.key, guest: photo.guest,
      original: { fileName: photo.fileName, contentType: photo.contentType, ...photo.proof } };
  }

  async function upload(photo) {
    const input = uploadInput(photo);
    let grant;
    let putCompleted = false;
    const start = performance.now();
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      signal.throwIfAborted();
      let stage = "reserve";
      try {
        const reservation = await post(stage, "/v1/photos/uploads", photo.key, input, photo.probe ? "503" : undefined);
        assert.match(reservation.photoId, /^[0-9a-f-]{36}$/);
        onReserved?.(photo, reservation.photoId, reservation.uploadGrantId);
        if (reservation.uploadGrantId && reservation.uploadGrantId !== grant) {
          grant = reservation.uploadGrantId;
          putCompleted = false;
        }
        let proof = reservation;
        if (!reservation.durable) {
          if (!putCompleted) {
            stage = "put";
            checkPut?.(reservation.uploadUrl, grant);
            admitPut?.(photo.proof.sizeBytes);
            await request(stage, reservation.uploadUrl, {
              method: "PUT", duplex: "half", body: Readable.from(photo.parts),
              headers: { ...reservation.uploadHeaders, "Content-Length": photo.proof.sizeBytes,
                ...(photo.probe ? { "X-OG-Load-Drop-Ack": "yes" } : {}) }
            }, { accept412: true, fault: photo.probe ? "disconnect" : undefined });
            putCompleted = true;
          }
          stage = "confirm";
          proof = await post(stage, "/v1/photos/" + reservation.photoId + "/confirm", photo.key, photo.proof);
        }
        assert.equal(proof.durable, true);
        assert.equal(proof.photoId, reservation.photoId);
        assert.equal(proof.sha256, photo.proof.sha256);
        assert.equal(proof.sizeBytes, photo.proof.sizeBytes);
        assert.ok(["stored", "processing", "ready", "rejected"].includes(proof.status));
        return { photoId: proof.photoId, grant, elapsedMs: performance.now() - start };
      } catch (error) {
        signal.throwIfAborted();
        const retryable = error instanceof RequestFailure && (error.status === 0 || error.status === 429 || error.status >= 500 && error.status !== 507);
        if (!retryable || attempt === maxAttempts - 1) throw error;
        stages[stage].retries++;
        const busy = error.status === 429 || error.status === 503;
        const backoff = busy ? Math.min(20_000, 3000 * 2 ** attempt) : Math.min(4000, 500 * attempt);
        await delay(Math.max(error.retryAfterMs || 0, backoff) + randomInt(100, 1200), undefined, { signal });
      }
    }
  }

  async function verifyReplay(photo, id) {
    const input = uploadInput(photo);
    for (const [stage, path, payload] of [
      ["replayReserve", "/v1/photos/uploads", input],
      ["replayConfirm", "/v1/photos/" + id + "/confirm", photo.proof]
    ]) {
      const proof = await post(stage, path, photo.key, payload);
      assert.equal(proof.photoId, id);
      assert.equal(proof.durable, true);
      assert.equal(proof.sha256, photo.proof.sha256);
      assert.equal(proof.sizeBytes, photo.proof.sizeBytes);
    }
  }

  return {
    upload, verifyReplay,
    metrics: () => ({
      injected503Seen, injectedTransportSeen,
      stages: Object.fromEntries(Object.entries(stages).map(([name, value]) => [name, {
        http: value.http, errors: value.errors, retries: value.retries,
        attempts: summary(value.attempts), successful: summary(value.successful)
      }]))
    })
  };
}

async function uploadGuests(byGuest, client, controller, onSecured, { staggerMs = 17, pauseMs = 0 } = {}) {
  const { signal } = controller;
  await Promise.allSettled(byGuest.map(async (guestPhotos, index) => {
    try {
      await delay(index * staggerMs, undefined, { signal });
      for (const [position, photo] of guestPhotos.entries()) {
        signal.throwIfAborted();
        if (position && pauseMs) await delay(pauseMs, undefined, { signal });
        await onSecured(photo, await client.upload(photo));
      }
    } catch (error) {
      controller.abort(error);
    }
  }));
  signal.throwIfAborted();
}

module.exports = { createClient, uploadGuests, round, summary };
