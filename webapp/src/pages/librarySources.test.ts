import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { LibraryItem } from "./materialLibraryData";
import { clearLibrarySourceMemory, loadAtlasDetail, loadLibrarySources, normalizeAtlas, normalizeEngineering, normalizeMotion } from "./librarySources";
import { engineeringItems } from "./engineeringLibraryData";

const motionEntry = {
  id: "001",
  pack: "motion",
  no: "01",
  slug: "pop-in",
  category: "entrances-text",
  width: 539,
  height: 208,
  cycle: 4.7,
  name: { en: "Pop-in", ja: "ポップイン", "zh-Hans": "弹性入场" },
  meaning: { en: "Pops into view with a small bounce", "zh-Hans": "元素弹跳着出现" },
  ask: { en: "Bring the logo in with a pop-in, about 0.4 s, with a slight overshoot.", "zh-Hans": "让标志以弹性入场出现。" },
  summary: { en: "An app icon pops in with a bounce, then a notification badge pops in a moment later." },
  spec: { en: ["One pop per 2.35 s.", "Icon: 116 px rounded square."] },
  use: { en: "Use it to bring in a small element such as an icon, button or badge with a light accent." },
  tags: ["pop", "pop-in", "spring", "bounce", "scale", "icon", "badge", "entrance"],
};

const packs = [{ pack: "motion", categories: [{ slug: "entrances-text", "zh-Hans": "入场与文字" }] }];

beforeEach(() => {
  localStorage.clear();
  clearLibrarySourceMemory();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("official library source models", () => {
  it("keeps the complete Motion Prompt official record separate from its derived white model", () => {
    const item = normalizeMotion(motionEntry, packs, {});
    expect(item.name).toBe("弹性入场");
    expect(item.official?.motionPrompt).toMatchObject({
      id: "001",
      names: motionEntry.name,
      meaning: motionEntry.meaning,
      ask: motionEntry.ask,
      summary: motionEntry.summary,
      spec: motionEntry.spec,
      use: motionEntry.use,
      tags: motionEntry.tags,
      width: 539,
      height: 208,
      cycle: 4.7,
    });
    expect(item.sourceUrl).toBe("https://showheyohtaki.github.io/motion-prompt/#001");
    expect(item.specUrl).toBe("https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/001.txt");
    expect(item.fields.usage).toBe(motionEntry.use.en);
    expect(item.fields.palette).toBe("暂未整理");
    expect(item.whiteModel?.duration).toBeNull();
  });

  it("loads five local artists with 164 evidence records and no remote image dependency", () => {
    const items = JSON.parse(readFileSync(resolve(process.cwd(), "public/library/artists/catalog.json"), "utf8")) as LibraryItem[];
    expect(items).toHaveLength(5);
    expect(items.reduce((total, item) => total + (item.artistEvidence?.records.length || 0), 0)).toBe(164);
    expect(new Set(items.map(item => item.artistName))).toEqual(new Set(["matsugoda / Gomatsu", "PDOHK", "Guillermo Arias（用户指定作品）", "Simon Bailly", "Moozoriki（Lucy 与 Galina Chuvilyaeva）"]));
    expect(items.map(item => item.decade)).toEqual(["2020s（部分记录）", "2020s（部分记录）", "2020s（部分记录）", "未标注", "2020s（公开资料；单幅作品年代未逐张核实）"]);
    for (const item of items) {
      expect(item.sourceType).toBe("artist");
      expect(item.imageUrl).toMatch(/^\/library\/artists\//);
      for (const record of item.artistEvidence?.records || []) expect(record.imageUrl).toMatch(/^\/library\/artists\//);
    }
  });
  it("retains Atlas sections and never maps copyright or principle into visual fields", async () => {
    const detail = {
      prompt: "Transform this image into a Steel Engraving.",
      effect: {
        title: "Steel Engraving",
        image: "/images/fx/steel-engraving.webp",
        font: "GFS Didot",
        fontCategory: "Serif",
        credit: "Public domain · Wikimedia Commons",
        dating: "1820s onwards",
        body: [
          { label: "Identify", text: "Extremely fine parallel lines." },
          { label: "Principle", text: "Ink fills incised lines." },
          { label: "Example", text: "Italy, 1830." },
          { label: "Try it out", text: "Magnify a landscape." },
        ],
        context: ["Steel engraving became important during the 1820s."],
        distinction: "Copperplate wears faster.",
        aftermath: "Detailed images reached larger audiences.",
        sources: [{ label: "Wikipedia", url: "https://en.wikipedia.org/wiki/Steel_engraving" }],
        highlights: ["fine parallel lines"],
        margin: [{ term: "intaglio", note: "Printing from recessed marks." }],
      },
      gallery: [{ src: "https://example.com/engraving.webp", title: "Engraving detail", license: "Public domain" }],
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(detail), { status: 200 })));
    const item = normalizeAtlas({ slug: "steel-engraving", title: "Steel Engraving", kind: "historical", decade: "1820s", article: "/effect/steel-engraving" });
    const completed = await loadAtlasDetail(item);
    expect(completed.fields.visualFeatures).toBe("Extremely fine parallel lines.");
    expect(completed.fields.palette).toBe("暂未整理");
    expect(completed.fields.texture).toBe("暂未整理");
    expect(completed.fields.lighting).toBe("暂未整理");
    expect(completed.fields.composition).toBe("暂未整理");
    expect(completed.official?.atlas).toMatchObject({
      dating: "1820s onwards",
      context: detail.effect.context,
      distinction: detail.effect.distinction,
      aftermath: detail.effect.aftermath,
      gallery: detail.gallery,
      sources: detail.effect.sources,
      highlights: detail.effect.highlights,
    });
    expect(completed.source).toContain("Public domain");
  });

  it("limits concurrent Atlas detail requests", async () => {
    let active = 0;
    let maxActive = 0;
    const detail = { prompt: "Prompt", effect: { title: "Effect", image: "/effect.webp", body: [] }, gallery: [] };
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise(resolve => setTimeout(resolve, 15));
      active -= 1;
      return new Response(JSON.stringify(detail), { status: 200 });
    }));
    const items = Array.from({ length: 6 }, (_, index) => normalizeAtlas({ slug: `effect-${index}`, title: `Effect ${index}`, kind: "historical", article: `/effect/effect-${index}` }));
    await Promise.all(items.map(item => loadAtlasDetail(item)));
    expect(maxActive).toBeLessThanOrEqual(4);
    expect(fetch).toHaveBeenCalledTimes(6);
  });
  it("deduplicates concurrent source loads, loads Atlas offsets in parallel and reuses memory", async () => {
    let atlasActive = 0;
    let maxAtlasActive = 0;
    const artist = { ...normalizeAtlas({ slug: "artist", title: "Artist", kind: "historical", article: "/effect/artist" }), id: "artist-test", sourceType: "artist" as const };
    const fetchMock = vi.fn().mockImplementation(async input => {
      const url = String(input);
      if (url.includes("atlas.letz.ai/api/public/atlas/catalog")) {
        const offset = Number(new URL(url).searchParams.get("offset") || 0);
        atlasActive += 1;
        maxAtlasActive = Math.max(maxAtlasActive, atlasActive);
        await new Promise(resolve => setTimeout(resolve, 10));
        atlasActive -= 1;
        return new Response(JSON.stringify({ total: 250, effects: [{ slug: `effect-${offset}`, title: `Effect ${offset}`, kind: "historical", article: `/effect/effect-${offset}` }] }), { status: 200 });
      }
      if (url.includes("motion-prompt/api/v1/catalog.json")) return new Response(JSON.stringify({ elements: [motionEntry], packs }), { status: 200 });
      if (url.includes("motion-prompt/manifest.json")) return new Response(JSON.stringify({ items: {} }), { status: 200 });
      if (url.includes("artists/catalog.json")) return new Response(JSON.stringify([artist]), { status: 200 });
      if (url.includes("engineering/motiongit/catalog.json")) return new Response(JSON.stringify({ items: [{ id: "adunext/template-01", name: "模板", author: "adunext", type: "完整模板", zone: "主目录", categories: ["talk"], license: "MIT 开放许可", version: "v1", width: 1920, height: 1080, fps: 60, sourceUrl: "https://motiongit.com/adunext/template-01" }] }), { status: 200 });
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const [first, second] = await Promise.all([loadLibrarySources(), loadLibrarySources()]);
    expect(first.items).toHaveLength(6);
    expect(second.items).toHaveLength(6);
    expect(maxAtlasActive).toBeGreaterThan(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("atlas.letz.ai/api/public/atlas/catalog"))).toHaveLength(3);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("motion-prompt/api/v1/catalog.json"))).toHaveLength(1);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("artists/catalog.json"))).toHaveLength(1);
    expect(localStorage.getItem("yingxu-library-source-v2:artists-v2")).toContain("artist-test");
    expect(localStorage.getItem("yingxu-library-source-v2:artists")).toBeNull();

    await loadLibrarySources();
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });
});

describe("engineering catalog dedup", () => {
  it("skips catalog entries already covered by curated engineering cards", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async input => {
      const url = String(input);
      if (url.includes("engineering/motiongit/catalog.json")) {
        return new Response(JSON.stringify({ items: [
          { id: "adunext/template-04-dark-console", name: "科技控制台 · 口播讲解", author: "adunext", type: "完整模板", zone: "主目录", categories: ["talk"], license: "MIT 开放许可", version: "v2.7.20-alpha.25", width: 1920, height: 1080, fps: 60, sourceUrl: "https://motiongit.com/adunext/template-04-dark-console" },
          { id: "nxxxxxx/aurora-mug-product-promo", name: "极光马克杯", author: "nxxxxxx", type: "完整模板", zone: "创新区", categories: ["product"], license: "个人使用", version: "v1.0.0", width: 1920, height: 1080, fps: 30, sourceUrl: "https://motiongit.com/nxxxxxx/aurora-mug-product-promo" },
        ] }), { status: 200 });
      }
      throw new Error(`Unexpected request: ${url}`);
    }));
    const result = await loadLibrarySources();
    const engineering = result.items.filter(item => item.category === "engineering");
    expect(engineering.map(item => item.id)).toEqual(["motiongit-nxxxxxx/aurora-mug-product-promo"]);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("normalizes missing specifications, HTML entities, preview state and every official usage", () => {
    const missing = normalizeEngineering({
      id: "nxxxxxx/huohou-heat",
      name: "火候 · HEAT &amp; TIMING",
      author: "nxxxxxx",
      type: "完整模板",
      zone: "创新区",
      categories: ["art", "explainer", "talk"],
      license: "个人使用",
      version: "v1.0.0",
      width: null,
      height: null,
      fps: null,
      sourceUrl: "https://motiongit.com/nxxxxxx/huohou-heat",
      previewAvailable: false,
    });
    expect(missing.name).toBe("火候 · HEAT & TIMING");
    expect(missing.sourceType).toBe("engineering");
    expect(missing.fields.composition).toBe("官方未标注尺寸与帧率");
    expect(missing.engineering?.outputs).toEqual(["MP4（尺寸与帧率见官方详情）"]);
    expect(missing.mediaKind).toBe("image");
    expect(missing.usageGroups).toEqual(["视觉艺术", "动画解说", "口播视频"]);

    const playable = normalizeEngineering({
      id: "adunext/template-01-integrated",
      name: "现代图文",
      author: "adunext",
      type: "完整模板",
      zone: "主目录",
      categories: ["talk"],
      license: "MIT 开放许可",
      version: "v1",
      width: 1920,
      height: 1080,
      fps: 60,
      sourceUrl: "https://motiongit.com/adunext/template-01-integrated",
      previewAvailable: true,
      posterUrl: "/poster.webp",
      previewUrl: "/preview.mp4",
    });
    expect(playable.mediaKind).toBe("video");
    expect(playable.preview?.previewUrl).toBe("/preview.mp4");
  });

  it("keeps the real catalog at 232 unique engineering cards after curated dedup", () => {
    const catalog = JSON.parse(readFileSync(resolve(process.cwd(), "public/library/engineering/motiongit/catalog.json"), "utf8")) as { items: Record<string, unknown>[] };
    const normalized = catalog.items.filter(entry => !["adunext/template-04-dark-console", "frankye1211/corporate-multiscreen-charts", "thepandaq/deep-stage-product-focus"].includes(String(entry.id)));
    expect(catalog.items).toHaveLength(231);
    expect(normalized).toHaveLength(228);
    expect(engineeringItems.length + normalized.length).toBe(232);
    expect(normalized.map(normalizeEngineering).every(item => item.sourceType === "engineering")).toBe(true);
  });
});
