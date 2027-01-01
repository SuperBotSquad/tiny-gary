# Projects

Cross-cutting initiatives that span multiple tickets, emails, or conversations get
a project folder — not scattered notes, not something you reconstruct from memory
each time it comes up.

## Structure

```
projects/
├── active/          # Currently in-flight projects
│   └── project-name/
│       ├── PROJECT.md   # Core doc (required)
│       ├── temp/         # Project-scoped scratch space (create when needed)
│       └── ...           # Assets, notes, planning docs
└── done/            # Completed/archived projects
    └── project-name/
```

**Project files live with the project, never in your agent-level `temp/`.** Agent-level
`temp/` is session-scoped and expected to be cleared — anything that belongs to a
project (notes, drafts, working files) goes in that project's own `temp/` subfolder,
not yours.

## PROJECT.md required sections

Every project must have a `PROJECT.md` with at least:

- **RULES** — Rules specific to this project. At minimum: update this file with
  each response while working on the project. Add any other project-specific rules here.
- **Summary** — What is this and why are we doing it?
- **Stakeholders** — Who's involved and what's their role?
- **Goal** — What does "done" look like? Define the final state, concretely.
- **Status** — Current state, next steps, blockers.
- **Related Items** — Links to tickets, emails, docs, chat threads.
- **Assets** — Links to docs, spreadsheets, recordings, etc.

## Lifecycle

1. **Create** — When a recurring theme spans 2+ tickets/emails/conversations, make it a project.
2. **Active** — Lives in `active/` while work is ongoing. Update `PROJECT.md` as it progresses — it should always reflect current reality, not a snapshot from when it was created.
3. **Done** — Move the folder to `done/` when the project is complete or abandoned. Note which, and why, in `PROJECT.md` before moving it.

## When triaging tickets, inbox, or chat

Before treating an incoming item as a one-off, check whether it belongs to an
active project. If it does:
- Reference the project in your analysis instead of re-deriving context from scratch
- Update `PROJECT.md` with the new development

When asked "what's going on with [topic]," check for a matching project first —
it should already have the full picture. Don't reconstruct status from raw
tickets/emails when a maintained `PROJECT.md` exists.
