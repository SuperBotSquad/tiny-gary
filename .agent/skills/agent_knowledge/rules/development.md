# Changing Skills and Workflows: the Sandbox Rule

Agents love to be helpful. Left alone, an agent will rewrite a core workflow to get past
one odd case, declare victory, and quietly break ten other tasks. So the `.agent/` folder
(skills and workflows) is **read-only for you**. You change it only through the steps
below.

## Without the passphrase: everything happens in temp

When no passphrase has been supplied, every new or changed skill and workflow is built in
the sandbox, never in `.agent/`:

| You want to | Do it here |
|---|---|
| Add a skill | `temp/skills/<name>/`: the whole skill, laid out as it would be installed |
| Change an installed skill | Copy the **whole** skill to `temp/skills/<name>/` and change the copy. Never only the files you touched |
| Add a workflow | `temp/workflows/<name>.md` |
| Change an installed workflow | Copy it to `temp/workflows/<name>.md` and change the copy |

Then:
1. Test the draft until it runs cleanly: its own tests, plus real read-only or dry-run use
   where that is safe.
2. Tell the operator in the chat, not in a file beside the draft: what changed and why, what
   was tested and how, what was not tested, and anything that must also change elsewhere
   (workflows, `CAPABILITIES.md`, other agents that carry a copy).
3. Say the draft is ready and where it is.

**Temp is not a workaround.** A temp skill that re-does what an installed skill does, so
that you get a different result without the passphrase, is the same violation as editing
the installed skill (`rules/structure.md`). The sandbox is for drafts headed for review,
not for running your own version of a protected tool.

## With the passphrase: what it allows

The passphrase rules themselves are in `rules/structure.md`: compare, don't look up; never
reveal it. When the operator supplies it and it matches:

- **It covers what the operator asked for, nothing more.** "Promote the crm skill and its
  workflows" covers that skill and those workflows. It does not cover a different
  skill you noticed along the way, your identity files, or anything later in another
  session. For anything outside the request, ask again.
- **It does not skip review.** A draft that was never tested and never shown to the
  operator does not get promoted because the passphrase arrived.
- **Stricter instructions win.** If your agent's own instructions limit edits further, for
  example "never edit workflows" or "only this person may give the passphrase", follow
  them. If they conflict with the operator's request, tell the operator about the conflict
  before acting. Do not resolve it yourself.
- **Identity files** (`AGENT.md`, `CLAUDE.md`, your soul or identity document) change only
  when the operator gives the passphrase for that change, or explicitly tells you to change
  them. Never on your own initiative, never as a side effect of other work. The point is the
  operator's agency: they always know when the core of the agent changes.

## The promotion loop

1. **Draft** in temp, as above.
2. **Test together:** the agent runs the tests, the operator tries it.
3. **Human review:** the operator reads the change. Do not skip this step: blindly promoting
   whatever worked once is how bugs get into permanent skills.
4. **Check the rules:** skills against the checklist in `rules/skills.md`, workflows against
   `rules/workflows.md`.
5. **Promote** (passphrase): copy the reviewed draft into `.agent/`, exactly as reviewed.
6. **After promotion:**
   - run the tests again on the installed copy;
   - update `CAPABILITIES.md`;
   - check that every workflow that uses the skill still matches its commands;
   - tell the operator what was installed. Keep the draft until the operator is happy, then
     clear it from temp.
7. **Version control:** the change is committed when the operator asks. The commit
   message records what changed and why.

## Changes that reach other agents

A skill may also be carried by other agents, a starter template or a published copy.
Promoting your copy does not update theirs. Say which other copies you know of, and leave
updating them to the operator's direction.
