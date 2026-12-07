"use strict";

const { readdirSync } = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const base = path.join(__dirname, "..");
const directories = ["src", "test", "test-support"];
const files = directories.flatMap((dir) =>
  readdirSync(path.join(base, dir), { recursive: true })
    .filter((name) => /\.(?:c?js)$/.test(name))
    .map((name) => path.join(base, dir, name)));
const frontend = ["api-client.js", "photo-queue.js", "gallery-ui.js", "admin-ui.js", "app-ui.js", "service-worker.js"];
for (const file of [...files, ...[...frontend, "scripts/sauvegarde-photos.cjs"].map((name) => path.join(base, "..", name))]) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}
