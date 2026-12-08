#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CHECK_ONLY=0
WITH_OPENVOICE=0
WITH_DEMUCS=0
for argument in "$@"; do
  case "$argument" in
    --check) CHECK_ONLY=1 ;;
    --with-openvoice) WITH_OPENVOICE=1 ;;
    --with-demucs) WITH_DEMUCS=1 ;;
    *) echo "未知参数：$argument" >&2; exit 2 ;;
  esac
done
cd "$ROOT"
DEMUCS_ENVIRONMENT="$ROOT/tools/demucs"
if [[ -x "$ROOT/tools/openvoice-venv/bin/python" ]]; then
  DEMUCS_ENVIRONMENT="$ROOT/tools/openvoice-venv"
fi

missing=0
for command_name in python3 node npm ffmpeg ffprobe; do
  if ! command -v "$command_name" >/dev/null 2>&1; then
    echo "缺少核心依赖：$command_name（请先安装并加入 PATH）"
    missing=1
  fi
done
if [[ ! -x "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" ]] && ! command -v google-chrome >/dev/null 2>&1 && ! command -v chromium >/dev/null 2>&1; then
  echo "未检测到 Chrome：平台采集和扫码登录需要本机 Chrome"
  missing=1
fi
if [[ "$missing" -ne 0 ]]; then
  echo "依赖说明：https://github.com/2738suahduisahgdias/AI-Auto-Content-Marketing-System#本地启动"
  exit 1
fi

check_webbridge() {
  python3 - <<'PY'
import json
import urllib.request

try:
    with urllib.request.urlopen("http://127.0.0.1:10086/status", timeout=3) as response:
        status = json.load(response)
except Exception:
    print("WebBridge 未连接：平台采集和微信发布前，请先安装并启动它。")
    print("安装：https://www.kimi.com/zh-cn/features/webbridge")
    print("启动：~/.kimi-webbridge/bin/kimi-webbridge start")
else:
    print("WebBridge 服务：{}；Chrome 扩展：{}".format(
        "已运行" if status.get("running") else "未运行",
        "已连接" if status.get("extension_connected") else "未连接",
    ))
    if not status.get("extension_connected"):
        print("请在 Chrome 安装并启用 Kimi WebBridge 扩展，再重新检查。")
PY
}

check_browser_python() {
  local runtime="$ROOT/.venv-topics/bin/python"
  if [[ ! -x "$runtime" ]] || ! "$runtime" -c 'from playwright.sync_api import sync_playwright' >/dev/null 2>&1; then
    echo "Playwright 隔离环境不可用：请运行 bash scripts/setup.sh 重新安装" >&2
    return 1
  fi
  "$runtime" -c 'from importlib.metadata import version; print("Playwright 隔离环境：" + version("playwright"))'
}

if [[ "$CHECK_ONLY" -eq 1 ]]; then
  echo "核心命令检查通过；Python $(python3 --version)，Node $(node --version)，FFmpeg $(ffmpeg -version | head -n 1)"
  check_browser_python
  if [[ "$WITH_OPENVOICE" -eq 1 ]]; then
    python3 "$ROOT/scripts/install_openvoice.py" --root "$ROOT" --check
  fi
  if [[ "$WITH_DEMUCS" -eq 1 ]]; then
    python3 "$ROOT/scripts/install_demucs.py" --root "$ROOT" --environment "$DEMUCS_ENVIRONMENT" --check
  fi
  check_webbridge
  exit 0
fi

if [[ ! -x "$ROOT/.venv-topics/bin/python" ]]; then
  python3 -m venv "$ROOT/.venv-topics"
fi
"$ROOT/.venv-topics/bin/python" -m pip install --disable-pip-version-check -r "$ROOT/requirements-topics.txt"
check_browser_python
(
  cd "$ROOT/webapp"
  npm ci
  npm run build
)
(
  cd "$ROOT/remotion-app"
  npm ci
)
if [[ ! -f "$ROOT/data/seed.json" ]]; then
  cp "$ROOT/data/seed.example.json" "$ROOT/data/seed.json"
fi
if [[ "$WITH_OPENVOICE" -eq 1 ]]; then
  python3 "$ROOT/scripts/install_openvoice.py" --root "$ROOT"
fi
if [[ "$WITH_DEMUCS" -eq 1 ]]; then
  python3 "$ROOT/scripts/install_demucs.py" --root "$ROOT" --environment "$DEMUCS_ENVIRONMENT"
fi

check_webbridge
echo "安装完成。启动：bash scripts/start.sh"
echo "访问：http://127.0.0.1:8765/"
