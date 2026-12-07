"use strict";

const { createReadStream } = require("node:fs");
const {
  DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { ApiError, uuidPattern } = require("./http");

function createStorage({ endpoint, region, bucket, accessKeyId, secretAccessKey, pathStyle }) {
  const client = new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: pathStyle,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: 2
  });

  async function send(command, { signal = AbortSignal.timeout(90_000), conditional = false } = {}) {
    try {
      return await client.send(command, { abortSignal: signal });
    } catch (error) {
      const status = error.$metadata?.httpStatusCode;
      if (status === 404) return null;
      if (status === 412 && conditional) return false;
      if (status === 403 && command instanceof GetObjectCommand) {
        throw new ApiError(503, "STORAGE_READ_DENIED", "Le stockage ne permet pas de lire cet objet.");
      }
      throw new ApiError(503, "STORAGE_UNAVAILABLE", "Le stockage est temporairement indisponible.");
    }
  }

  return {
    async check() {
      if (!await send(new HeadObjectCommand({ Bucket: bucket, Key: "health/ready" }), { signal: AbortSignal.timeout(2000) })) {
        throw new ApiError(503, "STORAGE_UNAVAILABLE", "Objet de disponibilité du stockage absent.");
      }
    },
    async signUpload(key, { size, type, seconds }) {
      const headers = ["content-length", "content-type", "if-none-match"];
      const url = await getSignedUrl(client, new PutObjectCommand({
        Bucket: bucket, Key: key, ContentLength: size, ContentType: type, IfNoneMatch: "*"
      }), { expiresIn: seconds, signableHeaders: new Set(headers) });
      const signed = new URL(url).searchParams.get("X-Amz-SignedHeaders")?.split(";") ?? [];
      if (headers.some((name) => !signed.includes(name))) {
        throw new Error("Missing required signed upload headers.");
      }
      return url;
    },
    signRead(key, { seconds, disposition }) {
      return getSignedUrl(client, new GetObjectCommand({
        Bucket: bucket, Key: key, ResponseContentDisposition: disposition,
        ResponseCacheControl: "private, no-store"
      }), { expiresIn: seconds });
    },
    async openRead(key) {
      const signal = AbortSignal.timeout(90_000);
      const object = await send(new GetObjectCommand({ Bucket: bucket, Key: key }), { signal });
      if (!object) return null;
      return { stream: object.Body, size: object.ContentLength, signal };
    },
    async writeOriginal(key, path, size, type) {
      const stream = createReadStream(path);
      try {
        const result = await send(new PutObjectCommand({
          Bucket: bucket, Key: key, Body: stream, ContentLength: size,
          ContentType: type, IfNoneMatch: "*", CacheControl: "private, no-store"
        }), { conditional: true });
        if (result === null) throw new ApiError(503, "STORAGE_UNAVAILABLE", "L’écriture de l’original a échoué.");
      } finally {
        stream.destroy();
      }
    },
    async write(key, bytes, type) {
      const result = await send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: bytes, ContentLength: bytes.length,
        ContentType: type, CacheControl: "private, no-store"
      }));
      if (!result) throw new ApiError(503, "STORAGE_UNAVAILABLE", "L’écriture de l’objet a échoué.");
    },
    async deleteStage(id) {
      if (!uuidPattern.test(id)) throw new TypeError("Invalid temporary grant ID.");
      await send(new DeleteObjectCommand({ Bucket: bucket, Key: `stage/${id}` }));
    }
  };
}

module.exports = { createStorage };
