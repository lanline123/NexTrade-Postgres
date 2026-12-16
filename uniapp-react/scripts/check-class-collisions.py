#!/usr/bin/env python3
"""CI gate: fail when a bare single-class selector (.foo { ... }) is defined
in two or more SCSS/CSS files with differing declarations.

Global SCSS has no Vue-scoped isolation, so same-name bare classes leak
across pages (SPA keeps loaded CSS). Rename to a file-unique prefixed
class instead. Third-party override classes are allowlisted by prefix.
"""
import collections
import os
import re
import sys

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src")
ALLOW_PREFIX = ("uni-", "u-", "van-", "nut-", "iconfont", "tig-")
ALLOW = {"navigator-hover", "base-image-box", "empty-box"}  # component root classes parents override by design


def strip(s):
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    return re.sub(r"(?<!:)//[^\n]*", "", s)


def main():
    bare = collections.defaultdict(dict)
    for dp, _, fns in os.walk(SRC):
        for fn in sorted(fns):
            if not fn.endswith((".scss", ".css")):
                continue
            p = os.path.join(dp, fn)
            rel = os.path.relpath(p, SRC)
            s = strip(open(p, encoding="utf-8", errors="ignore").read())
            parts = re.split(r"([{};])", s)
            stack, decls_stack, buf = [], [], ""
            for part in parts:
                if part == "{":
                    stack.append(" ".join(buf.split()))
                    decls_stack.append([])
                    buf = ""
                elif part == "}":
                    if stack:
                        sel = stack.pop()
                        decls = decls_stack.pop()
                        fulls = [""]
                        for x in stack + [sel]:
                            if x.startswith("@"):
                                continue
                            nxt = []
                            for piece in x.split(","):
                                piece = piece.strip()
                                for f in fulls:
                                    if "&" in piece:
                                        nxt.append(piece.replace("&", f))
                                    elif f:
                                        nxt.append(f + " " + piece)
                                    else:
                                        nxt.append(piece)
                            fulls = nxt
                        for one in fulls:
                            m = re.fullmatch(r"\.([A-Za-z_-][A-Za-z0-9_-]*)", one.strip())
                            if m:
                                bare[m.group(1)].setdefault(rel, set()).update(decls)
                    buf = ""
                elif part == ";":
                    d = " ".join(buf.split())
                    if d and decls_stack and ":" in d and not d.startswith(("@", "$")):
                        decls_stack[-1].append(d)
                    buf = ""
                else:
                    buf += part
    bad = []
    for cls, files in bare.items():
        if len(files) < 2 or cls in ALLOW or cls.startswith(ALLOW_PREFIX):
            continue
        if len({tuple(sorted(v)) for v in files.values()}) > 1:
            bad.append((cls, sorted(files)))
    if bad:
        print(f"class-name collision gate FAILED: {len(bad)} bare classes defined with differing declarations in multiple files")
        for cls, files in sorted(bad):
            print(f"  .{cls}")
            for f in files:
                print(f"    {f}")
        print("Rename each to a file-unique prefixed class (and its className usages).")
        return 1
    print("class-name collision gate OK: no differing bare-class collisions")
    return 0


if __name__ == "__main__":
    sys.exit(main())
