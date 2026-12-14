import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [template, html, css, clientJs, threeJs, threeCoreJs, fontRegular, fontBold] = await Promise.all([
  readFile(resolve(root, "worker/index.js"), "utf8"),
  readFile(resolve(root, "index.html"), "utf8"),
  readFile(resolve(root, "style.css"), "utf8"),
  readFile(resolve(root, "game.js"), "utf8"),
  readFile(resolve(root, "vendor/three.module.min.js"), "utf8"),
  readFile(resolve(root, "vendor/three.core.js"), "utf8"),
  readFile(resolve(root, "assets/fonts/OpenDyslexic-Regular.woff")),
  readFile(resolve(root, "assets/fonts/OpenDyslexic-Bold.woff")),
]);

const output = template
  .replace('"__OCTO_HTML_ASSET__"', JSON.stringify(html))
  .replace('"__OCTO_CSS_ASSET__"', JSON.stringify(css))
  .replace('"__OCTO_JS_ASSET__"', JSON.stringify(clientJs))
  .replace('"__OCTO_THREE_ASSET__"', JSON.stringify(threeJs))
  .replace('"__OCTO_THREE_CORE_ASSET__"', JSON.stringify(threeCoreJs))
  .replace('"__OCTO_FONT_REGULAR__"', JSON.stringify(fontRegular.toString("base64")))
  .replace('"__OCTO_FONT_BOLD__"', JSON.stringify(fontBold.toString("base64")));

const dist = resolve(root, "dist");
await rm(dist, { recursive: true, force: true });
await mkdir(resolve(dist, "server"), { recursive: true });
await mkdir(resolve(dist, ".openai"), { recursive: true });
await writeFile(resolve(dist, "server/index.js"), output, "utf8");
await copyFile(resolve(root, ".openai/hosting.json"), resolve(dist, ".openai/hosting.json"));
console.log("Built server-backed Site without embedding secrets.");
