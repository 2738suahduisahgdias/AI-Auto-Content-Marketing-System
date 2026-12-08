#!/usr/bin/env python3
import http.cookiejar
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from content_workbench.domain.errors import DomainError
from content_workbench.licensing import protocol
from content_workbench.licensing.protocol import (
    canonical,
    decode,
    encode,
    request_code,
    verify,
)
from content_workbench.licensing.service import LicenseService
from operator_tools.license_issuer import Issuer, serve


class OfflineLicenseTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.issuer = Issuer(Path(cls.tmp.name) / "operator")
        cls.password = "test-only-secret-12345"
        cls.issuer.initialize(cls.password)
        cls.keys = cls.issuer.status()["publicKeys"]
        cls.public_keys_path = Path(cls.tmp.name) / "public-keys.json"
        cls.public_keys_path.write_text(json.dumps(cls.keys))

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def setUp(self):
        self.tmp_customer = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp_customer.cleanup)
        self.customer = LicenseService(self.tmp_customer.name, mode="required")
        self.configure_customer(self.customer.root)

    def configure_customer(self, root, public_keys_path=None):
        subprocess.run(
            [
                sys.executable,
                str(
                    Path(__file__).resolve().parents[1] / "scripts/configure-license.py"
                ),
                "--root",
                str(root),
                "--public-keys",
                str(public_keys_path or self.public_keys_path),
            ],
            check=True,
            capture_output=True,
            text=True,
        )

    def issue(self, **kwargs):
        return self.issuer.issue(
            {
                "name": "测试客户",
                "wechat": "测试备注",
                "requestCode": self.customer.status()["requestCode"],
                "days": 30,
                "password": self.password,
                **kwargs,
            }
        )

    def test_presented_guide_persists_without_marking_steps_complete(self):
        self.customer.activate(self.issue()["token"])
        self.customer.onboarding({"step": "seen"})
        reloaded = LicenseService(self.tmp_customer.name, mode="required")
        self.assertTrue(reloaded.status()["onboarding"]["presented"])
        self.assertFalse(reloaded.status()["onboarding"]["completed"])
        reloaded.onboarding({"step": "restart"})
        self.assertFalse(reloaded.status()["onboarding"]["presented"])

    def test_activate_restart_and_first_run_persist(self):
        with self.assertRaises(DomainError):
            self.customer.require_active()
        record = self.issue()
        self.assertEqual(self.customer.activate(record["token"])["status"], "valid")
        self.customer.require_active()
        self.customer.onboarding({"step": "environment"})
        self.customer.onboarding({"step": "complete"})
        reopened = LicenseService(self.tmp_customer.name, "required")
        self.assertTrue(reopened.status()["onboarding"]["completed"])
        self.assertIn("environment", reopened.status()["onboarding"]["steps"])
        self.assertEqual(reopened.status()["license"]["licenseId"], record["licenseId"])
        self.assertNotIn(
            "private", "".join(p.name for p in self.customer.folder.iterdir())
        )

    def test_libressl_first_on_path_does_not_hide_supported_openssl(self):
        record = self.issue()
        with patch.dict(os.environ, {"PATH": "/usr/bin:/bin"}, clear=False):
            os.environ.pop("YINGXU_OPENSSL", None)
            self.assertEqual(self.customer.activate(record["token"])["status"], "valid")

    def test_bundled_openssl_is_selected_before_libressl(self):
        supported = shutil.which("openssl")
        if not supported:
            self.skipTest("需要现有 OpenSSL 验收运行时")
        bundle = Path(self.tmp_customer.name) / "bundle"
        (bundle / "bin").mkdir(parents=True)
        os.symlink(supported, bundle / "bin/openssl")
        record = self.issue()
        with (
            patch.dict(os.environ, {"PATH": "/usr/bin:/bin"}, clear=False),
            patch.object(protocol.sys, "_MEIPASS", str(bundle), create=True),
        ):
            os.environ.pop("YINGXU_OPENSSL", None)
            self.assertEqual(self.customer.activate(record["token"])["status"], "valid")

    def test_explicit_openssl4_is_supported(self):
        openssl4 = Path("/usr/local/bin/openssl")
        if not openssl4.is_file() or not subprocess.check_output(
            [str(openssl4), "version"], text=True
        ).startswith("OpenSSL 4."):
            self.skipTest("当前开发机没有 Homebrew OpenSSL 4")
        record = self.issue()
        with patch.dict(os.environ, {"YINGXU_OPENSSL": str(openssl4)}):
            self.assertEqual(self.customer.activate(record["token"])["status"], "valid")

    def test_openssl_version_without_ed25519_capability_is_unavailable(self):
        fake = Path(self.tmp_customer.name) / "openssl-without-ed25519"
        fake.write_text(
            '#!/bin/sh\nif [ "$1" = "version" ]; then echo "OpenSSL 3.0.0"; exit 0; fi\nexit 1\n'
        )
        fake.chmod(0o700)
        with (
            patch.dict(os.environ, {"YINGXU_OPENSSL": str(fake)}),
            self.assertRaises(DomainError) as caught,
        ):
            protocol.openssl(["version"])
        self.assertEqual(caught.exception.code, "CRYPTO_UNAVAILABLE")
        self.assertEqual(caught.exception.status, 503)

    def test_wrong_installation(self):
        record = self.issue(requestCode=request_code("a" * 32))
        with self.assertRaisesRegex(DomainError, "另一台"):
            self.customer.activate(record["token"])

    def test_public_key_install_is_repeatable_and_machine_specific(self):
        key_file = self.customer.folder / "public-keys.json"
        installed = key_file.read_bytes()
        self.configure_customer(self.customer.root)
        self.assertEqual(key_file.read_bytes(), installed)
        with tempfile.TemporaryDirectory() as other_root:
            other = LicenseService(other_root, mode="required")
            self.configure_customer(other.root)
            self.assertNotEqual(
                self.customer.status()["installationId"],
                other.status()["installationId"],
            )
            record = self.issue()
            with self.assertRaisesRegex(DomainError, "另一台"):
                other.activate(record["token"])
            other_record = self.issuer.issue(
                {
                    "name": "另一台测试机",
                    "requestCode": other.status()["requestCode"],
                    "days": 30,
                    "password": self.password,
                }
            )
            self.assertEqual(other.activate(other_record["token"])["status"], "valid")

    def test_tamper_cannot_replace_valid_license(self):
        record = self.issue()
        self.customer.activate(record["token"])
        v, p, s = record["token"].split(".")
        data = json.loads(decode(p))
        data["expiresAt"] = None
        with self.assertRaisesRegex(DomainError, "签名无效"):
            self.customer.activate(v + "." + encode(canonical(data)) + "." + s)
        self.assertEqual(self.customer.status()["status"], "valid")

    def test_expiry_and_clock(self):
        record = self.issue(days=1)
        with self.assertRaisesRegex(DomainError, "到期"):
            verify(
                record["token"],
                self.keys,
                self.customer.status()["installationId"],
                datetime.now(timezone.utc) + timedelta(days=2),
            )
        with self.assertRaisesRegex(DomainError, "时间"):
            verify(
                record["token"],
                self.keys,
                self.customer.status()["installationId"],
                datetime.now(timezone.utc) - timedelta(days=2),
            )

    def test_renewal_and_no_downgrade(self):
        record = self.issue(days=7)
        self.customer.activate(record["token"])
        renewed = self.issue(days=365, parentId=record["licenseId"])
        self.customer.activate(renewed["token"])
        self.assertEqual(record["customerId"], renewed["customerId"])
        with self.assertRaisesRegex(DomainError, "缩短"):
            self.customer.activate(record["token"])

    def test_malformed_and_unknown_key(self):
        for token in ("invalid", None, "x" * 17000, "YXLIC2.abc.def"):
            with self.assertRaises(DomainError):
                self.customer.activate(token)
        record = self.issue()
        with self.assertRaisesRegex(DomainError, "公钥"):
            verify(record["token"], {}, self.customer.status()["installationId"])

    def test_encrypted_key_restore_and_customer_backup(self):
        with tempfile.TemporaryDirectory() as folder:
            restored = Issuer(folder)
            restored.initialize(self.password, self.issuer.key.read_text())
            self.assertEqual(restored.status()["publicKeys"], self.keys)
            original = self.issue()
            edited = self.issuer.update_customer(
                {
                    "licenseId": original["licenseId"],
                    "name": "更新称呼",
                    "wechat": "新备注",
                    "notes": "已跟进",
                }
            )
            self.assertEqual(original["token"], edited["token"])
            self.assertEqual(edited["notes"], "已跟进")
            records = self.issuer.records()
            restored.restore_records(records)
            restored.restore_records(records)
            self.assertEqual(len(restored.records()), len(records))
            record = restored.issue(
                {
                    "name": "恢复后发码",
                    "requestCode": self.customer.status()["requestCode"],
                    "days": 1,
                    "password": self.password,
                }
            )
            self.customer.activate(record["token"])

    def test_wrong_password_and_no_key_overwrite(self):
        with self.assertRaises(ValueError):
            self.issue(password="wrong")
        with self.assertRaises(ValueError):
            self.issuer.initialize(self.password)

    def test_invalid_request_and_parent(self):
        with self.assertRaises(DomainError):
            self.issue(requestCode="bad")
        with self.assertRaises(ValueError):
            self.issue(parentId="missing")

    def test_failed_import_keeps_projects(self):
        sample = Path(self.tmp_customer.name) / "existing.mp4"
        sample.write_bytes(b"original")
        with self.assertRaises(DomainError):
            self.customer.activate("invalid")
        self.assertEqual(sample.read_bytes(), b"original")

    def test_issuer_http_issue_configure_and_activate_flow(self):
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        operator_root = Path(self.tmp_customer.name) / "http-operator"
        servers = []

        def make_server(address, handler):
            server = ThreadingHTTPServer(address, handler)
            servers.append(server)
            return server

        opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )
        base = f"http://127.0.0.1:{port}"

        def call(path, body=None, csrf=""):
            headers = {"Content-Type": "application/json"}
            if csrf:
                headers["X-CSRF-Token"] = csrf
            request = urllib.request.Request(
                base + path,
                data=json.dumps(body).encode() if body is not None else None,
                headers=headers,
            )
            with opener.open(request, timeout=2) as response:
                return json.loads(response.read())

        with patch(
            "operator_tools.license_issuer.ThreadingHTTPServer", side_effect=make_server
        ):
            thread = threading.Thread(
                target=serve, args=(operator_root, port), daemon=True
            )
            thread.start()
            try:
                for _ in range(50):
                    try:
                        with opener.open(base + "/", timeout=1) as response:
                            self.assertEqual(response.status, 200)
                        break
                    except urllib.error.URLError:
                        if not thread.is_alive():
                            self.fail("测试签发服务意外退出")
                        time.sleep(0.1)
                else:
                    self.fail("测试签发服务未就绪")

                status = call("/api/status")
                self.assertFalse(status["initialized"])
                initialized = call(
                    "/api/initialize", {"password": self.password}, status["csrf"]
                )
                self.assertTrue(initialized["initialized"])
                customer = LicenseService(
                    Path(self.tmp_customer.name) / "http-customer", mode="required"
                )
                public_keys_path = (
                    Path(self.tmp_customer.name) / "http-public-keys.json"
                )
                public_keys_path.write_text(json.dumps(initialized["publicKeys"]))
                self.configure_customer(customer.root, public_keys_path)
                record = call(
                    "/api/issue",
                    {
                        "name": "HTTP 测试客户",
                        "requestCode": customer.status()["requestCode"],
                        "days": 30,
                        "password": self.password,
                    },
                    status["csrf"],
                )
                self.assertEqual(record["status"], "已发码")
                edited = call(
                    "/api/customer",
                    {
                        "licenseId": record["licenseId"],
                        "name": "HTTP 客户新称呼",
                        "wechat": "测试微信",
                        "notes": "真实本机 HTTP 验收",
                    },
                    status["csrf"],
                )
                self.assertEqual(edited["token"], record["token"])
                restored = call("/api/restore", {"records": [record]}, status["csrf"])
                self.assertEqual(len(restored["records"]), 1)
                activated = customer.activate(record["token"])
                self.assertEqual(activated["status"], "valid")
                self.assertEqual(activated["license"]["licenseId"], record["licenseId"])
            finally:
                if servers:
                    servers[0].shutdown()
                    servers[0].server_close()
                thread.join(timeout=5)
                self.assertFalse(thread.is_alive())

    def test_corrupted_state_fails_closed(self):
        self.customer.state_path.write_text("broken")
        with self.assertRaises(DomainError):
            self.customer.require_active()


if __name__ == "__main__":
    unittest.main()
