// Renders media/<id>.mp4 and its poster from scenes.js and data/explainers.json.
//
//   npm install && npm run render            every explainer
//   node render.mjs lipid-chain              one of them
//   node render.mjs lipid-chain --stills DIR one frame per second, for checking a change
//
// The frames are drawn on a canvas in Chromium and piped to ffmpeg, so what is committed in
// media/ can always be rebuilt from text.

import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..", "..");
const { explainers } = JSON.parse(await fs.readFile(path.join(root, "data", "explainers.json"), "utf8"));
const args = process.argv.slice(2), stillsAt = args.indexOf("--stills"), stills = stillsAt >= 0 ? args[stillsAt + 1] : null;
const wanted = args.filter((arg, index) => !arg.startsWith("--") && (stillsAt < 0 || index !== stillsAt + 1));
const selected = explainers.filter((entry) => !wanted.length || wanted.includes(entry.id));
const FPS = 30, POSTER_SECONDS = { "lipid-chain": 30, "gpx4-two-hits": 47, "fsp1-backup": 37 };

const face = async (family, weight, file, range) => {
  const bytes = await fs.readFile(path.join(here, "node_modules", "@fontsource", file));
  return `@font-face{font-family:"${family}";font-weight:${weight};${range ? `unicode-range:${range};` : ""}src:url(data:font/woff2;base64,${bytes.toString("base64")})}`;
};
const faces = (await Promise.all([
  ...[500, 700].flatMap((weight) => ["latin", "latin-ext", "greek"].map((subset) => face(`Noto ${subset}`, weight, `noto-sans/files/noto-sans-${subset}-${weight}-normal.woff2`))),
  face("Playfair Display", 600, "playfair-display/files/playfair-display-latin-600-normal.woff2"),
])).join("");
const scenes = (await fs.readFile(path.join(here, "scenes.js"), "utf8")).replaceAll('"${family}"`', '"${family}", "Noto latin", "Noto latin-ext", "Noto greek", sans-serif`');

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
async function render(entry) {
  const page = await browser.newPage();
  await page.setContent(`<style>${faces}</style><canvas width="1280" height="720"></canvas>`);
  await page.addScriptTag({ content: scenes });
  await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
  const frame = async (t, quality) => Buffer.from(await page.evaluate(([item, at, q]) => window.captureFrame(item, at, q), [entry, t, quality]), "base64");
  if (stills) {
    for (let t = 0; t < entry.duration; t++) await fs.writeFile(path.join(stills, `${entry.id}-${String(t).padStart(2, "0")}.jpg`), await frame(t + 0.5));
    return;
  }
  await fs.writeFile(path.join(root, entry.poster), await frame(POSTER_SECONDS[entry.id], 0.82));
  const ffmpeg = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-map_metadata", "-1", path.join(root, entry.src)], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i < entry.duration * FPS; i++) if (!ffmpeg.stdin.write(await frame(i / FPS))) await once(ffmpeg.stdin, "drain");
  ffmpeg.stdin.end();
  const [code] = await once(ffmpeg, "close");
  if (code !== 0) throw new Error(`ffmpeg exited ${code} for ${entry.id}`);
  console.log(`${entry.src} ${((await fs.stat(path.join(root, entry.src))).size / 1e6).toFixed(2)} MB`);
}
await Promise.all(selected.map(render));
await browser.close();
