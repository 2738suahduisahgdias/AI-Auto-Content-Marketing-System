#!/usr/bin/env python3
from __future__ import annotations

import importlib
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path

from content_workbench.accounts.snapshot_rules import snapshot_has_data
from content_workbench.storage.db import PROJECT_ROOT, connect, loads


def playwright_python(root: Path) -> Path | None:
    root = Path(root)
    slim = os.environ.get("CONTENT_AGENT_SLIM") == "1"
    desktop = os.environ.get("CONTENT_AGENT_DESKTOP") == "1"
    if slim or desktop:
        try:
            importlib.import_module("playwright.sync_api")
        except (ImportError, OSError):
            if slim:
                return None
        else:
            return Path(sys.executable)
    if slim:
        return None
    candidates = []
    if desktop:
        candidates.append(PROJECT_ROOT / "python/bin/python3.9")
    else:
        for base in (root, PROJECT_ROOT):
            environment = base / ".venv-topics"
            candidates.extend((environment / "Scripts/python.exe", environment / "bin/python"))
        candidates.append(Path(sys.executable))
    checked = set()
    for candidate in candidates:
        if candidate in checked:
            continue
        checked.add(candidate)
        if not candidate.is_file() or not os.access(candidate, os.X_OK):
            continue
        try:
            result = subprocess.run(
                [str(candidate), "-c", "from playwright.sync_api import sync_playwright"],
                capture_output=True,
                check=False,
                timeout=15,
            )
        except (OSError, subprocess.SubprocessError):
            continue
        if result.returncode == 0:
            return candidate
    return None


def chrome_candidates():
    system = platform.system()
    if system == "Darwin":
        return [Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")]
    if system == "Windows":
        roots = [os.environ.get("PROGRAMFILES"), os.environ.get("PROGRAMFILES(X86)"), os.environ.get("LOCALAPPDATA")]
        return [Path(root) / "Google/Chrome/Application/chrome.exe" for root in roots if root]
    return []


def dependency(name, installed, required, action):
    return {"name": name, "installed": bool(installed), "required": required, "action": action}


def setup_status(db_path):
    root = Path(db_path).resolve().parent.parent
    resources = Path(getattr(sys, "_MEIPASS", PROJECT_ROOT))
    system = platform.system()
    chrome = next((path for path in chrome_candidates() if path.is_file()), None)
    chrome = chrome or shutil.which("google-chrome") or shutil.which("chrome") or shutil.which("chromium")
    dependencies = [
        dependency("Python 3.9+", sys.version_info >= (3, 9), True, "安装 Python 3.9 或更高版本，并加入 PATH"),
        dependency("Node.js 视频运行时", shutil.which("node"), True, "安装 Node.js 20 LTS 或兼容版本"),
        dependency(
            "FFmpeg / FFprobe",
            shutil.which("ffmpeg") and shutil.which("ffprobe"),
            True,
            "安装 FFmpeg 并将 ffmpeg、ffprobe 加入 PATH",
        ),
        dependency("Chrome", chrome, True, "安装 Google Chrome；采集和平台登录使用本机浏览器"),
        dependency("Playwright 隔离环境", playwright_python(root), True, "运行项目提供的安装脚本"),
        dependency(
            "Remotion 依赖",
            (resources / "remotion-app/node_modules").is_dir(),
            False,
            "在 remotion-app 执行 npm ci；仅视频渲染需要",
        ),
        dependency(
            "前端生产构建",
            (resources / "web/react-dist/index.html").is_file(),
            True,
            "在 webapp 执行 npm ci && npm run build",
        ),
        dependency("Codex CLI（可选）", shutil.which("codex"), False, "选择 Codex 的 Agent 需要安装并登录 Codex CLI"),
        dependency("Kimi CLI（可选）", shutil.which("kimi"), False, "选择 Kimi 的 Agent 需要安装并登录 Kimi CLI"),
    ]
    with connect(db_path, readonly=True) as conn:
        tables = {row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        snapshots = set()
        published = set()
        if "account_daily_snapshots" in tables:
            snapshots = {
                row["platform"]
                for row in conn.execute("SELECT platform,snapshot_json FROM account_daily_snapshots")
                if snapshot_has_data(loads(row["snapshot_json"], {}))
            }
        if "publish_targets" in tables:
            published = {
                row[0] for row in conn.execute("SELECT DISTINCT platform FROM publish_targets WHERE status='published'")
            }
    platforms = []
    for key, name in (
        ("douyin", "抖音"),
        ("xiaohongshu", "小红书"),
        ("wechat_channels", "视频号"),
        ("wechat_official_account", "公众号"),
    ):
        status = "published" if key in published else "snapshot" if key in snapshots else "not_verified"
        platforms.append(
            {
                "platform": key,
                "name": name,
                "status": status,
                "verified": False,
                "historical_evidence": status,
                "action": "历史记录不代表当前登录；打开平台窗口核对当前账号，发布准备时验证登录与上传",
            }
        )
    return {
        "os": system,
        "os_name": "macOS" if system == "Darwin" else "Windows" if system == "Windows" else system,
        "python_version": platform.python_version(),
        "local_url": os.environ.get("CONTENT_AGENT_MEDIA_BASE_URL", "http://127.0.0.1:8765") + "/demo/",
        "dependencies": dependencies,
        "platforms": platforms,
        "first_run": not snapshots and not published,
        "core_ready": all(item["installed"] for item in dependencies if item["required"]),
        "boundary": "只检查本机环境与真实证据；打开登录窗口不代表已连接，不读取或返回账号凭据。",
    }
