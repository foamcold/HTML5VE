#!/usr/bin/env python3
"""Run dependency-free checks for the userscript build and Bilibili wheel handling."""
from __future__ import annotations

import re
import subprocess
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "src" / "adapters" / "bilibili.js"
READABLE_BUNDLE = ROOT / "dist" / "HTML5VE.user.js"
FORBIDDEN_PATTERNS = (
    "prototype.addEventListener =",
    ".attachShadow =",
    "history.pushState =",
    "history.replaceState =",
    "prototype.play =",
    ".innerHTML =",
)


class BuildChecks(unittest.TestCase):
    def test_generated_readable_bundle_is_current(self) -> None:
        result = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / "build.py"), "--check"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_metadata_and_bundle_integrity(self) -> None:
        metadata = (ROOT / "src" / "meta.user.js").read_text(encoding="utf-8")
        self.assertTrue(metadata.startswith("// ==UserScript=="))
        self.assertIn("// ==/UserScript==", metadata)
        self.assertIn("*://challenges.cloudflare.com/*", metadata)
        self.assertIn("*://*/cdn-cgi/challenge-platform/*", metadata)

        readable = READABLE_BUNDLE.read_text(encoding="utf-8")
        self.assertTrue(readable.startswith("// ==UserScript=="))
        for pattern in FORBIDDEN_PATTERNS:
            self.assertNotIn(pattern, readable)
        self.assertIn("// Module index:", readable)

    def test_minified_artifact_and_builder_code_are_removed(self) -> None:
        self.assertFalse((ROOT / "dist" / "HTML5VE.min.user.js").exists())
        builder = (ROOT / "scripts" / "build.py").read_text(encoding="utf-8")
        for minifier_name in ("minify_js", "build_minified", "MIN_OUT_FILE", "--minify"):
            self.assertNotIn(minifier_name, builder)


class BilibiliWheelChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.source = SOURCE.read_text(encoding="utf-8")

    def test_standard_wheel_is_on_window_and_legacy_events_are_on_document(self) -> None:
        bindings = re.search(r"const wheelBindings = \[(.*?)\];", self.source, re.DOTALL)
        self.assertIsNotNone(bindings)
        self.assertEqual(
            re.findall(r"\[ctx\.(win|doc), '(wheel|mousewheel|DOMMouseScroll)'\]", bindings.group(1)),
            [("win", "wheel"), ("doc", "mousewheel"), ("doc", "DOMMouseScroll")],
        )
        self.assertNotRegex(bindings.group(1), r"\[ctx\.doc, 'wheel'\]")

    def test_wheel_blocker_is_limited_to_scrollable_web_fullscreen(self) -> None:
        self.assertIn("const active = webOn && scrollOn;", self.source)
        self.assertIn("syncWheelBlockers(active);", self.source)
        self.assertIn("if (destroyed || !isScrollEnabled() || !isBiliWebFs()) return;", self.source)

        wheel_handler = re.search(
            r"const onWheelBlock = ev => \{(.*?)\n      \};",
            self.source,
            re.DOTALL,
        )
        self.assertIsNotNone(wheel_handler)
        self.assertIn("ev.stopImmediatePropagation?.();", wheel_handler.group(1))
        self.assertIn("ev.stopPropagation?.();", wheel_handler.group(1))
        self.assertNotIn("preventDefault", wheel_handler.group(1))
        self.assertNotIn("isWheelInPlayer", self.source)

    def test_wheel_listeners_are_passive_and_detached_on_state_exit(self) -> None:
        self.assertIn("const wheelOpts = { capture: true, passive: true };", self.source)
        self.assertIn("syncWheelBlockers = active => {", self.source)
        self.assertIn("target.removeEventListener(type, onWheelBlock, wheelOpts)", self.source)
        self.assertIn("syncWheelBlockers(false);", self.source)


if __name__ == "__main__":
    unittest.main(verbosity=2)
