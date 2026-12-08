export type Category = "director" | "styles" | "motion" | "camera-light" | "identity" | "engineering";
export type PreviewPattern = "editorial" | "hud" | "paper" | "overshoot" | "mask" | "parallax" | "dolly" | "rim" | "rack" | "palette" | "typography" | "ip";

export type CardFields = {
  styleCategory: string;
  visualFeatures: string;
  palette: string;
  typography: string;
  texture: string;
  lighting: string;
  composition: string;
  usage: string;
};

export type WhiteModel = {
  skeleton: string;
  duration: number | null;
  delay: number | null;
  distance: number | null;
  easing: string;
  direction: string;
  skin: string;
};

export type LocalizedText = Record<string, string>;
export type LocalizedList = Record<string, string[]>;

export type MotionPromptOfficial = {
  id: string;
  slug: string;
  names: LocalizedText;
  meaning: LocalizedText;
  ask: LocalizedText;
  summary: LocalizedText;
  spec: LocalizedList;
  use: LocalizedText;
  tags: string[];
  width: number;
  height: number;
  cycle: number;
};

export type AtlasSection = { label?: string; text?: string };
export type AtlasSource = { label: string; url: string };
export type AtlasGalleryItem = { src: string; page?: string; title?: string; artist?: string; license?: string; note?: string };
export type AtlasOfficial = {
  body: AtlasSection[];
  context: string[];
  distinction?: string;
  aftermath?: string;
  dating?: string;
  caption?: string;
  sourceUrl?: string;
  question?: string;
  answer?: string;
  funFact?: string;
  credit?: string;
  font?: string;
  fontCategory?: string;
  fontWeight?: string;
  highlights: string[];
  margin: { term: string; note: string }[];
  sources: AtlasSource[];
  gallery: AtlasGalleryItem[];
  prompt: string;
};

export type MotionPreviewAsset = { posterUrl: string; previewUrl?: string; hash?: string };

export type ArtistEvidenceRecord = {
  id: string;
  imageUrl: string;
  title?: string;
  work_date?: string;
  source_page?: string;
  source_level?: string;
  note?: string;
  status?: string;
  series?: string;
  duplicate_of?: string;
};

export type ArtistObservation = {
  dimension: string;
  claim: string;
  boundary?: string;
  animation?: string;
  evidence: string[];
};

export type ArtistEvidence = {
  version: string;
  scope: string;
  archiveName: string;
  gaps: string;
  records: ArtistEvidenceRecord[];
  observations: ArtistObservation[];
  crops: ArtistEvidenceRecord[];
  profile?: {
    scope?: string;
    prompt?: string;
    rules?: { area: string; title: string; instruction: string; evidence: string[] }[];
  };
};

export type EngineeringFields = {
  templateType: string;
  purpose: string;
  notFor?: string;
  inputs: string[];
  params: string[];
  outputs: string[];
  runtime: string;
  version: string;
  sourceHash?: string;
  license: string;
  licenseNote?: string;
  commercial: "commercial-ok" | "personal-only" | "check-required";
  packageNote?: string;
  boundary: string;
  zone?: string;
};

export type DirectorFields = {
  principleType: "principle" | "anti-example" | "checklist";
  objective: string;
  do: string[];
  avoid: string[];
  check: string[];
};

export type ShotcraftFields = {
  cardName: string;
  cardNameZh: string;
  styleKey: string;
  styleName: string;
  styleLabel: string;
  styleCount: number;
  category: string;
  categoryZh: string;
  duration: string;
  energy: string;
  intention: string;
  use: string;
  license: string;
  licenseUrl: string;
  sourcePath: string;
};

export type LensFields = {
  englishName: string;
  chapter: string;
  implementation: "production" | "custom" | "principle" | "anti-example";
  license: string;
  licenseUrl: string;
  sourceNote: string;
};

export type LibraryItem = {
  id: string;
  category: Category;
  name: string;
  summary: string;
  fields: CardFields;
  prompt: string;
  source: string;
  sourceUrl?: string;
  sourceCategory: string;
  sourcePack?: string;
  sourceSubcategory?: string;
  sourceType?: "atlas" | "motion-prompt" | "artist" | "lieflat-lens" | "engineering" | "video-shotcraft";
  remoteId?: string;
  officialUse?: string;
  usageGroup?: string;
  usageGroups?: string[];
  artistName?: string;
  artistStyle?: string;
  artistEvidence?: ArtistEvidence;
  official?: { motionPrompt?: MotionPromptOfficial; atlas?: AtlasOfficial };
  preview?: MotionPreviewAsset;
  specUrl?: string;
  atlasKind?: "historical" | "digital";
  decade?: string;
  chapter?: string;
  imageUrl?: string;
  mediaKind: "image" | "video";
  pattern: PreviewPattern;
  whiteModel?: WhiteModel;
  engineering?: EngineeringFields;
  director?: DirectorFields;
  lens?: LensFields;
  shotcraft?: ShotcraftFields;
  version?: number;
  status?: "candidate" | "confirmed";
};

export type LocalCandidate = {
  id: string;
  name: string;
  prompt: string;
  sourceIds: string[];
  variant: string;
  status: "candidate" | "confirmed";
};

export const categories: Record<Category, { title: string; description: string; source?: string; sourceUrl?: string }> = {
  director: {
    title: "导演",
    description: "先决定表达什么，再决定怎么拍：核心亮点、主体构图、界面特写、纵深光影、节奏转场与成片验收。",
    source: "查看制作指南",
    sourceUrl: "https://github.com/larashero3-dotcom/lieflat-code-video",
  },
  styles: {
    title: "视觉风格",
    description: "把配色、字体、排版、材质、光影和构图整理成可直接看图选择的视觉图鉴。",
    source: "Atlas 找风格",
    sourceUrl: "https://atlas.letz.ai/",
  },
  motion: {
    title: "动效白模",
    description: "把运动骨架、运动参数和可替换皮肤分开保存，让同一个动作复用不同风格。",
    source: "Motion Prompt 找动作",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/",
  },
  "camera-light": {
    title: "运镜光影",
    description: "把运镜、焦点、光位和氛围整理成可播放、可检索的专业参考。",
    source: "Motion Prompt 查术语",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/",
  },
  identity: {
    title: "个人指纹",
    description: "保存配色、IP、字体、版式和禁用项；已建立刘老师猫角色卡，也可从自己的素材和自制视频手动补充规则。",
  },
  engineering: {
    title: "工程模板",
    description: "可执行的视频工程与生成器：.motion 模板包和 Agent Skill，带真实预览、许可与运行依赖；许可分层决定是否可用。",
    source: "MotionGit 模板中心",
    sourceUrl: "https://motiongit.com/templates",
  },
};

const styleItems: LibraryItem[] = [
  {
    id: "style-editorial",
    category: "styles",
    name: "Steel Engraving",
    summary: "钢笔画以极细平行线、交叉排线和点刻构成明暗与轮廓。",
    fields: {
      styleCategory: "历史影像 · 凹版印刷",
      visualFeatures: "极细平行线、交叉排线、点刻与清晰轮廓",
      palette: "黑色油墨与象牙白纸面",
      typography: "GFS Didot · Serif",
      texture: "细纸纤维与轻微凹版压痕",
      lighting: "通过排线密度与交叉阴影表现明暗",
      composition: "保留原主体与构图，以线条建立空间层次",
      usage: "历史内容 / 建筑 / 风景 / 人物",
    },
    prompt: "Transform this image into a Steel Engraving printed in black ink on ivory paper. Build tones entirely from exceptionally fine parallel lines, precise crosshatching, stippled accents, and tiny tapered strokes. Add crisp contours, delicate highlights, subtle paper fibers, and a faint plate impression. Keep the original subject and composition.",
    source: "Atlas · Steel Engraving · 图片 Public domain / Wikimedia Commons",
    sourceUrl: "https://atlas.letz.ai/effect/steel-engraving",
    sourceCategory: "历史影像",
    atlasKind: "historical",
    decade: "1820s",
    imageUrl: "https://atlas.letz.ai/images/fx/steel-engraving.webp",
    mediaKind: "image",
    pattern: "editorial",
  },
  {
    id: "style-hud",
    category: "styles",
    name: "Heliography",
    summary: "日光摄影以金属微光、低对比形状和沥青残留呈现早期影像。",
    fields: {
      styleCategory: "历史影像 · 早期摄影",
      visualFeatures: "金属微光、极低对比、烟雾状灰色轮廓",
      palette: "烟灰与柔和金属色",
      typography: "Cinzel · Serif",
      texture: "金属板与不均匀沥青残留",
      lighting: "掠射光让微弱细节从反射表面显现",
      composition: "保留原主体与构图，边缘柔化",
      usage: "摄影史 / 材质研究 / 历史解说",
    },
    prompt: "Transform this image into a Heliography on a pewter plate, with extremely low contrast, smoky gray shapes, muted metallic shimmer, and uneven bitumen residue. Simulate grazing illumination that makes faint details emerge from the reflective surface, with softened edges and subdued highlights. Keep the original subject and composition.",
    source: "Atlas · Heliography · 历史作品 Public domain，数字记录归属保留",
    sourceUrl: "https://atlas.letz.ai/effect/heliography",
    sourceCategory: "历史影像",
    atlasKind: "historical",
    decade: "1820s",
    imageUrl: "https://atlas.letz.ai/images/fx/s005.webp",
    mediaKind: "image",
    pattern: "hud",
  },
  {
    id: "style-paper",
    category: "styles",
    name: "Datamoshing",
    summary: "数据压缩错误让像素块流动，纹理沿运动方向融化与错位。",
    fields: {
      styleCategory: "历史影像 · 视频与故障",
      visualFeatures: "流动像素块、涂抹色块、位移纹理与矩形拖尾",
      palette: "保留原画面的错位色彩",
      typography: "Rubik Glitch · Display",
      texture: "压缩碎片与不均匀数字破碎",
      lighting: "保留原画面，不添加均匀噪点",
      composition: "保留中央主体，边缘形成流体矩形残留",
      usage: "音乐视频 / 故障转场 / 数字艺术",
    },
    prompt: "Apply a datamoshing effect with blocky compression fragments, smeared color patches, and displaced textures that appear dragged along implied motion paths. Let selected edges dissolve into fluid rectangular trails and mismatched image residues while retaining recognizable central features. Use uneven digital breakup rather than uniform noise. Keep the original subject and composition.",
    source: "Atlas · Datamoshing · Lee Brenton · CC BY 3.0",
    sourceUrl: "https://atlas.letz.ai/effect/datamoshing",
    sourceCategory: "历史影像",
    atlasKind: "historical",
    decade: "2000s",
    imageUrl: "https://atlas.letz.ai/images/fx/s114.webp",
    mediaKind: "image",
    pattern: "paper",
  },
];

const motionItems: LibraryItem[] = [
  {
    id: "motion-overshoot",
    category: "motion",
    name: "过冲回弹",
    summary: "标题向上进入，轻微过冲后停稳；只记录运动骨架。",
    fields: {
      styleCategory: "Motion Graphics 动效",
      visualFeatures: "下方进入、过冲、回弹、停稳",
      palette: "不适用；由可替换皮肤决定",
      typography: "不适用；由可替换皮肤决定",
      texture: "不适用；保留纯运动骨架",
      lighting: "不适用",
      composition: "标题作为唯一运动对象，保留终点安全区",
      usage: "片头 / 关键结论",
    },
    prompt: "标题从下方进入，先轻微超过终点再回弹停稳；末段稳定，不附带颜色、字体或材质要求。",
    source: "Motion Prompt #010 · Overshoot",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/010.txt",
    sourcePack: "motion",
    sourceSubcategory: "运动细节",
    sourceCategory: "Motion Graphics 动效",
    mediaKind: "video",
    pattern: "overshoot",
    whiteModel: { skeleton: "下方进入 → 过冲 → 回弹 → 停稳", duration: 0.6, delay: 0.08, distance: 32, easing: "先快后慢，末端回弹", direction: "自下而上", skin: "配色、字体、材质、光影、纹理均可替换" },
  },
  {
    id: "motion-mask",
    category: "motion",
    name: "遮罩显现",
    summary: "内容沿固定方向被遮罩逐步露出，保持阅读顺序。",
    fields: {
      styleCategory: "Motion Graphics 动效",
      visualFeatures: "固定遮罩、逐行揭示、顺序错开",
      palette: "不适用；由皮肤决定",
      typography: "保持每行独立遮罩，不改变字体",
      texture: "不适用",
      lighting: "不适用",
      composition: "各行共享左侧起点，遮罩边界清晰",
      usage: "标题 / 对比信息",
    },
    prompt: "使用自下而上的遮罩揭示，每行依次错开；只定义遮罩方向、时长和顺序，不限定视觉皮肤。",
    source: "Motion Prompt #005 · Mask reveal",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/005.txt",
    sourcePack: "motion",
    sourceSubcategory: "入场与文字",
    sourceCategory: "Motion Graphics 动效",
    mediaKind: "video",
    pattern: "mask",
    whiteModel: { skeleton: "遮罩覆盖 → 逐行揭示 → 内容稳定", duration: 0.5, delay: 0.08, distance: 100, easing: "匀速起步，减速停稳", direction: "自下而上", skin: "文字、颜色、背景和材质可替换" },
  },
  {
    id: "motion-parallax",
    category: "motion",
    name: "视差",
    summary: "前中后三层以不同速度移动，形成空间深度。",
    fields: {
      styleCategory: "Motion Graphics 动效",
      visualFeatures: "三层结构、速度差、横向位移",
      palette: "不适用；由皮肤决定",
      typography: "不适用",
      texture: "不适用",
      lighting: "不适用",
      composition: "前景、中景、背景分层，主体保持可读",
      usage: "场景介绍 / 产品展示",
    },
    prompt: "将画面拆为前中后三层，以不同速度横向移动；保持主体清晰，不指定配色和材质。",
    source: "Motion Prompt #016 · Parallax",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/016.txt",
    sourcePack: "motion",
    sourceSubcategory: "运动细节",
    sourceCategory: "Motion Graphics 动效",
    mediaKind: "video",
    pattern: "parallax",
    whiteModel: { skeleton: "三层就位 → 不同速度横移 → 循环复位", duration: 2.4, delay: 0, distance: 48, easing: "线性循环", direction: "左向右", skin: "三层图片、配色、材质和光影可替换" },
  },
];

const cameraItems: LibraryItem[] = [
  {
    id: "camera-dolly",
    category: "camera-light",
    name: "推镜头",
    summary: "镜头向主体靠近，而不是简单放大图片。",
    fields: {
      styleCategory: "运镜与转场",
      visualFeatures: "镜头持续靠近主体，空间关系随之变化",
      palette: "由原画面决定",
      typography: "不适用",
      texture: "由原画面决定",
      lighting: "保持原光位，不因推镜改变曝光",
      composition: "主体保持中心，前后景距离逐渐变化",
      usage: "强调主体 / 情绪收紧",
    },
    prompt: "Slow dolly in toward the subject; move the camera, do not zoom. 运动缓慢连续，主体保持在画面中心。",
    source: "Motion Prompt #027 · Dolly in",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/027.txt",
    sourcePack: "camera",
    sourceSubcategory: "镜头运动",
    sourceCategory: "运镜与转场",
    mediaKind: "video",
    pattern: "dolly",
    whiteModel: { skeleton: "远景就位 → 镜头缓慢推进 → 近景停稳", duration: 2, delay: 0, distance: 20, easing: "匀速推进，末端减速", direction: "向主体推进", skin: "主体、场景、配色和光影可替换" },
  },
  {
    id: "camera-rim",
    category: "camera-light",
    name: "轮廓光",
    summary: "用边缘光分离主体和背景，保留暗部细节。",
    fields: {
      styleCategory: "摄影、光影与画面风格",
      visualFeatures: "主体侧后缘亮起，背景保持低亮度",
      palette: "暗色环境，暖色轮廓光",
      typography: "不适用",
      texture: "保留主体表面纹理",
      lighting: "侧后方柔和轮廓光，正面补光克制",
      composition: "主体居中偏左，轮廓光位于右缘",
      usage: "人物 / 产品特写",
    },
    prompt: "从主体侧后方加入柔和轮廓光，勾勒边缘并分离背景；正面补光克制，暗部保留细节，不出现强烈光晕。",
    source: "Motion Prompt #098 · Rim light",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/098.txt",
    sourcePack: "photo",
    sourceSubcategory: "布光与时段",
    sourceCategory: "摄影、光影与画面风格",
    mediaKind: "video",
    pattern: "rim",
    whiteModel: { skeleton: "暗场主体 → 侧后光渐亮 → 轮廓稳定", duration: 1.2, delay: 0, distance: 0, easing: "缓慢淡入", direction: "侧后方", skin: "主体、光色、背景和材质可替换" },
  },
  {
    id: "camera-rack",
    category: "camera-light",
    name: "焦点转移",
    summary: "前后主体清晰度互换，引导观众转移注意力。",
    fields: {
      styleCategory: "运镜与转场",
      visualFeatures: "前景与背景清晰度互换，镜头位置不变",
      palette: "由原画面决定",
      typography: "不适用",
      texture: "焦点外区域自然虚化",
      lighting: "前后主体曝光保持一致",
      composition: "前后主体错开，转移方向明确",
      usage: "因果对比 / 双主体",
    },
    prompt: "Rack focus from the foreground object to the background subject; 焦点转换一次完成，其他画面区域保持稳定。",
    source: "Motion Prompt #033 · Rack focus",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/033.txt",
    sourcePack: "camera",
    sourceSubcategory: "拍摄方式与时间效果",
    sourceCategory: "运镜与转场",
    mediaKind: "video",
    pattern: "rack",
    whiteModel: { skeleton: "前景清晰 → 焦点后移 → 背景清晰", duration: 1, delay: 0.1, distance: 100, easing: "平滑过渡", direction: "前景到背景", skin: "前后主体、场景、配色和光影可替换" },
  },
];

const additionalItems: LibraryItem[] = [
  {
    id: "motion-ui-popover",
    category: "motion",
    name: "底部面板",
    summary: "Motion Prompt #051：从屏幕底部升起的面板。",
    fields: { styleCategory: "UI 组件", visualFeatures: "触发元素与浮层保持空间关联", palette: "由皮肤决定", typography: "保持浮层文字可读", texture: "不适用", lighting: "不适用", composition: "浮层靠近触发元素，不遮挡关键内容", usage: "界面操作 / 信息补充" },
    prompt: "点击查看详情后弹出高度占屏幕 40% 的底部面板，0.4 s 升起，向下拖动关闭。",
    source: "Motion Prompt #051 · bottom-sheet",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/051.txt",
    sourceCategory: "UI 组件",
    sourcePack: "ui",
    sourceSubcategory: "浮层与展开",
    mediaKind: "video",
    pattern: "mask",
    whiteModel: { skeleton: "触发 → 浮层跟随出现 → 退出复位", duration: 0.4, delay: 0, distance: 12, easing: "平滑减速", direction: "从触发点向外", skin: "配色、字体、浮层材质和内容可替换" },
  },
  {
    id: "motion-lp-scroll",
    category: "motion",
    name: "滚动吸附",
    summary: "整屏内容按段落滚动切换，并在每屏位置吸附停稳。",
    fields: { styleCategory: "落地页与网页效果", visualFeatures: "整屏内容按段落切换并吸附停稳", palette: "由皮肤决定", typography: "每屏只保留一个主标题", texture: "不适用", lighting: "不适用", composition: "每屏一个视觉中心", usage: "产品介绍 / 落地页分镜" },
    prompt: "内容按整屏段落滚动并吸附停稳，保留每屏阅读时间；不指定配色和材质。",
    source: "Motion Prompt #078 · scroll-snap",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/078.txt",
    sourceCategory: "落地页与网页效果",
    sourcePack: "lp",
    sourceSubcategory: "滚动效果",
    mediaKind: "video",
    pattern: "parallax",
    whiteModel: { skeleton: "当前屏 → 滚动切换 → 下一屏吸附", duration: 0.8, delay: 0, distance: 100, easing: "减速吸附", direction: "自下而上", skin: "页面内容、图片、配色和字体可替换" },
  },
  {
    id: "style-art-engraving",
    category: "styles",
    name: "水彩画",
    summary: "Motion Prompt #193：颜色晕染并保留纸白，形成淡雅画面。",
    fields: { styleCategory: "图像生成艺术风格 · 绘画与版画", visualFeatures: "颜色晕染、纸白留白、淡雅色层", palette: "淡色与纸张原色", typography: "由画面内容决定", texture: "水彩纸与颜料晕染", lighting: "柔和自然光", composition: "保留主体周围的纸白与呼吸空间", usage: "情绪画面 / 插画 / 温和叙事" },
    prompt: "用水彩画画一只在窗边睡觉的猫，保留晕染和纸的留白，只用淡色。",
    source: "Motion Prompt #193 · watercolor",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/193.txt",
    sourceCategory: "图像生成艺术风格",
    sourcePack: "artstyle",
    sourceSubcategory: "绘画与版画",
    mediaKind: "image",
    pattern: "paper",
  },
  {
    id: "style-atlas-gaussian-blur",
    category: "styles",
    name: "Gaussian Blur",
    summary: "高斯模糊通过邻域平均柔和边缘，减少细节且保持主体。",
    fields: { styleCategory: "数字与机器 · Filters & Motion", visualFeatures: "边缘柔化、平滑过渡、细节减少", palette: "保留原画面色彩并形成连续过渡", typography: "Nunito", texture: "不添加人工表面纹理", lighting: "柔和扩散高光，不产生方向性拖影", composition: "保留原主体与构图", usage: "景深 / 柔化 / 背景处理" },
    prompt: "Apply Gaussian Blur evenly across the photograph, softening edges in every direction with smooth, rounded transitions. Blend fine textures and grain into continuous color gradients, gently diffuse highlights, and reduce small details without directional streaks, doubled contours, or artificial surface texture. Preserve the original subject and composition.",
    source: "Atlas · Gaussian Blur · 07 Filters & Motion",
    sourceUrl: "https://atlas.letz.ai/effect/gaussian-blur",
    sourceCategory: "数字与机器",
    atlasKind: "digital",
    chapter: "07 Filters & Motion",
    imageUrl: "https://atlas.letz.ai/images/fx/s283.webp",
    mediaKind: "image",
    pattern: "hud",
  },
  {
    id: "motion-diagram-count",
    category: "motion",
    name: "维恩图",
    summary: "Motion Prompt #217：用重叠的圆表示共同点。",
    fields: { styleCategory: "图表与信息图动画", visualFeatures: "数字从零增长到目标值并停稳", palette: "由皮肤决定", typography: "数字使用等宽数字特性", texture: "不适用", lighting: "不适用", composition: "关键数字居中，单位和来源保持稳定", usage: "数据证明 / 核心指标" },
    prompt: "用维恩图比较线上课程和线下课程：两个圆，在重叠处写三个共同点。",
    source: "Motion Prompt #217 · venn-diagram",
    sourceUrl: "https://showheyohtaki.github.io/motion-prompt/api/v1/en/e/217.txt",
    sourceCategory: "图表与信息图动画",
    sourcePack: "diagram",
    sourceSubcategory: "整理思路的图",
    mediaKind: "video",
    pattern: "overshoot",
    whiteModel: { skeleton: "零值 → 数字增长 → 目标值停稳", duration: 1.2, delay: 0, distance: 0, easing: "先快后慢", direction: "数值递增", skin: "配色、字体、单位和图表容器可替换" },
  },
];

export const initialItems: LibraryItem[] = [...styleItems, ...motionItems, ...cameraItems, ...additionalItems];

export function buildLocalCandidates(selected: LibraryItem[]): LocalCandidate[] {
  const candidates: LocalCandidate[] = [];
  for (let left = 0; left < selected.length; left += 1) {
    for (let right = left + 1; right < selected.length; right += 1) {
      for (const variant of ["克制", "强化"]) {
        const a = selected[left];
        const b = selected[right];
        candidates.push({
          id: `${a.id}-${b.id}-${variant}`,
          name: `${a.name} × ${b.name} · ${variant}`,
          prompt: `本地候选（未调用 AI）：将「${a.name}」与「${b.name}」组合为${variant}版本。\n视觉：${a.fields.visualFeatures}；${b.fields.visualFeatures}。\n配色与字体：${a.fields.palette}；${a.fields.typography}。\n动作：${a.whiteModel?.skeleton || "保持原画面"}；${b.whiteModel?.skeleton || "保持原画面"}。\n个人指纹：当前未提供，正式生成时再叠加。`,
          sourceIds: [a.id, b.id],
          variant,
          status: "candidate",
        });
      }
    }
  }
  return candidates;
}
