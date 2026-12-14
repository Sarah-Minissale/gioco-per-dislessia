import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const workerPath = resolve("dist/server/index.js");
const source = await readFile(workerPath, "utf8");
assert.equal(source.includes("__OCTO_"), false, "Asset placeholders must be replaced");
assert.equal(source.includes("ELEVENLABS_API_KEY="), false, "Secret values must never enter the artifact");

const moduleUrl = `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const worker = (await import(moduleUrl)).default;
assert.equal(typeof worker?.fetch, "function", "Worker must export default.fetch");

const home = await worker.fetch(new Request("https://example.test/"), {});
assert.equal(home.status, 200);
assert.match(await home.text(), /Il Regno di Lumera/);

const script = await worker.fetch(new Request("https://example.test/game.js"), {});
assert.equal(script.status, 200);
assert.match(await script.text(), /\/api\/speak/);

const three = await worker.fetch(new Request("https://example.test/vendor/three.module.min.js"), {});
assert.equal(three.status, 200);
assert.match(await three.text(), /WebGLRenderer/);

const threeCore = await worker.fetch(new Request("https://example.test/vendor/three.core.js"), {});
assert.equal(threeCore.status, 200);
assert.match(await threeCore.text(), /Vector3/);

const font = await worker.fetch(new Request("https://example.test/fonts/OpenDyslexic-Regular.woff"), {});
assert.equal(font.status, 200);
assert.equal(font.headers.get("content-type"), "font/woff");

const noSecret = await worker.fetch(new Request("https://example.test/api/speak", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ text: "Octo, la corrente ha spinto rocce e alghe sul sentiero della foresta." }),
}), {});
assert.equal(noSecret.status, 503);

const rejectedPhrase = await worker.fetch(new Request("https://example.test/api/speak", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ text: "Testo arbitrario" }),
}), { ELEVENLABS_API_KEY: "test-only" });
assert.equal(rejectedPhrase.status, 400);

console.log("Worker routes, secret boundary, and speech allowlist are valid.");
