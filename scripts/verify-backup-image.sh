#!/usr/bin/env bash
# Run from the repository root on Linux amd64 with Node 22 and BuildKit.
set -euo pipefail
revision=3861368602f2dbf5430b4e3e412bfcee4d3ec65c
image=og-mariage-backup-test:pr23-3861368
test "$(git rev-parse HEAD:backend)" = 4bd51c5e825e55110e5fbb5205b831a17cab0939 || {
  echo "Le backend a changé. Revoir la révision, l’arbre et le tag avant toute construction." >&2
  exit 1
}
node -e 'if (process.versions.node.split(".")[0] !== "22" || process.arch !== "x64" || process.platform !== "linux") process.exit(1)'
unset TEST_DATABASE_URL DATABASE_URL
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
# Only tracked files. No local secrets, credentials or installed modules in the context.
git archive HEAD | tar -xf - -C "$work"
cd "$work"
export npm_config_cache="$work/cache"
(
  cd backend
  npm ci --no-audit --no-fund
  npm run check
  npm test
)
# Reuse the pinned API base and lockfile. Mount the freshly populated npm cache
# only for installation. Nothing in that mount is committed to a layer.
sed -e 's@^RUN npm ci .*@RUN --mount=type=bind,from=cache,source=_cacache,target=/root/.npm/_cacache,rw npm ci --offline --omit=dev@' \
    -e 's@^CMD .*@CMD ["node", "src/archive.js"]@' backend/Dockerfile > Dockerfile.backup
docker build --platform linux/amd64 --network none --build-context cache="$work/cache" \
  --file Dockerfile.backup --tag "$image" --label "org.opencontainers.image.revision=$revision" backend
test "$(docker image inspect --format '{{json .Config.Cmd}}' "$image")" = '["node","src/archive.js"]'
docker run --rm --network none --read-only "$image" node -e '
  const fs = require("node:fs");
  const assert = require("node:assert/strict");
  assert.match(process.version, /^v22\./);
  assert.notEqual(process.getuid(), 0);
  assert.equal(process.cwd(), "/app");
  assert.equal(typeof require("./src/archive").archive, "function");
  assert.equal(typeof require("./src/backup-store").backupStore, "function");
  for (const name of ["pg","@aws-sdk/client-s3","sharp","heic-decode"]) require(name);
  assert.ok(fs.statSync("migrations/009_s3_backup.sql").size > 0);
  console.log("Node", process.version, "UID", process.getuid(), "modules OK");
'
for path in src/archive.js src/backup-store.js migrations/009_s3_backup.sql; do
  docker run --rm --network none --read-only "$image" cat "$path" | cmp - "backend/$path"
done
docker image inspect --format '{{.Id}} {{.Os}}/{{.Architecture}} {{json .Config.Cmd}}' "$image"
