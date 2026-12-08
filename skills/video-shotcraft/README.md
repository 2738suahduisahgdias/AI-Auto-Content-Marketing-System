# video-shotcraft 镜头卡库（Agent 安装包）

157 张镜头配方卡、214 个动效样式，供 Claude Code / Codex / Kimi Code 等 agent 安装使用。本目录位于映序仓库 `skills/video-shotcraft/`。

## 安装

```bash
# 从映序仓库克隆并链接（推荐）
git clone https://github.com/2738suahduisahgdias/AI-Auto-Content-Marketing-System.git
ln -s "$(pwd)/AI-Auto-Content-Marketing-System/skills/video-shotcraft" ~/.kimi-code/skills/video-shotcraft   # Kimi Code
ln -s "$(pwd)/AI-Auto-Content-Marketing-System/skills/video-shotcraft" ~/.claude/skills/video-shotcraft      # Claude Code
ln -s "$(pwd)/AI-Auto-Content-Marketing-System/skills/video-shotcraft" ~/.codex/skills/video-shotcraft       # Codex
```

也可以直接下载本目录（`skills/video-shotcraft`）的 ZIP，解压后链接到任意 agent 的 skills 目录。

## 下载本地样片（可选）

```bash
cd skills/video-shotcraft
./scripts/fetch-media.sh   # 从官方 release 下载 214 条 MP4 到 media/<styleKey>/
python3 scripts/make-posters.py   # 生成 WebP 封面，需要 ffmpeg 与 Pillow
```

## 使用

对 agent 直接说：

```text
用 video-shotcraft 给我的产品做一支宣传片。
用 deck-deal-flyin 和 row-embed 两张镜头卡展示功能。
```

或按分类/关键词检索 `catalog/catalog.json`，取条目的 `prompt` 写分镜。

## 重新生成目录

改完 `source/` 后运行 `node scripts/build-catalog.mjs`。

## 许可

Apache-2.0，见 `LICENSE`。样片仅作镜头/动效参考，不复制示例文案、界面或品牌。
