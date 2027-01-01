---
name: setup_check
description: Checks whether the agent is set up and ready to work - programs and versions, Python packages, configs filled in (never showing a value), the operator's profile, services answering - and lists the agent's main workflows. Changes nothing. Run at the start of a session (the startup workflow).
---

# Setup Check Skill

One command reads the agent's checklist and reports what is ready and what is missing.

```bash
python .agent/skills/setup_check/src/check.py                 # the checklist in data/setup.json
python .agent/skills/setup_check/src/check.py --json          # only JSON
python .agent/skills/setup_check/src/check.py --no-network    # skip contacting services
python .agent/skills/setup_check/src/check.py --spec other.json
```

Exit codes: 0 ready, 1 something required is missing, 2 bad checklist or arguments.
Text output is a checklist (each missing item with its hint), the main workflows with their
descriptions, then one `RESULT {"ready", "missing_required", "missing_optional"}` line.

## The checklist (`data/setup.json`)

The agent's own data: what this agent needs. Every item is required unless it says `"required": false`.

```json
{
  "programs":  [{"name": "Python", "run": ["python", "--version"], "min": "3.12", "hint": "install Python 3.12+"}],
  "packages":  [{"name": "httpx", "import": "httpx", "hint": "pip install -r requirements.txt"}],
  "configs":   [{"name": "service.json", "fields": ["base_url"], "hint": "..."},
                {"name": "my-agent-passphrase.txt", "warn_if_equals": "change-this-phrase"}],
  "files":     [{"path": "data/profile.md", "hint": "say \"get started\""}],
  "services":  [{"name": "App", "config": "service.json", "field": "base_url", "path": "/health",
                 "default_url": "http://127.0.0.1:3000", "required": false}],
  "workflows": ["get-started", "make-a-video"]
}
```

- **configs** are checked through the config skill: present, not blank, and the named fields
  filled in. No value is ever printed. `warn_if_equals` compares (with the config skill's `check`)
  and only notes that a value is still the shipped default.
- **services** take their address from a config field, else `default_url`.
- **workflows** are listed with the `description` from their front matter; names that do not
  exist in this install are skipped.
