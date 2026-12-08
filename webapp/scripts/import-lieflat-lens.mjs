import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webapp = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = process.env.LIEFLAT_LENS_HTML || "/Volumes/EXTERNAL_USB/kimi/storage/analysis/lieflat-code-video/lens/index.html";
const output = path.join(webapp, "public/library/lieflat-lens/catalog.json");
const typescriptOutput = path.join(webapp, "src/pages/lensLibraryData.ts");
const html = await readFile(source, "utf8");
const pagesBlock = html.slice(html.indexOf("const PAGES"), html.indexOf("];", html.indexOf("const PAGES")) + 2);
const chapters = [
  { title: "镜头运动", category: "camera-light", usage: "运镜与转场", pattern: "dolly" },
  { title: "转场与递接", category: "motion", usage: "转场与连接", pattern: "mask" },
  { title: "镜头与转场（续）", category: "camera-light", usage: "运镜与转场", pattern: "parallax" },
  { title: "物理与节奏", category: "motion", usage: "物理与节奏", pattern: "overshoot" },
  { title: "界面展示", category: "motion", usage: "界面展示", pattern: "rack" },
  { title: "文字与主张", category: "motion", usage: "文字与主张", pattern: "typography" },
  { title: "证明与数据", category: "motion", usage: "证明与数据", pattern: "hud" },
  { title: "节奏、界面与收尾", category: "motion", usage: "节奏与收尾", pattern: "rim" },
];
const tilePattern = /\['(\d{2})','([^']+)','([^']+)'(?:, '([^']+)')?\]/g;
const tiles = [...pagesBlock.matchAll(tilePattern)];
if (tiles.length !== 64) throw new Error(`Lens 条目数量应为 64，实际为 ${tiles.length}`);
const items = tiles.map((match, index) => {
  const id = String(index + 1).padStart(2, "0");
  const chapterIndex = Math.floor(index / 8);
  const chapter = chapters[chapterIndex];
  const zh = match[2];
  const en = match[3];
  const antiExample = match[4] === "bad" || id === "16";
  const implementation = antiExample ? "anti-example" : id === "32" ? "principle" : ["15", "37"].includes(id) ? "custom" : "production";
  const implementationLabel = implementation === "anti-example" ? "反例，不作为生产模板" : implementation === "principle" ? "节奏原则，不是可执行组件" : implementation === "custom" ? "需要自定义实现" : "公开 Lens 有对应生产映射；完整组件不在公开包";
  return {
    id: `lieflat-lens-${id}`,
    category: chapter.category,
    name: zh,
    summary: `${en} · ${chapter.title} · ${implementationLabel}`,
    fields: {
      styleCategory: `Lieflat Lens → ${chapter.title}`,
      visualFeatures: `${zh} / ${en}；只借鉴运动机制，不复制示例界面与品牌`,
      palette: "由具体项目和个人指纹决定",
      typography: "由信息层级决定，不沿用示例文字",
      texture: "由项目媒介决定",
      lighting: "由前后景和信息目的决定",
      composition: "先确定主体与连接对象，再使用对应镜头机制",
      usage: chapter.usage,
    },
    prompt: `使用 Lieflat Lens #${id} ${en}（${zh}）作为镜头参考。先写本镜的信息目的、主角和与前后镜的连接对象，再只借鉴运动机制，不复制示例界面、配色、文字或品牌。${implementationLabel}。`,
    source: `Lieflat Code Video · Lens #${id} · PolyForm Noncommercial 1.0.0 · 非商业用途；商用另需授权`,
    sourceUrl: "https://github.com/larashero3-dotcom/lieflat-code-video/blob/main/lens/index.html",
    specUrl: "https://raw.githubusercontent.com/larashero3-dotcom/lieflat-code-video/main/lens/index.html",
    sourceCategory: chapter.title,
    sourcePack: "lieflat-lens",
    sourceSubcategory: chapter.title,
    sourceType: "lieflat-lens",
    remoteId: id,
    usageGroup: chapter.usage,
    preview: { posterUrl: `/library/lieflat-lens/${id}/poster.webp`, previewUrl: `/library/lieflat-lens/${id}/preview.mp4` },
    mediaKind: "video",
    pattern: chapter.pattern,
    lens: {
      englishName: en,
      chapter: chapter.title,
      implementation,
      license: "PolyForm Noncommercial 1.0.0",
      licenseUrl: "https://github.com/larashero3-dotcom/lieflat-code-video/blob/main/LICENSE.md",
      sourceNote: implementationLabel,
    },
    status: implementation === "anti-example" ? "candidate" : "confirmed",
  };
});
await mkdir(path.dirname(output), { recursive: true });
await writeFile(output, JSON.stringify(items, null, 2) + "\n");
await writeFile(typescriptOutput, `import type { LibraryItem } from "./materialLibraryData";\nimport catalog from "../../public/library/lieflat-lens/catalog.json";\n\nexport const lensItems = catalog as LibraryItem[];\n`);
console.log(`已生成 ${items.length} 条 Lieflat Lens 目录。`);
