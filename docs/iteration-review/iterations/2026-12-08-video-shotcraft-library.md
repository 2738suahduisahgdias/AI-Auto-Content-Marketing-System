# video-shotcraft 157 张镜头卡、214 条样片接入素材库

- 日期：2026-12-08
- 功能编号：P27-C11（承接 P27-C09 工程模板、P27-C10 导演原则，旧编号不变）
- 范围：映序素材库的动效白模、运镜光影与来源筛选；不改动项目、审核、发布和已有素材。

## 做了什么

- 接入 video-shotcraft 官方镜头卡库：157 张卡、214 个动效样式，全部来自仓库内 `gallery/api/library.json` 与 `gallery/translations.js`，不是重新编写或模拟数据。
- 按官方分类归入素材库：运镜与空间 16 式进入「运镜光影」，其余 198 式进入「动效白模」。
- 中文名使用官方 `stylesZh`（214 个名称互不重复），详情保留英文卡名、样式键、同一镜头卡的样式数量。
- 详情新增「官方分类、样式、时长、能量、用途、创作意图、许可与来源」；提示词按卡片用途、时长、能量生成，并明确只借鉴运动机制，不复制示例文案、界面或品牌。
- 来源标记为 `video-shotcraft`，来源筛选新增同名 Pack；来源分类筛选沿用官方中文分类（开场与品牌、文字与字卡、界面登场与陈列、运镜与空间、数据与指标、交互与功能演示、转场、节奏与蒙太奇、光效与强调、收尾）。
- 素材索引显示 `video-shotcraft 214 条`；卡片事实优先显示镜头时长。
- 搜索索引改为按对象缓存的 WeakMap，避免每次输入都重新序列化全部素材；素材库其余逻辑不变。

## 媒体与来源

- 214 条官方 MP4 从 GitHub Release `gallery-media` 下载，214 张 WebP 封面由样片逐条抽取生成（480 宽，约 0.6 秒处的画面）。
- 媒体保存在 `/Volumes/EXTERNAL_USB/kimi/storage/library/video-shotcraft/<styleKey>/`，`webapp/public/library/video-shotcraft` 使用同名符号链接；132MB 媒体不进入 Git 仓库。
- 来源快照 `library.json`、`translations.js` 保存在同目录 `source/`；生成目录 `catalog.json` 与 `src/pages/shotcraftLibraryData.ts` 由脚本产出。
- 许可为 Apache-2.0，可商用；模板内的第三方字体、图片、音乐等素材按各自许可另行核对。
- 新增脚本：
  - `webapp/scripts/import-video-shotcraft.mjs`：读取来源快照，生成 214 条素材库条目。
  - `webapp/scripts/prepare-video-shotcraft-media.py`：整理样片、用 ffmpeg 抽帧并经 Pillow 编码为 WebP，可断点续跑。

## 真实验证

- 214 条 MP4 全部通过 `ffprobe` 时长读取，0 条损坏；214/214 条生成封面。
- 214 条共 132MB；开发服务与生产预览服务对样片和封面均返回 200，内容类型分别为 `video/mp4`、`image/webp`。
- 数据专项测试 3 项通过：214 条、214 个唯一样式键、分类数量 16/198、多式卡 96 条。
- 素材库测试 25 项通过；全量 51 个测试文件、199 项测试通过。
- `tsc --noEmit` 与改动文件的 ESLint 通过；生产构建通过（Vite 提示 MaterialLibrary chunk 925KB，超过 500KB 的建议阈值）。
- 真实浏览器验证：
  - 素材索引显示 `video-shotcraft 214 条`，来源筛选出现官方中文分类与 `video-shotcraft` Pack。
  - 搜索「AI 响应汇入」打开详情，样片真实播放至 5 秒，用途、创作意图、Apache-2.0 与原文链接均显示。
  - 运镜光影中「冻结环绕」正确显示「同一镜头卡共 4 式」，同一卡片下四个样式各自独立成条。
  - 生产构建页面显示同样的 214 条，媒体路径可访问。

## 未验证与边界

- 仅抽查 2 条样片做播放验收，未逐条播放全部 214 条。
- 未接入参数化生产渲染、自动套用镜头卡或写入项目分镜；本次只完成素材库浏览、筛选、提示词复制与混搭参考。
- 官方线上目录当前为 124 卡/150 式，本地压缩包为 157 卡/214 式；本次以本地压缩包为来源快照，未合并线上差异。
- 媒体依赖外置盘绝对路径；换机器或换盘需要重新放置媒体并建立同名链接。
- 安装版、其他电脑、DMG 与公开发布未验证。

## 文件

- `webapp/src/pages/materialLibraryData.ts`
- `webapp/src/pages/MaterialLibrary.tsx`
- `webapp/src/pages/MaterialLibraryOfficial.tsx`
- `webapp/src/pages/MaterialLibrary.test.tsx`
- `webapp/src/pages/shotcraftLibraryData.ts`
- `webapp/src/pages/shotcraftLibraryData.test.ts`
- `webapp/scripts/import-video-shotcraft.mjs`
- `webapp/scripts/prepare-video-shotcraft-media.py`
- `webapp/public/library/video-shotcraft`（符号链接）
- `/Volumes/EXTERNAL_USB/kimi/storage/library/video-shotcraft/`（catalog.json、source、214 条样片与封面）
