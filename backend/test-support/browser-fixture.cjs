"use strict";

const { createServer } = require("node:http");
const { once } = require("node:events");
const { readFile } = require("node:fs/promises");
const { extname, resolve, sep } = require("node:path");

async function browserFixture({ adapter = "scaleway", handle, apiUrl } = {}) {
  const root = resolve(__dirname, "../..");
  const contentTypes = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".json": "application/json", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".webp": "image/webp" };
  let origin;
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, "http://127.0.0.1");
    try {
      if (handle && await handle(req, res, pathname)) return;
      const path = resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
      if (!path.startsWith(root + sep) || !/^\/(?:index\.html|manifest\.json|[\w-]+\.(?:js|css)|assets\/icone-[\w-]+\.svg|assets\/identite\/[\w-]+\.(?:ttf|webp))$/.test(pathname === "/" ? "/index.html" : pathname)) {
        res.writeHead(404).end();
        return;
      }
      let file = await readFile(path);
      if (path.endsWith("index.html")) {
        file = file.toString("utf8")
          .replace(/(name="og-api-base-url" content=")[^"]+/, "$1" + (apiUrl ?? origin))
          .replace(/(name="og-api-adapter" content=")[^"]+/, "$1" + adapter);
      }
      res.writeHead(200, { "Content-Type": contentTypes[extname(path)] }).end(file);
    } catch (error) {
      res.writeHead(500).end(error.message);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, close: () => new Promise((resolve) => server.close(resolve)) };
}

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function json(res, value, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(value));
  return true;
}

module.exports = { body, browserFixture, json };
