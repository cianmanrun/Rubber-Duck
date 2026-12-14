import { createHash } from "node:crypto";
import { guide } from "./src/guide.js";
import { build } from "esbuild";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
await mkdir("dist/fonts", { recursive: true });
await cp("public", "dist", { recursive: true });
for (const name of ["geist", "geist-mono"])
  await cp("../site/fonts/" + name + ".woff2", "dist/fonts/" + name + ".woff2");
const original = await readFile("../site/css/app.css", "utf8");
const shell = original.slice(0, original.indexOf("/* ================= hero"));
await writeFile(
  "dist/shell.css",
  shell.replaceAll("url(/fonts/", "url(./fonts/"),
);
await build({
  entryPoints: ["src/app.js", "src/protocol.js"],
  bundle: true,
  format: "esm",
  splitting: true,
  platform: "browser",
  target: "es2022",
  outdir: "dist/js",
  minify: true,
  legalComments: "eof",
  define: {
    global: "globalThis",
    "process.env.NODE_ENV": '"production"',
    "process.env.ANCHOR_BROWSER": '"true"',
    "process.env.BROWSER": '"true"',
  },
  inject: ["src/shim.js"],
});

let page = (await readFile("public/index.html", "utf8")).replace(
  "<!-- generated guide -->",
  () => guide(),
);
for (const asset of ["style.css", "shell.css", "js/app.js"]) {
  const bytes = await readFile("dist/" + asset);
  const version = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
  page = page.replace(
    '"./' + asset + '"',
    '"./' + asset + "?v=" + version + '"',
  );
}
await writeFile("dist/index.html", page);
