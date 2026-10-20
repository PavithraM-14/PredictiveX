"""Finds the page of every contents entry in the rendered PDF text (pdftotext -layout) -> pages.json.
Front matter (abstract and the three lists) is numbered i, ii, iii, iv; the body restarts at 1 on the first page of Chapter 1."""
import json
import sys
from pathlib import Path

here = Path(sys.argv[1])
pages = (here / "report.txt").read_text(encoding="utf-8", errors="ignore").split("\f")
if pages and not pages[-1].strip():
    pages = pages[:-1]
lines = [[l.strip() for l in p.split("\n") if l.strip()] for p in pages]
entries = json.loads((here / "toc_entries.json").read_text(encoding="utf-8"))


def roman(n):
    return ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"][n]


start = next(i for i, ls in enumerate(lines) if len(ls) > 1 and ls[0] == "CHAPTER 1" and ls[1] == "INTRODUCTION")
abs_i = next(i for i, ls in enumerate(lines) if ls and ls[0] == "ABSTRACT")
out = {"front": {}, "chapters": {}, "sections": {}, "figures": {}, "tables": {}}
for key in ("ABSTRACT", "LIST OF FIGURES", "LIST OF TABLES", "LIST OF ABBREVIATIONS"):
    for i in range(abs_i, start):
        if lines[i] and lines[i][0] == key:
            out["front"][key] = roman(i - abs_i + 1)
            break
for ch in entries["chapters"]:
    for i in range(start, len(pages)):
        if lines[i] and lines[i][0] == ch["key"]:
            out["chapters"][ch["key"]] = i - start + 1
            break
for s in entries["sections"]:
    for i in range(start, len(pages)):
        if any(l == s["key"] for l in lines[i]):
            out["sections"][s["key"]] = i - start + 1
            break
for kind in ("figures", "tables"):
    for e in entries[kind]:
        prefix = (e["key"] + e["title"])[:38]  # caption line: "Figure 3.1 System architecture" (never a sentence that merely mentions it)
        for i in range(start, len(pages)):
            if any(l.startswith(prefix) for l in lines[i]):
                out[kind][e["key"]] = i - start + 1
                break
(here / "pages.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
print("total pdf pages:", len(pages), "| unnumbered front pages:", abs_i, "| roman pages:", start - abs_i, "| body pages:", len(pages) - start)
print("front:", out["front"])
for kind in ("chapters", "sections", "figures", "tables"):
    want = [e["key"] for e in entries[kind]]
    print(kind, len(out[kind]), "of", len(want), "found", [k for k in want if k not in out[kind]][:6])
