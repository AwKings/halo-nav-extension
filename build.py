#!/usr/bin/env python3
"""打包扩展为 zip，并做基本校验（清单字段、引用文件是否存在、有无远程资源）。"""
import json, os, re, sys, zipfile

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(os.path.dirname(ROOT), "void-nav-extension.zip")
SKIP_DIRS = {".git", "node_modules", "__pycache__"}
REQUIRED = ["manifest_version", "name", "version", "action", "background", "icons"]


def fail(msg):
    print("✗", msg)
    sys.exit(1)


def validate(manifest):
    for key in REQUIRED:
        if key not in manifest:
            fail(f"manifest 缺少字段 {key}")
    if manifest.get("manifest_version") != 3:
        fail("必须是 Manifest V3")
    if manifest.get("background", {}).get("service_worker") != "background.js":
        fail("background.service_worker 配置异常")
    for size, path in manifest.get("icons", {}).items():
        if not os.path.exists(os.path.join(ROOT, path.lstrip("/"))):
            fail(f"图标缺失: {path}")
    for path in ("popup.html", "popup.js", "popup.css", "background.js"):
        if not os.path.exists(os.path.join(ROOT, path)):
            fail(f"文件缺失: {path}")

    # MV3 禁止远程代码/样式
    for name in ("popup.html", "popup.js", "popup.css", "background.js"):
        text = open(os.path.join(ROOT, name), encoding="utf-8").read()
        for m in re.finditer(r"""(src|href)\s*=\s*["'](https?:)?//""", text):
            fail(f"{name} 引用了远程资源: {m.group(0)}")
        if re.search(r"<script(?![^>]*src=)", text):
            fail(f"{name} 含内联 script（MV3 CSP 不允许）")
        if re.search(r"\beval\s*\(|new Function\s*\(", text):
            fail(f"{name} 使用了 eval/new Function")
    print("✓ 清单与资源校验通过")


def build():
    manifest = json.load(open(os.path.join(ROOT, "manifest.json"), encoding="utf-8"))
    validate(manifest)
    if os.path.exists(OUT):
        os.remove(OUT)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as z:
        for base, dirs, files in os.walk(ROOT):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
            for f in files:
                if f in ("build.py",) or f.endswith((".zip", ".pyc")):
                    continue
                p = os.path.join(base, f)
                z.write(p, os.path.relpath(p, ROOT))
    size = os.path.getsize(OUT)
    print(f"✓ 打包完成 {OUT} ({size} 字节)")
    with zipfile.ZipFile(OUT) as z:
        for n in z.namelist():
            print("   ", n)


if __name__ == "__main__":
    build()
