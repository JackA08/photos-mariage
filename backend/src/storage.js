"use strict";

const {
  DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand, S3Client
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const { ApiError } = require("./http");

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

  async function send(command, timeout = 90_000) {
    try {
      return await client.send(command, { abortSignal: AbortSignal.timeout(timeout) });
    } catch (error) {
      if (error.$metadata?.httpStatusCode === 404) return null;
      throw new ApiError(503, "STORAGE_UNAVAILABLE", "Le stockage est temporairement indisponible.");
    }
  }

  return {
    async check() {
      if (!await send(new HeadBucketCommand({ Bucket: bucket }), 2000)) {
        throw new ApiError(503, "STORAGE_UNAVAILABLE", "Bucket indisponible.");
      }
    },
    async signUpload(key, { size, type, seconds }) {
      const url = await getSignedUrl(client, new PutObjectCommand({
        Bucket: bucket, Key: key, ContentLength: size, ContentType: type
      }), {
        expiresIn: seconds,
        signableHeaders: new Set(["content-length", "content-type"])
      });
      const signed = new URL(url).searchParams.get("X-Amz-SignedHeaders")?.split(";");
      if (!signed?.includes("content-length") || !signed.includes("content-type")) {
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
    async read(key, expectedSize) {
      const object = await send(new GetObjectCommand({ Bucket: bucket, Key: key }));

      if (!object) return null;
      if (object.ContentLength !== expectedSize) {
        object.Body.destroy();
        throw new ApiError(409, "UPLOAD_INTEGRITY_MISMATCH", "La taille reçue diffère de la taille annoncée.");
      }

      const bytes = Buffer.allocUnsafe(expectedSize);
      let offset = 0;
      for await (const chunk of object.Body) {
        if (offset + chunk.length > expectedSize) {
          throw new ApiError(409, "UPLOAD_INTEGRITY_MISMATCH", "Le fichier reçu est trop volumineux.");
        }
        chunk.copy(bytes, offset);
        offset += chunk.length;
      }
      if (offset !== expectedSize) {
        throw new ApiError(409, "UPLOAD_INTEGRITY_MISMATCH", "Le fichier reçu est incomplet.");
      }
      return bytes;
    },
    async write(key, bytes, type) {
      const result = await send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: bytes, ContentLength: bytes.length,
        ContentType: type, CacheControl: "private, no-store"
      }));
      if (!result) throw new ApiError(503, "STORAGE_UNAVAILABLE", "L’écriture de l’objet a échoué.");
    },
    async deleteStage(id) {
      await send(new DeleteObjectCommand({ Bucket: bucket, Key: `stage/${id}` }));
    }
  };
}

module.exports = { createStorage };
