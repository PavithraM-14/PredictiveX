"""Finds the page of every chapter, section, figure and table in the rendered PDF text (pdftotext -layout) -> pages.json."""
import json
import re
import sys
from pathlib import Path

here = Path(sys.argv[1])
pages = (here / "report.txt").read_text(encoding="utf-8", errors="ignore").split("\f")
if pages and not pages[-1].strip():
    pages = pages[:-1]
firsts = [[l.strip() for l in p.split("\n") if l.strip()] for p in pages]
start = next(i for i, ls in enumerate(firsts) if len(ls) > 1 and ls[0] == "CHAPTER 1" and ls[1] == "INTRODUCTION")
entries = json.loads((here / "toc_entries.json").read_text(encoding="utf-8"))
out = {"chapters": {}, "sections": {}, "figures": {}, "tables": {}}
def body_no(i): return i - start + 1
for ch in entries["chapters"]:
    key = ch["key"]
    for i in range(start, len(pages)):
        if firsts[i] and firsts[i][0] == key:
            out["chapters"][key] = body_no(i); break
for s in entries["sections"]:
    for i in range(start, len(pages)):
        if any(l == s["key"] for l in firsts[i]):
            out["sections"][s["key"]] = body_no(i); break
for kind in ("figures", "tables"):
    for e in entries[kind]:
        for i in range(start, len(pages)):
            if any(l.startswith(e["key"]) for l in firsts[i]):
                out[kind][e["key"]] = body_no(i); break
(here / "pages.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
missing = [k for kind in out for k, v in [(k, None) for k in []]]
print("total pdf pages:", len(pages), "| front matter pages:", start, "| body pages:", len(pages) - start)
for kind in ("chapters", "sections", "figures", "tables"):
    want = [e["key"] for e in entries[kind]]
    print(kind, len(out[kind]), "of", len(want), "found", [k for k in want if k not in out[kind]][:5])
