import { ExternalLink } from "lucide-react";
import type { LibraryItem } from "./materialLibraryData";

function english(value: Record<string, string>) {
  return value.en || value["zh-Hans"] || "官方未提供";
}

export function MotionPromptOfficialDetails({ item }: { item: LibraryItem }) {
  const official = item.official?.motionPrompt;
  if (!official) return null;
  const spec = official.spec.en || official.spec["zh-Hans"] || [];
  return <div className="library-official-details">
    <div className="library-official-names">
      {official.names.en && <strong lang="en">{official.names.en}</strong>}
      {official.names.ja && <span lang="ja">{official.names.ja}</span>}
    </div>
    <dl className="library-official-meta">
      <div><dt>官方编号</dt><dd>#{official.id}</dd></div>
      <div><dt>画面尺寸</dt><dd>{official.width} × {official.height} px</dd></div>
      <div><dt>展示周期</dt><dd>{official.cycle} s loop</dd></div>
      <div><dt>官方分类</dt><dd>{item.sourcePack} · {item.sourceSubcategory}</dd></div>
    </dl>
    <section><h3>专业含义</h3><p lang="en">{english(official.meaning)}</p>{official.meaning["zh-Hans"] && official.meaning["zh-Hans"] !== official.meaning.en && <p>{official.meaning["zh-Hans"]}</p>}</section>
    <section><h3>官方示例说明</h3><p lang="en">{english(official.summary)}</p></section>
    <section><h3>How to ask an AI</h3><p lang="en">{english(official.ask)}</p>{official.ask["zh-Hans"] && official.ask["zh-Hans"] !== official.ask.en && <p>{official.ask["zh-Hans"]}</p>}</section>
    <section><h3>Motion spec</h3>{spec.length ? <ol className="library-official-spec">{spec.map((line, index) => <li key={`${index}-${line}`} lang="en">{line}</li>)}</ol> : <p>官方未提供</p>}</section>
    <section><h3>When to use it</h3><p lang="en">{english(official.use)}</p></section>
    <section><h3>官方标签</h3><div className="library-official-tags">{official.tags.length ? official.tags.map(tag => <span key={tag}>{tag}</span>) : "官方未提供"}</div></section>
    <div className="library-official-links"><a href={item.sourceUrl} target="_blank" rel="noreferrer">打开官方 #{official.id}<ExternalLink size={12} /></a>{item.specUrl && <a href={item.specUrl} target="_blank" rel="noreferrer">规格与源码<ExternalLink size={12} /></a>}</div>
  </div>;
}

export function ArtistEvidenceDetails({ item }: { item: LibraryItem }) {
  const evidence = item.artistEvidence;
  if (!evidence) return null;
  return <div className="library-official-details">
    <dl className="library-official-meta">
      <div><dt>艺术家</dt><dd>{item.artistName}</dd></div>
      <div><dt>美术风格</dt><dd>{item.artistStyle}</dd></div>
      <div><dt>作品年代</dt><dd>{item.decade}</dd></div>
      <div><dt>作品证据</dt><dd>{evidence.records.length} 条 · {evidence.version}</dd></div>
    </dl>
    <section><h3>证据范围</h3><p>{evidence.scope}</p><p>{evidence.archiveName}</p></section>
    {evidence.gaps && <section><h3>尚未覆盖</h3><p>{evidence.gaps}</p></section>}
    {evidence.observations.map(observation => <section key={`${observation.dimension}-${observation.claim}`}><h3>{observation.dimension}</h3><p>{observation.claim}</p>{observation.boundary && <p><strong>边界：</strong>{observation.boundary}</p>}{observation.animation && <p><strong>制作建议：</strong>{observation.animation}</p>}<div className="library-official-tags">{observation.evidence.map(id => <span key={id}>{id}</span>)}</div></section>)}
    {evidence.profile?.rules && evidence.profile.rules.length > 0 && <section><h3>风格规则</h3>{evidence.profile.rules.map(rule => <div className="library-artist-rule" key={`${rule.area}-${rule.title}`}><h4>{rule.area} · {rule.title}</h4><p>{rule.instruction}</p><div className="library-official-tags">{rule.evidence.map(id => <span key={id}>{id}</span>)}</div></div>)}</section>}
    <section><h3>作品画廊</h3><div className="library-atlas-gallery">{evidence.records.map(record => <figure key={record.id}><img src={record.imageUrl} alt={record.title || `${item.artistName} ${record.id}`} loading="lazy" /><figcaption><strong>{record.title || record.id}</strong><span>{record.work_date || "年代未标注"}</span>{record.series && <span>{record.series}</span>}{record.status && <span>{record.status}</span>}{record.note && <p>{record.note}</p>}{record.source_level && <span>{record.source_level}</span>}{record.source_page && <a href={record.source_page} target="_blank" rel="noreferrer">查看作品来源<ExternalLink size={12} /></a>}</figcaption></figure>)}</div></section>
    {evidence.crops.length > 0 && <section><h3>局部拆解</h3><div className="library-atlas-gallery">{evidence.crops.map(record => <figure key={record.id}><img src={record.imageUrl} alt={record.title || record.id} loading="lazy" /><figcaption><strong>{record.title || record.id}</strong>{record.note && <p>{record.note}</p>}</figcaption></figure>)}</div></section>}
  </div>;
}
export function DirectorDetails({ item }: { item: LibraryItem }) {
  const director = item.director;
  if (!director) return null;
  const typeLabel = director.principleType === "anti-example" ? "反例" : director.principleType === "checklist" ? "验收清单" : "导演原则";
  return <div className="library-official-details">
    <dl className="library-official-meta"><div><dt>内容类型</dt><dd>{typeLabel}</dd></div><div><dt>导演分类</dt><dd>{item.sourceCategory}</dd></div></dl>
    <section><h3>为什么这样做</h3><p>{director.objective}</p></section>
    <section><h3>应该这样做</h3><ul>{director.do.map(line => <li key={line}>{line}</li>)}</ul></section>
    <section><h3>避免这样做</h3><ul>{director.avoid.map(line => <li key={line}>{line}</li>)}</ul></section>
    <section><h3>执行检查</h3><ul>{director.check.map(line => <li key={line}>{line}</li>)}</ul></section>
    <section><h3>原始来源</h3><p>{item.source}</p>{item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer">查看制作指南<ExternalLink size={12} /></a>}</section>
  </div>;
}

export function LensDetails({ item }: { item: LibraryItem }) {
  const lens = item.lens;
  if (!lens) return null;
  const implementationLabel = lens.implementation === "anti-example" ? "反例 · 不要作为生产模板" : lens.implementation === "principle" ? "节奏原则 · 不是可执行组件" : lens.implementation === "custom" ? "需要自定义实现" : "公开 Lens 有生产映射";
  return <div className="library-official-details">
    <div className="library-official-names"><strong lang="en">{lens.englishName}</strong><span>#{item.remoteId}</span></div>
    <dl className="library-official-meta"><div><dt>官方章节</dt><dd>{lens.chapter}</dd></div><div><dt>实现状态</dt><dd>{implementationLabel}</dd></div></dl>
    <section><h3>镜头使用说明</h3><p>{lens.sourceNote}</p><p>先确定信息目的和连接对象，只借鉴运动机制，不复制示例界面、文字或品牌。</p></section>
    <section><h3>许可与来源</h3><p>{lens.license} · 非商业用途；商用另需授权。</p><div className="library-official-links"><a href={lens.licenseUrl} target="_blank" rel="noreferrer">查看许可<ExternalLink size={12} /></a>{item.specUrl && <a href={item.specUrl} target="_blank" rel="noreferrer">Lens 源码<ExternalLink size={12} /></a>}</div></section>
  </div>;
}

export function ShotcraftDetails({ item }: { item: LibraryItem }) {
  const shot = item.shotcraft;
  if (!shot) return null;
  const multiStyle = shot.styleCount > 1;
  return <div className="library-official-details">
    <div className="library-official-names"><strong lang="en">{shot.cardName}</strong><span>{shot.cardNameZh}</span></div>
    <dl className="library-official-meta">
      <div><dt>官方分类</dt><dd>{shot.categoryZh}</dd></div>
      <div><dt>样式</dt><dd>{shot.styleName}{multiStyle ? `（${shot.styleKey}，同一镜头卡共 ${shot.styleCount} 式）` : shot.styleKey === shot.cardName ? "（单式卡）" : `（${shot.styleKey}）`}</dd></div>
      <div><dt>时长</dt><dd>{shot.duration}</dd></div>
      <div><dt>能量</dt><dd>{shot.energy}</dd></div>
    </dl>
    <section><h3>用途</h3><p>{shot.use}</p></section>
    <section><h3>创作意图</h3><p>{shot.intention}</p></section>
    <section><h3>许可与来源</h3><p>Apache-2.0 · 可商用；模板内的第三方字体、图片、音乐等素材按各自许可另行核对。</p><div className="library-official-links">{item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer">查看镜头卡原文<ExternalLink size={12} /></a>}<a href={shot.licenseUrl} target="_blank" rel="noreferrer">查看许可<ExternalLink size={12} /></a><a href="https://github.com/Vincentwei1021/video-shotcraft" target="_blank" rel="noreferrer">video-shotcraft 项目<ExternalLink size={12} /></a></div></section>
  </div>;
}

export function AtlasOfficialDetails({ item }: { item: LibraryItem }) {
  const official = item.official?.atlas;
  if (!official) return null;
  return <div className="library-official-details">
    {(official.dating || official.font) && <dl className="library-official-meta">{official.dating && <div><dt>年代</dt><dd>{official.dating}</dd></div>}{official.font && <div><dt>官方字体</dt><dd>{[official.font, official.fontCategory, official.fontWeight].filter(Boolean).join(" · ")}</dd></div>}</dl>}
    {official.body.map(section => <section key={`${section.label}-${section.text}`}><h3>{section.label || "官方说明"}</h3><p lang="en">{section.text || "官方未提供"}</p></section>)}
    {official.context.length > 0 && <section><h3>Background</h3>{official.context.map(paragraph => <p key={paragraph} lang="en">{paragraph}</p>)}</section>}
    {official.distinction && <section><h3>Distinction</h3><p lang="en">{official.distinction}</p></section>}
    {official.aftermath && <section><h3>Aftermath</h3><p lang="en">{official.aftermath}</p></section>}
    {official.highlights.length > 0 && <section><h3>Highlights</h3><div className="library-official-tags">{official.highlights.map(highlight => <span key={highlight}>{highlight}</span>)}</div></section>}
    {official.gallery.length > 0 && <section><h3>Gallery</h3><div className="library-atlas-gallery">{official.gallery.map((image, index) => <figure key={`${image.src}-${index}`}><img src={image.src} alt={image.title || image.note || `${item.name} 官方图例 ${index + 1}`} loading="lazy" /><figcaption><strong>{image.title || `官方图例 ${index + 1}`}</strong>{image.artist && <span>{image.artist}</span>}{image.license && <span>{image.license}</span>}{image.note && <p lang="en">{image.note}</p>}{image.page && <a href={image.page} target="_blank" rel="noreferrer">查看图片来源<ExternalLink size={12} /></a>}</figcaption></figure>)}</div></section>}
    {official.margin.length > 0 && <section><h3>专业术语</h3><dl className="library-atlas-terms">{official.margin.map(term => <div key={term.term}><dt>{term.term}</dt><dd lang="en">{term.note}</dd></div>)}</dl></section>}
    <section><h3>来源与版权</h3>{official.credit && <p>{official.credit}</p>}{official.sourceUrl && <a href={official.sourceUrl} target="_blank" rel="noreferrer">原始作品<ExternalLink size={12} /></a>}{official.sources.length > 0 && <div className="library-official-links">{official.sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.label}<ExternalLink size={12} /></a>)}</div>}</section>
  </div>;
}

export function EngineeringDetails({ item }: { item: LibraryItem }) {
  const eng = item.engineering;
  if (!eng) return null;
  const commercialLabel = eng.commercial === "commercial-ok" ? "可商用（按许可说明，第三方素材另算）" : eng.commercial === "personal-only" ? "仅限个人与非商业作品" : "待核查";
  return <div className="library-official-details">
    <dl className="library-official-meta">
      <div><dt>模板类型</dt><dd>{eng.templateType}</dd></div>
      {eng.zone && <div><dt>区域</dt><dd>{eng.zone}</dd></div>}
      <div><dt>许可</dt><dd>{eng.license}</dd></div>
      <div><dt>商业使用</dt><dd>{commercialLabel}</dd></div>
      <div><dt>官方版本</dt><dd>{eng.version}</dd></div>
      {eng.sourceHash && <div><dt>源码哈希</dt><dd>{eng.sourceHash}</dd></div>}
    </dl>
    {eng.licenseNote && <section><h3>许可说明（官方原文）</h3><p>{eng.licenseNote}</p></section>}
    <section><h3>适用场景</h3><p>{eng.purpose}</p>{eng.notFor && <p><strong>不适用：</strong>{eng.notFor}</p>}</section>
    {eng.inputs.length > 0 && <section><h3>输入素材</h3><div className="library-official-tags">{eng.inputs.map(input => <span key={input}>{input}</span>)}</div></section>}
    {eng.params.length > 0 && <section><h3>可替换参数</h3><div className="library-official-tags">{eng.params.map(param => <span key={param}>{param}</span>)}</div></section>}
    <section><h3>输出格式</h3><div className="library-official-tags">{eng.outputs.length ? eng.outputs.map(output => <span key={output}>{output}</span>) : "官方未提供"}</div></section>
    <section><h3>运行环境与依赖</h3><p>{eng.runtime}</p>{eng.packageNote && <p>{eng.packageNote}</p>}</section>
    <section><h3>边界说明</h3><p>{eng.boundary}</p></section>
  </div>;
}
