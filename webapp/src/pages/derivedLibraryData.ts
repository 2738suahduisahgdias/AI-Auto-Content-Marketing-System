import type { LibraryItem, WhiteModel } from "./materialLibraryData";

const stylePrompt = `原创猫咪角色插画，所有人物都以猫呈现。奶灰白毛色，黑色蓬松额发，细金色圆眼镜，米白针织毛衣，温和专注地看向观众。松弛铅笔轮廓，透明水彩叠色，奶白纸张与轻微纸纹，低饱和暖灰、燕麦色与少量灰蓝，柔和漫射光，大面积留白，毛发 lightly suggested rather than photorealistic，眼神有轻微思考感，安静、治愈、日常。背景仅保留必要的淡色场景线索，不复制任何现有艺术家作品或角色。

English: Original cat character illustration; every person is represented as a cat. Soft grey-white fur, a small tuft of dark tousled hair, thin round gold glasses, and a cream knitted sweater. A gentle, attentive expression looking toward the viewer. Loose pencil contours, translucent watercolor washes, warm off-white paper with subtle grain, a muted palette of warm grey, oatmeal and dusty blue, soft diffused light, generous negative space, and only minimal background cues. Suggest fur lightly instead of rendering it photorealistically. Quiet, sincere and comforting everyday mood. Do not copy any existing artwork, character, signature or city composition.

负面约束：不要写实人脸、人类皮肤、人类手掌、3D 渲染、照片级毛发、厚重油画、霓虹色、强轮廓光、复杂背景、过度卖萌、统一大眼模板、具体艺术家签名或现有城市构图。`;

const styleItem: LibraryItem = {
  id: "derived-style-soft-everyday-cats",
  category: "styles",
  name: "绒感日常猫",
  summary: "Soft Everyday Cats · 猫咪拟人 / 松弛手绘。映序原创角色系统，不是 Moozoriki 官方风格。",
  fields: {
    styleCategory: "自定义原创 → 猫咪拟人 / 松弛手绘",
    visualFeatures: "猫头与眼睛承担主要情绪；松弛手写轮廓；低饱和暖灰、奶白与少量灰蓝；淡色简笔场景",
    palette: "纸白 #F4F0E6 · 燕麦 #DCCBAF · 暖灰 #8D857A · 墨色 #4A453F · 鼠尾草 #9AA48F · 灰蓝 #A8BCC6 · 酒红 #A52849",
    typography: "圆润、松弛的手写感中文；英文使用细线大写无衬线，避免严肃 corporate 字体",
    texture: "透明水彩叠色、轻纸纹、少量铅笔飞白；轮廓线粗细不完全一致，不做照片级毛发",
    lighting: "柔和漫射光，浅灰暖色接触阴影，不使用强烈轮廓光或写实投影",
    composition: "主体占画面 60%–75%，视线与观众接触，背景低对比，保留大面积呼吸空间",
    usage: "产品讲解 / 知识视频 / 搜索、克隆、生成、发布流程 / 温和片尾",
  },
  prompt: stylePrompt,
  source: "映序原创 · 研究参考：Moozoriki 公开作品与见乔视频；不临摹具体作品、角色、签名或城市构图",
  sourceCategory: "自定义原创",
  sourceSubcategory: "猫咪拟人 / 松弛手绘",
  imageUrl: "/library/derived/styles/soft-everyday-cats/poster.webp",
  mediaKind: "image",
  pattern: "paper",
  version: 1,
  status: "confirmed",
};

const identityItem: LibraryItem = {
  id: "derived-identity-teacher-liu-cat",
  category: "identity",
  name: "刘老师猫",
  summary: "刘量的原创猫咪角色指纹：黑色蓬松额发、细金圆眼镜、米白毛衣与温和专注的神情。原图 928×1152。",
  fields: {
    styleCategory: "个人指纹 → IP 角色 / 刘老师猫",
    visualFeatures: "奶灰白猫；黑色蓬松额发；细金色圆眼镜；米白针织毛衣；温和专注，不复制真人五官",
    palette: "奶灰白与米白为角色底色；产品酒红 #A52849 只用于行动点缀",
    typography: "角色署名使用“刘量”；字体与标题层级不从未确认参考中推断",
    texture: "米白针织毛衣；角色线条轻松，不扩张其他艺术家的通用材质为个人指纹",
    lighting: "柔和、克制，以面部和眼镜可读为先",
    composition: "角色可直立、操作工具和穿衣服；人物均以猫表达",
    usage: "个人出镜替代 / 产品操作引导 / 关注与评论互动；禁止人脸、人类皮肤、人类手掌",
  },
  prompt: `为刘量绘制“刘老师猫”原创角色：奶灰白毛色、黑色蓬松额发、细金色圆眼镜、米白针织毛衣，神情温和专注。保留角色识别特征，不复制真人五官。产品酒红 #A52849 仅用于行动点缀。所有人物均以猫表达，不出现人脸、人类皮肤或手掌。`,
  source: "映序原创 · 个人指纹 / 刘量 · 角色规范 v3 · Gemini 原创角色与本地绘制",
  sourceCategory: "个人指纹",
  sourceSubcategory: "IP 角色",
  imageUrl: "/library/derived/characters/teacher-liu-cat/portrait.webp",
  mediaKind: "image",
  pattern: "ip",
  version: 3,
  status: "confirmed",
};

const variantDefinitions = [
  { slug: "focused", name: "刘老师猫 · 专注讲解版", feature: "低头阅读打开的书稿，酒红铅笔提示讲解动作", usage: "知识讲解 / 步骤说明 / 稿件解读" },
  { slug: "search", name: "刘老师猫 · 搜索探索版", feature: "视线向结果侧移动，手持酒红放大镜查看信息", usage: "搜索 / 筛选 / 资料查找" },
  { slug: "generate", name: "刘老师猫 · 内容生成版", feature: "视线落向文稿，以铅笔和渐显内容表达生成过程", usage: "文案生成 / 内容编辑 / AI 过程反馈" },
  { slug: "publish", name: "刘老师猫 · 发布分享版", feature: "视线随纸飞机向前，酒红纸飞机与确认勾表达完成", usage: "发布完成 / 关注 / 分享" },
];

const variantItems: LibraryItem[] = variantDefinitions.map(variant => ({
  ...identityItem,
  id: `derived-identity-teacher-liu-cat-${variant.slug}`,
  name: variant.name,
  summary: `${variant.feature}。同一原创角色，928×1152 WebP · 本地绘制道具。`,
  fields: {
    ...identityItem.fields,
    visualFeatures: `奶灰白猫；黑色蓬松额发；细金色圆眼镜；米白针织毛衣；${variant.feature}`,
    composition: variant.feature,
    usage: `${variant.usage}；禁止人脸、人类皮肤、人类手掌`,
  },
  prompt: `绘制“${variant.name}”：奶灰白毛色、黑色蓬松额发、细金色圆眼镜、米白针织毛衣，${variant.feature}。保留刘量角色识别特征，不复制真人五官。产品酒红 #A52849 仅用于行动点缀。所有人物均以猫表达，不出现人脸、人类皮肤或手掌。输出高清角色插画，不添加签名。`,
  source: `映序原创 · 个人指纹 / 刘量 · ${variant.name} v3 · Gemini 原创角色与本地绘制`,
  sourceSubcategory: "IP 角色版本",
  imageUrl: `/library/derived/characters/teacher-liu-cat/variants/${variant.slug}/portrait.webp`,
}));

type DerivedMotion = {
  slug: string;
  name: string;
  summary: string;
  skeleton: string;
  duration: number;
  delay: number;
  distance: number;
  easing: string;
  direction: string;
  usage: string;
  subcategory: string;
};

const motionDefinitions: DerivedMotion[] = [
  { slug: "breathing", name: "呼吸起伏", summary: "身体以约 2% 幅度缓慢起伏，保持角色安静在场。", skeleton: "基准姿态 → 轻微扩张 → 缓慢回落 → 基准姿态", duration: 4, delay: 0, distance: 5, easing: "正弦缓入缓出", direction: "身体纵向约 2%", usage: "角色停留 / 讲解等待", subcategory: "角色微动作" },
  { slug: "blink", name: "眨眼", summary: "在错开的时机自然眨眼，避免机械同步循环。", skeleton: "睁眼 → 快速闭合 → 短暂停留 → 重新睁眼", duration: 0.23, delay: 1.55, distance: 0, easing: "闭合快、睁开稍慢", direction: "眼睑纵向", usage: "角色停留 / 情绪衔接", subcategory: "角色微动作" },
  { slug: "ear-flick", name: "耳尖轻弹", summary: "耳尖短促弹动后回稳，不高频抖动。", skeleton: "耳尖基准 → 轻弹偏移 → 小幅回弹 → 停稳", duration: 0.4, delay: 1.1, distance: 7, easing: "快速弹出、衰减回稳", direction: "耳尖向外", usage: "注意提示 / 轻反馈", subcategory: "角色微动作" },
  { slug: "tail-sway", name: "尾巴慢摆", summary: "尾巴低幅度缓慢左右摆动，形成松弛节奏。", skeleton: "中间位置 → 左侧缓慢摆动 → 回中 → 右侧缓慢摆动 → 回中", duration: 4, delay: 0, distance: 18, easing: "正弦缓入缓出", direction: "左右弧线", usage: "角色停留 / 温和片尾", subcategory: "角色微动作" },
  { slug: "search", name: "搜索路径", summary: "放大镜依次查看作品、评论和私信结果，眼睛跟随结果。", skeleton: "工具就位 → 移到结果 → 短暂停留 → 下一结果", duration: 4, delay: 0.2, distance: 300, easing: "移动平稳、到位略停", direction: "自左向右", usage: "搜索功能 / 结果讲解", subcategory: "操作流程" },
  { slug: "clone", name: "克隆路径", summary: "原稿与新稿从交叠到分离，保留一一对应关系。", skeleton: "页面交叠 → 新稿分离 → 对应关系显现 → 停稳", duration: 1.3, delay: 0.2, distance: 155, easing: "减速分离、末端停稳", direction: "右下展开", usage: "克隆功能 / 原稿对照", subcategory: "操作流程" },
  { slug: "generate", name: "生成路径", summary: "铅笔逐行写出内容，用过程反馈代替魔法光效。", skeleton: "空纸就位 → 首行写出 → 后续行错开 → 内容停稳", duration: 2.5, delay: 0.2, distance: 235, easing: "逐行推进、末端减速", direction: "自上而下", usage: "AI 生成过程 / 文案反馈", subcategory: "操作流程" },
  { slug: "publish", name: "发布路径", summary: "纸飞机沿弧线离场，明确这是发布动作的 visual 表达。", skeleton: "纸飞机就位 → 弧线加速离场 → 画面回落稳定", duration: 3.2, delay: 0.2, distance: 330, easing: "平滑加速", direction: "向右上离场", usage: "发布确认 / 完成反馈", subcategory: "操作流程" },
  { slug: "follow", name: "关注状态切换", summary: "刘量与刘老师猫出现时，酒红“＋关注”切换为“✓已关注”。", skeleton: "未关注 → 点击反馈 → 酒红按钮状态切换 → 已关注停稳", duration: 0.5, delay: 1.55, distance: 0, easing: "短促确认、轻微扩散", direction: "按钮原地切换", usage: "片尾关注 / 个人 IP", subcategory: "互动反馈" },
  { slug: "comment-666", name: "666 评论氛围", summary: "多只猫举 666 小牌形成三层评论弹幕，不遮挡主体。", skeleton: "小牌分层进入 → 不同速度横移 → 离屏后循环", duration: 4, delay: 0, distance: 205, easing: "三层不同匀速", direction: "自右向左", usage: "评论引导 / 片尾氛围", subcategory: "互动反馈" },
];

function whiteModel(definition: DerivedMotion): WhiteModel {
  return {
    skeleton: definition.skeleton,
    duration: definition.duration,
    delay: definition.delay,
    distance: definition.distance,
    easing: definition.easing,
    direction: definition.direction,
    skin: "角色、配色、字体、道具、材质与光影可替换；本预览仅使用刘老师猫原创皮肤",
  };
}

const motionItems: LibraryItem[] = motionDefinitions.map(definition => ({
  id: `derived-motion-${definition.slug}`,
  category: "motion",
  name: definition.name,
  summary: definition.summary,
  fields: {
    styleCategory: `映序派生候选 → ${definition.subcategory}`,
    visualFeatures: definition.skeleton,
    palette: "不属于白模；预览使用纸白、暖灰和产品酒红，可替换",
    typography: "不属于白模；由最终皮肤决定",
    texture: "不属于白模；不得把参考视频角色或材质一并复制",
    lighting: "不属于白模；由最终皮肤决定",
    composition: definition.slug === "comment-666" ? "三层弹幕保留主体安全区" : "主体与终点保持在安全区内",
    usage: definition.usage,
  },
  prompt: `${definition.skeleton}。时长 ${definition.duration} 秒，延迟 ${definition.delay} 秒，${definition.easing}，${definition.direction}。只复用运动骨架，角色、配色、字体、道具和材质可替换。`,
  source: "映序派生候选 · 非 Motion Prompt 官方内容 · 未使用 Moozoriki 原片或既有角色",
  sourceCategory: "映序派生",
  sourceSubcategory: definition.subcategory,
  usageGroup: definition.usage,
  preview: {
    posterUrl: `/library/derived/characters/teacher-liu-cat/motions/${definition.slug}/poster.webp`,
    previewUrl: `/library/derived/characters/teacher-liu-cat/motions/${definition.slug}/preview.mp4`,
  },
  mediaKind: "video",
  pattern: "ip",
  whiteModel: whiteModel(definition),
  status: "candidate",
}));

export const derivedItems: LibraryItem[] = [styleItem, identityItem, ...variantItems, ...motionItems];
