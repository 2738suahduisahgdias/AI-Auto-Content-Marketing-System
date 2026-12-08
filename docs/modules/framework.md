# 全局框架、导航与 Mac 客户端

更新：2026-11-10。状态：已验证，除特别注明外。逐页卡片、按钮与弹窗见 `docs/FUNCTION_MAP.md`；页面—卡片—功能—技术调用关系见 `docs/FUNCTION_MATRIX.md`。

## 作用与入口

- 新版单页工作台使用 React 19、React Router、Vite；`webapp/src/main.tsx` 以 `/demo` 为 basename，初始化本地草稿和 `AppProvider`。
- `App.tsx` 负责懒加载页面和路由；`AppShell.tsx` 负责侧栏、顶部栏、移动导航、旧版入口和全局提示；`AppContext.tsx` 聚合核心、选题、Agent、账号、文章和知识数据。
- `desktop/entry.py` 启动本地服务、工作区、Worker、调度器和随包媒体缓存。`desktop/launcher.m` 使用 APP 自己的 WebKit 窗口打开工作台；当前源码的账号采集、平台登录与发布预填使用映序专用 Chrome，固定资料保存在工作区。

## 共享代码与真实依赖

| 位置 | 责任 | 修改风险 |
|---|---|---|
| `webapp/src/App.tsx` | 页面路由、视频工作区选择、未知路由回退 | 路由变化可能影响所有深链 |
| `webapp/src/components/AppShell.tsx` | 全局导航、标题、滚动、旧版入口 | 任何修改都要跨页面回归 |
| `webapp/src/AppContext.tsx` | 数据加载、刷新、通知 | 可能改变各页数据口径和加载错误 |
| `webapp/src/components/LicenseGate.tsx` | 授权门禁 | 可能导致页面不可访问 |
| `desktop/entry.py` | 工作区、运行时、端口、锁、启动与恢复 | 影响整个客户端和数据位置 |
| `desktop/launcher.m` | WebKit 主窗口与原生文件选择 | 影响客户端可达性和文件上传 |
| `accounts/dedicated_browser.py` | 专用 Chrome 的固定资料、启动、复用、状态与正常关闭 | 影响选题、四平台登录和发布预填；不得操作日常 Chrome |
| `accounts/local_browser.py`、`topics/browser_worker.py` | CDP 页面上下文与任务结束后的连接处理 | 不得关闭共享窗口或连接非本机地址 |

## 数据与文件

- 工作区指针：`~/Library/Application Support/Yingxu/workspace.json`。
- 当前数据库：`/Volumes/CodexData/YingxuWorkspace/data/content-agent.db`。
- 会话：`data/desktop-session.json`，当前端口 8848。
- 客户端日志：`logs/desktop.log`；启动器日志：`~/Library/Application Support/Yingxu/launcher.log`。
- 页面本身可能自动保存本地草稿，不能只把“浏览页面”理解为绝对无写入；本次未主动编辑业务内容。

## 检查方法

- 自动：`webapp/src/components/AppShell.test.tsx`、其他全局测试、`npm test`、`npm run build`。
- 客户端：launcher `--root <新工作区> --port 0 --no-browser --smoke-test`，再检查页面和日志。
- 人工只读：逐个打开主要路由、刷新、前后退，检查侧栏、顶部标题、旧版入口、滚动位置和页面错误。
- 数据保护：只读连接查询数据库；不在真实工作区测试切换、恢复、清理缓存或新建项目。

## 状态与待确认

- 已验证：所有主要路由可打开；全局测试通过；新 UI 已检查首页、选题、文章、视频和设置。
- 已验证：统一 Python、真实媒体输出和内置 Chromium 可运行；最终自包含 APP 的 smoke 与原生窗口另列验收状态。
- 待确认：最终 APP 重复启动、外置盘断开重连、安装版覆盖升级及干净客户 Mac。


## 2026-11-17 会话恢复与桌面共享执行器

- `AppContext.tsx` 与 `api.ts` 沿用 CSRF 会话恢复：本地会话失效后重建会话并刷新数据，当前页面与本机草稿保留；恢复失败显示真实错误并自动重试，不用空数据冒充成功。
- 命令行与桌面端共用 `background_job_executors()`，当前注册 27 个视频相关执行器：13 个 `project.*`、6 个 `legacy.*`，以及自动生产、视觉预览、工作区导出/恢复和 4 项媒体测试。桌面端仍排除 `publish.execute`。
- worker 启动只记录 `running` 阶段，不再统一写入虚假 5%；只有实际转写、渲染和迁移事件推进百分比。
- 前端 48 个文件、161 项测试及 `npm run build` 通过；桌面注册和开发服务启动已验证，安装版与另一台电脑未验证。


## 2026-11-23 素材库一级栏目 Demo

- `AppShell.tsx` 在选题之后、生产之前增加素材库导航组；视觉风格、动效白模、运镜光影、个人指纹分别进入 `/library/styles`、`/library/motion`、`/library/camera-light`、`/library/identity`。
- `App.tsx` 懒加载 `MaterialLibrary.tsx`，`/library` 默认重定向视觉风格；旧路由和项目深链不变。
- 页面使用本地演示卡、共享 Modal/Button/Input、Clipboard API 和 React 本地状态；混搭为固定文本组合，不调用 AI、不写项目、不持久化。
- 前端 49 个测试文件、166 项测试和生产构建通过；隔离 Demo 已检查桌面与手机页面。安装版未覆盖，DMG 未构建。


## 2026-11-23 素材库内容模型与任务闭环 Demo

- 保留 P27 四库导航和现有视觉系统；`materialLibraryData.ts` 增加完整 `CardFields`、`WhiteModel`、候选与版本类型。
- 视觉图鉴改为瀑布流，搜索覆盖完整卡片，并支持场景、原始分类和媒体形式筛选。
- `MaterialLibraryPreview.tsx` 提供可播放／暂停／重播的 SVG/CSS 演示；白模可编辑骨架、参数和皮肤并保存新版本。
- 3～5 张卡生成 6／12／20 组演示候选，确认形成 v1；未调用 Kimi／Codex。个人指纹默认空，选择素材后编辑候选并确认 v1；文件不上传、不读取。
- 移动端混搭使用底部抽屉。前端 49 个文件、168 项测试、生产构建和真实桌面／移动流程通过；未接后端、持久化或真实渲染。


## 2026-11-23 七类真实分类与个人动效工坊

- `sourceCategory` 补齐 Motion Prompt 七类真实分类，并为 UI、落地页、图像艺术和图表动画补充演示卡。
- 个人指纹内分“指纹规则／动效工坊”；混搭台仅从工坊进入，其他库保持纯浏览与选择。
- 工坊确认候选生成 `category=motion` 的自定义动效卡，并提供打开动效白模入口；移动抽屉只在工坊显示。
- 49 个测试文件、169 项测试和生产构建通过；真实桌面与移动页面已复核。分类演示不等于完成官方全量导入。


## 2026-11-23 官方分类与标签筛选

- Atlas 改用官方 `kind／decade／chapter`，新增真实条目、官方参考图、提示词、具体来源和许可；Motion Prompt 保留七类、官方 pack 和子分类。
- 筛选下拉框全部替换为 `FilterChips`，支持单项选择、取消和清空。
- 非工坊瀑布流占满宽度，1～3 列自适应，不再保留混搭空白。
- 素材库 7 项测试、生产构建、真实 chips 操作和设计扫描通过。全量回归仅既有音乐测试出现一次等待超时，单独复跑通过，未修改无关代码。


## 2026-11-23 Atlas 与 Motion Prompt 完整目录接入

- `librarySources.ts` 通过官方只读 API 读取 Atlas 504 与 Motion Prompt 240；按四库、官方 kind／decade／chapter、七类、pack 和子分类归位。
- 目录缓存在浏览器 localStorage；Atlas 仅按需读取所选详情，保留真实图片、提示词、作者和许可。
- 每批显示 48 张，搜索筛选作用于全量；失败显示错误并支持重试。
- 真实页面与按需详情验证通过；49 个测试文件、171 项测试、构建和扫描通过。自定义版本仍未持久化，未执行外部代码。


## 2026-11-23 官方真实预览修复

- 可见 Atlas 卡片按需读取真实封面和详情，请求去重并缓存；艺术风格路径修正为 `/packs/artstyle/img/`。
- Motion Prompt 动效使用官方 `#编号` 沙盒动态预览；主应用不执行外部代码。
- 无官方预览时明确显示未加载，不再显示通用错误示意图。
- 真实 Atlas 封面和 Pop-in 官方动态预览已验证；171 项测试、构建和扫描通过。动态预览依赖官方站点，不等于本地 MP4/GIF。
