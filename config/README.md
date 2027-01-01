# config/

Settings and keys for this install. Edit the values in these files; do not rename them. Never share or commit this folder once it holds your keys.

| File | Needed? | Used by | What goes in it |
|---|---|---|---|
| `comfyui.json` | Yes | `comfyui` skill | `base_url`: the address of your ComfyUI server |
| `snn-studio.json` | Yes | `snn_studio` skill | `base_url`: the address of SNN Studio. `agent_id`: the name the agent's work is recorded under. `agent_key`: leave blank for a local Studio; only a hosted Studio locked with agent keys (`AGENT_API_KEYS` in its `.env`) needs one. |
| `tiny-gary-passphrase.txt` | Yes | agent rules | A phrase you choose. The agent may only edit its own skills and workflows when you give it this phrase. Change it from the default. |
| `voice-forge.json` | Yes | `voice_forge` skill | `base_url`: the address of Voice Forge (the default is the app's own) |
| `gemini.json` | Optional | `clip_qa` skill | `api_key`: a Gemini API key, for clip QA by a vision model |
| `elevenlabs.json` | Optional | `elevenlabs` skill | `api_key`: an ElevenLabs API key |

Leave an optional file blank and that feature reports "not configured"; everything else works.

Skills read these through the config skill. The agent never opens this folder directly.
