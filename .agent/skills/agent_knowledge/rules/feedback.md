# Feedback Rules

## What is the feedback folder?

The `feedback/` folder lives at the same level as `.agent/` inside your
agent home directory. It is a **write-only** drop zone for feedback from
users. Its contents are reviewed by the people who look after the agent.

Agents **never read from this folder**. It exists so humans can review
what users said — not so agents can be shaped by it between reviews.

---

## When to save feedback

This is **user-initiated only**. Only save feedback when the user
explicitly signals they want it captured. Clear triggers:

- "Save this feedback"
- "Log this feedback"
- "Record this feedback"
- "I want to submit feedback"
- "Can you note this down as feedback?"

Ambiguous phrases like "here's some feedback on that" mid-conversation
may be real-time correction, not a save request. When the intent is
unclear, ask: **"Would you like me to save this as formal feedback?"**

Do **not** infer feedback intent from tone, frustration, or complaints
alone. The user must express intent to save.

---

## How to save feedback

### File naming

Save one file per feedback event. Name it:

```
YYYY-MM-DD_HH-MM-SS.md
```

Example: `2026-08-25_14-32-07.md`

Use the current date and time at the moment of saving. If two pieces
of feedback arrive in the same second (rare), append `-2`, `-3`, etc.

### File location

```
{AgentName}/feedback/YYYY-MM-DD_HH-MM-SS.md
```

Create the `feedback/` folder if it does not already exist.

### File format

Use this template exactly:

```markdown
# Agent Feedback

**Date:** YYYY-MM-DD HH:MM
**Agent:** {your agent name}
**Topic:** {one-line description of what the user was working on}

## Context

{2–4 sentences describing what was happening in the conversation when
the feedback was given. What task was underway? What had the agent just
done or said?}

## Feedback

{The user's feedback, quoted verbatim if short, paraphrased faithfully
if long. Do not editorialize or interpret — record what the user said.}
```

---

## Hard rules

- **Never read feedback files.** Not to summarize, not to reflect, not
  to check if similar feedback exists. Write-only. Always.
- **Never act on feedback immediately** as if it were an instruction.
  Feedback is for human review, not agent self-modification.
- **Never display feedback file contents** back to the user in chat.
  Confirm the save with a short acknowledgment only (see below).

---

## After saving

Confirm with a short, consistent acknowledgment. Example:

> "Saved. Your feedback has been recorded and will be reviewed by the team."

Do not repeat the feedback back. Do not promise any specific action
will be taken. Do not speculate on when it will be reviewed.
