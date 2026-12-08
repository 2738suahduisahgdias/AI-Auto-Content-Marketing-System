---
name: video-shotcraft
description: 电影感产品视频镜头卡库。157 张镜头配方卡、214 个动效样式（Remotion），含中文名、用途、时长、能量、创作意图与本地样片；需要挑选镜头、运镜或动效参考，或把这些卡导入映序素材库时使用。
---

# video-shotcraft 镜头卡库

把 video-shotcraft 官方 157 张镜头配方卡、214 个动效样式整理成可直接检索的素材库，供 agent 挑镜头、写分镜、复刻运镜，并可导入映序素材库。

## 数据文件

- `catalog/catalog.json`：214 条已整理条目（`LibraryItem` 结构），每条含 `id`、`category`（`motion`/`camera-light`）、中文 `name`、`summary`、`prompt`、`source`、`sourceUrl`、`preview`（`poster.webp`/`preview.mp4`）、`shotcraft`（英文卡名、样式键、时长、能量、意图、用途、许可）。
- `source/library.json`：官方 157 卡快照（含全部 214 个 `styles` 与 `categories`）。
- `source/translations.js`：官方中文名（`cardsZh`/`stylesZh`）与英文名（`cardsEn`/`stylesEn`）。

## 使用方式

1. **挑镜头**：按分类或关键词检索 `catalog/catalog.json`。官方分类（`shotcraft.category`）为 `opening`、`typography`、`ui-entrance`、`camera`、`data`、`interaction`、`transition`、`rhythm`、`effects`、`outro`；映序分类 `category` 只有 `motion`（动效白模）与 `camera-light`（运镜光影）。
2. **写分镜**：把条目 `prompt` 交给生成端；提示词已写清时长、能量、用途和“只借鉴运动机制，不复制示例文案/界面/品牌”。
3. **本地样片**：运行 `scripts/fetch-media.sh` 下载 214 条官方 MP4 到 `media/<styleKey>/preview.mp4`，再运行 `scripts/make-posters.py` 生成 `poster.webp`。
4. **重新生成目录**：改 `source/` 后用 `node scripts/build-catalog.mjs` 重新生成 `catalog/catalog.json`。

## 导入映序素材库

- 把本目录软链到 `webapp/public/library/video-shotcraft`，并把 `catalog/catalog.json` 作为 `LibraryItem[]` 读入；`sourceType` 使用 `video-shotcraft`。
- 映序素材库前端需识别 `video-shotcraft` 来源并渲染本地 `preview.mp4`/`poster.webp`，详情显示 `shotcraft` 字段。
- 已有实现见映序仓库 `webapp/scripts/import-video-shotcraft.mjs` 与 `webapp/src/pages/shotcraftLibraryData.ts`。

## 边界

- 许可 Apache-2.0，可商用；模板内第三方字体、图片、音乐按各自许可核对。
- 样片仅用于镜头/动效参考，不作为可直接交付的成片；不复制示例文案、界面或品牌。
