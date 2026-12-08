import { cleanup, render, screen, within } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import userEvent from "@testing-library/user-event";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MaterialLibrary from "./MaterialLibrary";
import { initialItems, type LibraryItem } from "./materialLibraryData";
import { derivedItems } from "./derivedLibraryData";
import { directorItems } from "./directorLibraryData";
import { lensItems } from "./lensLibraryData";

const sourceLoader = vi.hoisted(() => vi.fn());
vi.setConfig({ testTimeout: 15000 });
vi.mock("./librarySources", () => ({ loadLibrarySources: sourceLoader, loadAtlasDetail: async (item: typeof initialItems[number]) => ({ ...item, imageUrl: "https://example.com/official.webp" }) }));

function mockSources(result: { items: LibraryItem[]; errors: string[]; cached: boolean }) {
  sourceLoader.mockImplementation(async onUpdate => {
    for (const sourceType of ["atlas", "motion-prompt", "artist", "lieflat-lens", "engineering"] as const) {
      const items = result.items.filter(item => (item.sourceType || (item.source.startsWith("Atlas") ? "atlas" : item.source.startsWith("Motion Prompt") ? "motion-prompt" : "")) === sourceType);
      if (items.length) onUpdate({ ...result, items, sourceKey: sourceType === "artist" ? "artists" : sourceType });
    }
    if (result.errors.length) onUpdate({ ...result, items: [], sourceKey: "atlas" });
    return result;
  });
}

beforeEach(() => {
  localStorage.clear();
  mockSources({ items: initialItems, errors: [], cached: false });
});
afterEach(cleanup);

function renderPage(route = "/library/styles") {
  return render(<MemoryRouter initialEntries={[route]}><nav aria-label="测试页面切换"><Link to="/library/motion">测试切换到动效白模</Link><Link to="/library/camera-light">测试切换到运镜光影</Link><Link to="/library/identity">测试切换到个人指纹</Link></nav><Routes><Route path="/library/:category" element={<MaterialLibrary />} /></Routes></MemoryRouter>);
}

describe("MaterialLibrary content model", () => {
  it("separates director principles from lens execution and marks anti-examples", async () => {
    const user = userEvent.setup();
    expect(directorItems.length).toBeGreaterThanOrEqual(10);
    expect(lensItems).toHaveLength(64);
    expect(lensItems.find(item => item.remoteId === "16")?.lens?.implementation).toBe("anti-example");
    expect(lensItems.find(item => item.remoteId === "32")?.lens?.implementation).toBe("principle");
    expect(lensItems.find(item => item.remoteId === "15")?.lens?.implementation).toBe("custom");
    expect(lensItems.find(item => item.remoteId === "37")?.lens?.implementation).toBe("custom");

    renderPage("/library/director");
    await user.type(screen.getByLabelText("搜索当前分类"), "核心亮点");
    await user.click(screen.getByRole("button", { name: "查看先确定核心亮点详情" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("为什么这样做")).toBeInTheDocument();
    expect(within(dialog).getByText("执行检查")).toBeInTheDocument();
    expect(within(dialog).getByText("避免这样做")).toBeInTheDocument();
    expect((screen.getByLabelText("AI 提示词") as HTMLTextAreaElement).value).toContain("核心亮点");
    expect(within(dialog).getByText(/Lieflat Code Video 视频与公开制作指南 · 映序整理/)).toBeInTheDocument();

    cleanup();
    renderPage("/library/motion");
    await user.type(screen.getByLabelText("搜索当前分类"), "PPT fade");
    await user.click(screen.getByRole("button", { name: "查看淡入淡出详情" }));
    expect(screen.getByText("反例 · 不要作为生产模板")).toBeInTheDocument();
    expect(screen.getByLabelText("淡入淡出 Lieflat Lens 动态预览")).toHaveAttribute("src", "/library/lieflat-lens/16/preview.mp4");
  });

  it("keeps the original cat style, Teacher Liu fingerprint and derived motion candidates in their own libraries", async () => {
    const user = userEvent.setup();
    const style = derivedItems.find(item => item.id === "derived-style-soft-everyday-cats");
    expect(style?.source).toContain("映序原创");
    expect(style?.sourceCategory).toBe("自定义原创");
    expect(style?.imageUrl).toBe("/library/derived/styles/soft-everyday-cats/poster.webp");
    expect(style?.prompt).toContain("不要写实人脸、人类皮肤、人类手掌");
    expect(style?.source).not.toContain("Moozoriki 官方风格");

    renderPage();
    await user.type(screen.getByLabelText("搜索当前分类"), "绒感日常猫");
    expect(screen.getByRole("button", { name: "查看绒感日常猫详情" })).toBeInTheDocument();
    expect(screen.getByAltText("绒感日常猫 映序原创图鉴")).toHaveAttribute("src", style?.imageUrl);
    await user.click(screen.getByRole("button", { name: "查看绒感日常猫详情" }));
    expect(within(screen.getByRole("dialog")).getByText(/研究参考：Moozoriki 公开作品与见乔视频/)).toBeInTheDocument();
    expect((screen.getByLabelText("AI 提示词") as HTMLTextAreaElement).value).toContain("不要写实人脸");

    cleanup();
    renderPage("/library/identity");
    expect(screen.getByRole("button", { name: "查看刘老师猫详情" })).toBeInTheDocument();
    expect(screen.queryByText("还没有你的个人指纹")).not.toBeInTheDocument();

    cleanup();
    renderPage("/library/motion");
    await user.type(screen.getByLabelText("搜索当前分类"), "呼吸起伏");
    const motion = derivedItems.find(item => item.id === "derived-motion-breathing");
    expect(motion?.status).toBe("candidate");
    expect(motion?.source).toContain("映序派生候选");
    expect(motion?.sourceType).toBeUndefined();
    await user.click(screen.getByRole("button", { name: "查看呼吸起伏详情" }));
    expect(screen.getByLabelText("呼吸起伏 映序派生动态预览")).toHaveAttribute("src", "/library/derived/characters/teacher-liu-cat/motions/breathing/preview.mp4");
    expect(screen.getByText("映序派生候选 · 待确认")).toBeInTheDocument();
    expect(document.querySelector("iframe")).not.toBeInTheDocument();
  });

  it("scopes original-style filter options to the original collection", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole("button", { name: "自定义原创" }));
    const group = screen.getByRole("group", { name: "原创分类" });
    expect(within(group).getByRole("button", { name: "猫咪拟人 / 松弛手绘" })).toBeInTheDocument();
    expect(within(group).queryByRole("button", { name: "绘画与版画" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "查看绒感日常猫详情" })).toHaveLength(1);
  });

  it("provides four additional Teacher Liu variants with high-resolution local portraits", () => {
    const variants = derivedItems.filter(item => item.id.startsWith("derived-identity-teacher-liu-cat-"));
    expect(variants.map(item => item.id)).toEqual([
      "derived-identity-teacher-liu-cat-focused",
      "derived-identity-teacher-liu-cat-search",
      "derived-identity-teacher-liu-cat-generate",
      "derived-identity-teacher-liu-cat-publish",
    ]);
    for (const variant of variants) {
      expect(variant.category).toBe("identity");
      expect(variant.sourceCategory).toBe("个人指纹");
      expect(variant.status).toBe("confirmed");
      expect(variant.imageUrl).toMatch(/^\/library\/derived\/characters\/teacher-liu-cat\/variants\/.+\/portrait.webp$/);
      expect(variant.fields.visualFeatures).toContain("黑色蓬松额发");
      expect(variant.prompt).toContain("不出现人脸、人类皮肤或手掌");
    }
  });

  it("searches full visual fields and exposes every card field", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText("搜索当前分类"), "交叉排线");
    expect(screen.getByText("Steel Engraving")).toBeInTheDocument();
    expect(screen.queryByText("Heliography")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "查看Steel Engraving详情" }));
    const dialog = screen.getByRole("dialog");
    for (const label of ["风格分类", "核心视觉特征", "配色", "字体与排版", "材质与纹理", "光影", "构图", "适用场景", "原始来源"]) {
      expect(within(dialog).getByText(label)).toBeInTheDocument();
    }
    expect((screen.getByLabelText("AI 提示词") as HTMLTextAreaElement).value).toContain("Steel Engraving");
  });

  it("shows the complete Pop-in official record with an isolated local player", async () => {
    const user = userEvent.setup();
    const item = {
      ...initialItems[0],
      id: "motion-prompt-001",
      category: "motion" as const,
      name: "弹性入场",
      sourceType: "motion-prompt" as const,
      sourceCategory: "Motion Graphics 动效",
      sourcePack: "motion",
      sourceSubcategory: "入场与文字",
      sourceUrl: "https://showheyohtaki.github.io/motion-prompt/#001",
      specUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/001.txt",
      mediaKind: "video" as const,
      imageUrl: undefined,
      preview: { posterUrl: "/library/motion-prompt/001/poster.webp", previewUrl: "/library/motion-prompt/001/preview.mp4" },
      official: { motionPrompt: {
        id: "001", slug: "pop-in",
        names: { en: "Pop-in", ja: "ポップイン", "zh-Hans": "弹性入场" },
        meaning: { en: "Pops into view with a small bounce", "zh-Hans": "元素弹跳着出现" },
        ask: { en: "Bring the logo in with a pop-in, about 0.4 s, with a slight overshoot.", "zh-Hans": "让标志以弹性入场出现。" },
        summary: { en: "An app icon pops in with a bounce, then a notification badge pops in a moment later." },
        spec: { en: ["One pop per 2.35 s.", "Icon: 116 px rounded square.", "Rotation −0.35 rad.", "Badge starts at 0.62 s.", "Exit: 1.86–2.12 s.", "Floor shadow: 62 × 8 ellipse."] },
        use: { en: "Use it for icons, buttons or badges." },
        tags: ["pop", "pop-in", "spring", "bounce", "scale", "icon", "badge", "entrance"],
        width: 539, height: 208, cycle: 4.7,
      } },
    };
    mockSources({ items: [item], errors: [], cached: false });
    renderPage("/library/motion");
    const search = screen.getByLabelText("搜索当前分类");
    await user.type(search, "spring");
    expect(await screen.findByRole("button", { name: "查看弹性入场详情" })).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "2.35");
    expect(screen.getByRole("button", { name: "查看弹性入场详情" })).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "badge");
    expect(screen.getByRole("button", { name: "查看弹性入场详情" })).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "spring");
    expect(screen.getByAltText("弹性入场 官方效果缩略图")).toHaveAttribute("src", "/library/motion-prompt/001/poster.webp");
    await user.click(await screen.findByRole("button", { name: "查看弹性入场详情" }));
    expect(screen.getByLabelText("弹性入场 官方动态预览")).toHaveAttribute("src", "/library/motion-prompt/001/preview.mp4");
    expect(document.querySelector("iframe")).not.toBeInTheDocument();
    expect(screen.getByText("Pop-in")).toBeInTheDocument();
    expect(screen.getByText("ポップイン")).toBeInTheDocument();
    expect(screen.getByText("539 × 208 px")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("4.7 s loop")).toBeInTheDocument();
    expect(screen.getByText("One pop per 2.35 s.")).toBeInTheDocument();
    expect(screen.getByText("Floor shadow: 62 × 8 ellipse.")).toBeInTheDocument();
    expect(screen.getByText("spring")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "规格与源码" })).toHaveAttribute("href", item.specUrl);
  });

  it("keeps Atlas official sections, gallery and copyright out of palette", async () => {
    const user = userEvent.setup();
    const item = {
      ...initialItems[0],
      sourceType: "atlas" as const,
      prompt: "Transform this image into a Steel Engraving.",
      fields: { ...initialItems[0].fields, palette: "暂未整理", texture: "暂未整理", lighting: "暂未整理", composition: "暂未整理" },
      official: { atlas: {
        body: [{ label: "Identify", text: "Extremely fine parallel lines." }, { label: "Principle", text: "Ink fills incised lines." }, { label: "Example", text: "Italy, 1830." }, { label: "Try it out", text: "Magnify a landscape." }],
        context: ["Steel engraving became important during the 1820s."], distinction: "Copperplate wears faster.", aftermath: "Detailed images reached larger audiences.",
        dating: "1820s onwards", credit: "Public domain · Wikimedia Commons", font: "GFS Didot", fontCategory: "Serif", fontWeight: "400",
        highlights: ["fine parallel lines"], margin: [{ term: "intaglio", note: "Printing from recessed marks." }],
        sources: [{ label: "Wikipedia", url: "https://en.wikipedia.org/wiki/Steel_engraving" }],
        gallery: [{ src: "https://example.com/engraving.webp", title: "Engraving detail", license: "Public domain" }], prompt: "Transform this image into a Steel Engraving.",
      } },
    };
    mockSources({ items: [item], errors: [], cached: false });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "查看Steel Engraving详情" }));
    expect(screen.getByText("Example")).toBeInTheDocument();
    expect(screen.getByText("Italy, 1830.")).toBeInTheDocument();
    expect(screen.getByText("Background")).toBeInTheDocument();
    expect(screen.getByText("Distinction")).toBeInTheDocument();
    expect(screen.getByText("Aftermath")).toBeInTheDocument();
    expect(screen.getByText("Engraving detail")).toBeInTheDocument();
    expect(screen.getByText("来源与版权")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText("配色").nextSibling).toHaveTextContent("暂未整理");
  });
  it("plays a motion example and edits white-model parameters", async () => {
    const user = userEvent.setup();
    renderPage("/library/motion");
    await user.type(screen.getByLabelText("搜索当前分类"), "过冲回弹");
    await user.click(await screen.findByRole("button", { name: "查看过冲回弹详情" }));
    await user.click(screen.getByRole("button", { name: "播放动态示例" }));
    expect(screen.getByRole("button", { name: "暂停动态示例" })).toBeInTheDocument();
    expect(screen.getByText("运动骨架")).toBeInTheDocument();
    expect(screen.getByText("可替换皮肤")).toBeInTheDocument();
    const duration = screen.getByLabelText("动作时长（秒）");
    await user.clear(duration);
    await user.type(duration, "0.8");
    expect(duration).toHaveValue(0.8);
  });

  it("creates pairwise local candidates and adds one to the current session", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "将Steel Engraving加入混搭" }));
    await user.click(screen.getByRole("link", { name: "测试切换到动效白模" }));
    await user.type(screen.getByLabelText("搜索当前分类"), "过冲回弹");
    await user.click(screen.getByRole("button", { name: "将过冲回弹加入混搭" }));
    await user.click(screen.getByRole("link", { name: "测试切换到运镜光影" }));
    await user.type(screen.getByLabelText("搜索当前分类"), "推镜头");
    await user.click(screen.getByRole("button", { name: "将推镜头加入混搭" }));
    await user.click(screen.getByRole("link", { name: "测试切换到个人指纹" }));
    await user.click(screen.getByRole("button", { name: "动效工坊" }));
    await user.click(screen.getByRole("button", { name: "生成本地候选" }));
    expect(screen.getByText("6 组本地候选")).toBeInTheDocument();
    expect(screen.getAllByText("本地候选 · 未调用 Kimi／Codex").length).toBeGreaterThan(0);
    await user.click(screen.getAllByRole("button", { name: "加入当前列表" })[0]);
    expect(screen.getByText("已加入当前页 · v1")).toBeInTheDocument();
    expect(screen.getByText(/刷新后会丢失，尚未保存到本地素材库/)).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "打开动效白模" }));
    const confirmedSearch = screen.getByLabelText("搜索当前分类");
    await user.clear(confirmedSearch);
    await user.type(confirmedSearch, "Steel Engraving × 过冲回弹");
    expect(screen.getByText("Steel Engraving × 过冲回弹 · 克制")).toBeInTheDocument();
  });

  it("keeps the established character while confirming an editable manual fingerprint", async () => {
    const user = userEvent.setup();
    renderPage("/library/identity");
    expect(screen.getByRole("button", { name: "查看刘老师猫详情" })).toBeInTheDocument();
    expect(screen.queryByText("我的固定配色")).not.toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "选择自制视频" })[0]);
    const input = screen.getByLabelText("选择自己的视频");
    await user.upload(input, new File(["draft"], "my-video.mp4", { type: "video/mp4" }));
    await user.click(screen.getByRole("button", { name: "创建手动规则草稿" }));
    expect(screen.getByText(/未读取视频内容，也未调用 AI/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "确认加入当前列表" }));
    expect(screen.getByText("我的个人指纹")).toBeInTheDocument();
    const manualCard = screen.getByRole("heading", { name: "我的个人指纹" }).closest("article");
    expect(within(manualCard!).getByText("v1 · 已确认")).toBeInTheDocument();
    expect(screen.getByText(/个人指纹已加入当前列表，版本 v1；刷新后会丢失/)).toBeInTheDocument();
  });

  it("opens the mobile mixer as a drawer", async () => {
    const user = userEvent.setup();
    renderPage("/library/identity");
    await user.click(screen.getByRole("button", { name: "动效工坊" }));
    await user.click(screen.getByRole("button", { name: "打开混搭抽屉（0/5）" }));
    expect(screen.getByRole("dialog", { name: "动效工坊" })).toBeInTheDocument();
  });

  it("keeps Moozoriki as a separate evidence-based artist with six local research frames", () => {
    const catalog = JSON.parse(readFileSync(resolve(process.cwd(), "public/library/artists/catalog.json"), "utf8")) as LibraryItem[];
    const artist = catalog.find(item => item.remoteId === "ART-05");
    expect(artist?.sourceType).toBe("artist");
    expect(artist?.artistName).toContain("Moozoriki");
    expect(artist?.artistStyle).toBe("猫咪城市日常 · 松弛数字绘画");
    expect(artist?.artistEvidence?.records).toHaveLength(6);
    expect(artist?.prompt).toContain("非作者官方提示词");
    expect(artist?.prompt).not.toBe(derivedItems.find(item => item.id === "derived-style-soft-everyday-cats")?.prompt);
    for (const record of artist?.artistEvidence?.records || []) {
      expect(existsSync(resolve(process.cwd(), "public", record.imageUrl.slice(1)))).toBe(true);
      expect(record.source_level).toContain("公开视频研究帧");
    }
  });

  it("filters the artist collection by style, decade and artist name with local evidence", async () => {
    const user = userEvent.setup();
    const artist = {
      ...initialItems[0],
      id: "artist-art-01",
      name: "纸感日常 · 简线小剧场",
      sourceType: "artist" as const,
      sourceCategory: "艺术家",
      artistName: "matsugoda / Gomatsu",
      artistStyle: "纸感日常 · 简线小剧场",
      decade: "2020s（部分记录）",
      imageUrl: "/library/artists/ART-01/images/GM-01.jpg",
      artistEvidence: {
        version: "12.0", scope: "来源图像与分类初筛", archiveName: "日常人物与猫", gaps: "成人样本不足",
        records: [{ id: "GM-01", imageUrl: "/library/artists/ART-01/images/GM-01.jpg", title: "GM-01 作品", work_date: "2025（页面图注）", source_page: "https://example.com/gm-01" }],
        observations: [{ dimension: "人物造型", claim: "简化轮廓", boundary: "不能外推", evidence: ["GM-01"] }], crops: [], profile: {},
      },
    };
    mockSources({ items: [{ ...initialItems[0], sourceType: "atlas" }, artist], errors: [], cached: false });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "艺术家" }));
    expect(screen.getByRole("group", { name: "美术风格" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "年代" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "艺术家名字" })).toBeInTheDocument();
    expect(screen.getAllByText("纸感日常 · 简线小剧场").length).toBeGreaterThan(0);
    expect(screen.queryByText("Steel Engraving")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "纸感日常 · 简线小剧场" }));
    await user.click(screen.getByRole("button", { name: "2020s（部分记录）" }));
    await user.click(screen.getByRole("button", { name: "matsugoda / Gomatsu" }));
    await user.click(screen.getByRole("button", { name: "查看纸感日常 · 简线小剧场详情" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("简化轮廓")).toBeInTheDocument();
    expect(within(dialog).getByText("GM-01 作品")).toBeInTheDocument();
    expect(within(dialog).getByText("2025（页面图注）")).toBeInTheDocument();
    expect(within(dialog).getByText("成人样本不足")).toBeInTheDocument();
  });
  it("uses real Atlas and Motion Prompt filters as clickable chips", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: "数字与机器" }));
    expect(screen.getByText("Gaussian Blur")).toBeInTheDocument();
    expect(screen.queryByText("Steel Engraving")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "清空搜索与筛选" }));
    expect(screen.getByText("Steel Engraving")).toBeInTheDocument();

    cleanup();
    renderPage("/library/motion");
    await user.click(await screen.findByRole("button", { name: /^motion$/ }));
    expect(screen.getByText("过冲回弹")).toBeInTheDocument();
    expect(screen.queryByText("底部面板")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("keeps the filter panel in normal document flow without an inner scroll area", () => {
    const css = readFileSync(resolve(process.cwd(), "src/pages/MaterialLibrary.css"), "utf8");
    const block = css.match(/\.library-filters\{([^}]+)\}/)?.[1] || "";
    expect(block).not.toContain("position:sticky");
    expect(block).not.toContain("overflow-y:auto");
  });
  it("restores search and filter state when reopening the library", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(screen.getByLabelText("搜索当前分类"), "交叉排线");
    await user.click(await screen.findByRole("button", { name: "数字与机器" }));
    cleanup();
    renderPage();
    expect(screen.getByLabelText("搜索当前分类")).toHaveValue("交叉排线");
    expect(await screen.findByRole("button", { name: "数字与机器" })).toHaveAttribute("aria-pressed", "true");
  });
  it("sorts by recommendation, official order and real recent use with persistent favorites", async () => {
    const user = userEvent.setup();
    const motionItems = [
      { ...initialItems.find(item => item.id === "motion-mask")!, remoteId: "005", sourceType: "motion-prompt" as const },
      { ...initialItems.find(item => item.id === "motion-overshoot")!, name: "弹性入场", remoteId: "001", sourceType: "motion-prompt" as const },
      { ...initialItems.find(item => item.id === "motion-parallax")!, remoteId: "016", sourceType: "motion-prompt" as const },
    ];
    mockSources({ items: motionItems, errors: [], cached: false });
    const names = () => Array.from(document.querySelectorAll(".library-card h3")).map(element => element.textContent);
    renderPage("/library/motion");
    expect(await screen.findByRole("group", { name: "排序方式" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Motion Graphics 动效" }));
    expect(names()).toEqual(["弹性入场", "遮罩显现", "视差"]);

    await user.click(screen.getByRole("button", { name: "官方顺序" }));
    expect(names()).toEqual(["遮罩显现", "弹性入场", "视差"]);
    await user.click(screen.getByRole("button", { name: "查看视差详情" }));
    await user.click(screen.getByRole("button", { name: "关闭" }));
    await user.click(screen.getByRole("button", { name: "最近使用" }));
    expect(names()).toEqual(["视差", "遮罩显现", "弹性入场"]);

    await user.click(screen.getByRole("button", { name: "收藏弹性入场" }));
    expect(names()).toEqual(["弹性入场", "视差", "遮罩显现"]);

    cleanup();
    renderPage("/library/motion");
    expect(screen.getByRole("button", { name: "最近使用" })).toHaveAttribute("aria-pressed", "true");
    expect(await screen.findByRole("button", { name: "取消收藏弹性入场" })).toHaveAttribute("aria-pressed", "true");
  });
  it("loads official source indexes into the library", async () => {
    mockSources({ items: [{ ...initialItems[0], sourceType: "atlas", remoteId: "steel-engraving" }], errors: [], cached: false });
    renderPage();
    expect(await screen.findByText(/Atlas 1 条/)).toBeInTheDocument();
    expect(sourceLoader).toHaveBeenCalled();
  });

  it("shows an explicit error without mixing handwritten fallback cards into official sources", async () => {
    mockSources({ items: [], errors: ["Atlas：目录读取失败"], cached: false });
    renderPage();
    expect(await screen.findByText(/Atlas：目录读取失败/)).toBeInTheDocument();
    expect(screen.queryByText("Steel Engraving")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "查看绒感日常猫详情" })).toBeInTheDocument();
    expect(screen.queryByText("Heliography")).not.toBeInTheDocument();
  });
  it("keeps all seven Motion Prompt source categories", () => {
    expect(new Set(initialItems.filter(item => item.source.startsWith("Motion Prompt")).map(item => item.sourceCategory))).toEqual(new Set([
      "Motion Graphics 动效",
      "运镜与转场",
      "UI 组件",
      "落地页与网页效果",
      "摄影、光影与画面风格",
      "图像生成艺术风格",
      "图表与信息图动画",
    ]));
  });
});

describe("MaterialLibrary engineering templates", () => {
  it("shows curated engineering cards with real license facts and commercial badges", async () => {
    renderPage("/library/engineering");
    expect(await screen.findByRole("button", { name: "查看SeeCode详情" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "查看科技控制台 · 口播讲解详情" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "查看DEEP STAGE 产品讲解详情" })).toBeInTheDocument();
    expect(screen.getAllByText("可商用").length).toBeGreaterThan(0);
    expect(screen.getAllByText("MIT 开放许可").length).toBeGreaterThan(0);
  });

  it("filters engineering templates by form, license and zone", async () => {
    const user = userEvent.setup();
    renderPage("/library/engineering");
    await user.click(await screen.findByRole("button", { name: ".motion 动效片段" }));
    expect(screen.getByRole("button", { name: "查看DEEP STAGE 产品讲解详情" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "查看SeeCode详情" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "清空搜索与筛选" }));
    await user.click(screen.getByRole("button", { name: "主目录" }));
    expect(screen.getByRole("button", { name: "查看科技控制台 · 口播讲解详情" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "查看DEEP STAGE 产品讲解详情" })).not.toBeInTheDocument();
  });

  it("exposes the complete engineering card with license, runtime and boundary", async () => {
    const user = userEvent.setup();
    renderPage("/library/engineering");
    await user.click(await screen.findByRole("button", { name: "查看科技控制台 · 口播讲解详情" }));
    const dialog = screen.getByRole("dialog");
    for (const label of ["模板类型", "区域", "许可", "商业使用", "官方版本", "许可说明（官方原文）", "适用场景", "输入素材", "可替换参数", "输出格式", "运行环境与依赖", "边界说明"]) {
      expect(within(dialog).getByText(label)).toBeInTheDocument();
    }
    expect(within(dialog).getByText("MIT 开放许可")).toBeInTheDocument();
    expect(within(dialog).getByText(/Node\.js 22\+、Chromium headless、FFmpeg/)).toBeInTheDocument();
    expect(screen.getByLabelText("科技控制台 · 口播讲解 官方动态预览")).toHaveAttribute("src", "/library/engineering/motiongit/adunext__template-04-dark-console/preview.mp4");
    expect(document.querySelector("iframe")).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "复制提示词" }));
    expect(screen.getByText("提示词已复制")).toBeInTheDocument();
  });

  it("filters every official usage and distinguishes missing local previews", async () => {
    const user = userEvent.setup();
    const item: LibraryItem = {
      ...initialItems[0],
      id: "motiongit-multi-usage",
      category: "engineering",
      name: "多用途模板",
      sourceType: "engineering",
      sourceCategory: ".motion 完整模板",
      mediaKind: "image",
      usageGroup: "视觉艺术",
      usageGroups: ["视觉艺术", "动画解说", "口播视频"],
      engineering: {
        templateType: ".motion 完整模板",
        purpose: "视觉艺术 / 动画解说 / 口播视频",
        inputs: [], params: [], outputs: ["MP4（尺寸与帧率见官方详情）"],
        runtime: "官方随包工具", version: "v1", license: "个人使用", commercial: "personal-only", boundary: "官方模板",
      },
    };
    mockSources({ items: [item], errors: [], cached: false });
    renderPage("/library/engineering");
    await user.click(await screen.findByRole("button", { name: "口播视频" }));
    expect(screen.getByRole("button", { name: "查看多用途模板详情" })).toBeInTheDocument();
    expect(screen.getByText("未下载本地预览")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "有本地预览" }));
    expect(screen.queryByRole("button", { name: "查看多用途模板详情" })).not.toBeInTheDocument();
  });

  it("uses a compact multi-column engineering grid with bounded thumbnails", () => {
    const css = readFileSync(resolve(process.cwd(), "src/pages/MaterialLibrary.css"), "utf8");
    expect(css).toContain(".library-page-engineering .library-grid");
    expect(css).toContain("grid-template-columns:repeat(4,minmax(0,1fr))");
    expect(css).toContain("aspect-ratio:16/9");
  });
});
