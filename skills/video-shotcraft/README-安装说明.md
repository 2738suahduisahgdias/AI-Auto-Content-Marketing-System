# video-shotcraft 镜头卡库 · 安装说明

这是一个给 AI agent（Claude Code / Codex / Kimi Code）安装的技能包：157 张镜头配方卡、214 个动效样式，含中文名、用途、时长、能量、创作意图与许可，可挑镜头、写分镜、导素材库。

## 一、包里有什么

```
AI-Auto-Content-Marketing-System/skills/video-shotcraft/
├── SKILL.md                            技能说明（agent 读取）
├── README.md                           安装与使用
├── README-安装说明.md                   本文件（安装注意事项）
├── DEPENDENCIES-依赖清单.md              依赖与版本
├── check-deps.sh                        依赖自检脚本
├── catalog/catalog.json                214 条镜头卡目录
├── source/                             官方 157 卡快照与中英文名
├── scripts/                            下载样片、生成封面、重建目录
└── LICENSE / assets/                    Apache-2.0 与品牌标识
```

## 二、快速安装

**方式 A：skills CLI（推荐）**

```bash
git clone https://github.com/2738suahduisahgdias/AI-Auto-Content-Marketing-System.git
ln -s "$(pwd)/AI-Auto-Content-Marketing-System/skills/video-shotcraft" ~/.kimi-code/skills/video-shotcraft   # Kimi Code
# Claude Code / Codex 同理，换成 ~/.claude/skills / ~/.codex/skills
```

**方式 B：下载本目录 ZIP，不联网**

```bash
# 下载 skills/video-shotcraft 目录的 ZIP 后解压，链接到任意 agent 的 skills 目录即可
ln -s "$(pwd)/video-shotcraft" ~/.kimi-code/skills/video-shotcraft
```

## 三、下载本地样片（可选，约 132MB）

样片不进包，需要时单独下载到本机：

```bash
cd skills/video-shotcraft
./scripts/fetch-media.sh        # 214 条 MP4 → media/<styleKey>/preview.mp4
python3 scripts/make-posters.py # 生成 214 张 WebP 封面
```

## 四、安装注意事项

1. **先跑依赖自检**：`bash check-deps.sh`，缺什么补什么，再开始安装。
2. **不要重复安装同名技能**：本包技能名是 `video-shotcraft`，与官方原版同名；同一台机器只保留一个目录，避免 agent 读到两份。
3. **样片是参考素材，不是成片**：只用于挑镜头、写分镜、复刻运镜，不复制示例文案、界面或品牌。
4. **许可**：Apache-2.0，可商用；模板里的第三方字体、图片、音乐按各自许可单独核对。
5. **网络**：`fetch-media.sh` 从 GitHub Release 下载，企业网/代理环境需要先配好 `HTTP_PROXY`/`HTTPS_PROXY`。
6. **Windows**：`fetch-media.sh` 和自检脚本是 bash，需在 Git Bash / WSL 下运行；技能目录本身跨平台。
7. **不需要装映序客户端**：本包独立可用；只有当你想把卡片导入「映序素材库」时才需要映序仓库，导入方法见技能内的 `SKILL.md`。
8. 本包不含任何账号、密钥、客户数据或授权文件，可放心拷贝分发。
