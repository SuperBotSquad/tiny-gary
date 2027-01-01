"""
find_voice.py - find the right voice in the agent's voice library before making a new one.

    python .agent/skills/voice/src/find_voice.py --role narrator
    python .agent/skills/voice/src/find_voice.py --name "<character>"
    python .agent/skills/voice/src/find_voice.py --search "warm british female"
    python .agent/skills/voice/src/find_voice.py --list-local
    python .agent/skills/voice/src/find_voice.py --list
    python .agent/skills/voice/src/find_voice.py --role villain --catalog-only --json

Search order:
  1. local voice files   data/voice-library/project-voices/   (names and roles in its index.json)
  2. the ElevenLabs catalog   data/voice-library/catalog.json and by-role/<role>.json
     (built by catalog.py; optional)
  3. nothing fits: the next command to run (a live ElevenLabs search, or make the voice with a video model)

Nothing here calls an API. Text output ends with one `RESULT {json}` line; --json prints only JSON.
Exit codes: 0 something found, 1 nothing found, 2 bad arguments.
"""
import argparse
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]   # the agent root
LIBRARY = ROOT / "data" / "voice-library"
LOCAL_DIR = LIBRARY / "project-voices"
BY_ROLE_DIR = LIBRARY / "by-role"
CATALOG_JSON = LIBRARY / "catalog.json"
INDEX_JSON = LOCAL_DIR / "index.json"
AUDIO = (".mp3", ".wav", ".m4a", ".flac", ".ogg")
ELEVEN = "python .agent/skills/elevenlabs/src/elevenlabs.py"


def _read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def load_index():
    data = _read_json(INDEX_JSON, {})
    names = {str(k).lower(): v for k, v in (data.get("names") or {}).items()}
    return names, dict(data.get("roles") or {})


def load_catalog():
    voices = _read_json(CATALOG_JSON, {}).get("voices", [])
    for v in voices:  # older catalogs called the field snn_roles
        v.setdefault("roles", v.pop("snn_roles", []))
    return voices


def local_entry(rel, matched=None):
    full = LOCAL_DIR / rel
    entry = {"source": "local", "file": rel, "path": str(full), "exists": full.exists(),
             "kb": full.stat().st_size // 1024 if full.exists() else 0}
    if matched:
        entry["matched"] = matched
    return entry


def catalog_entry(v):
    keep = ("voice_id", "name", "gender", "accent", "age", "description", "roles",
            "recommended_model", "recommended_settings")
    return {"source": "elevenlabs", **{k: v.get(k) for k in keep if k in v}}


def _dedupe(pairs):
    seen, out = set(), []
    for key, rel in pairs:
        if rel and rel not in seen:
            seen.add(rel)
            out.append(local_entry(rel, key))
    return out


def next_steps(local, catalog, query_words):
    steps = []
    if local:
        steps.append(f"Use the local file as the voice reference: {local[0]['path']}")
    if catalog:
        vid = catalog[0]["voice_id"]
        steps.append(f'{ELEVEN} preview --voice-id {vid} --out <file.mp3>')
        steps.append(f'{ELEVEN} speak --voice-id {vid} --text "<line>" --out <file.mp3>')
    if not local and not catalog:
        steps.append(f'{ELEVEN} voices --search "{query_words}"   (live search; optional skill)')
        steps.append("or make the voice with a video model (see the agent's voice-selection workflow)")
    return steps


# --------------------------------------------------------------------------- searches

def by_role(role, catalog_only=False):
    names, roles = load_index()
    local = []
    if not catalog_only:
        if roles.get(role):
            local = [local_entry(roles[role], f"role {role}")]
        elif role in ("supporting", "lead", "guest-character", "comedy-relief", "villain") and (LOCAL_DIR / "characters").is_dir():
            local = [local_entry(f"characters/{f.name}", "characters/")
                     for f in sorted((LOCAL_DIR / "characters").iterdir()) if f.suffix.lower() in AUDIO]
    role_file = _read_json(BY_ROLE_DIR / f"{role}.json", {})
    catalog = [catalog_entry(v) for v in role_file.get("voices", [])]
    if not catalog:
        catalog = [catalog_entry(v) for v in load_catalog() if role in v.get("roles", [])]
    return {"query": {"role": role}, "local": local, "catalog": catalog,
            "next": next_steps(local, catalog, role)}


def by_name(name, catalog_only=False):
    q = name.lower().strip()
    names, _ = load_index()
    local = [] if catalog_only else _dedupe((k, v) for k, v in names.items() if q in k or k in q)
    catalog = []
    if not local:
        catalog = [catalog_entry(v) for v in load_catalog()
                   if q in (v.get("name") or "").lower() or q in (v.get("description") or "").lower()]
    return {"query": {"name": name}, "local": local, "catalog": catalog, "next": next_steps(local, catalog, name)}


def by_search(query, catalog_only=False):
    words = query.lower().split()
    names, _ = load_index()
    local = [] if catalog_only else _dedupe((k, v) for k, v in names.items() if any(w in k for w in words))
    catalog = []
    for v in load_catalog():
        hay = " ".join([v.get("name") or "", v.get("description") or "", v.get("gender") or "",
                        v.get("accent") or "", v.get("age") or "", " ".join(v.get("roles", []))]).lower()
        hits = sum(1 for w in words if w in hay)
        if hits:
            catalog.append((hits, catalog_entry(v)))
    catalog = [e for _, e in sorted(catalog, key=lambda t: -t[0])]
    return {"query": {"search": query}, "local": local, "catalog": catalog, "next": next_steps(local, catalog, query)}


def list_local():
    groups = {}
    if LOCAL_DIR.is_dir():
        for d in sorted(p for p in LOCAL_DIR.iterdir() if p.is_dir()):
            files = [f"{d.name}/{f.name}" for f in sorted(d.iterdir()) if f.suffix.lower() in AUDIO]
            if files:
                groups[d.name] = [local_entry(rel) for rel in files]
    local = [e for files in groups.values() for e in files]
    return {"query": {"list": "local"}, "folder": str(LOCAL_DIR), "groups": groups, "local": local, "catalog": []}


def list_all():
    out = list_local()
    out["query"] = {"list": "all"}
    out["catalog"] = [catalog_entry(v) for v in load_catalog()]
    return out


# --------------------------------------------------------------------------- text output

def render(res):
    q = res["query"]
    print(f"Voice search: {', '.join(f'{k} {v}' for k, v in q.items())}")
    if "groups" in res:
        print(f"Local voices in {res['folder']}:")
        for group, files in res["groups"].items():
            print(f"  {group}/ ({len(files)})")
            for e in files:
                print(f"    {e['kb']:>5} KB  {e['file']}")
    elif res["local"]:
        print("LOCAL (use these first):")
        for e in res["local"][:10]:
            print(f"  {e['file']}  ({e['kb']} KB){'' if e['exists'] else '  [FILE MISSING]'}")
    if res["catalog"]:
        print(f"ELEVENLABS CATALOG ({len(res['catalog'])}):")
        for v in res["catalog"][:6 if "groups" not in res else None]:
            print(f"  {v.get('name', '?'):<30} {v.get('voice_id', '?'):<22} "
                  f"{v.get('gender') or '-'}, {v.get('accent') or '-'}, {v.get('age') or '-'}  "
                  f"roles: {', '.join(v.get('roles') or []) or '-'}")
    if not res["local"] and not res["catalog"]:
        print("Nothing found.")
    for step in res.get("next", []):
        print(f"  next: {step}")


def main(argv=None):
    p = argparse.ArgumentParser(prog="find_voice.py", description="Find a voice in the agent's voice library.")
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--role", help="production role, e.g. narrator, host, villain")
    g.add_argument("--name", help="character or voice name")
    g.add_argument("--search", help="keywords, e.g. 'warm british female'")
    g.add_argument("--list-local", action="store_true", help="every local voice file")
    g.add_argument("--list", action="store_true", help="local files and the whole catalog")
    p.add_argument("--catalog-only", "--elevenlabs-only", dest="catalog_only", action="store_true",
                   help="skip local files")
    p.add_argument("--json", action="store_true", help="print only JSON")
    try:
        args = p.parse_args(argv)
    except SystemExit as e:
        return 2 if e.code not in (0, None) else 0

    if args.role:
        res = by_role(args.role, args.catalog_only)
    elif args.name:
        res = by_name(args.name, args.catalog_only)
    elif args.search:
        res = by_search(args.search, args.catalog_only)
    elif args.list_local:
        res = list_local()
    else:
        res = list_all()

    found = bool(res["local"] or res["catalog"])
    if args.json:
        print(json.dumps({**res, "found": found}, indent=2, ensure_ascii=False))
    else:
        render(res)
        print("RESULT " + json.dumps({"found": found, "local": [e["path"] for e in res["local"][:10]],
                                      "voice_ids": [v.get("voice_id") for v in res["catalog"][:10]]},
                                     ensure_ascii=False))
    return 0 if found else 1


if __name__ == "__main__":
    sys.exit(main())
