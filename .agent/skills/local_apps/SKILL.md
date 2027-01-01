---
name: local_apps
description: Checks whether the agent's own apps (SNN Studio, Voice Forge) are running and starts one when the operator asks. Never stops an app; does not manage ComfyUI.
---

# Local Apps Skill

The agent ships with two apps in `apps/`. This skill checks them and starts them.

| App | Key | Address | Needs |
|---|---|---|---|
| SNN Studio | `studio` | `http://127.0.0.1:3100` | Node.js 22+ |
| Voice Forge | `voice-forge` | `http://127.0.0.1:3200` | Python 3.12+, ffmpeg with librubberband |

```bash
python .agent/skills/local_apps/src/apps.py status
python .agent/skills/local_apps/src/apps.py start studio
python .agent/skills/local_apps/src/apps.py start voice-forge
```

`start` does nothing if the app already answers. Otherwise it runs the app's own start script in a separate window and waits for the app to answer. The first start installs dependencies and can take several minutes.

## When to start an app

- **When the operator asks**, directly ("start the Studio") or by asking for work that needs it ("put this in the Studio", "roughen that voice") while it is down. In the second case, say it is down and that you are starting it.
- **Never on your own initiative.** Not at the start of a session, not "to be ready".
- **Never stop or restart one.** Another agent or the operator may be using it. If an app is misbehaving, report it.
- **Only local apps.** If the config `snn-studio.json` points the Studio at another machine, it cannot be started from here; report that it is unreachable.

## ComfyUI

Not managed here. Check it with `python .agent/skills/comfyui/src/tools/generate.py status`. Starting it is the operator's job, and it is never restarted or stopped by the agent.
