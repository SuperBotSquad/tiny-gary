"""
catalog.py - build the agent's ElevenLabs voice catalog and audition previews.

    python .agent/skills/voice/src/catalog.py build [--dry-run]
    python .agent/skills/voice/src/catalog.py previews [--roles narrator villain] [--dry-run] [--force]

`build` reads the voices in the ElevenLabs account (one free read through the elevenlabs skill's
command line) and writes:
    data/voice-library/catalog.json          every voice, with roles and recommended settings
    data/voice-library/by-role/<role>.json   the voices for each role
    data/voice-library/README.md             a readable summary
`previews` makes one audition MP3 per entry in the role table's "previews" list (costs credits),
in data/voice-library/previews/. Existing previews are skipped unless --force.

Which voice plays which role is the agent's own data, not code: data/voice-library/roles.json
    {"roles":       {"<role>": "<description>"},            (optional; defaults below)
     "assignments": {"<voice_id>": ["<role>", ...]},
     "models":      {"<voice_id>": "<model_id>"},
     "settings":    {"<role>": {"stability": ..., ...}},    (optional; defaults below)
     "previews":    [{"voice_id": "...", "name": "...", "label": "<file label>"}],
     "audition_line": "This is {name}. ..."}
A voice with no assignment gets roles from its ElevenLabs labels, else "supporting".

Exit codes: 0 done, 1 the elevenlabs command failed, 2 bad arguments, 3 ElevenLabs not configured.
"""
import argparse
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]   # the agent root
LIBRARY = ROOT / "data" / "voice-library"
ROLES_JSON = LIBRARY / "roles.json"
ELEVEN = Path(__file__).resolve().parents[2] / "elevenlabs" / "src" / "elevenlabs.py"

DEFAULT_ROLES = {
    "narrator": "Narration and long-form voice-over",
    "host": "Main host or presenter",
    "co-host": "Second host or interviewer",
    "lead": "Main character: warm, clear, carries the story",
    "supporting": "Supporting character: memorable, distinct from the lead",
    "villain": "Antagonist: menacing but fun",
    "comedy-relief": "Comic beat: laid-back, lovable chaos",
    "elder": "Wise elder, retrospective narration",
    "expert": "Explainer or interview subject: credible, calm",
    "energetic": "High energy: play-by-play, hype, urgent delivery",
    "announcer": "Trailer or promo voice-over",
    "custom": "A custom or cloned voice in the account",
}
DEFAULT_SETTINGS = {"stability": 0.50, "similarity_boost": 0.80, "style": 0.10, "use_speaker_boost": True}
ROLE_SETTINGS = {
    "narrator": (0.70, 0.75, 0.02), "host": (0.65, 0.80, 0.05), "co-host": (0.60, 0.80, 0.08),
    "lead": (0.50, 0.80, 0.15), "supporting": (0.35, 0.75, 0.30), "villain": (0.55, 0.80, 0.25),
    "comedy-relief": (0.35, 0.75, 0.30), "elder": (0.70, 0.80, 0.05), "expert": (0.65, 0.80, 0.05),
    "energetic": (0.30, 0.80, 0.35), "announcer": (0.60, 0.85, 0.15),
}
# ElevenLabs "use case" label words -> roles, for voices the role table does not name
LABEL_ROLES = [("news", ["host"]), ("narrat", ["narrator"]), ("documentary", ["narrator"]),
               ("advert", ["announcer"]), ("social", ["energetic"]), ("character", ["supporting"]),
               ("entertainment", ["supporting"]), ("informative", ["expert"])]
AUDITION_LINE = ("This is {name}. Here is one calm sentence, one urgent one, "
                 "and a question to finish. Did you hear the difference?")


class CatalogError(Exception):
    def __init__(self, message, code=1):
        super().__init__(message)
        self.code = code


def load_table():
    try:
        with open(ROLES_JSON, encoding="utf-8") as f:
            table = json.load(f)
    except FileNotFoundError:
        table = {}
    except ValueError as e:
        raise CatalogError(f"{ROLES_JSON} is not valid JSON: {e}", 2) from e
    settings = {r: {"stability": s, "similarity_boost": b, "style": st, "use_speaker_boost": True}
                for r, (s, b, st) in ROLE_SETTINGS.items()}
    settings.update(table.get("settings") or {})
    return {"roles": {**DEFAULT_ROLES, **(table.get("roles") or {})},
            "assignments": table.get("assignments") or {}, "models": table.get("models") or {},
            "settings": settings, "previews": table.get("previews") or [],
            "audition_line": table.get("audition_line") or AUDITION_LINE}


def eleven(*args, capture=True):
    """Run the elevenlabs skill's command line. Returns stdout."""
    proc = subprocess.run([sys.executable, str(ELEVEN), *args], capture_output=capture, text=True, encoding="utf-8")
    if proc.returncode != 0:
        msg = (proc.stderr or proc.stdout or "").strip() if capture else ""
        raise CatalogError(f"elevenlabs {args[0]} failed: {msg}", 3 if proc.returncode == 3 else 1)
    return proc.stdout if capture else ""


def roles_for(voice, table):
    if voice["voice_id"] in table["assignments"]:
        return list(table["assignments"][voice["voice_id"]])
    if voice.get("category") not in ("premade", "", None):
        return ["custom"]
    use = (voice.get("use_case") or "").lower()
    for word, roles in LABEL_ROLES:
        if word in use:
            return list(roles)
    return ["supporting"]


def classify(voice, table):
    roles = roles_for(voice, table)
    primary = next((r for r in roles if r != "custom"), roles[0])
    return {"voice_id": voice["voice_id"], "name": voice["name"], "description": voice.get("description", ""),
            "category": voice.get("category", ""), "gender": voice.get("gender") or "unknown",
            "accent": voice.get("accent") or "unknown", "age": voice.get("age") or "unknown",
            "use_case_label": voice.get("use_case", ""), "roles": roles,
            "preview_url": voice.get("preview_url", ""),
            "recommended_model": table["models"].get(voice["voice_id"], "eleven_turbo_v2_5"),
            "recommended_settings": table["settings"].get(primary, DEFAULT_SETTINGS)}


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def cmd_build(args):
    table = load_table()
    voices = json.loads(eleven("voices", "--json"))["voices"]
    entries = sorted((classify(v, table) for v in voices),
                     key=lambda e: (0 if e["category"] != "premade" else 1, e["name"].lower()))
    by_role = {role: [] for role in table["roles"]}
    for e in entries:
        for role in e["roles"]:
            by_role.setdefault(role, []).append(
                {k: e[k] for k in ("voice_id", "name", "gender", "accent", "age", "description",
                                   "recommended_model", "recommended_settings", "preview_url")})
    summary = {"voices": len(entries), "roles": {r: len(v) for r, v in by_role.items() if v},
               "unassigned_by_table": sum(1 for e in entries if e["voice_id"] not in table["assignments"])}
    if args.dry_run:
        print(f"Dry run: {len(entries)} voices; nothing written.")
        for e in entries:
            print(f"  {e['name'][:30]:<31} {e['voice_id']:<22} {', '.join(e['roles'])}")
        print("RESULT " + json.dumps({**summary, "dry_run": True}))
        return
    write_json(LIBRARY / "catalog.json", {"version": "1.1", "total_voices": len(entries), "voices": entries,
                                          "updated": datetime.now(timezone.utc).strftime("%Y-%m-%d")})
    for role, items in by_role.items():
        write_json(LIBRARY / "by-role" / f"{role}.json",
                   {"role": role, "description": table["roles"].get(role, ""), "voices": items})
    lines = ["# Voice Library", "", "Generated by `.agent/skills/voice/src/catalog.py build`; do not edit by hand.",
             "Which voice plays which role is set in `roles.json`.", ""]
    for role, items in by_role.items():
        if items:
            lines += [f"## {role}", "", table["roles"].get(role, ""), ""]
            lines += [f"- {v['name']} (`{v['voice_id']}`) {v['gender']}, {v['accent']}, {v['age']}" for v in items]
            lines.append("")
    (LIBRARY / "README.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {LIBRARY / 'catalog.json'}, by-role/ ({len(summary['roles'])} roles) and README.md.")
    print("RESULT " + json.dumps(summary))


def cmd_previews(args):
    table = load_table()
    todo = [p for p in table["previews"]
            if not args.roles or any(p.get("label", "").startswith(r) for r in args.roles)]
    if not todo:
        raise CatalogError(f"no previews to make: the \"previews\" list in {ROLES_JSON} is empty"
                           + (" for those roles" if args.roles else ""), 2)
    made, skipped = [], []
    for p in todo:
        out = LIBRARY / "previews" / f"{p['label']}__{p['voice_id'][:12]}.mp3"
        if out.exists() and not args.force:
            skipped.append(str(out))
            continue
        role = p["label"]
        settings = next((s for r, s in table["settings"].items() if role.startswith(r)), DEFAULT_SETTINGS)
        cmd = ["preview", "--voice-id", p["voice_id"], "--out", str(out),
               "--text", table["audition_line"].format(name=p.get("name", "this voice")),
               "--stability", str(settings["stability"]), "--similarity", str(settings["similarity_boost"]),
               "--style", str(settings["style"])]
        if args.dry_run:
            cmd.append("--dry-run")
        eleven(*cmd)
        made.append(str(out))
        print(f"{'Would make' if args.dry_run else 'Made'} {out.name}")
    print("RESULT " + json.dumps({"made": len(made), "skipped": len(skipped), "dry_run": args.dry_run,
                                  "files": made}))


def main(argv=None):
    p = argparse.ArgumentParser(prog="catalog.py", description="Build the voice catalog and previews.")
    sub = p.add_subparsers(dest="command", required=True)
    s = sub.add_parser("build", help="read the account's voices and write the catalog (free)")
    s.add_argument("--dry-run", action="store_true")
    s = sub.add_parser("previews", help="one audition MP3 per previews entry (costs credits)")
    s.add_argument("--roles", nargs="+", help="only these labels or role prefixes")
    s.add_argument("--force", action="store_true", help="remake previews that exist")
    s.add_argument("--dry-run", action="store_true")
    try:
        args = p.parse_args(argv)
    except SystemExit as e:
        return 2 if e.code not in (0, None) else 0
    try:
        cmd_build(args) if args.command == "build" else cmd_previews(args)
    except CatalogError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return e.code
    return 0


if __name__ == "__main__":
    sys.exit(main())
