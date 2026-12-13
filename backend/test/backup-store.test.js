"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { S3Client, HeadObjectCommand, PutObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");
const { serve } = require("../test-support/local-services");
const { backupStore } = require("../src/backup-store");
const { sha256 } = require("../src/http");

test("activation requires a distinct destination and explicit protection configuration", () => {
  const config = { bucket: "main" };
  const env = { BACKUP_BUCKET: "archive", BACKUP_MODE: "COMPLIANCE" };
  for (const invalid of [env, { BACKUP_BUCKET: "archive" }, { BACKUP_BUCKET: "main", BACKUP_MODE: "VERSIONED" }]) {
    assert.throws(() => backupStore(config, invalid, {}), /INVALID_BACKUP_CONFIG/);
  }
});

test("loopback S3 SDK: simulated bucket policy refuses API/worker and Job delete, pins copy and retention reads", async t => {
  const app = express();
  const data = Buffer.from("test");
  const calls = [];
  app.use((req, res) => {
    const job = req.headers.authorization?.includes("Credential=job/");
    if (!job || req.method === "DELETE") return res.sendStatus(403);
    calls.push([req.method, req.path, req.query.versionId, req.headers["x-amz-copy-source"]]);
    if (req.method === "HEAD") return res.sendStatus(404);
    if (req.method === "PUT") {
      res.set("x-amz-version-id", "v123").type("xml").send('<CopyObjectResult><ETag>"test"</ETag></CopyObjectResult>');
    } else if ("retention" in req.query) {
      res.type("xml").send("<Retention><Mode>COMPLIANCE</Mode><RetainUntilDate>2027-01-03T00:00:00Z</RetainUntilDate></Retention>");
    } else {
      res.set("x-amz-version-id", "v123").set("Last-Modified", "Fri, 01 Jan 2027 00:00:00 GMT").send(data);
    }
  });
  const endpoint = await serve(t, app);
  const target = { Bucket: "archive", Key: "originals/test" };
  const config = { endpoint, region: "fr-par", bucket: "primary", pathStyle: true,
    accessKeyId: "job", secretAccessKey: "local" };
  for (const accessKeyId of ["api", "worker", "job"]) {
    const client = new S3Client({ endpoint, region: config.region, forcePathStyle: true, maxAttempts: 1,
      credentials: { accessKeyId, secretAccessKey: "local" } });
    t.after(() => client.destroy());
    const denied = err => err.$metadata.httpStatusCode === 403;
    if (accessKeyId !== "job") {
      await assert.rejects(client.send(new HeadObjectCommand(target)), denied);
      await assert.rejects(client.send(new PutObjectCommand({ ...target, Body: data })), denied);
    }
    await assert.rejects(client.send(new DeleteObjectCommand(target)), denied);
  }
  const store = backupStore(config, { BACKUP_BUCKET: "archive", BACKUP_MODE: "COMPLIANCE", BACKUP_RETENTION_DAYS: "1" });
  const proof = await store.check({ original_object_key: "originals/sample", original_sha256: sha256(data),
    original_size_bytes: data.length }, target.Key, new Date("2027-01-01T01:00Z"), { copiedBytes: 0, readBytes: 0 });
  assert.equal(proof.version, "v123");
  assert.deepEqual(calls.map(c => c[0]), ["HEAD", "PUT", "GET", "GET"]);
  assert.ok(calls.every(c => c[1] === "/archive/originals/test"));
  assert.equal(calls[1][3], "primary/originals/sample");
  assert.deepEqual(calls.slice(2).map(c => c[2]), ["v123", "v123"]);
});

const { databaseUrl, localDatabase, memoryStorage } = require("../test-support/local-services");
const { archive } = require("../src/archive");
const { fixture, paris, end } = require("../test-support/backup-fixture");

test("rehearsal starts earlier without moving the fixed audit or end", { skip: !databaseUrl }, async t => {
  const pool = await localDatabase(t);
  const { store } = fixture(memoryStorage());
  const early = new Date("2026-12-13T10:00Z");
  assert.equal((await archive(pool, store, end, early)).outcome, "inactive");
  assert.equal((await archive(pool, store, end, early, early)).audit, false);
  assert.equal((await archive(pool, store, end, paris("07:00"), early)).audit, true);
  assert.equal((await archive(pool, store, end, end, early)).outcome, "inactive");
});
