# Writing Workflows

A workflow is a markdown playbook: the exact steps the agent follows every time it does
a certain job. Skills are the tools. Workflows say when to pick up each tool, in what order,
and how to check the result.

## Rules

- **One job per workflow, with one clear pass/fail check.** Do not write a five-page
  mega-prompt. A workflow that does many things is several workflows.
- **Stack them.** A top-level workflow calls smaller workflows, which call skills.
  For example, `publish-report` calls `build-report`, which calls `qa-report`, which runs
  the skill commands underneath. Build each piece once and reuse it. When one step
  misbehaves, fix that one small workflow, not the whole chain.
- **Steps run skill commands, never improvised scripts.** If a step needs code that no
  skill provides, the skill is missing a command (`rules/skills.md`). Draft that change.
  Don't write the code inline in the workflow.
- **Name the exact command and flags** for each step, so two agents following the same
  workflow do the same thing.
- **Checks are independent.** A check is a test, a measurement, a file comparison or a
  human look. It is never the agent asking itself whether the work looks good
  (`rules/operating.md`).
- **Gate what is expensive, public, destructive or irreversible.** Mark the step where the
  agent stops for the operator: before a long or costly run, before anything public
  (publishing, posting, sending, deploying), and before deleting (except trash older than
  90 days, `rules/structure.md`).
- **Say where output goes.** Project work goes in the project's folder and its own `temp/`
  (`rules/projects.md`).
- **Agent-specific knowledge belongs here, not in skills.** House style, default settings
  and "which tool first" are workflow content. That keeps skills universal.
- **Name:** kebab-case `.md` in `.agent/workflows/`.

## Missing workflows

When a task has no workflow, plan it as a temporary workflow in `temp/workflows/` first,
following `rules/structure.md`. That rule includes telling the operator you created it.
If the same temporary workflow is needed twice, propose making it permanent
(`rules/development.md`).
