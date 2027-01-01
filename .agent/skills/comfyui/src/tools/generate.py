"""
CLI: run a ComfyUI workflow through the API in one command - inputs up, outputs down,
and a recipe file written next to every output so the result can be reproduced or
handed to any other tool (for example an app's own CLI skill) with full provenance.

    python generate.py list                         # bundled workflows and their fields
    python generate.py status                       # is the server up, is the queue busy, free memory
    python generate.py upload <file> [--name N]     # send one input file, print its ComfyUI name
    python generate.py jobs                         # jobs submitted with --no-wait, not yet collected
    python generate.py collect <promptId> [--wait]  # fetch a job submitted with --no-wait

    python generate.py <workflow> --prompt "..." --seed 42
    python generate.py <workflow> --prompt "..." --input image=refs/character.png
    python generate.py --workflow path/to/custom.api.json --set 6.text="..." --set 31.seed=7

Fields:
    --override key=value     a named field from the workflow's meta.json ("list" shows them)
    --set NODE.INPUT=value   any node input, by node id (works for custom workflow files)
    --input key=<path>       upload a local file to the server's input folder, then point
                             the field (a meta key or NODE.INPUT) at it

Outputs:
    Each output is saved to --out-dir (default: <agent root>/temp/comfy-out) together with
    <output>.recipe.json: workflow, model, prompt, negative prompt, seed, fields, inputs,
    prompt id, server and time. --json prints one result object instead of progress lines.

Namespacing (shared servers):
    Uploaded inputs and SaveImage/SaveVideo/SaveAudio filename prefixes are prefixed with
    --namespace (default: `namespace` in the comfyui.json config, else the agent's root folder name) so agents
    sharing one ComfyUI never overwrite each other's files.

Long renders (a video clip can take an hour, longer than one command should be held open):
    --no-wait                queue the job, write a ticket to <out-dir>/_jobs/<promptId>.json and
                             return at once. The ticket holds the recipe.
    collect <promptId>       finish the job from its ticket: download outputs + recipe files.
                             Exit 0 = collected, 3 = still rendering (try again later),
                             1 = the render failed (the ticket is kept, marked failed).
    Queue one job at a time: collect a job before submitting the next.

Nothing here reads or writes ComfyUI's folders: the server address is the only setting.
"""

import argparse
import contextlib
import json
import os
import re
import sys
from datetime import datetime

SRC = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, SRC)
from comfyui_client import ComfyUIClient, ComfyUIError, read_settings  # noqa: E402

WORKFLOWS_DIR = os.path.join(SRC, 'workflows')
# <agent root>/.agent/skills/comfyui/src -> four levels up is the agent root
AGENT_ROOT = os.path.abspath(os.path.join(SRC, '..', '..', '..', '..'))
DEFAULT_OUT = os.path.join(AGENT_ROOT, 'temp', 'comfy-out')
DEFAULT_NAMESPACE = (read_settings().get('namespace') or '').strip() or \
    re.sub(r'[^a-z0-9_-]+', '-', os.path.basename(AGENT_ROOT).lower()).strip('-') or 'agent'
SAVE_NODE_PREFIX_KEY = 'filename_prefix'
EXIT_NOT_FINISHED = 3


def now():
    return datetime.now().isoformat(timespec='seconds')


def list_workflows():
    names = sorted(f[:-len('.api.json')] for f in os.listdir(WORKFLOWS_DIR) if f.endswith('.api.json'))
    for name in names:
        meta_path = os.path.join(WORKFLOWS_DIR, f'{name}.meta.json')
        desc, fields = '', []
        if os.path.isfile(meta_path):
            with open(meta_path, encoding='utf-8') as f:
                meta = json.load(f)
            desc, fields = meta.get('description', ''), sorted(meta.get('overrides', {}))
        print(f'{name:24s} {desc}')
        if fields:
            print(f'{"":24s} fields: {", ".join(fields)}')


def load_bundled(name):
    api_path = os.path.join(WORKFLOWS_DIR, f'{name}.api.json')
    meta_path = os.path.join(WORKFLOWS_DIR, f'{name}.meta.json')
    if not os.path.isfile(api_path):
        raise SystemExit(f'No bundled workflow named {name!r}. Run "list" to see options.')
    with open(api_path, encoding='utf-8') as f:
        workflow = json.load(f)
    overrides = {}
    if os.path.isfile(meta_path):
        with open(meta_path, encoding='utf-8') as f:
            overrides = json.load(f).get('overrides', {})
    return workflow, overrides


def parse_value(text):
    try:
        return json.loads(text)
    except ValueError:
        return text


def resolve_field(workflow, overrides, key):
    if key in overrides:
        return overrides[key]
    if '.' in key and key.split('.', 1)[0] in workflow:
        return key.split('.', 1)
    raise SystemExit(f'{key!r} is neither a named field of this workflow nor a NODE.INPUT. '
                     f'Named fields: {sorted(overrides)}')


def set_field(workflow, overrides, key, value):
    """Set a field by meta key, or by NODE.INPUT."""
    node_id, input_key = resolve_field(workflow, overrides, key)
    workflow[node_id]['inputs'][input_key] = value


def get_field(workflow, overrides, key):
    if key not in overrides:
        return None
    node_id, input_key = overrides[key]
    return workflow.get(node_id, {}).get('inputs', {}).get(input_key)


def namespace_outputs(workflow, namespace):
    """Prefix every save node's filename_prefix with the namespace (once)."""
    for node in workflow.values():
        inputs = node.get('inputs', {}) if isinstance(node, dict) else {}
        prefix = inputs.get(SAVE_NODE_PREFIX_KEY)
        if isinstance(prefix, str) and not prefix.startswith(f'{namespace}_'):
            inputs[SAVE_NODE_PREFIX_KEY] = f'{namespace}_{prefix}'


def split_pair(pair, flag):
    if '=' not in pair:
        raise SystemExit(f'{flag} expects key=value, got {pair!r}')
    return pair.split('=', 1)


def cmd_status(cu):
    alive = cu.is_alive()
    info = {'server': cu.base_url, 'alive': alive}
    if alive:
        q = cu.get_queue()
        info['running'] = len(q.get('queue_running', []))
        info['pending'] = len(q.get('queue_pending', []))
        try:
            info.update(cu.get_memory())
        except Exception as e:  # noqa: BLE001 - memory is extra; status still works without it
            info['memory_error'] = str(e)
    print(json.dumps(info, indent=2))
    return 0 if alive else 1


def jobs_dir(out_dir):
    return os.path.join(out_dir, '_jobs')


def ticket_path(out_dir, prompt_id):
    return os.path.join(jobs_dir(out_dir), f'{prompt_id}.json')


def write_ticket(out_dir, ticket):
    os.makedirs(jobs_dir(out_dir), exist_ok=True)
    with open(ticket_path(out_dir, ticket['promptId']), 'w', encoding='utf-8') as f:
        json.dump(ticket, f, indent=2)


def job_state(cu, prompt_id):
    """('done', history) | ('failed', message) | ('running', None) | ('pending', None) | ('unknown', None)"""
    entry = cu.get_history(prompt_id)
    if entry:
        status = entry.get('status', {})
        for msg in status.get('messages', []):
            if msg[0] == 'execution_error':
                detail = msg[1] if isinstance(msg[1], dict) else {'exception_message': str(msg[1])}
                return 'failed', str(detail.get('exception_message', detail)).strip()[:500]
        if status.get('completed'):
            return 'done', entry
    q = cu.get_queue()
    if prompt_id in [item[1] for item in q.get('queue_running', []) if len(item) > 1]:
        return 'running', None
    if prompt_id in [item[1] for item in q.get('queue_pending', []) if len(item) > 1]:
        return 'pending', None
    return 'unknown', None


def finish(cu, history, out_dir, recipe, say):
    """Download a finished job's outputs, writing <output>.recipe.json beside each.
    Returns (outputs, recipe_files)."""
    files = cu.get_output_files(history)
    saved, recipes = [], []
    os.makedirs(out_dir, exist_ok=True)
    for file_info in files:
        dest = os.path.join(out_dir, file_info['filename'])
        cu.download_output(file_info, dest)
        sidecar = dest + '.recipe.json'
        with open(sidecar, 'w', encoding='utf-8') as f:
            json.dump({**recipe, 'output': os.path.basename(dest), 'collected_at': now()}, f, indent=2)
        saved.append(dest)
        recipes.append(sidecar)
        say(f'Saved {dest}  (+ recipe)')
    if not files:
        say('Completed with no output files.')
    return saved, recipes


def cmd_jobs(cu, out_dir):
    rows = []
    folder = jobs_dir(out_dir)
    for name in sorted(os.listdir(folder)) if os.path.isdir(folder) else []:
        if not name.endswith('.json'):
            continue
        with open(os.path.join(folder, name), encoding='utf-8') as f:
            t = json.load(f)
        if t.get('collectedAt'):
            continue
        state = t.get('state') if t.get('state') == 'failed' else job_state(cu, t['promptId'])[0]
        rows.append({'promptId': t['promptId'], 'state': state, 'workflow': t.get('workflow'),
                     'submittedAt': t.get('submittedAt'), 'label': t.get('label')})
    print(json.dumps(rows, indent=2))
    return 0


def cmd_collect(cu, prompt_id, out_dir, wait, timeout, as_json, say):
    path = ticket_path(out_dir, prompt_id)
    if not os.path.isfile(path):
        print(f'No ticket for {prompt_id} in {jobs_dir(out_dir)}. Was it submitted with --no-wait and the same --out-dir?',
              file=sys.stderr)
        return 1
    with open(path, encoding='utf-8') as f:
        ticket = json.load(f)
    if ticket.get('collectedAt'):
        if as_json:
            print(json.dumps(ticket.get('result', {}), indent=2, ensure_ascii=True))
        else:
            print(f"Already collected at {ticket['collectedAt']}.")
        return 0

    state, info = job_state(cu, prompt_id)
    if wait and state in ('running', 'pending'):
        try:
            info, state = cu.wait_for_completion(prompt_id, timeout=timeout), 'done'
        except ComfyUIError as e:
            state, info = job_state(cu, prompt_id)
            if state != 'failed':
                print(f'Still not finished: {e}', file=sys.stderr)
                return EXIT_NOT_FINISHED
    if state in ('running', 'pending'):
        say(f'{prompt_id} is {state}. Try again later.')
        if as_json:
            print(json.dumps({'promptId': prompt_id, 'state': state}))
        return EXIT_NOT_FINISHED
    if state == 'failed':
        ticket.update(state='failed', error=info)
        write_ticket(out_dir, ticket)
        print(f'Render failed: {info}', file=sys.stderr)
        if as_json:
            print(json.dumps({'promptId': prompt_id, 'state': 'failed', 'error': info}))
        return 1
    if state == 'unknown':
        print(f'ComfyUI has no record of {prompt_id} (not queued, not in history). The server may have been '
              f'restarted. Submit the job again.', file=sys.stderr)
        return 1

    saved, recipes = finish(cu, info, out_dir, ticket['recipe'], say)
    result = {'promptId': prompt_id, 'outputs': saved, 'recipes': recipes, 'recipe': ticket['recipe']}
    ticket.update(state='collected', collectedAt=now(), result=result)
    write_ticket(out_dir, ticket)
    if as_json:
        print(json.dumps(result, indent=2, ensure_ascii=True))
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('workflow_name', nargs='?', help='Bundled workflow name, or: list | status | upload | jobs | collect')
    parser.add_argument('file', nargs='?', help='(upload) the file to send; (collect) the prompt id')
    parser.add_argument('--workflow', help='Path to a custom API-format workflow JSON instead of a bundled one')
    parser.add_argument('--prompt', help='Positive/user prompt text')
    parser.add_argument('--prompt-file', help="Read the prompt from a file ('-' for stdin)")
    parser.add_argument('--negative-prompt', help='Negative prompt text (if the workflow supports it)')
    parser.add_argument('--seed', type=int)
    parser.add_argument('--steps', type=int)
    parser.add_argument('--width', type=int)
    parser.add_argument('--height', type=int)
    parser.add_argument('--aspect-ratio')
    parser.add_argument('--megapixels', type=float)
    parser.add_argument('--batch-size', type=int)
    parser.add_argument('--lora', dest='enable_lora', action='store_true', help="Enable the workflow's style LoRA, if any")
    parser.add_argument('--lora-name')
    parser.add_argument('--lora-strength', type=float)
    parser.add_argument('--refine-prompt', dest='enable_prompt_refine', action='store_true',
                        help='Enable LLM prompt refinement, if the workflow supports it (extra VRAM - see meta.json vram_note)')
    parser.add_argument('--output-prefix', help='Filename prefix for outputs (the namespace is still prepended)')
    parser.add_argument('--override', action='append', default=[], metavar='KEY=VALUE', help='Set a named workflow field')
    parser.add_argument('--set', action='append', default=[], metavar='NODE.INPUT=VALUE', help='Set any node input')
    parser.add_argument('--input', action='append', default=[], metavar='KEY=PATH',
                        help='Upload a local input file and point a field at it')
    parser.add_argument('--name', help='(upload only) name to give the file on the server')
    parser.add_argument('--namespace', default=DEFAULT_NAMESPACE,
                        help=f'Prefix for uploaded inputs and output files (default: {DEFAULT_NAMESPACE})')
    parser.add_argument('--label', help='Free-text label stored in the recipe and job ticket (e.g. "cover - take 2")')
    parser.add_argument('--out-dir', default=DEFAULT_OUT, help='Local folder for downloaded outputs (default: temp/comfy-out)')
    parser.add_argument('--free-memory-first', action='store_true',
                        help='Ask ComfyUI to unload models before queueing (skipped if the queue is busy)')
    parser.add_argument('--timeout', type=int, default=1800)
    parser.add_argument('--no-wait', action='store_true',
                        help='Queue the job and return at once; finish it later with "collect <promptId>"')
    parser.add_argument('--wait', action='store_true', help='(collect only) wait up to --timeout for the job to finish')
    parser.add_argument('--model-label', help='Model name to record in the recipe (default: the workflow name)')
    parser.add_argument('--json', action='store_true', help='Print one JSON result instead of progress lines')
    args = parser.parse_args()
    # Piped text in (a prompt on stdin) and messages out are UTF-8, not the Windows code page.
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding='utf-8')
        except (AttributeError, ValueError):
            pass

    say = (lambda *a: None) if args.json else (lambda *a: print(*a))

    if args.workflow_name == 'list' or (not args.workflow_name and not args.workflow):
        list_workflows()
        return 0

    try:
        cu = ComfyUIClient()
    except (FileNotFoundError, ValueError) as e:
        print(f'ComfyUI is not configured: {e}', file=sys.stderr)
        return 2
    if args.workflow_name == 'status':
        return cmd_status(cu)
    if args.workflow_name == 'jobs':
        return cmd_jobs(cu, args.out_dir)
    if args.workflow_name == 'collect':
        if not args.file:
            raise SystemExit('collect needs a prompt id (see "jobs")')
        return cmd_collect(cu, args.file, args.out_dir, args.wait, args.timeout, args.json, say)
    if args.workflow_name == 'upload':
        if not args.file:
            raise SystemExit('upload needs a file')
        name = args.name or f'{args.namespace}_{os.path.basename(args.file)}'
        print(json.dumps({'server': cu.base_url, 'name': cu.upload_input(args.file, name=name)}))
        return 0

    if args.workflow:
        with open(args.workflow, encoding='utf-8') as f:
            workflow = json.load(f)
        overrides, workflow_label = {}, os.path.basename(args.workflow)
    else:
        workflow, overrides = load_bundled(args.workflow_name)
        workflow_label = args.workflow_name

    prompt = args.prompt
    if args.prompt_file:
        if args.prompt_file == '-':
            prompt = sys.stdin.read()
        else:
            with open(args.prompt_file, encoding='utf-8') as f:
                prompt = f.read()

    applied = {}
    named = {
        'prompt': prompt, 'negative_prompt': args.negative_prompt, 'seed': args.seed, 'steps': args.steps,
        'width': args.width, 'height': args.height, 'aspect_ratio': args.aspect_ratio,
        'megapixels': args.megapixels, 'batch_size': args.batch_size, 'enable_lora': args.enable_lora or None,
        'lora_name': args.lora_name, 'lora_strength': args.lora_strength,
        'enable_prompt_refine': args.enable_prompt_refine or None, 'output_prefix': args.output_prefix,
    }
    for key, value in named.items():
        if value is None:
            continue
        if key not in overrides:
            if key in ('prompt', 'seed') and not args.workflow:
                raise SystemExit(f'This workflow has no {key!r} field. Named fields: {sorted(overrides)}')
            continue
        set_field(workflow, overrides, key, value)
        applied[key] = value
    for pair in args.override + args.set:
        key, value = split_pair(pair, '--override/--set')
        value = parse_value(value)
        set_field(workflow, overrides, key, value)
        applied[key] = value
    namespace_outputs(workflow, args.namespace)

    if not cu.is_alive():
        print(f'ComfyUI is not responding at {cu.base_url}. Is it running?', file=sys.stderr)
        return 1

    # Inputs: local files sent to the server over the API (never copied into ComfyUI's folders).
    inputs = {}
    for pair in args.input:
        key, src = split_pair(pair, '--input')
        server_name = cu.upload_input(src, name=f'{args.namespace}_{os.path.basename(src)}')
        set_field(workflow, overrides, key, server_name)
        inputs[key] = {'file': os.path.basename(src), 'server_name': server_name}
        say(f'Input {key} <- {server_name}')

    if args.free_memory_first:
        # with --json the only thing printed on stdout is the result
        with contextlib.redirect_stdout(sys.stderr) if args.json else contextlib.nullcontext():
            cu.free_memory()

    say('Queueing...')
    try:
        prompt_id = cu.queue_prompt(workflow)
    except ComfyUIError as e:
        print(f'Failed: {e}', file=sys.stderr)
        return 1

    # The recipe: enough to make this exact output again. Neutral keys, so any tool can read it.
    seed = args.seed if args.seed is not None else get_field(workflow, overrides, 'seed')
    recipe = {
        'generator': 'comfyui',
        'workflow': workflow_label,
        'model': args.model_label or workflow_label,
        'prompt': prompt,
        'negative_prompt': args.negative_prompt,
        'seed': seed,
        'fields': {k: v for k, v in applied.items() if k not in ('prompt', 'negative_prompt', 'seed')} or None,
        'inputs': inputs or None,
        'label': args.label,
        'prompt_id': prompt_id,
        'server': cu.base_url,
        'submitted_at': now(),
    }
    recipe = {k: v for k, v in recipe.items() if v is not None}

    if args.no_wait:
        write_ticket(args.out_dir, {'promptId': prompt_id, 'state': 'submitted', 'workflow': workflow_label,
                                    'label': args.label, 'submittedAt': recipe['submitted_at'], 'recipe': recipe})
        if args.json:
            print(json.dumps({'promptId': prompt_id, 'state': 'submitted',
                              'ticket': ticket_path(args.out_dir, prompt_id)}, indent=2))
        else:
            print(f'Queued as {prompt_id}. Finish it with: generate.py collect {prompt_id} --out-dir {args.out_dir}')
        return 0

    say(f'Queued as {prompt_id}, waiting...')
    try:
        history = cu.wait_for_completion(prompt_id, timeout=args.timeout)
    except ComfyUIError as e:
        print(f'Failed: {e}', file=sys.stderr)
        return 1

    saved, recipes = finish(cu, history, args.out_dir, recipe, say)
    if args.json:
        print(json.dumps({'promptId': prompt_id, 'outputs': saved, 'recipes': recipes, 'recipe': recipe},
                         indent=2, ensure_ascii=True))
    return 0


if __name__ == '__main__':
    sys.exit(main())
