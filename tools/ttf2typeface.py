#!/usr/bin/env python3
"""Конвертер TTF -> typeface.json для three.js (формат facetype.js).

Извлекает контуры глифов через fontTools и сохраняет их в виде команд
m/l/q/b, которые понимает THREE.FontLoader. Скрипт нужен только на этапе
сборки приложения: в готовый HTML попадает уже готовый JSON.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

CHARSET = [chr(c) for c in range(32, 127)]
CHARSET += [chr(c) for c in range(0x0400, 0x0460)]
CHARSET += list("№«»–—…°×₽·")


def midpoint(a, b):
    return ((a[0] + b[0]) / 2.0, (a[1] + b[1]) / 2.0)


def glyph_outline(glyph_set, glyph_name: str) -> str:
    pen = DecomposingRecordingPen(glyph_set)
    glyph_set[glyph_name].draw(pen)

    parts: list[str] = []
    for op, args in pen.value:
        if op == "moveTo":
            (p,) = args
            parts.append(f"m {p[0]:.0f} {p[1]:.0f}")
        elif op == "lineTo":
            (p,) = args
            parts.append(f"l {p[0]:.0f} {p[1]:.0f}")
        elif op == "qCurveTo":
            pts = list(args)
            if pts and pts[-1] is None:  # открытый контур — не встречается в шрифтах
                pts = pts[:-1]
                pts.append(pts[-1])
            if not pts:
                continue
            for i in range(len(pts) - 1):
                ctrl = pts[i]
                if i < len(pts) - 2:
                    end = midpoint(ctrl, pts[i + 1])
                else:
                    end = pts[-1]
                parts.append(
                    f"q {ctrl[0]:.0f} {ctrl[1]:.0f} {end[0]:.0f} {end[1]:.0f}"
                )
        elif op == "curveTo":
            c1, c2, end = args
            parts.append(
                f"b {c1[0]:.0f} {c1[1]:.0f} {c2[0]:.0f} {c2[1]:.0f} {end[0]:.0f} {end[1]:.0f}"
            )
        elif op == "closePath":
            pass
        elif op == "addComponent":
            raise RuntimeError(f"компонент не разложился в {glyph_name}")
    return " ".join(parts)


def main() -> None:
    if len(sys.argv) != 3:
        print("usage: ttf2typeface.py <font.ttf> <out.json>")
        raise SystemExit(2)

    src = Path(sys.argv[1])
    dst = Path(sys.argv[2])
    font = TTFont(src)
    glyph_set = font.getGlyphSet()
    cmap = font.getBestCmap()

    hmtx = font["hmtx"]
    head = font["head"]
    hhea = font["hhea"]
    post = font["post"]

    glyphs = {}
    missing = []
    for ch in CHARSET:
        name = cmap.get(ord(ch))
        if not name or name not in glyph_set:
            missing.append(ch)
            continue
        advance = hmtx[name][0] if name in hmtx.metrics else 0
        outline = glyph_outline(glyph_set, name)
        glyphs[ch] = {"ha": advance, "o": outline}

    fallback = glyphs.get("?")
    if fallback:
        glyphs["?"] = fallback

    data = {
        "familyName": font["name"].getDebugName(1) or "Kubik Font",
        "ascender": hhea.ascender,
        "descender": hhea.descender,
        "underlinePosition": post.underlinePosition,
        "underlineThickness": post.underlineThickness,
        "boundingBox": {
            "xMin": head.xMin,
            "yMin": head.yMin,
            "xMax": head.xMax,
            "yMax": head.yMax,
        },
        "resolution": head.unitsPerEm,
        "glyphs": glyphs,
    }

    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    print(
        f"OK: {len(glyphs)} глифов, пропущено {len(missing)}, "
        f"{dst.stat().st_size / 1024:.0f} КБ -> {dst}"
    )
    if missing:
        print("нет в шрифте:", "".join(missing))


if __name__ == "__main__":
    main()
