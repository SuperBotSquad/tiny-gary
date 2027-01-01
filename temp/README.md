# Temp

Session-scoped scratch space. Default landing spot for anything you write
that isn't a deliberate, persistent output.

## Rules

- **Not storage.** Nothing in here is meant to last — don't treat it as
  storage.
- **Never delete directly.** Cleaning up moves files into `temp/trash/<date>/`
  first. Trash older than 90 days is deleted without asking; deleting anything
  younger needs the operator's approval.
- **Not for configs.** Never write a secret or credential here, even
  temporarily — use the config skill.
- **Not for projects.** Multi-step initiatives get their own folder under
  `projects/active/<name>/` (with its own `temp/` if the project needs
  scratch space of its own) — don't let project work pile up in the
  agent's general `temp/`.
- **Cross-agent handoffs:** files received from other agents land in
  `temp/from-{sender}/`.
