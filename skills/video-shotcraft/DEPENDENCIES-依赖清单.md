# video-shotcraft 镜头卡库 · 依赖清单

## 一、使用技能（只挑卡、写分镜）

| 依赖 | 最低版本 | 用途 | 说明 |
|---|---|---|---|
| Node.js | 18+ | 读取目录、运行生成脚本 | `node scripts/build-catalog.mjs` |
| git | 2.20+ | 克隆仓库（方式 B） | 用 ZIP 方式 C 可不需要 |
| 一个 agent 运行环境 | — | 实际调用技能 | Claude Code / Codex / Kimi Code 任意其一 |
| npx | npm 5.2+ | `npx skills add`（方式 A） | 随 Node 自带 |

## 二、下载样片（可选）

| 依赖 | 最低版本 | 用途 |
|---|---|---|
| curl | 7.50+ | 下载 214 条 MP4 |
| 网络 | — | 访问 `github.com` 与 `objects.githubusercontent.com` |
| ffmpeg | 5+ | 从 MP4 抽帧做封面 |
| Python | 3.9+ | 运行 `make-posters.py` |
| Pillow | 9+ | 生成 WebP 封面，`pip install Pillow` |

## 三、导入「映序素材库」（可选）

| 依赖 | 说明 |
|---|---|
| 映序仓库 | `AI-Auto-Content-Marketing-System`，含 `webapp/` |
| 前端 | 需识别 `sourceType: "video-shotcraft"` 并渲染本地预览 |

## 四、安装依赖示例

macOS（Homebrew）：

```bash
brew install node git ffmpeg curl
pip3 install Pillow
```

Debian / Ubuntu：

```bash
sudo apt update
sudo apt install -y nodejs git ffmpeg curl python3 python3-pip
pip3 install Pillow
```

## 五、快速自检

```bash
bash check-deps.sh
```
