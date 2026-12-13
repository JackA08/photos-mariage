"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const specificationPath = path.join(
  __dirname,
  "..",
  "..",
  "docs",
  "openapi.json"
);
const specification = JSON.parse(fs.readFileSync(specificationPath, "utf8"));

test("OpenAPI marks implemented endpoints separately from planned endpoints", () => {
  const operations = Object.entries(specification.paths).flatMap(
    ([route, pathItem]) =>
      Object.entries(pathItem)
        .filter(([method]) =>
          ["get", "head", "post", "put", "patch", "delete"].includes(method)
        )
        .map(([method, operation]) => ({
          route,
          method,
          status: operation["x-implementation-status"]
        }))
  );
  const implemented = operations
    .filter((operation) => operation.status === "implemented")
    .map(({ route, method }) => `${method.toUpperCase()} ${route}`)
    .sort();

  assert.deepEqual(implemented, [
    "DELETE /v1/admin/sessions/current",
    "GET /healthz",
    "GET /readyz",
    "GET /v1/admin/backup",
    "GET /v1/admin/backup/{photoId}/access-url",
    "GET /v1/admin/gallery",
    "GET /v1/gallery/status",
    "GET /v1/photos",
    "GET /v1/photos/{photoId}/access-url",
    "GET /v1/photos/{photoId}/processing",
    "HEAD /healthz",
    "HEAD /readyz",
    "PATCH /v1/admin/gallery",
    "POST /v1/admin/gallery/lock",
    "POST /v1/admin/gallery/open",
    "POST /v1/admin/photos/{photoId}/restore",
    "POST /v1/admin/sessions",
    "POST /v1/internal/jobs/process",
    "POST /v1/photos/uploads",
    "POST /v1/photos/{photoId}/confirm",
    "POST /v1/photos/{photoId}/ownership",
    "POST /v1/photos/{photoId}/withdraw"
  ]);
  assert.ok(operations.every((operation) => operation.status));
  assert.ok(specification["x-legacy-gas-api"].length > 0);

  const references = [];
  function collectReferences(value) {
    if (!value || typeof value !== "object") {
      return;
    }

    for (const [key, nestedValue] of Object.entries(value)) {
      if (key === "$ref" && typeof nestedValue === "string") {
        references.push(nestedValue);
      } else {
        collectReferences(nestedValue);
      }
    }
  }

  collectReferences(specification);

  for (const reference of references) {
    assert.ok(reference.startsWith("#/"), `External reference is not expected: ${reference}`);
    const target = reference
      .slice(2)
      .split("/")
      .reduce((current, segment) => current && current[segment], specification);
    assert.ok(target, `Unresolved OpenAPI reference: ${reference}`);
  }
});
