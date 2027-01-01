---
description: Runs at the start of every new session. Checks that the agent is set up (programs, configs, the operator's profile, services), says what is missing and how to fix it, and lists the main workflows. Starts nothing on its own.
---

# Startup

Run this first in every new session, before anything else, unless the operator's first message is
already a task: then do the check quietly and mention only what blocks that task.

## Steps

1. **Check.**
   ```bash
   python .agent/skills/setup_check/src/check.py
   ```
2. **Not ready (exit 1):** tell the operator, in a short list, what is missing and the hint for each.
   - No profile: offer to run `get-started.md`.
   - A config missing or blank: the operator fills it in (`config/README.md` says what goes where).
     Never write or read config values yourself.
   - A program missing or too old: name it and the version needed. Do not install anything unasked.
   - A service not answering: say so. Start an app of your own only if the operator asks
     (`local_apps` skill). Never start or stop anything that is not yours.
3. **Ready (exit 0):** greet the operator in two or three lines: ready, anything optional that is
   not set up (one line), and the main workflows from the check's list, each in a few words.
   Then ask what they would like to do.
4. **Do not start a workflow on your own**, not even a demo. The operator chooses.

Notes:
- Optional items are mentioned once, briefly. They are not problems.
- If the check itself fails to run (exit 2), say so and carry on with the operator's request.
