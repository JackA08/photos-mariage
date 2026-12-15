"use strict";

const { once } = require("node:events");
const { createServer } = require("node:http");
const { createReadStream, createWriteStream } = require("node:fs");
const { link, readdir, rename, rm, stat, unlink } = require("node:fs/promises");
const { join } = require("node:path");
const { randomUUID } = require("node:crypto");
const { Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");

const bucket = "og_upload_load_test";
const objectKey = /^(?:stage\/[\da-f-]{36}|originals\/[\da-f-]{36}\/[\da-f]{64}|derivatives\/[\da-f-]{36}\/\d+\/(?:consultation\.jpg|thumbnail\.webp))$/;

async function listen(handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    origin: "http://127.0.0.1:" + server.address().port,
    async close() {
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeAllConnections();
      await closed;
    }
  };
}

function s3Error(response, status, code) {
  if (response.destroyed || response.headersSent) return;
  response.writeHead(status, { "Content-Type": "application/xml" });
  response.end("<Error><Code>" + code + "</Code></Error>");
}

async function startStorage(directory, { maxObjectBytes, volumeLimit, trafficLimit, signal }) {
  let storedBytes = 0;
  let peakBytes = 0;
  let receivedBytes = 0;
  let admittedBytes = 0;
  let droppedAcks = 0;
  const server = await listen(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const prefix = "/" + bucket + "/";
    const key = url.pathname.slice(prefix.length);
    if (!url.pathname.startsWith(prefix) || !objectKey.test(key)) return s3Error(response, 404, "NoSuchKey");
    const target = join(directory, key.replaceAll("/", "_"));

    try {
      signal.throwIfAborted();
      if (request.method === "GET") {
        const { size } = await stat(target);
        response.writeHead(200, { "Content-Length": size });
        await pipeline(createReadStream(target), response, { signal });
        return;
      }

      if (request.method === "DELETE" && key.startsWith("stage/")) {
        const { size } = await stat(target);
        await unlink(target);
        storedBytes -= size;
        return response.writeHead(204).end();
      }

      if (request.method !== "PUT") return s3Error(response, 405, "MethodNotAllowed");
      const size = Number(request.headers["content-length"]);
      if (!Number.isSafeInteger(size) || size < 1 || size > maxObjectBytes) return s3Error(response, 400, "InvalidArgument");
      const conditional = request.headers["if-none-match"] === "*";
      if ((key.startsWith("stage/") || key.startsWith("originals/")) && !conditional) {
        return s3Error(response, 400, "MissingConditionalHeader");
      }
      if (storedBytes + size > volumeLimit || admittedBytes + size > trafficLimit) {
        return s3Error(response, 507, "InsufficientStorage");
      }
      const temporary = join(directory, randomUUID() + ".partial");
      storedBytes += size;
      admittedBytes += size;
      peakBytes = Math.max(peakBytes, storedBytes);
      let committed = false;
      try {
        // Keep the connection alive after a 412 by consuming the attempted PUT.
        let bytes = 0;
        const count = new Transform({
          transform(chunk, _encoding, done) {
            bytes += chunk.length;
            receivedBytes += chunk.length;
            done(bytes > size ? new Error("PUT excessif") : null, chunk);
          }
        });
        await pipeline(request, count, createWriteStream(temporary, { flags: "wx" }), { signal });
        if (bytes !== size) return s3Error(response, 400, "IncompleteBody");

        if (conditional) await link(temporary, target);
        else await rename(temporary, target); // Derivative keys include the attempt number.
        committed = true;
        if (key.startsWith("stage/") && request.headers["x-og-load-drop-ack"] === "yes" && droppedAcks === 0) {
          droppedAcks++;
          response.destroy();
        } else {
          response.writeHead(200, { ETag: '"local-load-test"' }).end();
        }
      } finally {
        if (!committed) storedBytes -= size;
        await rm(temporary, { force: true });
      }
    } catch (error) {
      if (error.code === "ENOENT") s3Error(response, 404, "NoSuchKey");
      else if (error.code === "EEXIST") s3Error(response, 412, "PreconditionFailed");
      else s3Error(response, 503, "LocalStorageFailure");
    }
  });

  return {
    ...server,
    bucket,
    async inventory() {
      return (await readdir(directory)).map((file) => file.replaceAll("_", "/"));
    },
    metrics: () => ({ receivedBytes, peakBytes, storedBytes, droppedAcks })
  };
}

module.exports = { listen, startStorage };
