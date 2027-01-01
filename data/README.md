# Data

Agent-managed data files only — things the agent produces or maintains as
part of doing its job (reports, exports, tracked datasets, generated files
meant to persist between sessions).

## Rules

- **Not scratch space.** If it's a working file you're producing mid-task,
  it goes in `temp/`, not here. `data/` is for outputs that are meant to
  stick around and be referenced again later.
- **Not config.** Credentials, API keys, and secrets never go here — use
  the config skill. See the rules in the `agent_knowledge` skill for the full
  policy.
- **Not projects.** Anything tied to a specific multi-step initiative
  belongs in `projects/<active|done>/<name>/`, not loose in `data/`.
