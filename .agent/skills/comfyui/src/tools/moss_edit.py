"""
CLI: MOSS-Image / Kromoss spatial layout control and layout-based editing.

MOSS-Image accepts a native JSON layout with centered coordinates (abs_centralized) and
yxyx bounding boxes in [-512, +512] on a 1024x1024 canvas. This tool normalises a layout
and runs it through generate.py's `kromoss_turbo` workflow, so every output gets the same
namespacing and <output>.recipe.json as any other generation.

    # Before/after demo: same seed, edited layout (changed sign text + added prop)
    python moss_edit.py demo --seed 42

    # Your own layout, inline (no scratch file needed) or from a file / stdin
    python moss_edit.py run --layout-json '{"summary":{"caption":"..."},"items":[...]}' --seed 42
    python moss_edit.py run --layout layout.json --seed 42
    python moss_edit.py run --layout - --seed 42 < layout.json

Any other flag (--out-dir, --label, --json, --steps, --namespace, --no-wait, ...) is passed
straight through to generate.py.

Layout item: {"label": "character|object|text|...", "caption": "...", "bbox": [y1, x1, y2, x2],
              "text": "exact string to render (text items only)"}
"""

import argparse
import json
import os
import subprocess
import sys

GENERATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'generate.py')

DEMO_ORIGINAL = {
    "summary": {"caption": "A cozy corner bakery storefront on a sunny morning, striped awning, flower boxes."},
    "items": [
        {"label": "character",
         "caption": "A smiling baker in a white apron and cap, standing in the doorway holding a tray of bread.",
         "bbox": [-200, -420, 300, 40]},
        {"label": "object",
         "caption": "A wooden chalkboard easel on the sidewalk.",
         "bbox": [60, 120, 380, 360]},
        {"label": "text",
         "caption": "Hand-painted gold lettering on the shop window.",
         "text": "FRESH BREAD DAILY",
         "bbox": [-440, -300, -330, 300]},
    ],
}

# Edited version: change the sign text and add a prop, keep everything else.
DEMO_EDITED = json.loads(json.dumps(DEMO_ORIGINAL))
DEMO_EDITED["items"][0]["caption"] = ("A smiling baker in a white apron and cap, standing in the doorway "
                                      "holding a tall layered birthday cake.")
DEMO_EDITED["items"][2]["text"] = "CAKES TO ORDER"


def normalise(layout):
    """Accept {"summary": "..."} or {"summary": {"caption": "..."}}; fill coordinate defaults."""
    out = dict(layout)
    if isinstance(out.get("summary"), str):
        out["summary"] = {"caption": out["summary"]}
    out.setdefault("bbox_coord_space", "abs_centralized")
    out.setdefault("bbox_format", "yxyx")
    if not isinstance(out.get("items"), list):
        raise SystemExit('Layout needs an "items" list.')
    return out


def run(layout, extra, label=None):
    cmd = [sys.executable, GENERATE, 'kromoss_turbo',
           '--prompt', json.dumps(normalise(layout), ensure_ascii=False), *extra]
    if label and '--label' not in extra:
        cmd += ['--label', label]
    return subprocess.call(cmd)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("demo", help="Render the original layout, then the edited one, with the same seed")
    run_p = sub.add_parser("run", help="Render a layout")
    src = run_p.add_mutually_exclusive_group(required=True)
    src.add_argument("--layout", help="Path to a layout JSON file, or '-' for stdin")
    src.add_argument("--layout-json", help="The layout JSON as a string")
    args, extra = parser.parse_known_args()

    if args.cmd == "demo":
        if '--seed' not in extra:
            extra += ['--seed', '42']
        code = run(DEMO_ORIGINAL, extra, label='moss demo - original')
        return code or run(DEMO_EDITED, extra, label='moss demo - edited')

    if args.layout_json:
        layout = json.loads(args.layout_json)
    elif args.layout == '-':
        layout = json.load(sys.stdin)
    else:
        with open(args.layout, encoding="utf-8") as f:
            layout = json.load(f)
    return run(layout, extra)


if __name__ == "__main__":
    sys.exit(main())
