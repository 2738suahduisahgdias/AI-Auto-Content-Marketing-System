#!/usr/bin/env python3
from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SAMPLE = PROJECT_ROOT / "build/acceptance/reference.mp4"
MODEL = "htdemucs"


def python_path(environment: Path) -> Path:
    candidates = (environment / "bin/python", environment / "Scripts/python.exe")
    return next((path for path in candidates if path.is_file()), candidates[0])


def run(arguments: list[str], environment: dict[str, str]) -> None:
    subprocess.run(arguments, check=True, env=environment)


def runtime_environment(root: Path) -> dict[str, str]:
    environment = os.environ.copy()
    environment["TORCH_HOME"] = str(root / "cache/torch")
    environment["PYTHONDONTWRITEBYTECODE"] = "1"
    return environment


def install_packages(python: Path, environment: dict[str, str]) -> None:
    requirements = str(PROJECT_ROOT / "requirements-demucs.txt")
    if shutil.which("uv"):
        run(["uv", "pip", "install", "--python", str(python), "-r", requirements], environment)
        return
    run([str(python), "-m", "ensurepip"], environment)
    run([str(python), "-m", "pip", "install", "--disable-pip-version-check", "-r", requirements], environment)


def probe_audio(path: Path, environment: dict[str, str]) -> dict[str, object]:
    result = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_name,sample_rate,channels:format=duration,size",
            "-of",
            "json",
            str(path),
        ],
        text=True,
        env=environment,
    )
    media = json.loads(result)
    stream = media["streams"][0]
    if not stream["codec_name"].startswith("pcm_") or float(media["format"]["duration"]) <= 0.5:
        raise RuntimeError("Demucs 输出不是有效 PCM WAV：" + str(path))
    decoded = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=False,
        env=environment,
        timeout=120,
    )
    if decoded.returncode:
        raise RuntimeError("Demucs 输出无法完整解码：" + decoded.stderr[-1000:])
    volume = subprocess.run(
        ["ffmpeg", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=False,
        env=environment,
        timeout=120,
    )
    if volume.returncode or "mean_volume:" not in volume.stderr or "mean_volume: -inf" in volume.stderr:
        raise RuntimeError("Demucs 输出为空或静音：" + str(path))
    return media


def save_results(root: Path, python: Path, sample: Path, outputs: dict[str, Path]) -> dict[str, object]:
    path = root / "config/media-tools.json"
    values = json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}
    if not isinstance(values, dict):
        raise TypeError("媒体环境配置不是 JSON 对象，未覆盖：" + str(path))
    values["demucs_python"] = str(python.absolute())
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(values, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temporary, path)
    return {
        "demucs": "validated",
        "model": MODEL,
        "python": str(python.absolute()),
        "sample": str(sample),
        "outputs": {
            role: {
                "path": str(output),
                "sha256": hashlib.sha256(output.read_bytes()).hexdigest(),
            }
            for role, output in outputs.items()
        },
    }


def validate(root: Path, python: Path, sample: Path) -> dict[str, object]:
    environment = runtime_environment(root)
    run(
        [
            str(python),
            "-c",
            "from demucs.pretrained import get_model; get_model('htdemucs')",
        ],
        environment,
    )
    with tempfile.TemporaryDirectory(prefix="demucs-validation-") as directory:
        work = Path(directory)
        run(
            [
                str(python),
                "-m",
                "demucs",
                "--two-stems",
                "vocals",
                "-n",
                MODEL,
                "-o",
                str(work),
                str(sample),
            ],
            environment,
        )
        generated = work / MODEL / sample.stem
        destination = root / "tools/demucs-validation"
        destination.mkdir(parents=True, exist_ok=True)
        outputs = {
            "vocals": destination / "vocals.wav",
            "accompaniment": destination / "accompaniment.wav",
        }
        for role, filename in (("vocals", "vocals.wav"), ("accompaniment", "no_vocals.wav")):
            source = generated / filename
            if not source.is_file():
                raise RuntimeError("Demucs 未生成：" + str(source))
            shutil.copy2(source, outputs[role])
    media = {role: probe_audio(output, environment) for role, output in outputs.items()}
    if (
        hashlib.sha256(outputs["vocals"].read_bytes()).digest()
        == hashlib.sha256(outputs["accompaniment"].read_bytes()).digest()
    ):
        raise RuntimeError("Demucs 人声和伴奏输出完全相同")
    result = save_results(root, python, sample, outputs)
    result["media"] = media
    (root / "tools/demucs-validation/status.json").write_text(
        json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return result


def main() -> int:
    parser = argparse.ArgumentParser(description="安装并真实验证 Demucs 人声/伴奏分离")
    parser.add_argument("--root", type=Path, default=PROJECT_ROOT)
    parser.add_argument("--environment", type=Path, help="已有隔离环境；默认使用 root/tools/demucs")
    parser.add_argument("--sample", type=Path, default=DEFAULT_SAMPLE)
    parser.add_argument("--check", action="store_true", help="不安装依赖，但仍实际执行声音分离")
    args = parser.parse_args()
    root = args.root.expanduser().resolve()
    environment_path = args.environment.expanduser().resolve() if args.environment else root / "tools/demucs"
    python = python_path(environment_path)
    sample = args.sample.expanduser().resolve()
    try:
        if not python.is_file():
            if args.check:
                raise RuntimeError("Demucs 未安装：" + str(python))
            environment_path.parent.mkdir(parents=True, exist_ok=True)
            run([sys.executable, "-m", "venv", str(environment_path)], runtime_environment(root))
        if not python.is_file():
            raise RuntimeError("Demucs 隔离 Python 创建失败：" + str(python))
        if not sample.is_file():
            raise FileNotFoundError("Demucs 测试音频不存在：" + str(sample))
        if not args.check:
            install_packages(python, runtime_environment(root))
        result = validate(root, python, sample)
    except (OSError, RuntimeError, TypeError, subprocess.SubprocessError) as error:
        print(str(error), file=sys.stderr)
        return 1
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
