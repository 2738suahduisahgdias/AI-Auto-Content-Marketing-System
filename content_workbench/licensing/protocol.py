#!/usr/bin/env python3
"""Ed25519 verification through OpenSSL 3+; no custom cryptography."""

from __future__ import annotations

import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

from content_workbench.domain.errors import DomainError

PRODUCT = "liuliang-yingxu"
HOMEBREW_OPENSSL_BINARIES = tuple(
    Path(prefix) / "bin/openssl"
    for prefix in (
        "/opt/homebrew/opt/openssl@3",
        "/usr/local/opt/openssl@3",
        "/opt/homebrew/opt/openssl@4",
        "/usr/local/opt/openssl@4",
        "/opt/homebrew",
        "/usr/local",
    )
)


def canonical(value):
    return json.dumps(
        value,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    ).encode("utf-8")


def encode(value):
    return base64.urlsafe_b64encode(value).decode().rstrip("=")


def decode(value):
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9_-]+", value):
        raise ValueError("invalid encoding")
    return base64.b64decode(
        value + "=" * (-len(value) % 4), altchars=b"-_", validate=True
    )


def _supports_ed25519(candidate: Path) -> bool:
    try:
        version = subprocess.run(
            [str(candidate), "version"],
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        match = re.match(r"OpenSSL (\d+)\.", version.stdout)
        if version.returncode or not match or int(match.group(1)) < 3:
            return False
        with tempfile.TemporaryDirectory(prefix="yx-openssl-check-") as tmp:
            folder = Path(tmp)
            key = folder / "key.pem"
            payload = folder / "payload"
            signature = folder / "signature"
            payload.write_bytes(b"Yingxu OpenSSL capability check")
            commands = [
                [str(candidate), "genpkey", "-algorithm", "ED25519", "-out", str(key)],
                [
                    str(candidate),
                    "pkeyutl",
                    "-sign",
                    "-rawin",
                    "-inkey",
                    str(key),
                    "-in",
                    str(payload),
                    "-out",
                    str(signature),
                ],
                [
                    str(candidate),
                    "pkeyutl",
                    "-verify",
                    "-pubin",
                    "-inkey",
                    str(key),
                    "-rawin",
                    "-in",
                    str(payload),
                    "-sigfile",
                    str(signature),
                ],
            ]
            return all(
                subprocess.run(
                    command, capture_output=True, timeout=15, check=False
                ).returncode
                == 0
                for command in commands
            )
    except (OSError, subprocess.TimeoutExpired):
        return False


@lru_cache(maxsize=16)
def _openssl_binary(
    explicit: str | None, path_value: str, bundle_root: str | None
) -> str:
    if explicit:
        candidates = [Path(explicit)]
    else:
        candidates = [Path(bundle_root) / "bin/openssl"] if bundle_root else []
        candidates.extend(HOMEBREW_OPENSSL_BINARIES)
        ambient = shutil.which("openssl", path=path_value)
        if ambient:
            candidates.append(Path(ambient))
    checked = set()
    for candidate in candidates:
        if str(candidate) in checked:
            continue
        checked.add(str(candidate))
        if (
            candidate.is_file()
            and os.access(candidate, os.X_OK)
            and _supports_ed25519(candidate)
        ):
            return str(candidate.resolve())
    raise DomainError(
        "CRYPTO_UNAVAILABLE",
        "需要支持 Ed25519 原始签名的 OpenSSL 3+；请安装 openssl@3 或正确设置 YINGXU_OPENSSL",
        503,
    )


def openssl(args: list[str], password: bytes | None = None) -> bytes:
    bundle = getattr(sys, "_MEIPASS", None)
    binary = _openssl_binary(
        os.environ.get("YINGXU_OPENSSL"),
        os.environ.get("PATH", os.defpath),
        str(bundle) if bundle else None,
    )
    try:
        result = subprocess.run(
            [binary, *args],
            input=password,
            capture_output=True,
            timeout=15,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        raise DomainError(
            "CRYPTO_UNAVAILABLE",
            "OpenSSL 无法运行，请检查客户端加密运行组件后重试",
            503,
        )
    if result.returncode:
        raise ValueError("密码、签名或 OpenSSL 能力校验失败")
    return result.stdout


def timestamp(value):
    if not isinstance(value, str):
        raise TypeError("日期格式无效")
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("日期缺少时区")
    return parsed


def request_code(installation):
    return "YXREQ1." + encode(
        canonical({"productId": PRODUCT, "installationId": installation})
    )


def read_request(code):
    try:
        if len(code) > 1024 or not code.startswith("YXREQ1."):
            raise ValueError()
        value = json.loads(decode(code[7:]))
        if value["productId"] != PRODUCT or not re.fullmatch(
            r"[a-f0-9]{32}", value["installationId"]
        ):
            raise ValueError()
        return value["installationId"]
    except (ValueError, TypeError, KeyError):
        raise DomainError(
            "INVALID_REQUEST", "申请码格式无效，请复制客户界面的完整申请码"
        )


def verify(token, keys, installation, now=None):
    try:
        if not isinstance(token, str) or len(token) > 16000:
            raise ValueError()
        version, payload, signature = token.strip().split(".")
        if version != "YXLIC1":
            raise DomainError("LICENSE_VERSION", "不支持此授权格式，请更新客户端")
        raw = decode(payload)
        data = json.loads(raw)
        if not isinstance(data, dict) or canonical(data) != raw:
            raise ValueError()
        if data.get("schemaVersion") != 1:
            raise DomainError("LICENSE_VERSION", "不支持此授权版本，请更新客户端")
        for field in ("licenseId", "productId", "installationId", "issuedAt", "keyId"):
            if not isinstance(data.get(field), str) or not 1 <= len(data[field]) <= 200:
                raise ValueError()
        if not isinstance(data.get("features"), list) or data["features"] != [
            "workbench"
        ]:
            raise ValueError()
        key = keys.get(data["keyId"])
        if not isinstance(key, str):
            raise DomainError(
                "LICENSE_KEY", "客户端没有此签发公钥，请联系刘洋更新公钥配置"
            )
        sig = decode(signature)
        if len(sig) != 64:
            raise ValueError()
        with tempfile.TemporaryDirectory(prefix="yx-verify-") as tmp:
            folder = Path(tmp)
            (folder / "public.pem").write_text(key)
            (folder / "payload").write_bytes(raw)
            (folder / "signature").write_bytes(sig)
            try:
                openssl(
                    [
                        "pkeyutl",
                        "-verify",
                        "-pubin",
                        "-inkey",
                        str(folder / "public.pem"),
                        "-rawin",
                        "-in",
                        str(folder / "payload"),
                        "-sigfile",
                        str(folder / "signature"),
                    ]
                )
            except ValueError:
                raise DomainError(
                    "LICENSE_SIGNATURE", "授权签名无效，内容可能被修改，请重新导入"
                )
        if data["productId"] != PRODUCT:
            raise DomainError("LICENSE_PRODUCT", "此授权不属于刘量映序工作台")
        if data["installationId"] != installation:
            raise DomainError(
                "LICENSE_DEVICE", "此授权属于另一台安装，请发送本机申请码重新发码"
            )
        now = now or datetime.now(timezone.utc)
        issued = timestamp(data["issuedAt"])
        expiry = (
            timestamp(data["expiresAt"]) if data.get("expiresAt") is not None else None
        )
        if expiry and expiry <= issued:
            raise ValueError()
        if issued > now:
            raise DomainError(
                "LICENSE_CLOCK", "本机时间早于授权签发时间，请检查系统时间"
            )
        if expiry and expiry <= now:
            raise DomainError(
                "LICENSE_EXPIRED",
                "授权已到期，可以查看已有成果；继续制作请联系续期",
                403,
            )
        return data
    except DomainError:
        raise
    except (ValueError, KeyError, TypeError, UnicodeError):
        raise DomainError(
            "LICENSE_INVALID", "授权码内容无效，请复制完整授权码或重新导入文件"
        )
