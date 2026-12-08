import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const webapp = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = process.env.VIDEO_SHOTCRAFT_SOURCE || "/Volumes/EXTERNAL_USB/kimi/storage/library/video-shotcraft/source";
const mediaDir = process.env.VIDEO_SHOTCRAFT_MEDIA || "/Volumes/EXTERNAL_USB/kimi/storage/library/video-shotcraft";
const catalogPath = path.join(mediaDir, "catalog.json");
const typescriptPath = path.join(webapp, "src/pages/shotcraftLibraryData.ts");

const library = JSON.parse(await readFile(path.join(sourceDir, "library.json"), "utf8"));
const translationCode = await readFile(path.join(sourceDir, "translations.js"), "utf8");
const sandbox = { window: {} };
vm.runInNewContext(translationCode, sandbox);
const translations = sandbox.window.GALLERY_I18N;

if (!translations?.cardsZh || !translations?.stylesZh) throw new Error("translations.js 缺少 cardsZh / stylesZh");

const categoryText = Object.fromEntries(Object.entries(library.categories).map(([key, value]) => [key, value.zh]));
const patternByCategory = {
  opening: "paper",
  typography: "typography",
  "ui-entrance": "mask",
  camera: "dolly",
  data: "hud",
  interaction: "rack",
  transition: "mask",
  rhythm: "overshoot",
  effects: "rim",
  outro: "palette",
};
const libraryCategory = category => (category === "camera" ? "camera-light" : "motion");

const styles = library.cards.flatMap(card => card.styles.map(style => ({ card, style })));
if (styles.length !== library.stats.previewCount) {
  throw new Error(`样式数量应为 ${library.stats.previewCount}，实际为 ${styles.length}`);
}

const items = styles.map(({ card, style }) => {
  const categoryZh = categoryText[card.category];
  const styleName = translations.stylesZh[style.key];
  const cardName = translations.cardsZh[card.name];
  if (!categoryZh || !styleName || !cardName) throw new Error(`缺少中文名称：${card.name} / ${style.key}`);
  const multiStyle = card.styles.length > 1;
  return {
    id: `shotcraft-${style.key}`,
    category: libraryCategory(card.category),
    name: styleName,
    summary: style.description || card.summary,
    fields: {
      styleCategory: `video-shotcraft → ${categoryZh}`,
      visualFeatures: card.summary,
      palette: "由项目主题与已有模板决定；镜头卡不绑定固定配色",
      typography: "由本片信息层级与品牌字体决定，不沿用示例文案",
      texture: "由项目媒介与成片模板决定",
      lighting: "由本片风格与光效目的决定",
      composition: "先写清信息目的、主体与前后镜连接，再按卡内运动机制落位",
      usage: card.use,
    },
    prompt: `使用 video-shotcraft 镜头卡「${styleName}」（${card.name}${multiStyle ? ` / ${style.key}` : ""}）制作本镜：${card.use}。时长为 ${card.duration}，能量为 ${card.energy}。先写清信息目的和主体，只借鉴运动机制与节奏，不复制示例文案、界面或品牌。`,
    source: `video-shotcraft · ${categoryZh} · Apache-2.0 · 镜头卡 ${card.name}${multiStyle ? ` / ${style.key}` : ""}`,
    sourceUrl: `https://github.com/Vincentwei1021/video-shotcraft/blob/main/${card.source}`,
    sourceCategory: categoryZh,
    sourcePack: "video-shotcraft",
    sourceSubcategory: categoryZh,
    sourceType: "video-shotcraft",
    remoteId: style.key,
    usageGroup: categoryZh,
    preview: {
      posterUrl: `/library/video-shotcraft/${style.key}/poster.webp`,
      previewUrl: `/library/video-shotcraft/${style.key}/preview.mp4`,
    },
    mediaKind: "video",
    pattern: patternByCategory[card.category] || "mask",
    shotcraft: {
      cardName: card.name,
      cardNameZh: cardName,
      styleKey: style.key,
      styleName,
      styleLabel: style.label,
      styleCount: card.styles.length,
      category: card.category,
      categoryZh,
      duration: card.duration,
      energy: card.energy,
      intention: card.intention,
      use: card.use,
      license: "Apache-2.0",
      licenseUrl: "https://github.com/Vincentwei1021/video-shotcraft/blob/main/LICENSE",
      sourcePath: card.source,
    },
    status: "confirmed",
  };
});

await mkdir(path.dirname(catalogPath), { recursive: true });
await writeFile(catalogPath, JSON.stringify(items, null, 2) + "\n");
await writeFile(
  typescriptPath,
  `import type { LibraryItem } from "./materialLibraryData";\nimport catalog from "../../public/library/video-shotcraft/catalog.json";\n\nexport const shotcraftItems = catalog as LibraryItem[];\n`,
);
console.log(`已生成 ${items.length} 条 video-shotcraft 镜头卡。`);
