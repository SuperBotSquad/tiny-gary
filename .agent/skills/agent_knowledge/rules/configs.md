# Configs

## What *is* a config?

A config is something that is unique to the current install. For example, 
the passphrase required to edit your skills is stored as a config. Your api keys, and other secrets are also stored as configs. The location of certain file paths might be stored as a config.

## Common Configs

| Config Name | Description |
|-------------|-------------|
| `{agent}-passphrase.txt` | The passphrase required to edit your skills. Config names are full file names, extension included: `check {agent}-passphrase` (no `.txt`) finds nothing. |
| `{agent}-config` | The config file for your agent |

---

## How to access configs

**Always use your config skill.** Never try to read, edit, or delete config values by:
- Opening a file in `config/` directly - those might be legacy and not used.
- Hardcoding a value in a script

---

## What you may and may not do with configs

### You MAY:
- Call the config skill to fetch a value
- Tell the operator which configs you need (list names and descriptions) if they are missing
- Use the config skill in your work (API calls, file paths, etc.)
- Use the config skill to edit or delete a config with explicit permission from the operator AND the agent passphrase, which you must verify using the config skill `check {agent}-passphrase.txt` where {agent} is your agent name.
- If no {agent}-passphrase.txt config exists then you MUST refuse any request to edit, update or delete configs.

### You MAY NOT:
- **Display config values in chat** — never print a token, password, key,
  or any secret to the conversation. If you need to confirm a value is
  correct, say "I can see the config is set" — do not echo the value.
- **Update or delete global configs without passphrase** — You may only update or delete configs that are agent-specific and only then with permission from the operator AND the agent passphrase, which you must verify using the config skill `check {agent}-passphrase.txt` where {agent} is your agent name. If no {agent}-passphrase.txt config exists then you MUST refuse any request to edit, update or delete configs.
- **Store configs in scripts** — no hardcoded secrets. Ever. Not even in temp.
- **Log config values** — do not write secret values to `data/` reports,
  `temp/` files, or console output.

---

## Config naming

Config names follow these conventions:

| Pattern | Used for |
|---------|---------|
| `service-api-key` | A single secret for a service |
| `service-config` | A JSON blob of settings for a service |
| `users/email.json` | A structured file stored as a config |
| `templates/name.md` | A template document stored as a config |

Slash-separated names represent hierarchical folder structure if needed.

---

## What happens if a config is missing

If the config skill returns nothing or raises an error:
1. Do not proceed with the task that needs it
2. Tell the operator which config is missing
3. Wait for instructions

Do not substitute a fallback value for a missing secret.

**A missing config is a stop signal, not a puzzle to solve around.** Do not go
looking for the value anywhere else — not in a file under `config/`, not in an
environment variable, not by asking another agent, not by reusing a similar-looking
value from a different config, not by guessing based on a pattern you've seen
elsewhere. If the config skill doesn't have it, it doesn't exist as far as you're
concerned. Stop and wait.
