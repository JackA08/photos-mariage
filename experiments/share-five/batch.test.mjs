import test from "node:test";
import assert from "node:assert/strict";
import client from "../../api-client.js";
import { prepare } from "./batch.mjs";

function adapter(count = 5) {
  return client.create({provider: "scaleway", baseUrl: "https://test.invalid",
    fetchImpl: async url => {
      if (url.endsWith("/v1/photos?limit=5")) {
        return Response.json({ photos: Array.from({length: count}, (_, i) => ({ id: String(i+1) })) });
      }
      const [, id] = url.match(/\/photos\/(\d)\/access-url\?variant=original$/);
      return Response.json({url: "https://storage.invalid/" + id, contentType: "image/heic"});
    }});
}

test("adapter original, octets et type conservés", async () => {
  const files = await prepare(adapter(), async url => new Response(Uint8Array.of(+url.at(-1))));
  assert.equal(files.length, 5);
  for (const [i, file] of files.entries()) {
    assert.equal(file.type, "image/heic");
    assert.deepEqual(await file.bytes(), Uint8Array.of(i+1));
  }
});

test("aucun lot partiel ou trop volumineux", async () => {
  await assert.rejects(prepare(adapter(4)), /Cinq/);
  await assert.rejects(prepare(adapter(), async () => new Response(null, {status:403})));
  const blob = new Blob([new Uint8Array(11 * 1024 ** 2)]);
  await assert.rejects(prepare(adapter(), async () => ({ok:true, blob:()=>blob})), /50 Mio/);
});
