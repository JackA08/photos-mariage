"use strict";

const { passwordHash } = require("./admin");

async function main() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 1026) throw new Error("Mot de passe trop long.");
    chunks.push(chunk);
  }
  const password = Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "");
  if (password.length < 16) throw new Error("Utilisez au moins 16 caractères.");
  console.log(await passwordHash(password));
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
