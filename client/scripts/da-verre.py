# -*- coding: utf-8 -*-
"""Passe la DA de Prolixe au « verre » du hub studio-dach.

Réécrit les feuilles SCSS en place (rejouable : les valeurs déjà converties
ne correspondent plus aux motifs). Les blocs @media print ne sont jamais
touchés : l'impression reste en noir sur blanc.

    python scripts/da-verre.py            # applique
    python scripts/da-verre.py --dry      # montre le nombre de changements
"""
import re
import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"

# Surfaces opaques -> verre (fonds, bordures, ombres)
FOND = {
    "#0a0e17": "rgba(255, 255, 255, 0.03)",
    "#0f172a": "rgba(255, 255, 255, 0.03)",
    "#141414": "rgba(8, 10, 14, 0.32)",
    "#111827": "rgba(255, 255, 255, 0.055)",
    "#1e293b": "rgba(255, 255, 255, 0.06)",
    "#1a2235": "rgba(255, 255, 255, 0.085)",
    "#232f42": "rgba(255, 255, 255, 0.12)",
    "#334155": "rgba(255, 255, 255, 0.13)",
    "#374151": "rgba(255, 255, 255, 0.08)",
    "#4b5563": "rgba(255, 255, 255, 0.16)",
    "#475569": "rgba(255, 255, 255, 0.2)",
}
# Les mêmes teintes, quand elles servent de couleur de texte (sur fond vif)
FONCE_TEXTE = {k: "#14161c" for k in ("#0a0e17", "#0f172a", "#111827", "#1e293b", "#141414")}

# Gris clairs d'anciens composants en thème clair, quand ils servent de fond ou de bord
CLAIR_FOND = {
    "#f1f5f9": "rgba(255, 255, 255, 0.1)",
    "#f3f4f6": "rgba(255, 255, 255, 0.1)",
    "#e5e7eb": "rgba(255, 255, 255, 0.14)",
    "#e2e8f0": "rgba(255, 255, 255, 0.14)",
    "#cbd5e1": "rgba(255, 255, 255, 0.22)",
    "#d1d5db": "rgba(255, 255, 255, 0.2)",
    "#94a3b8": "rgba(255, 255, 255, 0.22)",
    "#9ca3af": "rgba(255, 255, 255, 0.22)",
    "#64748b": "rgba(255, 255, 255, 0.18)",
    "#6b7280": "rgba(255, 255, 255, 0.18)",
}

TEXTE = {
    "#f1f5f9": "#f3f1ec",
    "#e2e8f0": "rgba(243, 241, 236, 0.88)",
    "#cbd5e1": "rgba(243, 241, 236, 0.8)",
    "#d1d5db": "rgba(243, 241, 236, 0.78)",
    "#b0b0b0": "rgba(243, 241, 236, 0.66)",
    "#9ca3af": "rgba(243, 241, 236, 0.58)",
    "#94a3b8": "rgba(243, 241, 236, 0.62)",
    "#64748b": "rgba(243, 241, 236, 0.46)",
    "#6b7280": "rgba(243, 241, 236, 0.46)",
}

# Accents -> couleurs du hub (corail, turquoise, ambre, rose, bleu)
ACCENTS = {
    "#0d9488": "#2bc4a8",
    "#14b8a6": "#5fd6bf",
    "#0891b2": "#23a88f",
    "#06b6d4": "#2bc4a8",
    "#22d3ee": "#5fd6bf",
    "#3b82f6": "#5ab0ff",
    "#2563eb": "#3d9bff",
    "#4dabf7": "#5ab0ff",
    "#339af0": "#7cc0ff",
    "#f59e0b": "#f5b83d",
    "#d97706": "#e0a32a",
    "#fbbf24": "#f5b83d",
    "#ef4444": "#ff5c72",
    "#dc2626": "#ff7a8b",
    "#ff6b6b": "#ff5c72",
    "#10b981": "#3ddc97",
    "#059669": "#2fbf80",
    "#22c55e": "#3ddc97",
    "#51cf66": "#3ddc97",
    "#ffd43b": "#f5b83d",
}
RGBA = [
    (r"rgba\(\s*13,\s*148,\s*136,", "rgba(43, 196, 168,"),
    (r"rgba\(\s*20,\s*184,\s*166,", "rgba(95, 214, 191,"),
    (r"rgba\(\s*34,\s*211,\s*238,", "rgba(95, 214, 191,"),
    (r"rgba\(\s*6,\s*182,\s*212,", "rgba(43, 196, 168,"),
    (r"rgba\(\s*59,\s*130,\s*246,", "rgba(90, 176, 255,"),
    (r"rgba\(\s*245,\s*158,\s*11,", "rgba(245, 184, 61,"),
    (r"rgba\(\s*239,\s*68,\s*68,", "rgba(255, 92, 114,"),
    (r"rgba\(\s*16,\s*185,\s*129,", "rgba(61, 220, 151,"),
    (r"rgba\(\s*34,\s*197,\s*94,", "rgba(61, 220, 151,"),
    (r"rgba\(\s*15,\s*23,\s*42,\s*([0-9.]+)\)", r"rgba(14, 16, 21, \1)"),
    (r"rgba\(\s*30,\s*41,\s*59,\s*([0-9.]+)\)", r"rgba(255, 255, 255, 0.06)"),
]

# Ce qui, en fond, appelle un texte foncé
VIF = re.compile(
    r"var\(--(accent-blue|accent-dark-blue|accent-cyan|accent-dark-cyan|accent-orange|"
    r"accent-dark-orange|accent-green|accent-dark-green|red-danger|red-dark-danger)\)"
    r"|\$(teal|teal-light|cyan|amber|green|red)\b(?!-)"
    r"|#(2bc4a8|5fd6bf|23a88f|5ab0ff|3d9bff|7cc0ff|f5b83d|e0a32a|ff5c72|ff7a8b|3ddc97|2fbf80|ff7a59)\b"
    r"|#(0d9488|14b8a6|0891b2|06b6d4|22d3ee|3b82f6|2563eb|4dabf7|339af0|f59e0b|d97706|ef4444|dc2626|10b981|059669|22c55e)\b",
    re.I,
)
TEXTE_CLAIR = re.compile(r"^(white|#fff|#ffffff|var\(--text-light\)|\$text-primary)\s*(!important)?$", re.I)

HEX = re.compile(r"#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b")


def map_hex(value, table):
    return HEX.sub(lambda m: table.get(m.group(0).lower(), m.group(0)), value)


def convert_value(prop, value, vif=False):
    p = prop.strip().lower()
    v = value
    if p.startswith("$"):
        name = p[1:]
        if name.startswith(("surface", "bg")):
            v = map_hex(v, FOND)
        elif name.startswith("text"):
            v = map_hex(v, TEXTE)
        v = map_hex(v, ACCENTS)
    elif p in ("color", "fill", "stroke", "caret-color", "-webkit-text-fill-color") and p != "fill":
        fonce = FONCE_TEXTE if vif else {k: "#f3f1ec" for k in FONCE_TEXTE}
        v = map_hex(v, {**TEXTE, **fonce})
        v = map_hex(v, ACCENTS)
    else:
        v = map_hex(v, FOND)
        v = map_hex(v, ACCENTS)
        if p.startswith("background") or p.startswith("border") or p in ("outline", "fill"):
            v = map_hex(v, CLAIR_FOND)
    for pat, rep in RGBA:
        v = re.sub(pat, rep, v)
    return v


def scan(text):
    """Renvoie la liste des blocs : (depth, header, [(start, end, prop, value)], in_print)."""
    blocks = []
    stack = [{"header": "", "decls": [], "print": False}]
    i, n = 0, len(text)
    seg_start = 0
    while i < n:
        c = text[i]
        if text.startswith("/*", i):
            j = text.find("*/", i + 2)
            i = n if j < 0 else j + 2
            continue
        if text.startswith("//", i) and (i == 0 or text[i - 1] != ":"):
            j = text.find("\n", i)
            i = n if j < 0 else j
            continue
        if c in "\"'":
            j = i + 1
            while j < n and text[j] != c:
                j += 2 if text[j] == "\\" else 1
            i = j + 1
            continue
        if c == "(":
            depth = 1
            j = i + 1
            while j < n and depth:
                if text[j] == "(":
                    depth += 1
                elif text[j] == ")":
                    depth -= 1
                j += 1
            i = j
            continue
        if c == "{":
            if text[i - 1] == "#":  # interpolation #{...}
                j = text.find("}", i)
                i = j + 1
                continue
            header = text[seg_start:i]
            header = re.sub(r"/\*.*?\*/|//[^\n]*", "", header, flags=re.S).strip()
            parent = stack[-1]
            stack.append({"header": header, "decls": [], "print": parent["print"] or bool(re.match(r"@media\s+print", header))})
            seg_start = i + 1
        elif c == ";" or c == "}":
            seg = text[seg_start:i]
            m = re.match(r"(\s*(?:/\*.*?\*/\s*|//[^\n]*\n\s*)*)([$a-zA-Z-][\w-]*)\s*:(?!:)\s*(.*?)\s*$", seg, re.S)
            if m and not m.group(2).startswith("@"):
                vstart = seg_start + m.start(3)
                vend = seg_start + m.end(3)
                stack[-1]["decls"].append((vstart, vend, m.group(2), m.group(3)))
            if c == "}":
                blk = stack.pop()
                blocks.append(blk)
            seg_start = i + 1
        i += 1
    blocks.extend(stack)
    return blocks


def transform(text):
    edits = []
    for blk in scan(text):
        if blk["print"]:
            continue
        vif = any(
            d[2].lower() in ("background", "background-color") and VIF.search(d[3]) and "gradient" not in d[3]
            and "transparent" not in d[3] and not re.search(r"rgba\(|color-mix", d[3])
            for d in blk["decls"]
        )
        for (s, e, prop, val) in blk["decls"]:
            new = convert_value(prop, val, vif)
            if vif and prop.lower() == "color" and TEXTE_CLAIR.match(val.strip()):
                imp = " !important" if "!important" in val else ""
                new = "var(--on-accent)" + imp
            if new != val:
                edits.append((s, e, new))
    for s, e, new in sorted(edits, reverse=True):
        text = text[:s] + new + text[e:]
    return text, len(edits)


def main():
    dry = "--dry" in sys.argv
    total = 0
    for f in sorted(SRC.rglob("*.scss")):
        if f.name in ("_tokens.scss",):
            continue
        old = f.read_bytes().decode("utf-8")
        new, n = transform(old)
        if n:
            total += n
            print(f"{n:4d}  {f.relative_to(SRC)}")
            if not dry:
                f.write_bytes(new.encode("utf-8"))
    print("total", total)


if __name__ == "__main__":
    main()
