"""Wraps over-long source lines (bracket aware, PEP 8 style) so the printed code boxes never break a line badly."""

JS_KEYS = {"react_login", "api_client", "dash", "live_ws"}
SKIP_KEYS = {"compose_head", "dockerfile", "tree", "install", "env"}


def _indent(s: str) -> int:
    return len(s) - len(s.lstrip())


def _reflow_text(line: str, width: int) -> list[str]:
    """Comments and docstring lines: re-flow words, keep the indent and the comment marker."""
    pad = " " * _indent(line)
    s = line.strip()
    lead = ""
    if s.startswith("#") or s.startswith("//"):
        lead = s.split(" ", 1)[0] + " "
        s = s[len(lead):]
    words = s.split()
    out, cur = [], pad + lead
    for w in words:
        if len(cur) + len(w) + (0 if cur.endswith(" ") else 1) > width and cur.strip(" #/"):
            out.append(cur.rstrip())
            cur = pad + lead
        cur += ("" if cur.endswith(" ") else " ") + w
    out.append(cur.rstrip())
    return out


def _split(line: str, width: int, js: bool) -> list[str]:
    if len(line) <= width:
        return [line]
    stripped = line.strip()
    if stripped.startswith(("#", "//", '"""', "'''")) or stripped.endswith(('"""', "'''")):
        return _reflow_text(line, width)
    pad = _indent(line)
    cands, stack, instr, i = [], [], None, 0
    while i < len(line):
        ch = line[i]
        if instr:
            if ch == "\\":
                i += 2
                continue
            if ch == instr:
                instr = None
        elif ch in "'\"`":
            instr = ch
        elif ch in "([{":
            stack.append(i)
        elif ch in ")]}":
            if stack:
                stack.pop()
        elif ch == "," and i + 1 < len(line) and line[i + 1] == " " and stack:
            cands.append((i + 1, "comma", stack[-1] + 1))
        elif not stack:
            for kw in (" and ", " or ", " else ", " if ", " && ", " || ", " ? ", " : "):
                if line.startswith(kw, i) and i > pad + 8:
                    cands.append((i, "op", None))
        i += 1
    ok = [c for c in cands if len(line[:c[0]].rstrip()) <= width and c[0] > pad + 8]
    if not ok:
        return [line]  # nothing safe to break on: let the box wrap it
    pos, kind, col = ok[-1]
    head = line[:pos].rstrip()
    tail = line[pos:].lstrip()
    if kind == "comma":
        cont = " " * (col if col < 56 else pad + 8)
    else:
        cont = " " * (pad + 4)
        if not js:
            head += " \\"
    return [head] + _split(cont + tail, width, js)


def wrap_code(code: str, width: int = 88, key: str = "") -> str:
    if key in SKIP_KEYS:
        return code
    js = key in JS_KEYS
    out = []
    for line in code.split("\n"):
        out.extend(_split(line, width, js))
    return "\n".join(out)
