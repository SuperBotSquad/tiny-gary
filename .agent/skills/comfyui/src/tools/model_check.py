"""
model_check.py - compare this ComfyUI install with what the bundled workflows need.

    python .agent/skills/comfyui/src/tools/model_check.py              # every bundled workflow
    python .agent/skills/comfyui/src/tools/model_check.py <workflow>   # one workflow, by name
    python .agent/skills/comfyui/src/tools/model_check.py --json
    python .agent/skills/comfyui/src/tools/model_check.py --installed            # every model file this ComfyUI has, by folder
    python .agent/skills/comfyui/src/tools/model_check.py --installed loras      # one folder

For each workflow it reads the workflow file, asks the ComfyUI server (through its API) which
node types and which model files it has, and reports what is missing:

    READY     every node type and model file is present
    MISSING   lists the model files (and the folder each belongs in) or custom nodes to install

It reads nothing from ComfyUI's folders and changes nothing. Input files a workflow is given
at run time (start images, voices) are not checked: they are uploaded with each job.

Exit codes: 0 every checked workflow is ready, 1 something is missing, 2 ComfyUI did not answer.
"""
import argparse
import glob
import json
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
from comfyui_client import ComfyUIClient  # noqa: E402

WORKFLOW_DIR = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "workflows"))
MODEL_EXTENSIONS = (".safetensors", ".ckpt", ".pt", ".pth", ".bin", ".gguf", ".sft", ".onnx")

# Where each loader input's files live inside ComfyUI's models folder.
FOLDER_FOR_INPUT = {
    "unet_name": "diffusion_models", "ckpt_name": "checkpoints", "vae_name": "vae",
    "clip_name": "text_encoders", "clip_name1": "text_encoders", "clip_name2": "text_encoders",
    "clip_name3": "text_encoders", "lora_name": "loras", "control_net_name": "controlnet",
    "upscale_model": "upscale_models", "model_name": "(see the model's notes)",
    "style_model_name": "style_models", "clip_vision_name": "clip_vision",
}


def _choices(node_info, input_name):
    """The list of files the server offers for one input of one node type, or None if it is not a list."""
    spec = node_info.get("input", {})
    for group in ("required", "optional"):
        entry = spec.get(group, {}).get(input_name)
        if not entry:
            continue
        first = entry[0]
        if isinstance(first, list):
            return first
        if first == "COMBO" and len(entry) > 1 and isinstance(entry[1], dict):
            return entry[1].get("options") or []
    return None


def check_workflow(path, object_info):
    with open(path, encoding="utf-8") as f:
        graph = json.load(f)
    missing_nodes, missing_models, models = set(), [], []
    for node in graph.values():
        if not isinstance(node, dict) or "class_type" not in node:
            continue
        cls = node["class_type"]
        info = object_info.get(cls)
        if info is None:
            missing_nodes.add(cls)
            continue
        for key, value in node.get("inputs", {}).items():
            if not isinstance(value, str) or not value.lower().endswith(MODEL_EXTENSIONS):
                continue
            choices = _choices(info, key)
            if choices is None:
                continue  # free text that happens to end like a model file
            models.append(value)
            norm = {c.replace("\\", "/").lower() for c in choices if isinstance(c, str)}
            if value.replace("\\", "/").lower() not in norm:
                missing_models.append({"file": value, "folder": FOLDER_FOR_INPUT.get(key, key), "node": cls})
    return {
        "workflow": os.path.basename(path)[: -len(".api.json")],
        "ready": not missing_nodes and not missing_models,
        "models": sorted(set(models)),
        "missing_models": missing_models,
        "missing_nodes": sorted(missing_nodes),
    }


def list_installed(client, folder=None, as_json=False):
    """Every model file the server reports, by models/ subfolder. Read through the API."""
    def get(path):
        resp = client.client.get(client.base_url + path)
        resp.raise_for_status()
        return resp.json()
    folders = [folder] if folder else get("/models")
    out = {}
    for name in folders:
        try:
            files = get(f"/models/{name}")
        except Exception:  # noqa: BLE001 - a folder the server will not list is skipped
            continue
        files = [f for f in files if isinstance(f, str) and f.lower().endswith(MODEL_EXTENSIONS)]
        if files:
            out[name] = sorted(files)
    if as_json:
        print(json.dumps(out, indent=2))
    else:
        for name in sorted(out):
            print()
            print(f"models/{name}/  ({len(out[name])})")
            for f in out[name]:
                print(f"  {f}")
        print()
        print(f"{sum(len(v) for v in out.values())} model files in {len(out)} folders.")
    return 0


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    p = argparse.ArgumentParser(description="Which bundled workflows can this ComfyUI run?")
    p.add_argument("workflow", nargs="?", help="One workflow name (default: all)")
    p.add_argument("--json", action="store_true")
    p.add_argument("--installed", action="store_true",
                   help="List the model files this ComfyUI has (the argument, if given, is a models/ folder)")
    args = p.parse_args(argv)

    if args.installed:
        try:
            return list_installed(ComfyUIClient(), args.workflow, args.json)
        except Exception as e:  # noqa: BLE001
            print(f"ComfyUI did not answer, so nothing could be listed: {e}", file=sys.stderr)
            return 2
    paths = sorted(glob.glob(os.path.join(WORKFLOW_DIR, "*.api.json")))
    if args.workflow:
        paths = [x for x in paths if os.path.basename(x) == args.workflow + ".api.json"]
        if not paths:
            print(f"No bundled workflow named {args.workflow!r}. `generate.py list` shows them.", file=sys.stderr)
            return 2
    try:
        object_info = ComfyUIClient().get_object_info()
    except Exception as e:  # noqa: BLE001 - one clear line, whatever went wrong
        print(f"ComfyUI did not answer, so nothing could be checked: {e}", file=sys.stderr)
        return 2

    results = [check_workflow(x, object_info) for x in paths]
    if args.json:
        print(json.dumps(results, indent=2))
    else:
        ready = [r for r in results if r["ready"]]
        not_ready = [r for r in results if not r["ready"]]
        print(f"{len(ready)} of {len(results)} workflows are ready.\n")
        for r in ready:
            print(f"READY    {r['workflow']}")
        for r in not_ready:
            print(f"MISSING  {r['workflow']}")
            for m in r["missing_models"]:
                print(f"           model file: {m['file']}   -> ComfyUI models/{m['folder']}/")
            for n in r["missing_nodes"]:
                print(f"           custom node type: {n}")
        files = sorted({(m["folder"], m["file"]) for r in not_ready for m in r["missing_models"]})
        if files:
            print("\nModel files to install (each once):")
            for folder, name in files:
                print(f"  models/{folder}/{name}")
            print("Where to get each one: the notes in .agent/skills/comfyui/models/.")
        nodes = sorted({n for r in not_ready for n in r["missing_nodes"]})
        if nodes:
            print("\nCustom node types this ComfyUI does not have: " + ", ".join(nodes))
            print("Update ComfyUI, or install the custom node pack that provides them.")
    return 0 if all(r["ready"] for r in results) else 1


if __name__ == "__main__":
    sys.exit(main())
