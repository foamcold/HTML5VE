#!/usr/bin/env python3
"""Dependency-free Python builder for the readable HTML5VE userscript."""
from __future__ import annotations
import argparse
import re
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC_DIR = ROOT / "src"
DIST_DIR = ROOT / "dist"
OUT_FILE = DIST_DIR / "HTML5VE.user.js"
FORBIDDEN = ("prototype.addEventListener =", ".attachShadow =", "history.pushState =", "history.replaceState =", "prototype.play =", ".innerHTML =")
IMPORT_RE = re.compile(r'^[ \t]*import\s+([\s\S]*?)\s+from\s+([\'\"])([^\'\"]+)\2\s*;?', re.MULTILINE)
EXPORT_DECL_RE = re.compile(r'^[ \t]*export\s+(?:const|let|var)\s+(?P<name>[A-Za-z_$][\w$]*)', re.MULTILINE)
EXPORT_FUNCTION_RE = re.compile(r'^[ \t]*export\s+(?P<async>async\s+)?function\s+(?P<name>[A-Za-z_$][\w$]*)', re.MULTILINE)
EXPORT_CLASS_RE = re.compile(r'^[ \t]*export\s+class\s+(?P<name>[A-Za-z_$][\w$]*)', re.MULTILINE)
EXPORT_LIST_RE = re.compile(r'^[ \t]*export\s*\{([^}]+)\}\s*;?', re.MULTILINE)


@dataclass(frozen=True)
class ImportSpec:
    kind: str
    source: Path
    items: tuple[tuple[str, str], ...] = ()
    local: str = ""

@dataclass
class Module:
    path: Path
    imports: list[ImportSpec]
    body: str
    exports: list[tuple[str, str]]

def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")

def check_forbidden(text: str, path: Path) -> None:
    for pattern in FORBIDDEN:
        if pattern in text:
            raise ValueError(f'Forbidden pattern "{pattern}" in {path.relative_to(ROOT)}')

def resolve_import(base: Path, raw: str) -> Path:
    target = (base.parent / raw).resolve()
    if target.suffix != ".js":
        target = target.with_suffix(".js")
    if not target.is_relative_to(SRC_DIR):
        raise ValueError(f"Import escapes src/: {raw} in {base}")
    return target

def parse_imports(path: Path, source: str) -> tuple[list[ImportSpec], str]:
    imports: list[ImportSpec] = []
    def replace(match: re.Match[str]) -> str:
        spec = match.group(1).strip()
        target = resolve_import(path, match.group(3))
        if spec.startswith("* as "):
            imports.append(ImportSpec("namespace", target, local=spec[5:].strip()))
        elif spec.startswith("{") and spec.endswith("}"):
            items = []
            for raw_item in spec[1:-1].split(","):
                raw_item = raw_item.strip()
                if not raw_item:
                    continue
                parts = re.split(r"\s+as\s+", raw_item, maxsplit=1)
                imported = parts[0].strip()
                local = parts[1].strip() if len(parts) == 2 else imported
                items.append((imported, local))
            imports.append(ImportSpec("named", target, tuple(items)))
        else:
            raise ValueError(f"Unsupported import syntax in {path}: {spec}")
        return ""
    return imports, IMPORT_RE.sub(replace, source)

def extract_exports(source: str) -> tuple[str, list[tuple[str, str]]]:
    exports: list[tuple[str, str]] = []
    def declaration(match: re.Match[str]) -> str:
        name = match.group("name")
        exports.append((name, name))
        return match.group(0).replace("export", "", 1)
    body = EXPORT_DECL_RE.sub(declaration, source)
    body = EXPORT_FUNCTION_RE.sub(declaration, body)
    body = EXPORT_CLASS_RE.sub(declaration, body)
    def export_list(match: re.Match[str]) -> str:
        for raw_item in match.group(1).split(","):
            raw_item = raw_item.strip()
            if not raw_item:
                continue
            parts = re.split(r"\s+as\s+", raw_item, maxsplit=1)
            local = parts[0].strip()
            exported = parts[1].strip() if len(parts) == 2 else local
            exports.append((exported, local))
        return ""
    return EXPORT_LIST_RE.sub(export_list, body).strip(), exports

def load_graph(entry: Path) -> tuple[list[Path], dict[Path, Module], dict[Path, set[str] | None]]:
    state: dict[Path, int] = {}
    modules: dict[Path, Module] = {}
    order: list[Path] = []
    def visit(path: Path) -> None:
        if state.get(path) == 2:
            return
        if state.get(path) == 1:
            raise ValueError(f"Circular dependency at {path}")
        state[path] = 1
        source = read_text(path)
        check_forbidden(source, path)
        imports, cleaned = parse_imports(path, source)
        body, exports = extract_exports(cleaned)
        modules[path] = Module(path, imports, body, exports)
        for spec in imports:
            visit(spec.source)
        state[path] = 2
        order.append(path)
    visit(entry)
    used: dict[Path, set[str] | None] = {path: set() for path in modules}
    for module in modules.values():
        for spec in module.imports:
            if spec.kind == "namespace":
                used[spec.source] = None
                continue
            current = used.get(spec.source)
            if current is None:
                continue
            current.update(imported for imported, _ in spec.items)
    return order, modules, used

def module_id(path: Path) -> str:
    rel = path.relative_to(SRC_DIR).as_posix().removesuffix(".js")
    return "mod_" + re.sub(r"[^A-Za-z0-9]+", "_", rel)

def indent(text: str, spaces: int = 2) -> str:
    prefix = " " * spaces
    return "\n".join(prefix + line if line else "" for line in text.splitlines())

def build_readable(order: list[Path], modules: dict[Path, Module], used: dict[Path, set[str] | None], meta: str) -> str:
    ids = {path: module_id(path) for path in order}
    chunks: list[str] = []
    entry = SRC_DIR / "main.js"
    for path in order:
        module = modules[path]
        imports = []
        for spec in module.imports:
            source_id = ids[spec.source]
            if spec.kind == "namespace":
                imports.append(f"const {spec.local} = {source_id};")
            else:
                pairs = [local if imported == local else f"{imported}: {local}" for imported, local in spec.items]
                imports.append(f"const {{ {', '.join(pairs)} }} = {source_id};")
        inner = "\n".join([*imports, "", module.body.strip()]).strip()
        rel = path.relative_to(SRC_DIR).as_posix()
        if path == entry:
            chunks.append(f"// ============================================================================\n// Entry: {rel}\n// ============================================================================\n{inner}")
            continue
        wanted = used.get(path)
        exports = module.exports if wanted is None else [item for item in module.exports if item[0] in wanted]
        returns = [local if exported == local else f"{exported}: {local}" for exported, local in exports]
        wrapped = f"{inner}\n\nreturn {{ {', '.join(returns)} }};"
        chunks.append(f"// === {rel} ===\nconst {ids[path]} = (() => {{\n{indent(wrapped)}\n}})();")
    index = "\n".join(f"//   {number:02d}. {path.relative_to(SRC_DIR).as_posix()}" for number, path in enumerate(order, 1))
    compiled = f"// Built from {len(order)} ES modules.\n// Module index:\n{index}\n\n(function () {{\n'use strict';\n\n{'\n\n'.join(chunks)}\n}})();\n"
    return meta.rstrip() + "\n\n" + compiled

def verify_or_write(path: Path, content: str, check_only: bool) -> None:
    check_forbidden(content, path)
    if check_only:
        if not path.exists():
            raise SystemExit(f"{path.relative_to(ROOT)} is missing; run python scripts/build.py.")
        if read_text(path) != content:
            raise SystemExit(f"{path.relative_to(ROOT)} is stale; run python scripts/build.py.")
        action = "Verified"
    else:
        DIST_DIR.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8", newline="\n")
        action = "Built"
    size_kb = len(content.encode("utf-8")) / 1024
    print(f"{action} {path.relative_to(ROOT)} ({content.count(chr(10))} lines, {size_kb:.1f} KB)")

def read_meta() -> str:
    meta = read_text(SRC_DIR / "meta.user.js").strip()
    if not meta.startswith("// ==UserScript==") or "// ==/UserScript==" not in meta:
        raise ValueError("src/meta.user.js must contain a complete userscript metadata block.")
    for required in ("*://challenges.cloudflare.com/*", "*://*/cdn-cgi/challenge-platform/*"):
        if required not in meta:
            raise ValueError(f"src/meta.user.js missing required @exclude {required}")
    return meta

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="verify dist files without writing them")
    args = parser.parse_args()
    meta = read_meta()
    order, modules, used = load_graph(SRC_DIR / "main.js")
    readable = build_readable(order, modules, used, meta)
    verify_or_write(OUT_FILE, readable, args.check)
    return 0

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError) as error:
        print(f"build failed: {error}", file=sys.stderr)
        raise SystemExit(1)
