"""
Generate with the comfyui skill and file the results in SNN Studio: the `generate` and `collect`
commands of studio.py, and the comfyui recipe -> Studio recipe mapping used by `stage --recipe`.

The comfyui skill knows nothing about the Studio. This module calls its command line
(`comfyui/src/tools/generate.py ... --json`) and does the Studio half here:

  - `--input key=asset:<id>`: download the asset, hand comfyui the local file, remember the id
  - stage each output on a beat with its recipe (input asset ids included), resolve the plan
  - long renders: a Studio ticket keeps the staging details until `collect`
"""

import json
import os
import subprocess
import sys

SKILL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# The comfyui skill sits beside this one (.agent/skills/comfyui).
COMFY_GENERATE = os.path.join(os.path.dirname(SKILL_DIR), "comfyui", "src", "tools", "generate.py")
# <agent root>/.agent/skills/snn_studio -> three levels up is the agent root (same default as comfyui)
DEFAULT_OUT = os.path.join(os.path.abspath(os.path.join(SKILL_DIR, "..", "..", "..")), "temp", "comfy-out")

EXIT_NOT_FINISHED = 3
ERR_TAIL = 4000  # an execution error can print megabytes; keep the end


class RunError(Exception):
    def __init__(self, message, code=1):
        super().__init__(message)
        self.code = code


# --- recipe mapping ---------------------------------------------------------------

def studio_recipe(comfy, input_asset_ids=None):
    """Map a comfyui .recipe.json (neutral keys) to the Studio's asset recipe fields."""
    params = {"workflow": comfy.get("workflow")}
    for key, name in (("fields", "fields"), ("inputs", "comfyInputs"), ("prompt_id", "promptId"),
                      ("label", "label")):
        if comfy.get(key) is not None:
            params[name] = comfy[key]
    seed = comfy.get("seed")
    recipe = {
        "sourceType": "generated",
        "generatorModel": comfy.get("model") or comfy.get("workflow"),
        "prompt": comfy.get("prompt"),
        "negativePrompt": comfy.get("negative_prompt"),
        "seed": None if seed is None else str(seed),
        "inputAssetIds": list(input_asset_ids) if input_asset_ids else None,
        "paramsJson": params,
    }
    return {k: v for k, v in recipe.items() if v is not None}


def load_recipe_file(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# --- tickets (long renders) ---------------------------------------------------------

def ticket_path(out_dir, prompt_id):
    return os.path.join(out_dir, "_studio", f"{prompt_id}.json")


def write_ticket(out_dir, ticket):
    path = ticket_path(out_dir, ticket["promptId"])
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(ticket, f, indent=2)
    return path


def read_ticket(out_dir, prompt_id):
    path = ticket_path(out_dir, prompt_id)
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


# --- running comfyui ------------------------------------------------------------------

def run_comfy(args):
    """Run the comfyui CLI with --json. Returns (exit code, parsed JSON or None, stderr text)."""
    if not os.path.isfile(COMFY_GENERATE):
        raise RunError(f"The comfyui skill is not installed beside snn_studio ({COMFY_GENERATE}).")
    proc = subprocess.run([sys.executable, COMFY_GENERATE, *args, "--json"],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)  # stdin inherited: --prompt-file -
    err = proc.stderr.decode("utf-8", "replace")
    try:
        data = json.loads(proc.stdout.decode("utf-8", "replace")) if proc.stdout.strip() else None
    except ValueError:
        data = None
    return proc.returncode, data, err


def comfy_failed(code, err):
    tail = err.strip()[-ERR_TAIL:]
    return RunError(f"comfyui exited {code}." + (f"\n{tail}" if tail else ""), code or 1)


def resolve_inputs(st, inputs, out_dir):
    """--input values: asset:<id> is downloaded to out_dir/_inputs; local paths pass through.
    Returns (comfyui --input args, input asset ids)."""
    args, asset_ids = [], []
    for item in inputs or []:
        if "=" not in item:
            raise RunError(f"--input expects key=<path or asset:id>, got {item!r}", 2)
        key, src = item.split("=", 1)
        if src.startswith("asset:"):
            asset_id = src[len("asset:"):]
            asset = st.get(f"/api/assets/{asset_id}")
            local = os.path.join(out_dir, "_inputs", f"{asset['id']}_{asset['name']}")
            if not os.path.isfile(local):
                st.download(asset, local)
            asset_ids.append(asset["id"])
            src = local
        args += ["--input", f"{key}={src}"]
    return args, asset_ids


def stage_outputs(st, result, stage, input_asset_ids):
    """Upload each output with its recipe and put it on the beat as an unselected take."""
    _, _, project_id = st.beat_context(stage["beat"])
    staged = []
    recipes = result.get("recipes") or []
    for i, path in enumerate(result.get("outputs") or []):
        comfy = load_recipe_file(recipes[i]) if i < len(recipes) else (result.get("recipe") or {})
        meta = studio_recipe(comfy, input_asset_ids)
        res = st.upload(path, projectId=project_id, **meta)
        asset = res["asset"]
        rating = stage.get("rating") or (None if stage["tag"] == "reference" else "needs_review")
        take = st.add_take(stage["beat"], asset["id"], tag=stage["tag"], label=stage.get("label"),
                           isActive=False, rating=rating)
        staged.append({"file": path, "assetId": asset["id"], "takeId": take["id"],
                       "takeNumber": take["takeNumber"], "deduplicated": res.get("deduplicated")})
    resolved = None
    if stage.get("plan") and staged:
        resolved = st.resolve_comment(stage["plan"])["id"]
    return staged, resolved


# --- commands --------------------------------------------------------------------------

def generate(st, args, extra):
    """studio.py generate: run a comfyui workflow, then stage the outputs on a beat."""
    if args.beat and not args.tag:
        raise RunError("--beat needs --tag", 2)
    if args.tag and not args.beat:
        raise RunError("--tag needs --beat", 2)
    if args.plan and not args.beat:
        raise RunError("--plan needs --beat (the plan is resolved when the outputs are staged)", 2)
    out_dir = os.path.abspath(args.out_dir or DEFAULT_OUT)
    input_args, asset_ids = resolve_inputs(st, args.input, out_dir)
    comfy_args = ([args.workflow_name] if args.workflow_name else []) + list(extra) + input_args
    comfy_args += ["--out-dir", out_dir]
    if args.label:
        comfy_args += ["--label", args.label]
    if args.no_wait:
        comfy_args.append("--no-wait")

    code, data, err = run_comfy(comfy_args)
    if code != 0 or data is None:
        raise comfy_failed(code, err)

    stage = {"beat": args.beat, "tag": args.tag, "label": args.label, "plan": args.plan,
             "rating": args.rating} if args.beat else None
    if args.no_wait:
        ticket = {"promptId": data["promptId"], "outDir": out_dir, "stage": stage,
                  "inputAssetIds": asset_ids, "state": "submitted"}
        write_ticket(out_dir, ticket)
        return {"promptId": data["promptId"], "state": "submitted", "outDir": out_dir,
                "next": f"studio.py collect {data['promptId']}" +
                        ("" if out_dir == os.path.abspath(DEFAULT_OUT) else f' --out-dir "{out_dir}"')}

    result = {"promptId": data["promptId"], "outputs": data.get("outputs", []),
              "recipes": data.get("recipes", []), "inputAssetIds": asset_ids or None}
    if stage:
        result["staged"], result["planResolved"] = stage_outputs(st, data, stage, asset_ids)
    else:
        result["next"] = "not staged: studio.py stage --beat <beat> --tag <tag> --file <output> --recipe <output>.recipe.json" + \
                         (f" --inputs {','.join(asset_ids)}" if asset_ids else "")
    return result


def collect(st, args):
    """studio.py collect: finish a --no-wait run: download (comfyui), then stage (Studio)."""
    out_dir = os.path.abspath(args.out_dir or DEFAULT_OUT)
    ticket = read_ticket(out_dir, args.prompt_id)
    if ticket and ticket.get("state") == "staged":
        return ticket["result"]
    comfy_args = ["collect", args.prompt_id, "--out-dir", out_dir]
    if args.wait:
        comfy_args.append("--wait")
    if args.timeout:
        comfy_args += ["--timeout", str(args.timeout)]
    code, data, err = run_comfy(comfy_args)
    if code == EXIT_NOT_FINISHED:
        state = (data or {}).get("state", "still rendering")
        raise RunError(f"{args.prompt_id} is {state}. Collect again later (`generate.py status` is a cheap poll).",
                       EXIT_NOT_FINISHED)
    if code != 0 or data is None:
        raise comfy_failed(code, err)

    asset_ids = (ticket or {}).get("inputAssetIds") or []
    result = {"promptId": args.prompt_id, "outputs": data.get("outputs", []),
              "recipes": data.get("recipes", []), "inputAssetIds": asset_ids or None}
    stage = (ticket or {}).get("stage")
    if stage:
        result["staged"], result["planResolved"] = stage_outputs(st, data, stage, asset_ids)
    if ticket:
        ticket.update(state="staged" if stage else "collected", result=result)
        write_ticket(out_dir, ticket)
    return result
