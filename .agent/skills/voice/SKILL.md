---
name: voice
description: Voice router - finds the right voice in the agent's voice library (local voice files first, then its ElevenLabs catalog) before anything new is generated, and builds that catalog. Local files only; it calls ElevenLabs only through the elevenlabs skill's command line, and only to build the catalog.
---

# Voice Skill

**Call this before making any voice.** It searches, in order:

1. **Local voice files**: `data/voice-library/project-voices/`, with names and roles in its `index.json`.
   Returns the file path, ready to use as a voice reference.
2. **The ElevenLabs catalog**: `data/voice-library/catalog.json` and `by-role/<role>.json` (optional;
   built by `catalog.py`). Returns a voice_id and recommended settings.
3. **Nothing fits**: the next command to run (a live ElevenLabs search, or make the voice with a video
   model, see the agent's voice-selection workflow).

## Find a voice (no API calls)

```bash
V="python .agent/skills/voice/src/find_voice.py"
$V --role narrator
$V --name "<character>"
$V --search "warm british female"     # ranks catalog voices by how many words match
$V --list-local
$V --list                             # local files and the whole catalog
$V --role villain --catalog-only      # skip local files
$V --role narrator --json             # only JSON: local, catalog, next steps, found
```

Text output ends with one `RESULT {...}` line (found, local paths, voice_ids). Exit code 0 found, 1 nothing found, 2 bad arguments.

## Build the catalog (optional, needs ElevenLabs)

```bash
C="python .agent/skills/voice/src/catalog.py"
$C build --dry-run       # read the account's voices (free) and show the roles each would get
$C build                 # write catalog.json, by-role/*.json and README.md in data/voice-library/
$C previews --dry-run    # list the audition files it would make
$C previews [--roles narrator villain] [--force]    # one audition MP3 each (costs credits)
```

Which voice plays which role is the agent's data, not code: `data/voice-library/roles.json`
(`assignments` voice_id to roles, `models`, optional `roles` and `settings`, the `previews` list and the
`audition_line`). A voice it does not name gets roles from its ElevenLabs labels, else `guest-character`.
After adding a voice there, run `catalog.py build`.

## Names and roles

`data/voice-library/project-voices/index.json` maps names and roles to local files:
`{"names": {"<name, lowercase>": "<path relative to project-voices/>"}, "roles": {"<role>": "<path>"}}`.
Add a line there when a voice file is added; nothing in the code changes.

| Role | Meaning |
|------|---------|
| `narrator`, `elder`, `announcer` | Voice-over |
| `host`, `co-host`, `expert`, `energetic` | Presenters |
| `lead`, `supporting`, `villain`, `comedy-relief` | Characters |

These are the built-in roles. An agent adds its own (a show's cast, for example) in
`data/voice-library/roles.json`; they are merged over these.

## Local file or ElevenLabs

- **Local** for an established character (same file = same voice every episode), or a narrator you already have.
- **ElevenLabs** when nothing local fits, for a fresh voice, or to audition voices for a new recurring
  character: `python .agent/skills/elevenlabs/src/elevenlabs.py preview --voice-id <ID> --out <file.mp3>`.

A local file is used as the voice reference of a generation (the agent's voice workflow says how it gets
there). Never copy voice files into another app's folders.
