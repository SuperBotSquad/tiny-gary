#!/usr/bin/env python3
"""
config - the one gateway for reading and writing config, disk-backed.

One approved config folder, one known location: the sibling of `.agent`
(i.e. `<root>/config/`). No searching, no walking the tree, no fallback.

Contract (any other backend, such as an encrypted vault, honors the same one,
so callers never change):

    get(name)        -> str    contents of the config, or "" if it doesn't exist
    set(name, value) -> None   write the config (atomic: temp file + replace)
    exists(name)     -> bool   whether the config is present

Command line:
    python .agent/skills/config/get_config.py get <name>        # print the contents
    python .agent/skills/config/get_config.py <name>            # same as get
    python .agent/skills/config/get_config.py exists <name>     # prints true / false
    python .agent/skills/config/get_config.py status <name>     # JSON: exists, blank fields (never values)
    python .agent/skills/config/get_config.py check <name> < candidate   # exit 0 if stdin matches
    python .agent/skills/config/get_config.py set <name> - < value       # value from stdin (preferred)
    python .agent/skills/config/get_config.py set <name> <value>         # value as an argument

`check` compares what it reads on stdin with the stored value without ever printing
either: use it for the passphrase ("compare, don't look up").

Names are plain file names (letters, digits, `.`, `_`, `-`); anything with a path
in it is refused, so nothing outside the config folder can be read or written.

Exit codes: 0 ok (check: match), 1 check: no match or no such config, 2 bad arguments.
"""

import hmac
import json
import os
import re
import sys
import tempfile

# --- The only knob. ---------------------------------------------------------
# Path to the approved config folder, RELATIVE TO THIS FILE'S FOLDER.
# This skill lives at `<root>/.agent/skills/config/`; the config folder lives
# at `<root>/config/`, the sibling of `.agent` - three levels up from here,
# then into `config`. Edit this ONLY if that layout ever changes.
CONFIG_DIR_RELATIVE_TO_HERE = os.path.join("..", "..", "..", "config")
# ---------------------------------------------------------------------------

_HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG_DIR = os.path.abspath(os.path.join(_HERE, CONFIG_DIR_RELATIVE_TO_HERE))
_NAME = re.compile(r"^[A-Za-z0-9_-][A-Za-z0-9._-]*$")


def _path(name):
    if not isinstance(name, str) or not _NAME.match(name) or ".." in name:
        raise ValueError(f"not a config name: {name!r} (plain file names only)")
    return os.path.join(CONFIG_DIR, name)


def get(name):
    """Return the contents of <config folder>/<name>, or '' if it doesn't exist."""
    path = _path(name)
    if not os.path.isfile(path):
        return ""
    with open(path, "r", encoding="utf-8") as f:
        return f.read()


def set(name, value):
    """Write `value` to <config folder>/<name>. Atomic: write a temp file in the
    same directory, then os.replace over the target, so a crash mid-write never
    leaves a half-written or empty config."""
    path = _path(name)
    directory = os.path.dirname(path)
    os.makedirs(directory, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=directory, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(value)
        os.replace(tmp, path)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def exists(name):
    """Whether <config folder>/<name> is present."""
    return os.path.isfile(_path(name))


def status(name):
    """What is filled in, never the values: {"exists", "empty", "fields", "blank_fields"}."""
    if not exists(name):
        return {"name": name, "exists": False}
    raw = get(name)
    out = {"name": name, "exists": True, "empty": not raw.strip()}
    try:
        data = json.loads(raw)
    except ValueError:
        return out
    if isinstance(data, dict):
        out["fields"] = sorted(data)
        out["blank_fields"] = sorted(k for k, v in data.items() if v in ("", None, [], {}))
    return out


def check(name, candidate):
    """True if `candidate` matches the stored value (surrounding whitespace ignored)."""
    if not exists(name):
        return False
    return hmac.compare_digest(get(name).strip().encode("utf-8"), candidate.strip().encode("utf-8"))


def _cli(argv):
    """Returns (output, exit_code)."""
    if not argv:
        return __doc__, 2
    verb, rest = argv[0], argv[1:]
    try:
        if verb == "set":
            if len(rest) != 2:
                return "usage: set <name> <value | ->\n", 2
            set(rest[0], sys.stdin.read() if rest[1] == "-" else rest[1])
            return "", 0
        if verb == "exists" and len(rest) == 1:
            return ("true" if exists(rest[0]) else "false"), 0
        if verb == "status" and len(rest) == 1:
            return json.dumps(status(rest[0])) + "\n", 0
        if verb == "check" and len(rest) == 1:
            ok = check(rest[0], sys.stdin.read())
            return ("match\n" if ok else "no match\n"), (0 if ok else 1)
        if verb == "get" and len(rest) == 1:
            return get(rest[0]), 0
        if len(argv) == 1:                 # bare `<name>`: a get, for backward compatibility
            return get(verb), 0
    except ValueError as e:
        return f"ERROR: {e}\n", 2
    return "usage: get|exists|status|check|set <name> ...\n", 2


if __name__ == "__main__":
    text, code = _cli(sys.argv[1:])
    (sys.stdout if code != 2 else sys.stderr).write(text)
    sys.exit(code)
