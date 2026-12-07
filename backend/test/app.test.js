"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");

async function withServer(pool, callback) {
  const app = createApp({
    pool,
    corsOrigins: ["https://photos.example"]
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();

  try {
    await callback(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

test("health endpoint responds without querying the database", async () => {
  const pool = {
    query() {
      throw new Error("health endpoint must not query PostgreSQL");
    }
  };

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/healthz`);
    const headResponse = await fetch(`${baseUrl}/healthz`, {
      method: "HEAD"
    });

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
    assert.equal(headResponse.status, 200);
    assert.equal(await headResponse.text(), "");
  });
});

test("readiness endpoint checks PostgreSQL", async () => {
  const pool = {
    async query(statement) {
      assert.equal(statement, "SELECT 1");
      return { rows: [{ "?column?": 1 }] };
    }
  };

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/readyz`);

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ready" });
  });
});

test("readiness returns 503 when PostgreSQL is unavailable", async () => {
  const pool = {
    async query() {
      throw new Error("database unavailable");
    }
  };

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/readyz`);

    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: "not_ready" });
  });
});

test("readiness recovers when PostgreSQL connectivity returns", async () => {
  let databaseAvailable = false;
  const pool = {
    async query() {
      if (!databaseAvailable) {
        throw new Error("database unavailable");
      }

      return { rows: [{ "?column?": 1 }] };
    }
  };

  await withServer(pool, async (baseUrl) => {
    const unavailable = await fetch(`${baseUrl}/readyz`);
    const healthDuringOutage = await fetch(`${baseUrl}/healthz`);

    databaseAvailable = true;
    const availableAgain = await fetch(`${baseUrl}/readyz`);

    assert.equal(unavailable.status, 503);
    assert.equal(healthDuringOutage.status, 200);
    assert.equal(availableAgain.status, 200);
    assert.deepEqual(await availableAgain.json(), { status: "ready" });
  });
});

test("CORS allows only configured origins", async () => {
  const pool = { async query() { return { rows: [] }; } };

  await withServer(pool, async (baseUrl) => {
    const allowed = await fetch(`${baseUrl}/healthz`, {
      headers: { Origin: "https://photos.example" }
    });
    const denied = await fetch(`${baseUrl}/healthz`, {
      headers: { Origin: "https://unexpected.example" }
    });

    assert.equal(
      allowed.headers.get("access-control-allow-origin"),
      "https://photos.example"
    );
    assert.equal(
      denied.headers.get("access-control-allow-origin"),
      null
    );
  });
});

test("unknown routes return a structured 404", async () => {
  const pool = { async query() { return { rows: [] }; } };

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/not-a-route`);

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: {
        code: "NOT_FOUND",
        message: "Route not found."
      }
    });
  });
});

test("upload routes are unavailable when storage is unconfigured", async () => {
  const pool = { async query() { return { rows: [] }; } };

  await withServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/v1/photos/uploads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idempotencyKey: "test" })
    });

    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: {
        code: "NOT_FOUND",
        message: "Route not found."
      }
    });
  });
});
