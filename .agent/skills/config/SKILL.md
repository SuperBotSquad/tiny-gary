---
name: config
description: The one gateway for settings and keys - read, write, check and compare config files in the agent's config folder (the sibling of .agent). Every skill reads its settings through this; the agent never opens the config folder itself.
---

# Config Skill

> The single, deterministic gateway for config. One approved config folder, one known
> location: no searching, no fallback, no guessing.

**This is the default, starter backend:** plain files in `<root>/config/`. It keeps keys out of
the code and out of git, but it does not encrypt or lock anything. For real secrets on a shared
or exposed machine, install a locking or encrypted config backend (a vault) that honors the same
contract below; no other skill changes.

## Commands

```bash
C="python .agent/skills/config/get_config.py"

$C exists service.json                 # true / false
$C status service.json                 # {"exists": true, "empty": false, "fields": [...], "blank_fields": [...]}
$C get service.json                    # print the contents (only when a value is really needed)
$C check my-agent-passphrase.txt < phrase.txt    # "match" (exit 0) or "no match" (exit 1); prints neither value
$C set service.json - < settings.json        # write from stdin (keeps values out of the command line)
$C set service.json '{"base_url": "http://127.0.0.1:3000"}'
```

- **`status`** tells what is filled in without showing any value: use it to check setup.
- **`check`** is how the passphrase is verified: the operator's phrase goes in on stdin and is
  compared with the stored one. Never `get` the passphrase.
- **`set`** follows the agent's rules for changing configs (`agent_knowledge` `rules/configs.md`).
- Names are plain file names; anything with a path in it is refused.
- Exit codes: 0 ok (`check`: match), 1 `check`: no match or no such config, 2 bad arguments.

## From Python (inside a skill)

```python
spec = importlib.util.spec_from_file_location("config", "<skills>/config/get_config.py")
# get(name) -> str ("" if missing), set(name, value), exists(name) -> bool, status(name), check(name, candidate)
```
`config.py` beside it offers the same calls for skills that `import config` (its `get` raises
`FileNotFoundError` for a missing config).

## The one knob

The relative path to the config folder is a single variable at the top of `get_config.py`:
`CONFIG_DIR_RELATIVE_TO_HERE = "../../../config"`. Anchored to the skill's own folder, so it
resolves the same from anywhere. Edit it only if the config folder moves relative to the skill.
