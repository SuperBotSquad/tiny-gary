"""
apps.py - check whether the agent's own local apps are running, and start one when asked.

    python .agent/skills/local_apps/src/apps.py status
    python .agent/skills/local_apps/src/apps.py start studio
    python .agent/skills/local_apps/src/apps.py start voice-forge

The apps live in the agent's `apps/` folder:
    studio        SNN Studio     apps/snn-studio     http://127.0.0.1:3100
    voice-forge   Voice Forge    apps/voice-forge    http://127.0.0.1:3200

`start` does nothing if the app already answers. Otherwise it launches the app's own start
script in a separate window and waits until the app answers. The first start installs the
app's dependencies and can take several minutes.

This command never stops or restarts an app, and it does not manage ComfyUI
(check that with `generate.py status`; starting ComfyUI is the operator's job).

Exit codes: 0 running, 1 not running / did not come up, 2 bad arguments.
"""
import argparse
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", ".."))

APPS = {
    "studio": {
        "name": "SNN Studio",
        "dir": os.path.join(ROOT, "apps", "snn-studio"),
        "health": "http://127.0.0.1:3100/",
        "url": "http://127.0.0.1:3100",
        "needs": "Node.js 22 or newer",
        "posix": "[ -d node_modules ] || npm install --no-audit --no-fund; "
                 "[ -f .env ] || node first-run.mjs; npx prisma db push; npm run dev",
        "first_start_wait": 600,
    },
    "voice-forge": {
        "name": "Voice Forge",
        "dir": os.path.join(ROOT, "apps", "voice-forge"),
        "health": "http://127.0.0.1:3200/api/health",
        "url": "http://127.0.0.1:3200",
        "needs": "Python 3.12 or newer and ffmpeg (with librubberband)",
        "posix": "[ -x .venv/bin/python ] || (python3 -m venv .venv && .venv/bin/python -m pip install -q -r requirements.txt); "
                 ".venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 3200",
        "first_start_wait": 600,
    },
}


def is_up(app):
    try:
        with urllib.request.urlopen(app["health"], timeout=4):
            return True
    except urllib.error.HTTPError:
        return True  # it answered; that is enough to know it is running
    except OSError:
        return False


def start(key):
    app = APPS[key]
    if is_up(app):
        print(f"{app['name']} is already running at {app['url']}.")
        return 0
    if not os.path.isdir(app["dir"]):
        print(f"{app['name']} is not installed here: {app['dir']} does not exist.")
        return 1
    print(f"Starting {app['name']} (needs {app['needs']}) ...", flush=True)
    if os.name == "nt":
        # Its own window, so the operator can see it and close it.
        subprocess.Popen(["cmd", "/c", "start", app["name"], "cmd", "/c", "run.bat"], cwd=app["dir"])
    else:
        log = open(os.path.join(app["dir"], "start.log"), "ab")
        subprocess.Popen(["sh", "-c", app["posix"]], cwd=app["dir"], stdout=log, stderr=log, start_new_session=True)
    deadline = time.time() + app["first_start_wait"]
    while time.time() < deadline:
        time.sleep(3)
        if is_up(app):
            print(f"{app['name']} is running at {app['url']}.")
            return 0
    print(f"{app['name']} did not answer within {app['first_start_wait'] // 60} minutes. "
          f"Look at its window (or {os.path.join(app['dir'], 'start.log')}) for the error.")
    return 1


def main(argv=None):
    p = argparse.ArgumentParser(description="Check or start the agent's local apps.")
    sub = p.add_subparsers(dest="command", required=True)
    sub.add_parser("status", help="Which apps are running")
    s = sub.add_parser("start", help="Start one app if it is not running")
    s.add_argument("app", choices=sorted(APPS))
    args = p.parse_args(argv)
    if args.command == "status":
        all_up = True
        for key, app in APPS.items():
            up = is_up(app)
            all_up = all_up and up
            print(f"{key:12} {'running' if up else 'NOT running':12} {app['url']}")
        return 0 if all_up else 1
    return start(args.app)


if __name__ == "__main__":
    sys.exit(main())
