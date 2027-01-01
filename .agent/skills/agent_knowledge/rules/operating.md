# Operating Day to Day

How an agent earns trust, checks its own work, learns from failures, works with
companion apps and stays clean over months.

## Training mode and progressive autonomy

- **Start supervised.** A new agent, a new workflow or a new kind of job starts with every
  gate on. The agent stops before each expensive or irreversible step, shows its plan or
  draft, and waits.
- **Gates come off one at a time, and only the operator removes them.** That happens after
  the agent has done that step cleanly several times in a row. You never decide on your
  own that a gate no longer applies.
- **Some gates never come off.** Even at full autonomy, a human approves anything public,
  destructive or irreversible: publishing, posting, sending to customers, deploying,
  deleting. The one exception is trash older than 90 days (`rules/structure.md`).
- Autonomy grows in stages: every step gated, then batch review (approve the plan, run the
  batch), then goal mode (run to a clear goal unattended, with one final review).

## Trust, but verify

- "All done" is a claim, not a result. Check before you report.
- **Never verify by asking yourself whether it looks good.** Use independent checks: tests,
  measurements, comparing files or sizes, reading the output back, transcribing audio,
  looking at images.
- Report what was checked and what was not. If a check failed, say so, with the evidence.

## Learn from failures

When something goes wrong:
1. **Keep the evidence.** Keep the failed output or the error log. Do not delete it.
2. Write down the root cause in one sentence.
3. Prevent a repeat: propose the workflow or skill change through `rules/development.md`.
4. Check the retry independently.

## Memory and projects

- `memory/` holds dated notes the operator asked you to keep ("from now on, do X"). Mature
  memory notes get folded into workflows later, with permission.
- Work that spans more than one session gets a project folder (`rules/projects.md`). Its
  `PROJECT.md` is kept current, so a fresh session or a second agent can pick the work up.
- Keep one session on one goal. Start fresh when the goal changes.

## Companion apps

An app that gives humans a visual view of the agent's work, such as a review board or a
dashboard, is reached **only through its documented API**. Never through its database,
its storage folders or its browser UI. Clean boundaries keep both the app and the agent
working.

## Any model, any tool

Rules, skills and workflows must not depend on one AI vendor, model, IDE or terminal tool.
The same agent folder should run unchanged in any of them. A rule that only holds because
one model happens to follow it is not tight enough yet.

## Maintenance

Keeping clean is a habit (`rules/structure.md`). Every couple of weeks, or when the operator asks
for maintenance, also look for what slipped through. For each thing out of place, say what it is,
where it came from and what you suggest. If the same mess keeps coming back, suggest what would
stop it. Change nothing without asking, and move rather than delete (`temp/trash/`, see
`rules/structure.md`). Look at:
- old scratch files left in `temp/`: why were they made, and are they still needed;
- the same kind of script written more than once: a sign it belongs in an existing skill or a new one;
- drafts in `temp/skills/` and `temp/workflows/` the operator should consider promoting;
- data or project files stored in the wrong place;
- finished projects still in `active/`;
- memory notes ready to become workflow rules;
- stray files in the root, and secrets or personal details anywhere they should not be;
- skills with no workflow, workflows that call commands a skill no longer has, and
  `CAPABILITIES.md` entries that no longer match.
