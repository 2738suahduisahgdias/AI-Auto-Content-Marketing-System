import { curatedMotionGitPaths } from "./engineeringLibraryData";
import type { AtlasOfficial, LibraryItem, LocalizedList, LocalizedText, MotionPreviewAsset, PreviewPattern } from "./materialLibraryData";

const ATLAS = "https://atlas.letz.ai";
const MOTION = "https://showheyohtaki.github.io/motion-prompt";
const CACHE_PREFIX = "yingxu-library-source-v2:";

type SourceResult = { items: LibraryItem[]; errors: string[]; cached: boolean; sourceKey?: string };

function cachedItems(key: string): LibraryItem[] {
  try {
    const value = JSON.parse(localStorage.getItem(CACHE_PREFIX + key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function saveCache(key: string, items: LibraryItem[]) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(items));
  } catch {
    return;
  }
}

function fieldNote(value: unknown) {
  return typeof value === "string" && value.trim() ? value : "暂未整理";
}

export function normalizeAtlas(entry: Record<string, unknown>): LibraryItem {
  const slug = String(entry.slug);
  const kind = entry.kind === "digital" ? "digital" : "historical";
  const chapter = entry.chapter == null ? undefined : String(entry.chapter);
  return {
    id: `atlas-${slug}`,
    category: "styles",
    name: String(entry.title),
    summary: `${String(entry.era || entry.decade || "Atlas")} · 官方效果条目`,
    fields: {
      styleCategory: kind === "digital" ? "数字与机器" : "历史影像",
      visualFeatures: "暂未整理",
      palette: "暂未整理",
      typography: "暂未整理",
      texture: "暂未整理",
      lighting: "暂未整理",
      composition: "暂未整理",
      usage: "暂未整理",
    },
    prompt: "",
    source: `Atlas · ${String(entry.title)}`,
    sourceUrl: new URL(String(entry.article), ATLAS).toString(),
    sourceCategory: kind === "digital" ? "数字与机器" : "历史影像",
    sourceType: "atlas",
    remoteId: slug,
    atlasKind: kind,
    decade: typeof entry.decade === "string" ? entry.decade : undefined,
    chapter: typeof entry.era === "string" && chapter ? entry.era : chapter,
    mediaKind: "image",
    pattern: kind === "digital" ? "hud" : "editorial",
  };
}

async function loadAtlasPage(offset: number): Promise<{ effects: Record<string, unknown>[]; total: number }> {
  const response = await fetch(`${ATLAS}/api/public/atlas/catalog?offset=${offset}&limit=100`);
  if (!response.ok) throw new Error(`Atlas 目录读取失败（HTTP ${response.status}）`);
  return response.json();
}

async function loadAtlas(): Promise<LibraryItem[]> {
  const first = await loadAtlasPage(0);
  const offsets = Array.from({ length: Math.max(0, Math.ceil(first.total / 100) - 1) }, (_, index) => (index + 1) * 100);
  const remaining = await Promise.all(offsets.map(loadAtlasPage));
  const items = [first, ...remaining].flatMap(page => page.effects.map(entry => normalizeAtlas(entry)));
  if (!items.length) throw new Error("Atlas 返回了空目录");
  return items;
}

const packCategory: Record<string, string> = {
  motion: "Motion Graphics 动效",
  motion2: "Motion Graphics 动效",
  camera: "运镜与转场",
  camera2: "运镜与转场",
  ui: "UI 组件",
  lp: "落地页与网页效果",
  lp2: "落地页与网页效果",
  photo: "摄影、光影与画面风格",
  artstyle: "图像生成艺术风格",
  diagram: "图表与信息图动画",
};

const packUsageGroup: Record<string, string> = {
  motion: "动效与文字",
  motion2: "动效与文字",
  camera: "运镜与转场",
  camera2: "运镜与转场",
  ui: "UI 交互",
  lp: "网页与滚动",
  lp2: "网页与滚动",
  photo: "摄影与光影",
  artstyle: "图像艺术风格",
  diagram: "图表与图解",
};

const packPattern: Record<string, PreviewPattern> = {
  motion: "overshoot",
  motion2: "mask",
  camera: "dolly",
  camera2: "rack",
  ui: "mask",
  lp: "parallax",
  lp2: "parallax",
  photo: "rim",
  artstyle: "paper",
  diagram: "overshoot",
};

function localizedRecord(value: unknown): LocalizedText {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

function localizedList(value: unknown): LocalizedList {
  if (!value || typeof value !== "object") return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([language, list]) => [language, Array.isArray(list) ? list.filter((line): line is string => typeof line === "string") : []]));
}

function localized(value: unknown, language = "zh-Hans") {
  const record = localizedRecord(value);
  return record[language] || record.en || "";
}

export function normalizeMotion(entry: Record<string, unknown>, packs: Record<string, unknown>[], previews: Record<string, MotionPreviewAsset> = {}): LibraryItem {
  const pack = String(entry.pack);
  const id = String(entry.id);
  const slug = String(entry.slug);
  const packInfo = packs.find(item => item.pack === pack) as Record<string, unknown> | undefined;
  const subcategories = Array.isArray(packInfo?.categories) ? packInfo.categories : [];
  const subcategory = subcategories.find(item => (item as Record<string, unknown>).slug === entry.category) as Record<string, unknown> | undefined;
  const name = localized(entry.name);
  const meaning = localized(entry.meaning);
  const ask = localized(entry.ask);
  const cycle = Number(entry.cycle || 1);
  const category = pack === "artstyle" ? "styles" : ["camera", "camera2", "photo"].includes(pack) ? "camera-light" : "motion";
  return {
    id: `motion-prompt-${id}`,
    category,
    name,
    summary: meaning,
    fields: {
      styleCategory: packCategory[pack],
      visualFeatures: meaning,
      palette: "暂未整理",
      typography: "暂未整理",
      texture: "暂未整理",
      lighting: "暂未整理",
      composition: "暂未整理",
      usage: localized(entry.use, "en") || "暂未整理",
    },
    prompt: ask,
    source: `Motion Prompt #${id} · ${slug}`,
    sourceUrl: `${MOTION}/#${id}`,
    specUrl: `${MOTION}/api/v1/en/e/${id}.txt`,
    sourceCategory: packCategory[pack],
    sourceType: "motion-prompt",
    remoteId: id,
    sourcePack: pack,
    sourceSubcategory: localized(subcategory, "zh-Hans") || String(entry.category),
    officialUse: localized(entry.use, "en"),
    usageGroup: packUsageGroup[pack],
    official: {
      motionPrompt: {
        id,
        slug,
        names: localizedRecord(entry.name),
        meaning: localizedRecord(entry.meaning),
        ask: localizedRecord(entry.ask),
        summary: localizedRecord(entry.summary),
        spec: localizedList(entry.spec),
        use: localizedRecord(entry.use),
        tags: Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === "string") : [],
        width: Number(entry.width),
        height: Number(entry.height),
        cycle,
      },
    },
    preview: previews[id],
    mediaKind: pack === "artstyle" ? "image" : "video",
    imageUrl: pack === "artstyle" ? previews[id]?.posterUrl || `${MOTION}/packs/artstyle/img/style-${String(entry.no).padStart(2, "0")}.webp` : undefined,
    pattern: packPattern[pack],
    whiteModel: {
      skeleton: meaning,
      duration: null,
      delay: null,
      distance: null,
      easing: "暂未整理",
      direction: "暂未整理",
      skin: "暂未整理",
    },
  };
}

async function loadMotionPreviews(): Promise<Record<string, MotionPreviewAsset>> {
  try {
    const response = await fetch("/library/motion-prompt/manifest.json", { cache: "no-store" });
    if (!response.ok) return {};
    const data = await response.json();
    return data.items && typeof data.items === "object" ? data.items : {};
  } catch {
    return {};
  }
}

async function loadMotion(): Promise<LibraryItem[]> {
  const [response, previews] = await Promise.all([fetch(`${MOTION}/api/v1/catalog.json`), loadMotionPreviews()]);
  if (!response.ok) throw new Error(`Motion Prompt 目录读取失败（HTTP ${response.status}）`);
  const data = await response.json();
  if (!Array.isArray(data.elements) || !data.elements.length) throw new Error("Motion Prompt 返回了空目录");
  return data.elements.map((entry: Record<string, unknown>) => normalizeMotion(entry, data.packs, previews));
}

const ENGINEERING_USAGE: Record<string, string> = {
  product: "产品宣传",
  talk: "口播视频",
  explainer: "动画解说",
  industry: "行业模板",
  art: "视觉艺术",
  life: "生活记录",
};

function decodeOfficialText(value: string): string {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = value;
  return textarea.value;
}

export function normalizeEngineering(entry: Record<string, unknown>): LibraryItem {
  const id = String(entry.id);
  const categories = Array.isArray(entry.categories) ? entry.categories.filter((value): value is string => typeof value === "string") : [];
  const usageGroups = categories.map(value => ENGINEERING_USAGE[value] || value).filter(Boolean);
  const usageGroup = usageGroups[0] || "工程模板";
  const usageLabel = usageGroups.join(" / ") || usageGroup;
  const license = String(entry.license || "待核查");
  const commercial = license === "MIT 开放许可" || license === "开放许可" || license === "商业使用" ? "commercial-ok" as const : license === "个人使用" ? "personal-only" as const : "check-required" as const;
  const width = Number(entry.width) || 0;
  const height = Number(entry.height) || 0;
  const fps = Number(entry.fps) || 0;
  const hasVideoSpec = width > 0 && height > 0 && fps > 0;
  return {
    id: `motiongit-${id}`,
    category: "engineering",
    name: decodeOfficialText(String(entry.name)),
    summary: `${String(entry.zone)} · ${String(entry.type)} · @${String(entry.author)}`,
    fields: {
      styleCategory: `工程模板 → .motion ${String(entry.type)}`,
      visualFeatures: "详见官方详情页与真实预览",
      palette: "由模板参数决定",
      typography: "由模板参数决定",
      texture: "由模板决定",
      lighting: "由模板决定",
      composition: hasVideoSpec ? `${width}×${height} · ${fps}fps` : "官方未标注尺寸与帧率",
      usage: usageLabel,
    },
    prompt: `使用 MotionGit 模板 ${id} 制作视频：确认许可（${license}）与素材权利，再按官方流程 doctor → check-params → plan → prepare/preview → render；下载后核对包内 licenses/ 与 asset-manifest.json，不把官方示例素材冒充替换结果。`,
    source: `MotionGit · @${String(entry.author)} · ${String(entry.version || "版本未标注")} · ${license} · 核实于 2026-12-02`,
    sourceUrl: String(entry.sourceUrl),
    sourceCategory: `.motion ${String(entry.type)}`,
    sourceType: "engineering",
    remoteId: id,
    sourceSubcategory: usageLabel,
    usageGroup,
    usageGroups,
    preview: entry.previewAvailable ? { posterUrl: String(entry.posterUrl), previewUrl: String(entry.previewUrl) } : undefined,
    mediaKind: entry.previewAvailable ? "video" : "image",
    pattern: "editorial",
    engineering: {
      templateType: `.motion ${String(entry.type)}`,
      purpose: usageLabel,
      inputs: [],
      params: [],
      outputs: [hasVideoSpec ? `MP4（${width}×${height} · ${fps}fps）` : "MP4（尺寸与帧率见官方详情）"],
      runtime: "Node.js 22+、Chromium headless、FFmpeg/ffprobe（官方随包工具）",
      version: String(entry.version || "版本未标注"),
      license,
      licenseNote: typeof entry.licenseNote === "string" ? entry.licenseNote : undefined,
      commercial,
      zone: String(entry.zone),
      boundary: "官方内容：.motion 工程与预览。映序不执行第三方代码；下载后核对包内许可。",
    },
    status: "confirmed",
  };
}

async function loadEngineering(): Promise<LibraryItem[]> {
  const response = await fetch("/library/engineering/motiongit/catalog.json", { cache: "no-store" });
  if (!response.ok) throw new Error(`工程模板目录读取失败（HTTP ${response.status}）`);
  const data = await response.json();
  const entries = Array.isArray(data.items) ? data.items : [];
  if (!entries.length) throw new Error("工程模板目录为空");
  return entries.filter((entry: Record<string, unknown>) => !curatedMotionGitPaths.includes(String(entry.id))).map((entry: Record<string, unknown>) => normalizeEngineering(entry));
}

export async function loadArtists(): Promise<LibraryItem[]> {
  const response = await fetch("/library/artists/catalog.json", { cache: "no-store" });
  if (!response.ok) throw new Error(`艺术家目录读取失败（HTTP ${response.status}）`);
  const data = await response.json() as LibraryItem[];
  if (!Array.isArray(data) || !data.length) throw new Error("艺术家目录为空");
  return data;
}

const sourceItems = new Map<string, LibraryItem[]>();
const sourceRequests = new Map<string, Promise<LibraryItem[]>>();

export function clearLibrarySourceMemory() {
  sourceItems.clear();
  sourceRequests.clear();
  atlasDetailCache.clear();
  atlasDetailRequests.clear();
  atlasDetailQueue.length = 0;
  atlasDetailActive = 0;
  if (atlasCacheWrite) clearTimeout(atlasCacheWrite);
  atlasCacheWrite = undefined;
}

export async function loadLibrarySources(onUpdate?: (result: SourceResult) => void, force = false): Promise<SourceResult> {
  const sources = [
    { key: "atlas", label: "Atlas", load: loadAtlas },
    { key: "motion-prompt", label: "Motion Prompt", load: loadMotion },
    { key: "artists", cacheKey: "artists-v2", label: "艺术家证据", load: loadArtists },
    { key: "engineering", cacheKey: "engineering-v2", label: "工程模板目录", load: loadEngineering },
  ];
  const itemsBySource = new Map<string, LibraryItem[]>();
  const errors: string[] = [];
  let cached = false;
  await Promise.all(sources.map(async source => {
    const memory = sourceItems.get(source.key);
    const fallback = memory?.length ? memory : cachedItems(source.cacheKey || source.key);
    if (fallback.length) {
      sourceItems.set(source.key, fallback);
      itemsBySource.set(source.key, fallback);
      onUpdate?.({ items: fallback, errors: [], cached: true, sourceKey: source.key });
    }
    if (fallback.length && !force) {
      cached = true;
      return;
    }
    let request = sourceRequests.get(source.key);
    if (!request) {
      request = source.load().then(fresh => {
        sourceItems.set(source.key, fresh);
        saveCache(source.cacheKey || source.key, fresh);
        return fresh;
      });
      sourceRequests.set(source.key, request);
    }
    try {
      const fresh = await request;
      itemsBySource.set(source.key, fresh);
      onUpdate?.({ items: fresh, errors: [], cached: false, sourceKey: source.key });
    } catch (error) {
      const message = `${source.label}：${error instanceof Error ? error.message : "读取失败"}`;
      errors.push(message);
      cached = cached || fallback.length > 0;
      onUpdate?.({ items: [], errors: [message], cached: fallback.length > 0, sourceKey: source.key });
    } finally {
      if (sourceRequests.get(source.key) === request) sourceRequests.delete(source.key);
    }
  }));
  return { items: sources.flatMap(source => itemsBySource.get(source.key) || []), errors, cached };
}

const atlasDetailCache = new Map<string, LibraryItem>();
const atlasDetailRequests = new Map<string, Promise<LibraryItem>>();
const atlasDetailQueue: (() => void)[] = [];
let atlasDetailActive = 0;
let atlasCacheWrite: ReturnType<typeof setTimeout> | undefined;

function queueAtlasCacheWrite() {
  if (atlasCacheWrite) clearTimeout(atlasCacheWrite);
  atlasCacheWrite = setTimeout(() => {
    const cachedCatalog = sourceItems.get("atlas") || cachedItems("atlas");
    if (cachedCatalog.length) {
      const merged = cachedCatalog.map(entry => atlasDetailCache.get(entry.id) || entry);
      sourceItems.set("atlas", merged);
      saveCache("atlas", merged);
    }
    atlasCacheWrite = undefined;
  }, 250);
}

function pumpAtlasDetailQueue() {
  while (atlasDetailActive < 4 && atlasDetailQueue.length) {
    const next = atlasDetailQueue.shift();
    next?.();
  }
}

type AtlasDetail = {
  prompt?: string;
  gallery?: AtlasOfficial["gallery"];
  effect: Omit<AtlasOfficial, "gallery" | "prompt"> & {
    title?: string;
    name?: string;
    image?: string;
  };
};

async function fetchAtlasDetail(item: LibraryItem): Promise<LibraryItem> {
  if (item.sourceType !== "atlas" || !item.remoteId) throw new Error("该卡片不是可读取的 Atlas 条目");
  const response = await fetch(`${ATLAS}/api/public/atlas/effects/${encodeURIComponent(item.remoteId)}`);
  if (!response.ok) throw new Error(`Atlas 详情读取失败（HTTP ${response.status}）`);
  const data = await response.json() as AtlasDetail;
  const identify = data.effect.body?.find(row => row.label === "Identify")?.text;
  const imageUrl = data.effect.image ? new URL(data.effect.image, ATLAS).toString() : item.imageUrl;
  const officialAtlas: AtlasOfficial = {
    body: data.effect.body || [],
    context: data.effect.context || [],
    distinction: data.effect.distinction,
    aftermath: data.effect.aftermath,
    dating: data.effect.dating,
    caption: data.effect.caption,
    sourceUrl: data.effect.sourceUrl,
    question: data.effect.question,
    answer: data.effect.answer,
    funFact: data.effect.funFact,
    credit: data.effect.credit,
    font: data.effect.font,
    fontCategory: data.effect.fontCategory,
    fontWeight: data.effect.fontWeight,
    highlights: data.effect.highlights || [],
    margin: data.effect.margin || [],
    sources: data.effect.sources || [],
    gallery: data.gallery || [],
    prompt: data.prompt || "",
  };
  return {
    ...item,
    name: data.effect.title || item.name,
    summary: identify || item.summary,
    imageUrl,
    prompt: data.prompt || item.prompt,
    fields: {
      ...item.fields,
      visualFeatures: fieldNote(identify),
      palette: "暂未整理",
      typography: fieldNote([data.effect.font, data.effect.fontCategory].filter(Boolean).join(" · ")),
      texture: "暂未整理",
      lighting: "暂未整理",
      composition: "暂未整理",
    },
    official: { atlas: officialAtlas },
    source: `Atlas · ${data.effect.title || item.name}${data.effect.credit ? ` · ${data.effect.credit}` : ""}`,
  };
}

export async function loadAtlasDetail(item: LibraryItem): Promise<LibraryItem> {
  if (item.sourceType !== "atlas" || !item.remoteId) throw new Error("该卡片不是可读取的 Atlas 条目");
  const cached = atlasDetailCache.get(item.id);
  if (cached) return cached;
  const existing = atlasDetailRequests.get(item.id);
  if (existing) return existing;
  const request = new Promise<LibraryItem>((resolve, reject) => {
    atlasDetailQueue.push(() => {
      atlasDetailActive += 1;
      fetchAtlasDetail(item).then(completed => {
        atlasDetailCache.set(item.id, completed);
        queueAtlasCacheWrite();
        resolve(completed);
      }).catch(reject).finally(() => {
        atlasDetailActive -= 1;
        atlasDetailRequests.delete(item.id);
        pumpAtlasDetailQueue();
      });
    });
    pumpAtlasDetailQueue();
  });
  atlasDetailRequests.set(item.id, request);
  return request;
}
