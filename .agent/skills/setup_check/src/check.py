"""
check.py - is this agent set up and ready to work? Run at the start of a session.

    python .agent/skills/setup_check/src/check.py              # uses data/setup.json
    python .agent/skills/setup_check/src/check.py --spec <file> [--json] [--no-network]

Reads a checklist (the agent's own data, `data/setup.json`) and checks, without changing anything:
  - programs:  installed, and new enough           {"name", "run": [...], "min": "3.12", "hint"}
  - packages:  Python packages importable           {"name", "import": "httpx", "hint"}
  - configs:   present and filled in (never shows a value), through the config skill
               {"name": "service.json", "fields": ["base_url"], "required": true,
                "warn_if_equals": "change-this-phrase", "hint"}
  - files:     present, e.g. the operator's profile  {"path": "data/profile.md", "hint"}
  - services:  answering (address from a config)    {"name", "config": "service.json", "field": "base_url",
                                                      "path": "/system_stats", "default_url", "hint"}
  - workflows: the agent's main workflows, listed with their descriptions for the greeting
               ["make-a-video", ...]
Every item is required unless it says "required": false.

Text output is a checklist plus one `RESULT {json}` line; --json prints only JSON.
Exit codes: 0 ready, 1 something required is missing, 2 bad checklist or arguments.
"""
import argparse
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]           # <root>/.agent/skills/setup_check/src
SPEC = ROOT / "data" / "setup.json"
CONFIG_SKILL = ROOT / ".agent" / "skills" / "config" / "get_config.py"
WORKFLOWS = ROOT / ".agent" / "workflows"


def load_config_skill():
    if not CONFIG_SKILL.is_file():
        return None
    spec = importlib.util.spec_from_file_location("agent_config_skill", CONFIG_SKILL)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def version_tuple(text):
    m = re.search(r"(\d+)(?:\.(\d+))?(?:\.(\d+))?", text or "")
    return tuple(int(x) for x in m.groups() if x is not None) if m else ()


def check_program(item):
    exe = shutil.which(item["run"][0])
    if not exe:
        return False, "not found on PATH"
    try:
        r = subprocess.run([exe, *item["run"][1:]], capture_output=True, text=True, timeout=20)
        found = (r.stdout or r.stderr).strip().splitlines()[0] if (r.stdout or r.stderr).strip() else ""
    except (OSError, subprocess.TimeoutExpired) as e:
        return False, f"could not run ({e.__class__.__name__})"
    if item.get("min"):
        have, need = version_tuple(found), version_tuple(item["min"])
        if have < need:
            return False, f"{found} (needs {item['min']} or newer)"
    return True, found[:60]


def check_package(item):
    return (True, "importable") if importlib.util.find_spec(item["import"]) else (False, "not installed")


def config_status(cfg, name):
    """exists / blank fields, without ever returning a value."""
    if cfg is None:
        return {"exists": False, "error": "no config skill"}
    if hasattr(cfg, "status"):
        return cfg.status(name)
    if not cfg.exists(name):
        return {"exists": False}
    raw = cfg.get(name) or ""
    out = {"exists": True, "empty": not raw.strip()}
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            out["blank_fields"] = sorted(k for k, v in data.items() if v in ("", None, [], {}))
    except ValueError:
        pass
    return out


def check_config(cfg, item):
    st = config_status(cfg, item["name"])
    if not st.get("exists"):
        return False, "missing"
    if st.get("empty"):
        return False, "blank"
    blank = [f for f in item.get("fields", []) if f in st.get("blank_fields", [])]
    if blank:
        return False, f"blank: {', '.join(blank)}"
    note = "filled in"
    if item.get("warn_if_equals") and cfg is not None and hasattr(cfg, "check") \
            and cfg.check(item["name"], item["warn_if_equals"]):
        note = "still the default - worth changing"
    return True, note


def config_field(cfg, name, field):
    if cfg is None or not cfg.exists(name):
        return None
    try:
        return (json.loads(cfg.get(name) or "{}") or {}).get(field)
    except ValueError:
        return None


def check_service(cfg, item, offline):
    url = (config_field(cfg, item["config"], item.get("field", "base_url")) if item.get("config") else None) \
        or item.get("default_url")
    if not url:
        return False, "no address configured"
    if offline:
        return True, f"{url} (not checked: --no-network)"
    try:
        with urllib.request.urlopen(url.rstrip("/") + item.get("path", "/"), timeout=4):
            return True, f"answering at {url}"
    except urllib.error.HTTPError:
        return True, f"answering at {url}"
    except (urllib.error.URLError, OSError, ValueError):
        return False, f"not answering at {url}"


def workflow_list(names):
    out = []
    for n in names:
        f = WORKFLOWS / f"{n}.md"
        if not f.is_file():
            continue
        desc = ""
        m = re.match(r"^---\s*\n(.*?)\n---", f.read_text(encoding="utf-8", errors="replace"), re.S)
        if m:
            d = re.search(r"^description:\s*(.+)$", m.group(1), re.M)
            desc = d.group(1).strip().strip("'\"") if d else ""
        out.append({"name": n, "description": desc})
    return out


def run_checks(spec, offline=False):
    cfg = load_config_skill()
    results = []

    def add(group, item, ok, detail, label):
        required = item.get("required", True) if isinstance(item, dict) else True
        results.append({"group": group, "name": label, "ok": ok, "required": required, "detail": detail,
                        "hint": (item.get("hint") if isinstance(item, dict) else None) if not ok else None})

    for item in spec.get("programs", []):
        add("programs", item, *check_program(item), item["name"])
    for item in spec.get("packages", []):
        add("packages", item, *check_package(item), item["name"])
    for item in spec.get("configs", []):
        add("configs", item, *check_config(cfg, item), item["name"])
    for item in spec.get("files", []):
        ok = (ROOT / item["path"]).is_file()
        add("files", item, ok, "present" if ok else "missing", item["path"])
    for item in spec.get("services", []):
        add("services", item, *check_service(cfg, item, offline), item["name"])
    missing = [r["name"] for r in results if r["required"] and not r["ok"]]
    return {"ready": not missing, "missing_required": missing,
            "missing_optional": [r["name"] for r in results if not r["required"] and not r["ok"]],
            "checks": results, "main_workflows": workflow_list(spec.get("workflows", []))}


def main(argv=None):
    p = argparse.ArgumentParser(prog="check.py", description="Is this agent set up and ready to work?")
    p.add_argument("--spec", default=str(SPEC), help="checklist file (default data/setup.json)")
    p.add_argument("--json", action="store_true")
    p.add_argument("--no-network", action="store_true", help="do not contact the services")
    try:
        args = p.parse_args(argv)
    except SystemExit as e:
        return 2 if e.code not in (0, None) else 0
    try:
        with open(args.spec, encoding="utf-8") as f:
            spec = json.load(f)
    except FileNotFoundError:
        print(f"ERROR: no checklist at {args.spec}", file=sys.stderr)
        return 2
    except ValueError as e:
        print(f"ERROR: {args.spec} is not valid JSON: {e}", file=sys.stderr)
        return 2
    r = run_checks(spec, args.no_network)
    if args.json:
        print(json.dumps(r, indent=2))
    else:
        group = None
        for c in r["checks"]:
            if c["group"] != group:
                group = c["group"]
                print(f"{group}:")
            mark = "ok " if c["ok"] else ("MISSING" if c["required"] else "optional, not set")
            print(f"  [{mark}] {c['name']}: {c['detail']}" + (f"  -> {c['hint']}" if c["hint"] else ""))
        if r["main_workflows"]:
            print("main workflows:")
            for w in r["main_workflows"]:
                print(f"  {w['name']}: {w['description']}")
        print("READY" if r["ready"] else f"NOT READY: {', '.join(r['missing_required'])}")
        print("RESULT " + json.dumps({k: r[k] for k in ("ready", "missing_required", "missing_optional")}))
    return 0 if r["ready"] else 1


if __name__ == "__main__":
    sys.exit(main())
