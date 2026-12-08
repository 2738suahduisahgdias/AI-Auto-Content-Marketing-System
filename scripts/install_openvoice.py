#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
OPENVOICE_REPOSITORY = "https://github.com/myshell-ai/OpenVoice.git"
OPENVOICE_REVISION = "74a1d147b17a8c3092dd5430504bd83ef6c7eb23"
MODEL_ACTIONS = ("openvoice", "text_models", "audio_tools")


def python_path(environment: Path) -> Path:
    candidates = (environment / "bin/python", environment / "Scripts/python.exe")
    return next((path for path in candidates if path.is_file()), candidates[0])


def paths(root: Path) -> tuple[Path, Path]:
    return root / "tools/OpenVoice", python_path(root / "tools/openvoice-venv")


def run(arguments: list[str], environment: dict[str, str] | None = None) -> None:
    subprocess.run(arguments, check=True, env=environment)


def model_environment(root: Path) -> dict[str, str]:
    environment = os.environ.copy()
    environment.setdefault("HF_HOME", str(root / "cache/huggingface"))
    environment.setdefault("TRANSFORMERS_CACHE", str(root / "cache/huggingface"))
    environment.setdefault("TORCH_HOME", str(root / "cache/torch"))
    environment.setdefault("NLTK_DATA", str(root / "cache/nltk"))
    environment.setdefault("HF_HUB_OFFLINE", "0")
    return environment


def required_files(root: Path) -> list[Path]:
    openvoice, python = paths(root)
    return [
        openvoice / "openvoice/api.py",
        openvoice / "resources/example_reference.mp3",
        openvoice / "checkpoints_v2/converter/config.json",
        openvoice / "checkpoints_v2/converter/checkpoint.pth",
        openvoice / "checkpoints_v2/base_speakers/ses/zh.pth",
        python,
        PROJECT_ROOT / "workers/openvoice_worker.py",
    ]


def validate_imports(root: Path) -> None:
    missing = [path for path in required_files(root) if not path.is_file()]
    if missing:
        raise RuntimeError("OpenVoice 未安装：" + "、".join(str(path) for path in missing))
    _, python = paths(root)
    result = subprocess.run(
        [
            str(python),
            "-c",
            (
                "import torch; from melo.api import TTS; "
                "from openvoice import se_extractor; from openvoice.api import ToneColorConverter"
            ),
        ],
        capture_output=True,
        text=True,
        check=False,
        env=model_environment(root),
        timeout=120,
    )
    if result.returncode:
        detail = (result.stderr or result.stdout).strip()[-3000:]
        raise RuntimeError("OpenVoice 依赖导入失败：" + detail)


def prepare_source(root: Path, source: Path | None) -> Path:
    openvoice, _ = paths(root)
    origin = source.resolve() if source else None
    if openvoice.is_dir():
        dirty = subprocess.check_output(["git", "-C", str(openvoice), "status", "--porcelain"], text=True)
        if dirty.strip():
            raise RuntimeError("OpenVoice 目录有本地修改，未覆盖：" + str(openvoice))
    else:
        openvoice.parent.mkdir(parents=True, exist_ok=True)
        run(["git", "clone", str(origin or OPENVOICE_REPOSITORY), str(openvoice)])
    revision = subprocess.check_output(["git", "-C", str(openvoice), "rev-parse", "HEAD"], text=True).strip()
    if revision != OPENVOICE_REVISION:
        if origin:
            raise RuntimeError("本地 OpenVoice 源码版本不是已验收的官方提交：" + revision)
        run(["git", "-C", str(openvoice), "fetch", "origin", OPENVOICE_REVISION])
        run(["git", "-C", str(openvoice), "checkout", "--detach", OPENVOICE_REVISION])
    remote = subprocess.check_output(["git", "-C", str(openvoice), "remote", "get-url", "origin"], text=True).strip()
    if origin is None and remote != OPENVOICE_REPOSITORY:
        raise RuntimeError("OpenVoice 目录不是官方仓库：" + remote)
    return openvoice


def install(root: Path, python: str, source: Path | None) -> None:
    if not shutil.which("git"):
        raise RuntimeError("安装 OpenVoice 需要 git")
    if not shutil.which("ffprobe"):
        raise RuntimeError("安装 OpenVoice 需要 ffprobe")
    openvoice = prepare_source(root, source)
    _, environment_python = paths(root)
    if not environment_python.is_file():
        run([python, "-m", "venv", str(root / "tools/openvoice-venv")])
    if not environment_python.is_file():
        raise RuntimeError("OpenVoice 隔离 Python 创建失败：" + str(environment_python))
    pip_check = subprocess.run([str(environment_python), "-m", "pip", "--version"], capture_output=True, check=False)
    if pip_check.returncode:
        run([str(environment_python), "-m", "ensurepip"])
    run(
        [
            str(environment_python),
            "-m",
            "pip",
            "install",
            "--disable-pip-version-check",
            "-r",
            str(PROJECT_ROOT / "requirements-openvoice.txt"),
        ]
    )
    run([str(environment_python), "-m", "pip", "install", "--no-deps", "-e", str(openvoice)])
    environment = model_environment(root)
    for action in MODEL_ACTIONS:
        run(
            [
                str(environment_python),
                str(PROJECT_ROOT / "desktop/slim_download.py"),
                "--root",
                str(root),
                "--resources",
                str(PROJECT_ROOT / "desktop"),
                "--action",
                action,
            ],
            environment,
        )


def generate_minimal_audio(root: Path) -> dict[str, object]:
    openvoice, python = paths(root)
    validation = root / "tools/openvoice-validation"
    output = validation / "minimal.wav"
    validation.mkdir(parents=True, exist_ok=True)
    run(
        [
            str(python),
            str(PROJECT_ROOT / "workers/openvoice_worker.py"),
            "--openvoice-root",
            str(openvoice),
            "--ref",
            str(openvoice / "resources/example_reference.mp3"),
            "--text",
            "映序语音连接测试。",
            "--output",
            str(output),
            "--work-dir",
            str(validation / "work"),
            "--speaker",
            "zh",
        ],
        model_environment(root),
    )
    result = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_name,sample_rate,channels:format=duration,size",
            "-of",
            "json",
            str(output),
        ],
        text=True,
    )
    media = json.loads(result)
    stream = media["streams"][0]
    if not stream["codec_name"].startswith("pcm_") or float(media["format"]["duration"]) <= 0:
        raise RuntimeError("OpenVoice 输出不是有效 PCM WAV：" + result)
    return {"output": str(output), "media": media}


def save_configuration(root: Path) -> None:
    openvoice, python = paths(root)
    path = root / "config/media-tools.json"
    values = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    if not isinstance(values, dict):
        raise TypeError("媒体环境配置不是 JSON 对象，未覆盖：" + str(path))
    values.update(openvoice_python=str(python.absolute()), openvoice_root=str(openvoice.resolve()))
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(values, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temporary, path)


def main() -> int:
    parser = argparse.ArgumentParser(description="安装并用官方示例真实验证 OpenVoice V2")
    parser.add_argument("--root", type=Path, default=PROJECT_ROOT)
    parser.add_argument("--python", default=sys.executable)
    parser.add_argument("--source", type=Path, help="可复用的本地官方 OpenVoice Git 仓库")
    parser.add_argument("--check", action="store_true", help="只检查文件和真实导入，不安装也不伪报生成成功")
    args = parser.parse_args()
    root = args.root.expanduser().resolve()
    try:
        if not args.check:
            install(root, args.python, args.source)
        validate_imports(root)
        if args.check:
            print("OpenVoice 文件与导入检查通过；本次未执行声音生成")
            return 0
        result = generate_minimal_audio(root)
        save_configuration(root)
    except (OSError, RuntimeError, TypeError, subprocess.SubprocessError) as error:
        print(str(error), file=sys.stderr)
        return 1
    print(json.dumps({"openvoice": "validated", **result}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
