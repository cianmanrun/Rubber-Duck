import { createHash } from "node:crypto";
import { guide } from "./src/guide.js";
import { home, marketTrack } from "./src/home.js";
import { navigation } from "./src/navigation.js";
import { byMarketCap, launchCard, officialCard } from "./src/market.js";
import { projectLinks } from "./src/project-bar.js";
import { build } from "esbuild";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
const people = JSON.parse(await readFile("public/people.json", "utf8"));
for (const person of people) {
  if (person.login || person.id) {
    if (!person.login || typeof person.id !== "string" || !/^[1-9]\d*$/.test(person.id))
      throw new Error(`Incomplete GitHub reward identity for ${person.name}`);
  }
}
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

const previews = JSON.parse(await readFile("src/market-preview.json", "utf8"));
const previewCards = previews.sort(byMarketCap).slice(0, 9).map((coin) =>
  launchCard(coin, people.find((person) => person.id === coin.id))
);
const view = {
  ...navigation(),
  home: home(people, marketTrack(officialCard({ placement: "carousel" }) + previewCards.join(""), true)),
  guide: guide(),
  links: projectLinks(null, null),
};
let page = await readFile("public/index.html", "utf8");
for (const [slot, markup] of Object.entries(view))
  page = page.replace("<!-- generated " + slot + " -->", () => markup);
const styles = await Promise.all(
  ["dist/shell.css", "dist/style.css"].map((file) => readFile(file, "utf8")),
);
page = page.replace("<!-- generated styles -->", () => "<style>\n" + styles.join("\n") + "\n</style>");
const app = await readFile("dist/js/app.js");
const revision = createHash("sha256").update(app).digest("hex").slice(0, 12);
page = page.replaceAll('"./js/app.js"', '"./js/app.js?v=' + revision + '"');
await writeFile("dist/index.html", page);
