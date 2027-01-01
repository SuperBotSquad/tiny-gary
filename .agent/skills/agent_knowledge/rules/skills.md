# Writing Skills

A skill is a tool: **what** an agent can do. A workflow is a recipe: **when and how** it
uses its tools. These rules say what a good skill looks like. They apply to every skill
you draft, review or are asked to promote. To find out where a draft lives and how it
gets installed, see `rules/development.md`.

## 1. One skill, one system

A skill wraps **one** service, app or purpose: a CRM, an ad platform, an image generator,
a video host. Name it after that system (`crm`, `google_ads`), not after the job one agent
happens to use it for (`match_customers`).

**Never bury one system inside another skill.** Say an agent runs ad campaigns and also
needs to look customers up in the CRM. If the CRM code goes inside the ads skill "because
we only need it once", the next agent that needs the CRM can't use it. It ends up copying
the code, and now two copies of CRM code drift apart with nobody watching either one.

Build two skills instead: `google_ads` and `crm`. Each one knows nothing about the other.

## 2. Combining systems: a skill that calls skills

Sometimes an agent really does need two systems working together, for example matching
ad conversions to CRM customers. There are two ways to do this:

- **A workflow**, when the glue is just steps: run this command, then that one, then check.
  This is the default.
- **A combining skill**, when the glue is real code (matching, merging, transforming) that
  the agent would otherwise have to write as a scratch script.

A combining skill is a skill in its own right, with these rules:
- It calls the other skills **through their documented command lines**. It never imports
  their code, reads their files or reaches into their folders.
- Its `SKILL.md` names the skills it needs, near the top.
- It holds only the glue. If code it needs belongs to one of the systems, that code goes
  into that system's skill (through the normal review), not into the combining skill.
- The base skills never know it exists. Nothing in `crm` or `google_ads` mentions it.

A combining skill can be specific to one agent. The skills it calls must stay universal.

## 3. Universal

Write every skill so that another agent could install it tomorrow and use it unchanged.
A skill does not mention:
- an agent's name, an operator's name, a company or a team member;
- another skill, a workflow, a project or another app (except a combining skill naming
  the skills it calls);
- paths inside one agent's folders (`projects/...`, `data/...`), or one agent's habits
  ("always save to ...", "our house style is ...");
- one machine's setup presented as fact. Hardware, install paths, server addresses and
  model lists belong in config, or in a "Requirements" / "Tested on" section that reads
  as a requirement, not a description of this computer.

**How one agent uses a skill is not part of the skill.** House style, defaults for one
channel, where this agent keeps its files, which tool it reaches for first: those go in
that agent's workflows or `data/` files.

### The agent's own apps

Some agents ship with their own apps: a review board, an editor or a dashboard that lives in the
agent's `apps/` folder and travels with it. The agent cannot really work without them.
These are a special case:
- **Every app the agent ships with gets its own skill**, one skill per app, covering
  everything the agent does in that app. That skill may name the app and the agent it belongs to,
  because they ship together.
- It follows every other rule here: talk to the app only through its documented API, and be
  command-line complete. Nothing requested in the app should need a scratch file.
- **One app per skill still holds.** The skill for app A does not carry code for app B, or
  for any outside service. It may call general-purpose skills through their command lines
  (it is then also a combining skill, section 2). For example, a review-board skill can run
  the image generator's command and file the result on the board.
- General-purpose skills (an image generator, a video host, a CRM) never mention the agent's
  own apps. The app's skill calls them, not the other way round.

## 4. Command-line complete

Everything an agent needs to do with the system is a command. **An agent using the skill
never has to write a script or a scratch file to get a job done.** If it would have to,
the skill is missing a command.

- **One command per job.** Each command also covers the checks that job needs.
- **Inputs:** flags for short values. Long text comes from a file or from stdin (`-`).
  Anything read from a file can also be given as a flag, and the other way round.
  Read text as UTF-8 on every operating system.
- **Outputs:** a short human-readable line, plus a machine-readable result (`--json`, or a
  final `RESULT {...}` line) carrying everything a caller needs for the next step.
- **Exit codes:** few, stable and documented in `SKILL.md` (for example: 0 done, 2 bad
  arguments, 3 not set up, 4 refused, 5 a problem the agent should report).
- **Changes are safe to try:** any command that changes, publishes or deletes something
  has a `--dry-run` that shows exactly what would happen, or makes the agent confirm.
- **Errors say what to do next:** "not signed in: run `tool.py auth`", never a bare
  stack trace or HTTP code.
- **Long jobs** can be started and collected later (submit, then status/collect), so
  nothing depends on one command staying open for an hour.

## 5. Config, credentials and safety

- Every setting and credential comes from the config skill at runtime (`rules/configs.md`).
  The skill documents the config names it reads. A missing config stops the command with
  a clear message. Never guess around it.
- A secret is never printed, logged or written to a file.
- Talk to a service or app **only through its documented API**, never its database,
  storage folders or browser UI.
- Ask for the smallest scope that does the job (`rules/security.md`).
- **The tool protects the target.** If the same skill can reach more than one account,
  channel or server, it checks which one it is about to act on, and refuses when that is
  not the one the agent asked for.

## 6. Layout

```
.agent/skills/<name>/
├── SKILL.md        # front matter (name, description), then: what it does, setup,
│                   # config names, every command with an example, outputs and exit
│                   # codes, limits and rules
├── SETUP.md        # optional: one-time human setup (accounts, keys, installs)
├── src/            # the command-line tools and their library code
└── tests/          # offline tests (fakes, no live service), run before promotion
```

`SKILL.md` describes the skill as it is now. History, bug stories and "as of" notes go
in the commit message or the review notes, not in `SKILL.md`.

## 7. Every skill is managed

- Every installed skill has an entry in `CAPABILITIES.md`.
- **Never add a skill unless a workflow knows how to use it.** A tool with no workflow is a
  power tool in a drawer: the agent has no idea when or how to pick it up safely.

## Checklist before asking for promotion

- [ ] Wraps one system. Nothing from another system is buried in it.
- [ ] Calls other skills only through their command lines, and only if it is a combining skill.
- [ ] No agent, operator, company, project, workflow or other-app names (a skill for the agent's own app may name that app and its agent). No machine-specific facts presented as given.
- [ ] Every job is one command. No job needs a scratch file. Long text from a file or stdin.
- [ ] Human output plus a machine-readable result. Exit codes documented.
- [ ] Dry run (or confirmation) for anything that changes, publishes or deletes.
- [ ] Settings and secrets only through the config skill. No secret in output.
- [ ] Acts only through documented APIs, and checks it is acting on the right target.
- [ ] `SKILL.md` matches the code. Offline tests pass.
- [ ] A workflow uses it, and `CAPABILITIES.md` lists it.
