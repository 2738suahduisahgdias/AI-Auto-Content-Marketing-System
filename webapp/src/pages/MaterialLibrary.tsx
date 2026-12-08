import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Pause, Play, Plus, RotateCcw, Search, Star, X } from "lucide-react";
import { Link, Navigate, useParams } from "react-router-dom";
import { Badge, Busy, Button, Empty, ErrorBox, Input, Modal, PageHeader, Textarea } from "@/components/ui";
import { PreviewArt } from "./MaterialLibraryPreview";
import { buildLocalCandidates, categories, type CardFields, type Category, type LocalCandidate, type LibraryItem, type WhiteModel } from "./materialLibraryData";
import { derivedItems } from "./derivedLibraryData";
import { engineeringItems } from "./engineeringLibraryData";
import { directorItems } from "./directorLibraryData";
import { lensItems } from "./lensLibraryData";
import { shotcraftItems } from "./shotcraftLibraryData";
import { loadAtlasDetail, loadLibrarySources } from "./librarySources";
import { ArtistEvidenceDetails, AtlasOfficialDetails, DirectorDetails, EngineeringDetails, LensDetails, MotionPromptOfficialDetails, ShotcraftDetails } from "./MaterialLibraryOfficial";
import "./MaterialLibrary.css";

type Filters = { usage: string; sourceCategory: string; mediaKind: string; sourceGroup: string; atlasKind: string; decade: string; chapter: string; pack: string; subcategory: string; artistStyle: string; artistName: string; license: string; zone: string };
type FingerprintDraft = CardFields & { name: string };

const emptyFilters: Filters = { usage: "", sourceCategory: "", mediaKind: "", sourceGroup: "", atlasKind: "", decade: "", chapter: "", pack: "", subcategory: "", artistStyle: "", artistName: "", license: "", zone: "" };
const LIBRARY_VIEW_KEY = "yingxu-library-view-v1";
const LIBRARY_BEHAVIOR_KEY = "yingxu-library-behavior-v1";
type SortMode = "recommended" | "recent" | "official";
type UsageEntry = { count: number; lastUsed: number };
type LibraryBehavior = { favorites: string[]; usage: Record<string, UsageEntry>; sortModes: Partial<Record<Category, SortMode>> };

const recommendedIds: Record<Category, string[]> = {
  director: ["director-core-highlight", "director-hero-subject", "director-control-closeup", "director-shared-element-handoff", "director-variable-rhythm", "director-depth-light", "director-join-review"],
  styles: ["derived-style-soft-everyday-cats", "steel-engraving", "gaussian-blur", "datamoshing", "heliography", "193", "194", "ART-01", "ART-02", "ART-03", "ART-04", "ART-05"],
  motion: ["001", "002", "005", "010", "008", "016", "007", "017", "018", "044", "043", "217", "222", "229", "235", "lens-09", "lens-13", "lens-17", "lens-25", "lens-33", "lens-46", "lens-64"],
  "camera-light": ["027", "029", "033", "044", "098", "103", "105", "022", "lens-01", "lens-05", "lens-07", "lens-49", "lens-53", "lens-62"],
  identity: [],
  engineering: ["eng-seecode", "eng-motiongit-dark-console", "eng-motiongit-multiscreen-charts", "eng-motiongit-deep-stage-product-focus"],
};

function readLibraryBehavior(): LibraryBehavior {
  try {
    const value = JSON.parse(localStorage.getItem(LIBRARY_BEHAVIOR_KEY) || "{}");
    return { favorites: Array.isArray(value.favorites) ? value.favorites : [], usage: value.usage || {}, sortModes: value.sortModes || {} };
  } catch {
    return { favorites: [], usage: {}, sortModes: {} };
  }
}

function readLibraryView(): { queries: Partial<Record<Category, string>>; filters: Partial<Record<Category, Filters>> } {
  try {
    const value = JSON.parse(localStorage.getItem(LIBRARY_VIEW_KEY) || "{}");
    return { queries: value.queries || {}, filters: value.filters || {} };
  } catch {
    return { queries: {}, filters: {} };
  }
}
const fieldLabels: { key: keyof CardFields; label: string }[] = [
  { key: "styleCategory", label: "风格分类" },
  { key: "visualFeatures", label: "核心视觉特征" },
  { key: "palette", label: "配色" },
  { key: "typography", label: "字体与排版" },
  { key: "texture", label: "材质与纹理" },
  { key: "lighting", label: "光影" },
  { key: "composition", label: "构图" },
  { key: "usage", label: "适用场景" },
];

function FilterChips({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string; onChange: (value: string) => void }) {
  if (!options.length) return null;
  return <fieldset className="library-filter-group"><legend>{label}</legend><div><button type="button" className="library-filter-chip" aria-pressed={!value} onClick={() => onChange("")}>全部</button>{options.map(option => <button type="button" className="library-filter-chip" key={option.value} aria-pressed={value === option.value} onClick={() => onChange(value === option.value ? "" : option.value)}>{option.label}</button>)}</div></fieldset>;
}

function SourcePreview({ item, onLoaded, detail = false }: { item: LibraryItem; onLoaded: (item: LibraryItem) => void; detail?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [nearViewport, setNearViewport] = useState(detail || typeof IntersectionObserver !== "function");
  const previewRef = useRef<HTMLDivElement>(null);
  const reducedMotion = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (detail || item.sourceType !== "atlas" || item.imageUrl) return;
    if (typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: "400px" });
    if (previewRef.current) observer.observe(previewRef.current);
    return () => observer.disconnect();
  }, [detail, item.id, item.imageUrl, item.sourceType]);
  useEffect(() => {
    let active = true;
    if (nearViewport && item.sourceType === "atlas" && !item.imageUrl) {
      void loadAtlasDetail(item).then(completed => { if (active) onLoaded(completed); }).catch(() => { if (active) setFailed(true); });
    }
    return () => { active = false; };
  }, [item, nearViewport, onLoaded]);
  if (item.sourceType === "engineering" && !item.preview) return <div className="library-preview-empty">未下载本地预览</div>;
  if ((item.sourceType === "motion-prompt" || item.sourceType === "lieflat-lens" || item.sourceType === "engineering" || item.sourceType === "video-shotcraft" || !item.sourceType) && item.mediaKind === "video") {
    const derived = !item.sourceType && !item.engineering;
    const previewLabel = derived ? "映序派生" : item.sourceType === "lieflat-lens" ? "Lieflat Lens" : item.sourceType === "video-shotcraft" ? "video-shotcraft" : "官方";
    const accessibleName = `${item.name} ${previewLabel}${item.sourceType === "lieflat-lens" ? " " : ""}`;
    if (failed || !item.preview?.posterUrl) return <div className="library-preview-empty">{failed ? `${derived ? "派生" : "官方"}预览加载失败` : `${derived ? "派生" : "官方"}预览尚未生成`}</div>;
    if (detail) return <video className="library-art library-official-video" src={item.preview.previewUrl} poster={item.preview.posterUrl} aria-label={`${accessibleName}动态预览`} controls autoPlay={!reducedMotion} loop muted playsInline onError={() => setFailed(true)} />;
    return <div className="library-motion-preview" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <img className="library-art library-photo" src={item.preview.posterUrl} alt={`${accessibleName}效果缩略图`} loading="lazy" onError={() => setFailed(true)} />
      {hovered && !reducedMotion && item.preview.previewUrl && <video className="library-art library-motion-hover" src={item.preview.previewUrl} aria-hidden="true" autoPlay loop muted playsInline onError={() => setFailed(true)} />}
    </div>;
  }
  if (item.sourceType && !item.imageUrl) {
    return <div ref={previewRef} className="library-preview-empty">{!nearViewport ? "滚动到附近后加载封面" : failed ? "官方预览加载失败" : "正在加载官方封面…"}</div>;
  }
  if (item.sourceType && item.imageUrl) {
    if (failed) return <div className="library-preview-empty">官方预览加载失败</div>;
    return <img className="library-art library-photo" src={item.imageUrl} alt={item.sourceType === "artist" ? `${item.name} 艺术家参考图` : `${item.name} 官方参考图`} loading="lazy" onError={() => setFailed(true)} />;
  }
  return <PreviewArt pattern={item.pattern} imageUrl={item.imageUrl} alt={item.imageUrl ? `${item.name} ${item.sourceCategory === "自定义原创" ? "映序原创图鉴" : "参考图"}` : ""} />;
}

function isCategory(value?: string): value is Category {
  return Boolean(value && value in categories);
}

const searchCache = new WeakMap<LibraryItem, string>();

function searchText(item: LibraryItem) {
  let value = searchCache.get(item);
  if (value === undefined) {
    value = JSON.stringify(item).toLocaleLowerCase();
    searchCache.set(item, value);
  }
  return value;
}

export default function MaterialLibrary() {
  const params = useParams<{ category?: string }>();
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([...derivedItems, ...engineeringItems, ...directorItems, ...lensItems, ...shotcraftItems]);
  const [initialView] = useState(readLibraryView);
  const [behavior] = useState(readLibraryBehavior);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(behavior.favorites);
  const [usage, setUsage] = useState<Record<string, UsageEntry>>(behavior.usage);
  const [sortModes, setSortModes] = useState<Partial<Record<Category, SortMode>>>(behavior.sortModes);
  const [queries, setQueries] = useState<Partial<Record<Category, string>>>(initialView.queries);
  const [filters, setFilters] = useState<Partial<Record<Category, Filters>>>(initialView.filters);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [candidates, setCandidates] = useState<LocalCandidate[]>([]);
  const [playing, setPlaying] = useState(false);
  const [playKey, setPlayKey] = useState(0);
  const [motionDraft, setMotionDraft] = useState<WhiteModel | null>(null);
  const [mobileMixerOpen, setMobileMixerOpen] = useState(false);
  const [learningMode, setLearningMode] = useState<"upload" | "video" | null>(null);
  const [learningFile, setLearningFile] = useState<File | null>(null);
  const [fingerprintDraft, setFingerprintDraft] = useState<FingerprintDraft | null>(null);
  const [identityView, setIdentityView] = useState<"rules" | "workshop">("rules");
  const [sourceErrors, setSourceErrors] = useState<string[]>([]);
  const [sourceLoading, setSourceLoading] = useState(true);
  const [sourceCached, setSourceCached] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [visibleLimits, setVisibleLimits] = useState<Partial<Record<Category, number>>>({});

  const applySourceResult = useCallback((result: { items: LibraryItem[]; errors: string[]; cached: boolean; sourceKey?: string }) => {
    if (!result.sourceKey) return;
    const sourceKey = result.sourceKey;
    const sourceType = sourceKey === "artists" ? "artist" : sourceKey;
    if (result.items.length) {
      setLibraryItems(current => [...current.filter(item => (item.sourceType !== sourceType || item.sourceCategory === "自定义动效") && !result.items.some(fresh => fresh.id === item.id)), ...result.items]);
    }
    const label = sourceKey === "atlas" ? "Atlas：" : sourceKey === "motion-prompt" ? "Motion Prompt：" : sourceKey === "engineering" ? "工程模板目录：" : "艺术家证据：";
    setSourceErrors(current => [...current.filter(error => !error.startsWith(label)), ...result.errors]);
    setSourceCached(result.cached);
  }, []);

  const loadSources = useCallback(async (force = false) => {
    setSourceLoading(true);
    setSourceErrors([]);
    await loadLibrarySources(applySourceResult, force);
    setSourceLoading(false);
  }, [applySourceResult]);

  const onSourceLoaded = useCallback((completed: LibraryItem) => {
    setLibraryItems(current => current.map(item => item.id === completed.id ? completed : item));
  }, []);

  useEffect(() => {
    let active = true;
    void loadLibrarySources(result => { if (active) applySourceResult(result); }).then(() => {
      if (active) setSourceLoading(false);
    });
    return () => { active = false; };
  }, [applySourceResult]);

  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_VIEW_KEY, JSON.stringify({ queries, filters }));
    } catch {
      return;
    }
  }, [queries, filters]);

  useEffect(() => {
    try {
      localStorage.setItem(LIBRARY_BEHAVIOR_KEY, JSON.stringify({ favorites: favoriteIds, usage, sortModes }));
    } catch {
      return;
    }
  }, [favoriteIds, usage, sortModes]);

  if (!isCategory(params.category)) return <Navigate to="/library/styles" replace />;

  const category = params.category;
  const copy = categories[category];
  const workshop = category === "identity" && identityView === "workshop";
  const pageCopy = workshop ? { ...copy, title: "动效工坊", description: "把参考风格、动作、运镜和个人规则组合成自己的自定义动效，确认后加入本次会话的自定义动效列表。" } : copy;
  const query = queries[category] || "";
  const filter = { ...emptyFilters, ...filters[category] };
  const categoryItems = libraryItems.filter(item => item.category === category);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleItems = categoryItems.filter(item => {
    const matchesQuery = !normalizedQuery || searchText(item).includes(normalizedQuery);
    const matchesSourceGroup = !filter.sourceGroup || (filter.sourceGroup === "derived" ? !item.sourceType && item.sourceCategory === "自定义原创" : filter.sourceGroup === "atlas" ? item.sourceType === "atlas" : item.sourceType === "artist");
    return matchesQuery && matchesSourceGroup && (!filter.artistStyle || item.artistStyle === filter.artistStyle) && (!filter.artistName || item.artistName === filter.artistName) && (!filter.usage || (item.usageGroups || [item.usageGroup || item.fields.usage]).includes(filter.usage)) && (!filter.sourceCategory || item.sourceCategory === filter.sourceCategory) && (!filter.mediaKind || item.mediaKind === filter.mediaKind) && (!filter.atlasKind || item.atlasKind === filter.atlasKind) && (!filter.decade || item.decade === filter.decade) && (!filter.chapter || item.chapter === filter.chapter) && (!filter.pack || item.sourcePack === filter.pack) && (!filter.subcategory || item.sourceSubcategory === filter.subcategory) && (!filter.license || item.engineering?.license === filter.license) && (!filter.zone || item.engineering?.zone === filter.zone);
  });
  const sortMode = sortModes[category] || "recommended";
  const sortedItems = [...visibleItems].sort((left, right) => {
    const favoriteDelta = Number(favoriteIds.includes(right.id)) - Number(favoriteIds.includes(left.id));
    if (favoriteDelta) return favoriteDelta;
    if (sortMode === "official") return 0;
    if (sortMode === "recent") return (usage[right.id]?.lastUsed || 0) - (usage[left.id]?.lastUsed || 0);
    const leftRank = recommendedIds[category].indexOf(left.sourceType === "lieflat-lens" ? `lens-${left.remoteId}` : left.remoteId || left.id);
    const rightRank = recommendedIds[category].indexOf(right.sourceType === "lieflat-lens" ? `lens-${right.remoteId}` : right.remoteId || right.id);
    const leftRecommended = leftRank < 0 ? recommendedIds[category].length + 100 : leftRank;
    const rightRecommended = rightRank < 0 ? recommendedIds[category].length + 100 : rightRank;
    return leftRecommended - rightRecommended || (usage[right.id]?.lastUsed || 0) - (usage[left.id]?.lastUsed || 0);
  });
  const visibleLimit = visibleLimits[category] || 48;
  const pagedItems = sortedItems.slice(0, visibleLimit);
  const selectedItems = selectedIds.map(id => libraryItems.find(item => item.id === id)).filter((item): item is LibraryItem => Boolean(item));
  const detail = libraryItems.find(item => item.id === detailId) || null;
  const filterOptionItems = categoryItems.filter(item => !filter.sourceGroup || (filter.sourceGroup === "derived" ? !item.sourceType && item.sourceCategory === "自定义原创" : filter.sourceGroup === "atlas" ? item.sourceType === "atlas" : item.sourceType === "artist"));
  const usageOptions = [...new Set(filterOptionItems.flatMap(item => item.usageGroups || [item.usageGroup || item.fields.usage]).filter(value => value && value !== "暂未整理"))];
  const sourceOptions = [...new Set(filterOptionItems.map(item => item.sourceCategory))];
  const atlasItems = categoryItems.filter(item => item.sourceType === "atlas");
  const artistItems = categoryItems.filter(item => item.sourceType === "artist");
  const decadeOptions = [...new Set(atlasItems.map(item => item.decade).filter((value): value is string => Boolean(value)))].sort();
  const chapterOptions = [...new Set(atlasItems.map(item => item.chapter).filter((value): value is string => Boolean(value)))].sort();
  const artistDecadeOptions = [...new Set(artistItems.map(item => item.decade).filter((value): value is string => Boolean(value)))].sort();
  const artistStyleOptions = [...new Set(artistItems.map(item => item.artistStyle).filter((value): value is string => Boolean(value)))].sort();
  const artistNameOptions = [...new Set(artistItems.map(item => item.artistName).filter((value): value is string => Boolean(value)))].sort();
  const packOptions = [...new Set(filterOptionItems.map(item => item.sourcePack).filter((value): value is string => Boolean(value)))];
  const subcategoryOptions = [...new Set(filterOptionItems.map(item => item.sourceSubcategory).filter((value): value is string => Boolean(value)))];
  const licenseOrder = ["MIT 开放许可", "开放许可", "商业使用", "个人使用", "待核查"];
  const licenseOptions = [...new Set(categoryItems.map(item => item.engineering?.license).filter((value): value is string => Boolean(value)))].sort((left, right) => licenseOrder.indexOf(left) - licenseOrder.indexOf(right));
  const zoneOptions = [...new Set(categoryItems.map(item => item.engineering?.zone).filter((value): value is string => Boolean(value)))];
  const hasFilters = Boolean(query) || Object.values(filter).some(Boolean);
  const atlasCount = libraryItems.filter(item => item.sourceType === "atlas").length;
  const motionCount = libraryItems.filter(item => item.sourceType === "motion-prompt").length;
  const artistCount = libraryItems.filter(item => item.sourceType === "artist").length;
  const artistEvidenceCount = libraryItems.reduce((total, item) => total + (item.artistEvidence?.records.length || 0), 0);
  const derivedOriginalCount = libraryItems.filter(item => item.sourceCategory === "自定义原创" || item.sourceCategory === "个人指纹").length;
  const derivedCandidateCount = libraryItems.filter(item => item.sourceCategory === "映序派生" && item.status === "candidate").length;
  const engineeringCount = libraryItems.filter(item => item.category === "engineering").length;
  const directorCount = libraryItems.filter(item => item.category === "director").length;
  const lensCount = libraryItems.filter(item => item.sourceType === "lieflat-lens").length;
  const shotcraftCount = libraryItems.filter(item => item.sourceType === "video-shotcraft").length;

  function registerUse(id: string) {
    setUsage(current => ({ ...current, [id]: { count: (current[id]?.count || 0) + 1, lastUsed: Date.now() } }));
  }

  function toggleFavorite(id: string) {
    setFavoriteIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
    registerUse(id);
  }

  function toggleSelection(id: string) {
    setCandidates([]);
    setNotice("");
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter(item => item !== id));
      return;
    }
    if (selectedIds.length >= 5) {
      setNotice("混搭台最多保留 5 张参考卡，请先移除一张。");
      return;
    }
    registerUse(id);
    setSelectedIds([...selectedIds, id]);
  }

  function generateCandidates() {
    if (selectedItems.length < 3) return;
    const generated = buildLocalCandidates(selectedItems);
    setCandidates(generated);
    setMobileMixerOpen(false);
    setNotice(`已按两两组合生成 ${generated.length} 组本地候选；未调用 Kimi 或 Codex。`);
  }

  function confirmCandidate(candidate: LocalCandidate) {
    const sources = candidate.sourceIds.map(id => libraryItems.find(item => item.id === id)).filter((item): item is LibraryItem => Boolean(item));
    const first = sources[0];
    if (!first) return;
    const newItem: LibraryItem = {
      ...first,
      id: `confirmed-${candidate.id}`,
      name: candidate.name,
      category: "motion",
      summary: `由 ${sources.map(item => item.name).join("、")} 组成的自定义${candidate.variant}动效。`,
      prompt: candidate.prompt,
      source: "自定义动效工坊 · 未调用 Kimi／Codex",
      sourceCategory: "自定义动效",
      mediaKind: "video",
      whiteModel: sources.find(item => item.whiteModel)?.whiteModel,
      version: 1,
      status: "confirmed",
    };
    setLibraryItems(current => current.some(item => item.id === newItem.id) ? current : [...current, newItem]);
    setCandidates(current => current.map(item => item.id === candidate.id ? { ...item, status: "confirmed" } : item));
    setNotice("自定义动效已加入当前列表，版本 v1；刷新后会丢失，尚未保存到本地素材库。");
  }

  async function copyPrompt(text: string, success: string, itemId?: string) {
    try {
      await navigator.clipboard.writeText(text);
      if (itemId) registerUse(itemId);
      setNotice(success);
    } catch {
      setNotice("浏览器未允许自动复制，请在提示词文本框中手动选择复制。");
    }
  }

  async function openDetail(item: LibraryItem) {
    registerUse(item.id);
    setDetailId(item.id);
    setMotionDraft(item.whiteModel || null);
    setPlaying(false);
    setNotice("");
    if (item.sourceType !== "atlas" || item.prompt) return;
    setDetailLoading(true);
    try {
      const completed = await loadAtlasDetail(item);
      setLibraryItems(current => current.map(candidate => candidate.id === item.id ? completed : candidate));
      setMotionDraft(completed.whiteModel || null);
    } catch (error) {
      setNotice(error instanceof Error ? `${error.message}；可点击“重试官方详情”。` : "Atlas 详情读取失败，请重试");
    } finally {
      setDetailLoading(false);
    }
  }

  function saveWhiteModel() {
    if (!detail || !motionDraft) return;
    setLibraryItems(current => current.map(item => item.id === detail.id ? { ...item, whiteModel: motionDraft, version: (item.version || 0) + 1, status: "confirmed" } : item));
    setNotice(`白模已应用为本次会话的新版本 v${(detail.version || 0) + 1}；刷新后会丢失，尚未写入本地素材库。`);
  }

  function openLearning(mode: "upload" | "video") {
    setLearningMode(mode);
    setLearningFile(null);
    setFingerprintDraft(null);
    setNotice("");
  }

  function createFingerprintDraft() {
    if (!learningFile) return;
    setFingerprintDraft({
      name: "我的个人指纹",
      styleCategory: "个人指纹 / 候选规则",
      visualFeatures: "手动草稿：记录作品中反复出现的视觉习惯",
      palette: "请填写固定配色",
      typography: "请填写常用字体与标题层级",
      texture: "请填写偏好材质",
      lighting: "请填写偏好光影",
      composition: "请填写常用版式与 IP 位置",
      usage: "全部视频；请填写禁用元素和例外场景",
    });
  }

  function confirmFingerprint() {
    if (!fingerprintDraft || !learningFile) return;
    const item: LibraryItem = {
      id: `identity-${Date.now()}`,
      category: "identity",
      name: fingerprintDraft.name,
      summary: fingerprintDraft.visualFeatures,
      fields: {
        styleCategory: fingerprintDraft.styleCategory,
        visualFeatures: fingerprintDraft.visualFeatures,
        palette: fingerprintDraft.palette,
        typography: fingerprintDraft.typography,
        texture: fingerprintDraft.texture,
        lighting: fingerprintDraft.lighting,
        composition: fingerprintDraft.composition,
        usage: fingerprintDraft.usage,
      },
      prompt: fieldLabels.map(field => `${field.label}：${fingerprintDraft[field.key]}`).join("\n"),
      source: `手动规则来源：${learningFile.name}（未读取文件内容）`,
      sourceCategory: "个人指纹",
      mediaKind: "image",
      pattern: "ip",
      version: 1,
      status: "confirmed",
    };
    setLibraryItems(current => [...current, item]);
    setLearningMode(null);
    setLearningFile(null);
    setFingerprintDraft(null);
    setNotice("个人指纹已加入当前列表，版本 v1；刷新后会丢失，尚未保存到本地素材库。");
  }

  function renderMixer() {
    return <>
      <p>选择 3～5 张参考卡，两两组合成自定义动效的克制／强化变体。这里使用本地排列组合，不调用 Kimi 或 Codex。</p>
      {selectedItems.length ? <ol className="library-selected-list">{selectedItems.map(item => <li key={item.id}><span><small>{categories[item.category].title}</small><strong>{item.name}</strong></span><button type="button" className="library-remove" aria-label={`移除${item.name}`} onClick={() => toggleSelection(item.id)}><X size={15} /></button></li>)}</ol> : <div className="library-mixer-empty"><strong>先挑三张参考卡</strong><span>确认后的候选会加入本次会话的自定义动效列表。</span></div>}
      <Button variant="primary" disabled={selectedItems.length < 3} onClick={generateCandidates}>生成本地候选</Button>
      <small className="library-mixer-note">3 张产生 6 组，4 张产生 12 组，5 张产生 20 组。</small>
      {notice && <p className="library-notice" role="status">{notice}</p>}
    </>;
  }

  return <div className={`library-page${category === "engineering" ? " library-page-engineering" : ""}`}>
    <PageHeader
      title={pageCopy.title}
      description={pageCopy.description}
      actions={!workshop && category === "identity" ? <div className="button-row"><Button onClick={() => openLearning("upload")}>选择品牌素材</Button><Button variant="primary" onClick={() => openLearning("video")}>选择自制视频</Button></div> : undefined}
    />
    <div className="library-workspace-note">
      <Badge tone="orange">当前页面工作区</Badge>
      <span className="library-workspace-copy">官方图鉴与本地原创资产可浏览和复制；混搭候选、白模修改和手动指纹规则只保留到刷新前。AI 提取与手动编辑的持久化尚未接入。</span>
      {copy.sourceUrl && <a href={copy.sourceUrl} target="_blank" rel="noreferrer">{copy.source}<ExternalLink size={12} /></a>}
    </div>
    <div className="library-source-status">素材索引：Atlas {atlasCount} 条 · Motion Prompt {motionCount} 条 · 艺术家 {artistCount} 组／{artistEvidenceCount} 条证据 · 映序原创 {derivedOriginalCount} 组 · 派生候选 {derivedCandidateCount} 条 · 工程模板 {engineeringCount} 条 · 导演原则 {directorCount} 条 · Lieflat Lens {lensCount} 条 · video-shotcraft {shotcraftCount} 条{sourceCached ? " · 当前使用本地缓存" : ""}</div>
    {sourceLoading && <Busy label="正在更新目录；已加载内容可继续浏览…" />}
    {sourceErrors.length > 0 && <ErrorBox>{sourceErrors.join("\n")}<br /><Button size="small" onClick={() => void loadSources(true)}>重新读取官方目录</Button></ErrorBox>}
    {notice && !workshop && !detail && <p className="library-notice" role="status">{notice}</p>}
    {category === "identity" && <nav className="library-subcategories" aria-label="个人指纹分类"><button type="button" aria-pressed={!workshop} onClick={() => setIdentityView("rules")}>指纹规则</button><button type="button" aria-pressed={workshop} onClick={() => setIdentityView("workshop")}>动效工坊</button></nav>}
    {!workshop && <div className="library-toolbar">
      <label className="library-search">
        <span>搜索当前分类</span>
        <div><Search size={16} /><Input value={query} onChange={event => setQueries(current => ({ ...current, [category]: event.target.value }))} placeholder={category === "styles" ? "搜索名称、配色、材质、构图或提示词" : "搜索名称、含义、运动参数或提示词"} /></div>
      </label>
      <div className="library-list-controls"><span className="library-count">{visibleItems.length} 张参考卡</span><div className="library-sort" role="group" aria-label="排序方式">{([{ value: "recommended", label: "映序推荐" }, { value: "recent", label: "最近使用" }, { value: "official", label: "官方顺序" }] as const).map(option => <button type="button" key={option.value} aria-pressed={sortMode === option.value} onClick={() => setSortModes(current => ({ ...current, [category]: option.value }))}>{option.label}</button>)}</div></div>
    </div>}
    {!workshop && categoryItems.length > 0 && <div className="library-filters" aria-label="素材筛选">
      {category === "styles" && <>
        <FilterChips label="素材分类" value={filter.sourceGroup} options={[{ value: "atlas", label: "Atlas" }, { value: "artist", label: "艺术家" }, { value: "derived", label: "自定义原创" }]} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, sourceGroup: value, atlasKind: "", decade: "", chapter: "", subcategory: "", artistStyle: "", artistName: "" } }))} />
        {(!filter.sourceGroup || filter.sourceGroup === "atlas") && <>
          <FilterChips label="风格分类" value={filter.atlasKind} options={[{ value: "historical", label: "历史影像" }, { value: "digital", label: "数字与机器" }]} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, atlasKind: value } }))} />
          <FilterChips label="年代" value={filter.decade} options={decadeOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, decade: value } }))} />
          <FilterChips label="数字章节" value={filter.chapter} options={chapterOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, chapter: value } }))} />
        </>}
        {filter.sourceGroup === "artist" && <>
          <FilterChips label="美术风格" value={filter.artistStyle} options={artistStyleOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, artistStyle: value } }))} />
          <FilterChips label="年代" value={filter.decade} options={artistDecadeOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, decade: value } }))} />
          <FilterChips label="艺术家名字" value={filter.artistName} options={artistNameOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, artistName: value } }))} />
        </>}
        {filter.sourceGroup === "derived" && <FilterChips label="原创分类" value={filter.subcategory} options={subcategoryOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, subcategory: value } }))} />}
      </>}
      {category !== "styles" && category !== "identity" && category !== "engineering" && <>
        <FilterChips label="来源分类" value={filter.sourceCategory} options={sourceOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, sourceCategory: value } }))} />
        <FilterChips label="官方 Pack" value={filter.pack} options={packOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, pack: value } }))} />
        <FilterChips label="来源子分类" value={filter.subcategory} options={subcategoryOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, subcategory: value } }))} />
      </>}
      {category === "engineering" && <>
        <FilterChips label="形态" value={filter.sourceCategory} options={sourceOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, sourceCategory: value } }))} />
        <FilterChips label="许可" value={filter.license} options={licenseOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, license: value } }))} />
        <FilterChips label="区域" value={filter.zone} options={zoneOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, zone: value } }))} />
      </>}
      <FilterChips label="适用场景" value={filter.usage} options={usageOptions.map(value => ({ value, label: value }))} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, usage: value } }))} />
      <FilterChips label="媒体形式" value={filter.mediaKind} options={category === "engineering" ? [{ value: "video", label: "有本地预览" }, { value: "image", label: "无本地预览" }] : [{ value: "image", label: "静态图" }, { value: "video", label: "动态示例" }]} onChange={value => setFilters(current => ({ ...current, [category]: { ...filter, mediaKind: value } }))} />
      {hasFilters && <Button size="small" onClick={() => { setQueries(current => ({ ...current, [category]: "" })); setFilters(current => ({ ...current, [category]: emptyFilters })); }}>清空搜索与筛选</Button>}
    </div>}
    <div className={`library-layout${workshop ? "" : " single"}`}>
      <section aria-label={workshop ? "自定义动效工坊" : `${copy.title}素材列表`}>
        {workshop ? <Empty title="组合你的自定义动效" description="从视觉风格、动效白模、运镜光影和个人指纹中挑选参考，再回到这里组合。确认后的结果会加入本次会话的动效白模列表。" action={<Link className="button button-primary" to="/library/styles">去选择参考</Link>} /> : visibleItems.length ? <><div className="library-grid">{pagedItems.map(item => {
          const selected = selectedIds.includes(item.id);
          const motionTiming = item.mediaKind === "video" ? item.official?.motionPrompt : undefined;
          const eng = item.engineering;
          const shot = item.shotcraft;
          const leftFact = eng ? { dt: "许可", dd: eng.license } : shot ? { dt: "时长", dd: shot.duration } : { dt: motionTiming ? "周期" : "配色", dd: motionTiming ? `${motionTiming.cycle} s loop` : item.fields.palette };
          const rightFact = eng ? { dt: "输出", dd: eng.outputs[0] || "见详情" } : { dt: "场景", dd: item.fields.usage };
          return <article className={`library-card${selected ? " selected" : ""}`} key={item.id}>
            <button type="button" className="library-card-preview" aria-label={`查看${item.name}详情`} onClick={() => void openDetail(item)}>
              <SourcePreview item={item} onLoaded={onSourceLoaded} />
              <span>{item.mediaKind === "video" ? "播放并拆解" : "查看完整图鉴"}</span>
            </button>
            <div className="library-card-body">
              <div className="library-card-heading"><h3>{item.name}</h3><Badge>{item.sourceCategory}</Badge></div>
              <p>{item.summary}</p>
              <dl className="library-card-facts"><div><dt>{leftFact.dt}</dt><dd>{leftFact.dd}</dd></div><div><dt>{rightFact.dt}</dt><dd>{rightFact.dd}</dd></div></dl>
              {eng && <Badge tone={eng.commercial === "commercial-ok" ? "green" : eng.commercial === "personal-only" ? "orange" : "neutral"}>{eng.commercial === "commercial-ok" ? "可商用" : eng.commercial === "personal-only" ? "仅限个人/非商业" : "许可待核查"}</Badge>}
              {item.status === "candidate" && <Badge tone="orange">候选</Badge>}
              {item.version && <Badge tone="green">v{item.version} · 已确认</Badge>}
              <div className="library-card-footer">
                <small>{item.source}</small>
                <div className="library-card-actions"><button type="button" className="library-favorite" aria-label={`${favoriteIds.includes(item.id) ? "取消收藏" : "收藏"}${item.name}`} aria-pressed={favoriteIds.includes(item.id)} onClick={() => toggleFavorite(item.id)}><Star size={16} fill={favoriteIds.includes(item.id) ? "currentColor" : "none"} /></button><Button size="small" className={selected ? "library-add selected" : "library-add"} aria-label={`将${item.name}${selected ? "移出混搭" : "加入混搭"}`} aria-pressed={selected} onClick={() => toggleSelection(item.id)}>{selected ? <X size={14} /> : <Plus size={14} />}{selected ? "移出混搭" : "加入混搭"}</Button></div>
              </div>
            </div>
          </article>;
        })}</div>{visibleItems.length > visibleLimit && <div className="library-more"><Button onClick={() => setVisibleLimits(current => ({ ...current, [category]: visibleLimit + 48 }))}>显示更多 · 还剩 {visibleItems.length - visibleLimit} 张</Button></div>}</> : category === "identity" && !hasFilters ? <Empty title="还没有你的个人指纹" description="选择自己的素材或视频作为来源标记，再手动填写规则；当前不会上传、解析文件或调用 AI。" action={<div className="button-row"><Button onClick={() => openLearning("upload")}>选择品牌素材</Button><Button variant="primary" onClick={() => openLearning("video")}>选择自制视频</Button></div>} /> : <Empty title="没有匹配的素材" description="试试更短的关键词，或清空搜索与筛选。" action={<Button onClick={() => { setQueries(current => ({ ...current, [category]: "" })); setFilters(current => ({ ...current, [category]: emptyFilters })); }}>清空搜索与筛选</Button>} />}
      </section>
      {workshop && <aside className="library-mixer" aria-label="动效工坊">
        <div className="library-mixer-heading"><h2>动效工坊</h2><Badge>{selectedItems.length}/5</Badge></div>
        {renderMixer()}
      </aside>}
    </div>
    {workshop && candidates.length > 0 && <section className="library-candidates" aria-label="本地候选">
      <div className="section-heading"><div><h2>{candidates.length} 组本地候选</h2><p>两两组合 × 克制／强化；确认后加入本次会话并标记为 v1，未确认不影响已有素材。</p></div><Badge tone="orange">未调用 AI</Badge></div>
      <div className="library-candidate-grid">{candidates.map(candidate => <article className="library-candidate" key={candidate.id}><Badge tone={candidate.status === "confirmed" ? "green" : "orange"}>{candidate.status === "confirmed" ? "已加入当前页 · v1" : "本地候选 · 未调用 Kimi／Codex"}</Badge><h3>{candidate.name}</h3><Textarea aria-label={`${candidate.name}提示词`} readOnly value={candidate.prompt} /><div className="button-row">{candidate.status === "candidate" && <><Button size="small" variant="primary" onClick={() => confirmCandidate(candidate)}>加入当前列表</Button><Button size="small" onClick={() => setCandidates(current => current.filter(item => item.id !== candidate.id))}>放弃</Button></>}{candidate.status === "confirmed" && <Link className="button button-small" to="/library/motion">打开动效白模</Link>}<Button size="small" onClick={() => void copyPrompt(candidate.prompt, "候选提示词已复制")}>复制提示词</Button></div></article>)}</div>
    </section>}
    {workshop && <Button className="library-mobile-mixer" aria-label={`打开混搭抽屉（${selectedItems.length}/5）`} onClick={() => setMobileMixerOpen(true)}>混搭 {selectedItems.length}/5</Button>}
    <Modal open={mobileMixerOpen} onOpenChange={setMobileMixerOpen} title="动效工坊" description="跨分类选择 3～5 张参考卡"><div className="library-mixer-drawer">{renderMixer()}</div></Modal>
    <Modal open={Boolean(detail)} onOpenChange={open => { if (!open) setDetailId(null); }} title={detail?.name || "素材参考"} description={detail ? `${categories[detail.category].title} · ${detail.sourceCategory}` : undefined} wide>
      {detail && <div className="library-detail-layout">
        <div className="library-detail-preview">{detail.sourceType || detail.preview ? <SourcePreview item={detail} onLoaded={onSourceLoaded} detail /> : <PreviewArt key={playKey} pattern={detail.pattern} playing={playing} imageUrl={detail.imageUrl} alt={detail.imageUrl ? `${detail.name} 参考图` : ""} />}{detail.mediaKind === "video" && !detail.preview && detail.sourceType !== "motion-prompt" && <div className="button-row"><Button size="small" onClick={() => setPlaying(value => !value)}>{playing ? <Pause size={14} /> : <Play size={14} />}{playing ? "暂停动态示例" : "播放动态示例"}</Button><Button size="small" onClick={() => { setPlayKey(value => value + 1); setPlaying(true); }}><RotateCcw size={14} />重播</Button></div>}<p className="library-detail-summary">{detail.summary}</p>{detail.sourceUrl ? <a className="library-source-link" href={detail.sourceUrl} target="_blank" rel="noreferrer">打开原始来源<ExternalLink size={12} /></a> : null}</div>
        <div>{detail.status === "candidate" && <Badge tone="orange">映序派生候选 · 待确认</Badge>}{detailLoading && <Busy label="正在读取该条 Atlas 官方详情…" />}{detail.director ? <DirectorDetails item={detail} /> : detail.lens ? <LensDetails item={detail} /> : detail.shotcraft ? <ShotcraftDetails item={detail} /> : detail.engineering ? <EngineeringDetails item={detail} /> : detail.official?.motionPrompt ? <MotionPromptOfficialDetails item={detail} /> : detail.official?.atlas ? <AtlasOfficialDetails item={detail} /> : detail.artistEvidence ? <ArtistEvidenceDetails item={detail} /> : !detail.sourceType ? <dl className="library-full-fields">{fieldLabels.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{detail.fields[field.key]}</dd></div>)}<div><dt>原始来源</dt><dd>{detail.source}</dd></div>{detail.officialUse && <div><dt>官方使用建议</dt><dd>{detail.officialUse}</dd></div>}</dl> : null}{detail.category === "styles" && detail.sourceType && <details className="library-derived-fields"><summary>映序图鉴字段与整理状态</summary><dl className="library-full-fields">{fieldLabels.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{detail.fields[field.key]}</dd></div>)}<div><dt>原始来源</dt><dd>{detail.source}</dd></div></dl></details>}<label className="library-prompt-label" htmlFor="library-prompt">AI 提示词</label><Textarea id="library-prompt" aria-label="AI 提示词" readOnly value={detail.prompt} /><div className="button-row"><Button variant="primary" onClick={() => void copyPrompt(detail.prompt, "提示词已复制", detail.id)}>复制提示词</Button><Button onClick={() => toggleSelection(detail.id)}>{selectedIds.includes(detail.id) ? "移出混搭" : "加入混搭"}</Button>{detail.sourceType === "atlas" && !detail.prompt && !detailLoading && <Button onClick={() => void openDetail(detail)}>重试官方详情</Button>}</div>{notice && <p className="library-notice" role="status">{notice}</p>}</div>
      </div>}
      {detail?.whiteModel && motionDraft && <section className="library-white-model"><div className="library-white-model-heading"><h2>动效白模拆解</h2><Badge>{detail.sourceType === "motion-prompt" ? "映序派生草稿 · 请核对官方规格" : "映序派生候选 · 待你确认"}</Badge></div><div className="library-white-model-grid"><div><h3>运动骨架</h3><p>{motionDraft.skeleton}</p><h3>可替换皮肤</h3><p>{motionDraft.skin}</p></div><div className="library-motion-fields"><label>动作时长（秒）<Input type="number" min="0.1" step="0.1" value={motionDraft.duration ?? ""} onChange={event => setMotionDraft({ ...motionDraft, duration: event.target.value ? Number(event.target.value) : null })} /></label><label>延迟（秒）<Input type="number" min="0" step="0.01" value={motionDraft.delay ?? ""} onChange={event => setMotionDraft({ ...motionDraft, delay: event.target.value ? Number(event.target.value) : null })} /></label><label>幅度（px）<Input type="number" min="0" value={motionDraft.distance ?? ""} onChange={event => setMotionDraft({ ...motionDraft, distance: event.target.value ? Number(event.target.value) : null })} /></label><label>方向<Input value={motionDraft.direction} onChange={event => setMotionDraft({ ...motionDraft, direction: event.target.value })} /></label><label>缓动<Input value={motionDraft.easing} onChange={event => setMotionDraft({ ...motionDraft, easing: event.target.value })} /></label></div></div><Button onClick={saveWhiteModel}>应用为本次会话新版本</Button></section>}
    </Modal>
    <Modal open={Boolean(learningMode)} onOpenChange={open => { if (!open) setLearningMode(null); }} title={learningMode === "video" ? "选择自制视频" : "选择品牌素材"} description="选择文件作为手动规则的来源标记；不会上传、解析文件或调用 AI。">
      <div className="library-learning"><label className="library-file-label">{learningMode === "video" ? "选择自己的视频" : "选择品牌素材"}<input type="file" accept={learningMode === "video" ? "video/*" : "image/*"} onChange={event => { setLearningFile(event.target.files?.[0] || null); setFingerprintDraft(null); }} /></label>{learningFile && <p className="library-file-name">已选择：{learningFile.name} · {Math.ceil(learningFile.size / 1024)} KB</p>}{!fingerprintDraft && <Button variant="primary" disabled={!learningFile} onClick={createFingerprintDraft}>创建手动规则草稿</Button>}{fingerprintDraft && <div className="library-fingerprint-draft"><Badge tone="orange">手动草稿</Badge><p>{learningMode === "video" ? "未读取视频内容，也未调用 AI" : "未读取素材内容，也未调用 AI"}。请根据所选文件手动填写自己的规则。</p><label>规则名称<Input value={fingerprintDraft.name} onChange={event => setFingerprintDraft({ ...fingerprintDraft, name: event.target.value })} /></label><label>固定配色<Input value={fingerprintDraft.palette} onChange={event => setFingerprintDraft({ ...fingerprintDraft, palette: event.target.value })} /></label><label>字体与排版<Input value={fingerprintDraft.typography} onChange={event => setFingerprintDraft({ ...fingerprintDraft, typography: event.target.value })} /></label><label>常用版式与禁用元素<Textarea value={fingerprintDraft.usage} onChange={event => setFingerprintDraft({ ...fingerprintDraft, usage: event.target.value })} /></label><Button variant="primary" disabled={!fingerprintDraft.name.trim()} onClick={confirmFingerprint}>确认加入当前列表</Button></div>}</div>
    </Modal>
  </div>;
}
