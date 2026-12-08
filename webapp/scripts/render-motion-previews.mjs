import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { once } from "node:events";

const webapp = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const project = path.resolve(webapp, "..");
const outputRoot = path.join(webapp, "public", "library", "motion-prompt");
const source = "https://showheyohtaki.github.io/motion-prompt";
const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const onlyArg = args.find(arg => arg.startsWith("--only="))?.split("=")[1];
const only = new Set((onlyArg || "").split(",").filter(Boolean));
const force = args.includes("--force");
const fps = Number(args.find(arg => arg.startsWith("--fps="))?.split("=")[1] || 12);

function playwright() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, path.join(project, "build/mac/映序工作台.app/Contents/Resources/engine/_internal/playwright/driver/package")].filter(Boolean);
  for (const candidate of candidates) {
    try { return require(candidate); } catch { }
  }
  throw new Error("找不到 Playwright。请设置 PLAYWRIGHT_MODULE 为现有 Playwright 模块路径。");
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} · HTTP ${response.status}`);
  return response.text();
}

async function exists(file) {
  try { return (await stat(file)).size > 0; } catch { return false; }
}

function decode(dataUrl) {
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
}

async function encodeVideo(renderFrame, frameCount, destination) {
  const encoder = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-vcodec", "mjpeg", "-framerate", String(fps), "-i", "pipe:0", "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-movflags", "+faststart", destination]);
  let errors = "";
  encoder.stderr.on("data", chunk => { errors += chunk.toString(); });
  const completion = once(encoder, "close");
  for (let frame = 0; frame < frameCount; frame += 1) {
    const data = decode(await renderFrame(frame));
    if (!encoder.stdin.write(data)) await once(encoder.stdin, "drain");
  }
  encoder.stdin.end();
  const [code] = await completion;
  if (code !== 0) throw new Error(`FFmpeg 退出码 ${code}: ${errors}`);
}

const catalog = await (await fetch(`${source}/api/v1/catalog.json`)).json();
const selected = catalog.elements.filter(item => only.size === 0 || only.has(item.id));
if (!selected.length) throw new Error("没有匹配的素材编号");
const { chromium } = playwright();
const systemChrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath = process.env.CHROMIUM_EXECUTABLE || (await exists(systemChrome) ? systemChrome : undefined);
const browser = await chromium.launch({ headless: true, executablePath });
const manifest = { version: catalog.version, generatedAt: new Date().toISOString(), fps, count: 0, items: {} };
const failures = [];
const kitCache = new Map();

if (!force && await exists(path.join(outputRoot, "manifest.json"))) {
  const previous = JSON.parse(await readFile(path.join(outputRoot, "manifest.json"), "utf8"));
  Object.assign(manifest.items, previous.items || {});
}

try {
  for (const [index, item] of selected.entries()) {
    const directory = path.join(outputRoot, item.id);
    const poster = path.join(directory, "poster.webp");
    const preview = path.join(directory, "preview.mp4");
    await mkdir(directory, { recursive: true });
    const posterUrl = `/library/motion-prompt/${item.id}/poster.webp`;
    const previewUrl = `/library/motion-prompt/${item.id}/preview.mp4`;
    try {
      if (item.pack === "artstyle") {
        const imageUrl = `${source}/packs/artstyle/img/style-${String(item.no).padStart(2, "0")}.webp`;
        const response = await fetch(imageUrl);
        if (!response.ok) throw new Error(`${imageUrl} · HTTP ${response.status}`);
        await writeFile(poster, Buffer.from(await response.arrayBuffer()));
        const sourceHash = createHash("sha256").update(imageUrl).update(await readFile(poster)).digest("hex");
        manifest.items[item.id] = { posterUrl, sourceHash, width: item.width, height: item.height };
      } else {
        const [kit, code] = await Promise.all([
          kitCache.has(item.pack) ? kitCache.get(item.pack) : fetchText(`${source}/api/v1/kit/${item.pack}.js`).then(text => { kitCache.set(item.pack, text); return text; }),
          fetchText(`${source}/api/v1/en/e/${item.id}.txt`),
        ]);
        const sourceHash = createHash("sha256").update(kit).update(code).digest("hex");
        if (force || !await exists(poster) || !await exists(preview)) {
          const page = await browser.newPage({ viewport: { width: item.width + 40, height: item.height + 40 }, deviceScaleFactor: 1 });
          try {
            await page.setContent(`<style>html,body{margin:0;background:transparent}canvas{display:block}</style><canvas id="motion" width="${item.width}" height="${item.height}"></canvas>`);
            await page.evaluate(({ kitSource, elementSource, width, height, cycle }) => {
              eval(`${kitSource}\n${elementSource}\nwindow.__motionCell = CELLS.find(Boolean);`);
              const cell = window.__motionCell;
              if (!cell) throw new Error("官方元素没有注册 CELLS");
              const canvas = document.getElementById("motion");
              const context = canvas.getContext("2d");
              const render = time => {
                context.setTransform(1, 0, 0, 1, 0, 0);
                context.clearRect(0, 0, width, height);
                context.save();
                cell(context, width, height, time);
                context.restore();
              };
              window.__motionRender = render;
              window.__motionCycle = cycle;
            }, { kitSource: kit, elementSource: code, width: item.width, height: item.height, cycle: item.cycle });
            const posterTime = await page.evaluate(cycle => {
              let best = { time: cycle * 0.25, score: -1 };
              for (let index = 0; index < 20; index += 1) {
                const time = cycle * (index + 0.5) / 20;
                window.__motionRender(time);
                const canvas = document.getElementById("motion");
                const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
                const colors = new Set();
                let sum = 0, squares = 0, count = 0;
                for (let pixel = 0; pixel < data.length; pixel += 64) {
                  const key = `${data[pixel] >> 4},${data[pixel + 1] >> 4},${data[pixel + 2] >> 4},${data[pixel + 3] >> 6}`;
                  colors.add(key);
                  const luma = data[pixel] * 0.2126 + data[pixel + 1] * 0.7152 + data[pixel + 2] * 0.0722;
                  sum += luma; squares += luma * luma; count += 1;
                }
                const variance = squares / count - Math.pow(sum / count, 2);
                const score = colors.size * 20 + variance;
                if (score > best.score) best = { time, score };
              }
              return best.time;
            }, item.cycle);
            await page.evaluate(time => window.__motionRender(time), posterTime);
            const posterData = await page.evaluate(() => document.getElementById("motion").toDataURL("image/webp", 0.92));
            await writeFile(poster, decode(posterData));
            await encodeVideo(async frame => page.evaluate(time => {
              window.__motionRender(time);
              return document.getElementById("motion").toDataURL("image/jpeg", 0.9);
            }, frame / fps), Math.ceil(item.cycle * fps), preview);
          } finally {
            await page.close();
          }
        }
        manifest.items[item.id] = { posterUrl, previewUrl, sourceHash, width: item.width, height: item.height, cycle: item.cycle, fps };
      }
      manifest.count = Object.keys(manifest.items).length;
      await writeFile(path.join(outputRoot, "manifest.json"), JSON.stringify(manifest, null, 2));
      console.log(`[${index + 1}/${selected.length}] #${item.id} ${item.slug} 完成`);
    } catch (error) {
      delete manifest.items[item.id];
      failures.push({ id: item.id, slug: item.slug, pack: item.pack, error: error instanceof Error ? error.message : String(error) });
      console.error(`[${index + 1}/${selected.length}] #${item.id} ${item.slug} 失败：${failures.at(-1).error}`);
    }
  }
} finally {
  await browser.close();
}

manifest.count = Object.keys(manifest.items).length;
await mkdir(outputRoot, { recursive: true });
await writeFile(path.join(outputRoot, "manifest.json"), JSON.stringify(manifest, null, 2));
await writeFile(path.join(outputRoot, "failures.json"), JSON.stringify({ generatedAt: manifest.generatedAt, count: failures.length, failures }, null, 2));
console.log(`完成 ${manifest.count} 条，失败 ${failures.length} 条。`);
if (failures.length) process.exitCode = 1;
