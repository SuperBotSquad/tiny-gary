#!/usr/bin/env python3
"""
studio.py - one command per SNN Studio task. Prints JSON. Exits non-zero on failure.

    python .agent/skills/snn_studio/src/studio.py <command> [options]

Run with `--help`, or `<command> --help`, for options. See ../SKILL.md for the workflow.
Every command is a call to the Studio REST API; nothing here touches the Studio's
database or storage folder.
"""

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from studio_client import StudioClient, StudioError, sha256_file  # noqa: E402
import comfyui_runs  # noqa: E402

TAKE_TAGS = ["start_image", "stop_image", "video", "audio", "reference"]
PLAN_PREFIX = "[GEN PLAN]"


def out(data):
    # ASCII-only JSON (special characters written as JSON escapes), so whatever reads this
    # output decodes it correctly no matter which code page the shell or the reader assumes.
    sys.stdout.write(json.dumps(data, indent=2, ensure_ascii=True, default=str) + "\n")


def parse_value(text):
    """`--set key=value` values: JSON when it parses (numbers, true, null, lists), else a string."""
    try:
        return json.loads(text)
    except ValueError:
        return text


def body_from(args):
    body = {}
    if getattr(args, "data", None):
        body.update(json.loads(args.data))
    for pair in getattr(args, "set", None) or []:
        if "=" not in pair:
            raise StudioError(f"--set expects key=value, got {pair!r}")
        k, v = pair.split("=", 1)
        body[k] = parse_value(v)
    return body


def read_text(value, file_value):
    """Text from --x, or from --x-file (use '-' for stdin). Keeps long prompts out of temp files."""
    if file_value == "-":
        return sys.stdin.read()
    if file_value:
        with open(file_value, "r", encoding="utf-8") as f:
            return f.read()
    return value


# --- recipe ---------------------------------------------------------------------

def add_recipe_args(p):
    g = p.add_argument_group("recipe (how this media was made - recorded on the asset)")
    g.add_argument("--source-type", choices=["generated", "edited", "uploaded", "stock"],
                   help="generated = a model made it; edited = derived with a tool such as FFmpeg; "
                        "uploaded = a human/found file; stock = licensed library media")
    g.add_argument("--model", help="generator model, or the tool for an edit (e.g. minimax-h3-ref2va, qwen-image-2.1, ffmpeg)")
    g.add_argument("--prompt", help="full generation prompt")
    g.add_argument("--prompt-file", help="read the prompt from a file ('-' for stdin)")
    g.add_argument("--negative", help="negative prompt")
    g.add_argument("--seed", help="seed, kept as text")
    g.add_argument("--inputs", help="comma-separated asset ids this was made from (start image, refs, voice, source clip)")
    g.add_argument("--params", help="JSON object of settings (duration, steps, cfg, workflow name, ...)")
    g.add_argument("--recipe", metavar="FILE",
                   help="a comfyui <output>.recipe.json: fills model, prompt, negative, seed and params "
                        "(flags given here win; add --inputs for the Studio asset ids it was made from)")
    g.add_argument("--step", action="append", metavar="TOOL: WHAT",
                   help="a processing step, repeatable and kept in order, e.g. --step \"ffmpeg: trim -ss 0.4 -t 6.2\"")


def recipe_from(args, require=True):
    """Build the asset recipe fields. Refuses generated/edited media that arrives without its recipe."""
    base = {}
    if getattr(args, "recipe", None):
        base = comfyui_runs.studio_recipe(comfyui_runs.load_recipe_file(args.recipe))
    params = json.loads(args.params) if args.params else dict(base.get("paramsJson") or {})
    if not isinstance(params, dict):
        raise StudioError("--params must be a JSON object")
    if args.step:
        steps = []
        for s in args.step:
            tool, _, what = s.partition(":")
            steps.append({"tool": tool.strip(), "op": what.strip()} if what else {"tool": "", "op": s.strip()})
        params["steps"] = steps
    prompt = read_text(args.prompt, args.prompt_file) or base.get("prompt")
    inputs = [x.strip() for x in args.inputs.split(",") if x.strip()] if args.inputs else None
    model = args.model or base.get("generatorModel")
    negative = args.negative or base.get("negativePrompt")
    seed = args.seed or base.get("seed")
    source = args.source_type or base.get("sourceType") or ("generated" if (model and prompt) else None)
    if require and source is None:
        raise StudioError(
            "Say how this media was made: --source-type generated|edited|uploaded|stock. "
            "Everything the agent creates is stored with its recipe.")
    if source == "generated" and not (model and prompt):
        raise StudioError("Generated media needs its recipe: --model and --prompt (plus --seed, --inputs, --params when they apply).")
    if source == "edited" and not (model and inputs and params.get("steps")):
        raise StudioError("Edited media needs its recipe: --model <tool>, --inputs <source asset ids>, and at least one --step.")
    recipe = {
        "sourceType": source,
        "generatorModel": model,
        "prompt": prompt,
        "negativePrompt": negative,
        "seed": seed,
        "inputAssetIds": inputs,
        "paramsJson": params or None,
    }
    return {k: v for k, v in recipe.items() if v is not None}


# --- commands -------------------------------------------------------------------

def cmd_whoami(st, args):
    me = st.get("/api/me")
    out({"studio": st.base_url, "agentKeyConfigured": st.has_key, **me})


def api_path(path):
    """Accept `/api/...` even after a shell (Git Bash) has rewritten the leading slash into a disk path."""
    p = path.replace("\\", "/")
    for marker in ("/api/", "/uploads/"):
        i = p.find(marker)
        if i >= 0:
            return p[i:]
    raise StudioError(f"Not a Studio API path (expected /api/...): {path}")


def cmd_call(st, args):
    params = dict(q.split("=", 1) for q in (args.query or []))
    out(st.request(args.method, api_path(args.path), json=body_from(args) or None, params=params or None))


def cmd_find(st, args):
    h = sha256_file(args.file)
    items = st.find_by_hash(h, include_archived=True)
    out({"file": args.file, "sha256": h, "inStudio": bool(items),
         "assets": [{"id": a["id"], "name": a["name"], "projectId": a.get("projectId"),
                     "project": (a.get("project") or {}).get("title"), "isArchived": a["isArchived"],
                     "fileUrl": a["fileUrl"]} for a in items]})


def cmd_upload(st, args):
    meta = recipe_from(args)
    for k in ("name", "notes"):
        if getattr(args, k):
            meta[k] = getattr(args, k)
    if args.project:
        meta["projectId"] = args.project
    if args.folder:
        meta["folderId"] = args.folder
    if args.tags:
        meta["tags"] = [t.strip() for t in args.tags.split(",") if t.strip()]
    out(st.upload(args.file, **meta))


MEDIA_EXT = {".mp4", ".mov", ".webm", ".mkv", ".png", ".jpg", ".jpeg", ".webp", ".gif",
             ".mp3", ".wav", ".flac", ".m4a", ".ogg", ".aac"}
VIDEO_EXT = {".mp4", ".mov", ".webm", ".mkv"}


def cmd_upload_dir(st, args):
    """Bring a folder of loose media into the Studio. Files the Studio already holds are skipped."""
    import time

    skip = set(args.exclude or [])
    tags = [t.strip() for t in args.tags.split(",") if t.strip()] if args.tags else None
    uploaded, present, failed = [], [], []
    for root, dirs, files in os.walk(args.dir):
        dirs[:] = sorted(d for d in dirs if d not in skip)
        for name in sorted(files):
            ext = os.path.splitext(name)[1].lower()
            if ext not in MEDIA_EXT:
                continue
            path = os.path.join(root, name)
            rel = os.path.relpath(path, args.dir).replace(os.sep, "/")
            try:
                digest = sha256_file(path)
                existing = st.find_by_hash(digest, include_archived=True)
                if existing:
                    present.append({"file": rel, "assetId": existing[0]["id"]})
                    continue
                if args.dry_run:
                    uploaded.append({"file": rel, "assetId": None})
                    continue
                asset = st.upload(path, projectId=args.project, tags=tags, sourceType=args.source_type,
                                  notes=f"{args.note}: {rel}" if args.note else rel)["asset"]
                if ext in VIDEO_EXT:
                    # Let the Studio finish this file's proxy before sending the next one.
                    deadline = time.time() + 120
                    while time.time() < deadline and not st.get(f"/api/assets/{asset['id']}").get("proxyUrl"):
                        time.sleep(1.0)
                if args.archive:
                    st.request("PATCH", f"/api/assets/{asset['id']}", json={"isArchived": True})
                uploaded.append({"file": rel, "assetId": asset["id"]})
            except (StudioError, OSError) as e:
                failed.append({"file": rel, "error": str(e)[:300]})
    summary = {"dir": args.dir, "project": args.project, "dryRun": args.dry_run, "uploaded": len(uploaded),
               "alreadyInStudio": len(present), "failed": len(failed)}
    if args.list:
        summary.update({"uploadedFiles": uploaded, "alreadyInStudioFiles": present})
    summary["failedFiles"] = failed
    out(summary)
    if failed:
        raise StudioError(f"{len(failed)} file(s) could not be uploaded")


def cmd_stage(st, args):
    """Upload a finished file with its recipe and put it on a beat as a take - in one call."""
    meta = recipe_from(args)
    _, _, project_id = st.beat_context(args.beat)
    meta["projectId"] = project_id
    if args.name:
        meta["name"] = args.name
    if args.tags:
        meta["tags"] = [t.strip() for t in args.tags.split(",") if t.strip()]
    result = st.upload(args.file, **meta)
    asset = result["asset"]
    active = True if args.active else False if args.inactive else None
    take = st.add_take(args.beat, asset["id"], tag=args.tag, label=args.label, isActive=active,
                       rating=args.rating, feedback=args.feedback, notes=args.notes)
    resolved = None
    if args.plan:
        resolved = st.resolve_comment(args.plan)["id"]
    out({"assetId": asset["id"], "deduplicated": result["deduplicated"], "takeId": take["id"],
         "takeNumber": take["takeNumber"], "tag": take["tag"], "isActive": take["isActive"],
         "fileUrl": asset["fileUrl"], "planResolved": resolved})


def cmd_plan(st, args):
    """Record what is about to be generated BEFORE generating it (a comment on the beat)."""
    prompt = read_text(args.prompt, args.prompt_file)
    if not (args.model and prompt):
        raise StudioError("A plan needs --model and --prompt.")
    lines = [f"{PLAN_PREFIX} {args.kind}", f"model: {args.model}"]
    if args.seed:
        lines.append(f"seed: {args.seed}")
    if args.inputs:
        lines.append(f"inputs: {args.inputs}")
    if args.params:
        lines.append(f"params: {json.dumps(json.loads(args.params), ensure_ascii=False)}")
    if args.why:
        lines.append(f"why: {args.why}")
    lines.append("prompt:")
    lines.append(prompt.strip())
    c = st.comment(args.beat, "\n".join(lines))
    out({"planCommentId": c["id"], "beatId": args.beat,
         "next": "studio.py generate <workflow> ... --beat <beat> --tag <tag> --plan " + c["id"]})


def cmd_generate(st, args):
    """Run a comfyui workflow and stage its outputs on a beat (see comfyui_runs.py)."""
    out(comfyui_runs.generate(st, args, args.extra))


def cmd_collect(st, args):
    """Finish a `generate --no-wait` run: download the outputs, then stage them."""
    out(comfyui_runs.collect(st, args))


def cmd_comment(st, args):
    text = read_text(args.text, args.text_file)
    if args.beat:
        c = st.comment(args.beat, text, request_retake=args.retake, timecode=args.timecode)
    else:
        if args.retake or args.timecode is not None:
            sys.exit("--retake and --timecode only apply to a beat comment (--beat).")
        c = st.comment_on_video(args.video, text) if args.video else st.comment_on_project(args.project, text)
    if args.resolved:
        c = st.resolve_comment(c["id"])
    out(c)


def cmd_resolve(st, args):
    out([st.resolve_comment(cid, not args.reopen) for cid in args.comment])


def _video_inbox(st, video_id):
    v = st.get(f"/api/videos/{video_id}")
    beats = []
    for b in v["beats"]:
        open_comments = [c for c in b["comments"] if not c["resolved"] and not c["content"].startswith(PLAN_PREFIX)]
        pending_plans = [c for c in b["comments"] if not c["resolved"] and c["content"].startswith(PLAN_PREFIX)]
        if b["status"] == "needs_retake" or open_comments or pending_plans:
            beats.append({
                "beatId": b["id"], "order": b["order"], "title": b["title"], "status": b["status"],
                "openComments": [{"id": c["id"], "author": c["authorName"], "authorType": c["authorType"],
                                  "timecode": c["timecode"], "content": c["content"], "createdAt": c["createdAt"]}
                                 for c in open_comments],
                "pendingPlans": [c["id"] for c in pending_plans],
            })
    return {"videoId": v["id"], "title": v["title"], "status": v["status"],
            "openVideoComments": _open_comments(st, f"/api/videos/{video_id}/comments"), "needsAttention": beats}


def _open_comments(st, path):
    """Unresolved comments on a whole video or project."""
    return [{"id": c["id"], "author": c["authorName"], "authorType": c["authorType"],
             "content": c["content"], "createdAt": c["createdAt"]}
            for c in st.get(path) if not c["resolved"]]


def cmd_inbox(st, args):
    """What is waiting on the agent: retake requests, unresolved comments, plans never staged."""
    if args.video:
        out(_video_inbox(st, args.video))
        return
    project = st.get(f"/api/projects/{args.project}")
    skip = {"done", "published", "archived", "dead"}
    out({"project": project["title"],
         "openProjectComments": _open_comments(st, f"/api/projects/{project['id']}/comments"),
         "videos": [r for r in (_video_inbox(st, v["id"]) for v in project["videos"] if v["status"] not in skip)
                    if r["needsAttention"] or r["openVideoComments"]]})


def cmd_events(st, args):
    events = st.get(f"/api/projects/{args.project}/events", since=args.since, eventType=args.type,
                    limit=args.limit, unreadOnly="true" if args.unread else None)
    if args.mark_read and events:
        st.request("POST", f"/api/projects/{args.project}/events", json={"ids": [e["id"] for e in events]})
    out(events)


def cmd_download(st, args):
    if args.asset:
        target = st.get(f"/api/assets/{args.asset}")
        name = target["name"]
    elif args.render:
        job = st.get(f"/api/assembly/{args.render}")
        if not job.get("outputUrl"):
            raise StudioError(f"Render {args.render} has no output yet (status: {job['status']})")
        target, name = job["outputUrl"], os.path.basename(job["outputUrl"])
    else:
        target, name = args.url, os.path.basename(args.url.split("?")[0])
    dest = os.path.join(args.out, name) if os.path.isdir(args.out) else args.out
    st.download(target, dest, proxy=args.proxy)
    out({"saved": os.path.abspath(dest), "bytes": os.path.getsize(dest)})


def cmd_assemble(st, args):
    kind = {"preview": "preview_proxy", "master": "master_export"}[args.type]
    if args.layout:
        st.request("POST", f"/api/videos/{args.video}/timeline/from-beats", json={})
    job = st.request("POST", f"/api/videos/{args.video}/assembly", json={"type": kind})
    if args.wait:
        job = st.wait_for_assembly(job["id"], timeout=args.timeout)
        if job["status"] == "failed":
            out(job)
            raise StudioError(f"Assembly failed: {job.get('errorMsg')}")
    out(job)


def cmd_attach_render(st, args):
    """Attach a cut made outside the assembly engine as a video's preview or master."""
    kind = {"preview": "preview_proxy", "master": "master_export"}[args.type]
    asset_id = args.asset
    if args.file:
        video = st.get(f"/api/videos/{args.video}")
        meta = recipe_from(args)
        meta["projectId"] = video["projectId"]
        meta["tags"] = ["final_render"]
        asset_id = st.upload(args.file, **meta)["asset"]["id"]
    if not asset_id:
        raise StudioError("Give --asset <id> or --file <path>.")
    body = {"assetId": asset_id, "type": kind}
    if args.note:
        body["note"] = args.note
    out(st.request("POST", f"/api/videos/{args.video}/assemblies", json=body))


# Simple one-call commands: name -> (METHOD, path template, positional ids, takes a body, help)
SIMPLE = {
    "projects":        ("GET",    "/api/projects", [], False, "list projects"),
    "project":         ("GET",    "/api/projects/{id}", ["id"], False, "get a project (id or slug) with its videos"),
    "project-create":  ("POST",   "/api/projects", [], True, "create a project: --set title=..."),
    "project-update":  ("PATCH",  "/api/projects/{id}", ["id"], True, "update a project: --set status=active|done|archived|dead"),
    "project-delete":  ("DELETE", "/api/projects/{id}", ["id"], False, "permanently delete a project and its media"),
    "videos":          ("GET",    "/api/projects/{id}/videos", ["id"], False, "list a project's videos"),
    "video":           ("GET",    "/api/videos/{id}", ["id"], False, "get a video with beats, takes, comments, timeline"),
    "video-create":    ("POST",   "/api/projects/{id}/videos", ["id"], True, "create a video in a project: --set title=... --set aspectRatio=16:9"),
    "video-update":    ("PATCH",  "/api/videos/{id}", ["id"], True, "update a video: --set status=draft|...|done|published|archived|dead"),
    "video-delete":    ("DELETE", "/api/videos/{id}", ["id"], False, "delete a video (assets stay in the library)"),
    "video-clone":     ("POST",   "/api/videos/{id}/clone", ["id"], True, "duplicate a video"),
    "script-import":   ("POST",   "/api/videos/{id}/import-script", ["id"], True, "split a script into beats: --set rawText=..."),
    "beats":           ("GET",    "/api/videos/{id}/beats", ["id"], False, "list a video's beats"),
    "beat":            ("GET",    "/api/beats/{id}", ["id"], False, "get a beat with takes and comments"),
    "beat-add":        ("POST",   "/api/videos/{id}/beats", ["id"], True, "add a beat to a video: --set title=... --set order=3"),
    "beat-update":     ("PATCH",  "/api/beats/{id}", ["id"], True, "update a beat: --set directorNotes=... --set duration=7.5 --set order=2"),
    "beat-delete":     ("DELETE", "/api/beats/{id}", ["id"], False, "delete a beat"),
    "beat-duplicate":  ("POST",   "/api/beats/{id}/duplicate", ["id"], False, "duplicate a beat with its takes"),
    "take-add":        ("POST",   "/api/beats/{id}/takes", ["id"], True, "put an existing asset on a beat: --set assetId=... --set tag=reference"),
    "take-update":     ("PATCH",  "/api/takes/{id}", ["id"], True, "update a take: --set isActive=true --set feedback=... --set inPoint=0.4"),
    "take-delete":     ("DELETE", "/api/takes/{id}", ["id"], False, "remove a take from its beat (asset stays)"),
    "take-flip":       ("POST",   "/api/takes/{id}/flip", ["id"], False, "make a mirrored copy of a take"),
    "takes-select":    ("POST",   "/api/videos/{id}/takes/select", ["id"], True, "activate the latest take on every beat: --set mediaType=video"),
    "takes-unselect":  ("POST",   "/api/videos/{id}/takes/unselect", ["id"], True, "deactivate takes across a video: --set mediaType=all"),
    "comments":        ("GET",    "/api/videos/{id}/beats/{beat}/comments", ["id", "beat"], False, "list a beat's comments (video id, beat id)"),
    "video-comments":  ("GET",    "/api/videos/{id}/comments", ["id"], False, "list the comments on a whole video"),
    "project-comments": ("GET",   "/api/projects/{id}/comments", ["id"], False, "list the comments on a whole project (id or slug)"),
    "comment-update":  ("PATCH",  "/api/comments/{id}", ["id"], True, "edit a comment: --set content=..."),
    "comment-delete":  ("DELETE", "/api/comments/{id}", ["id"], False, "delete a comment"),
    "asset":           ("GET",    "/api/assets/{id}", ["id"], False, "get an asset with its recipe and where it is used"),
    "asset-update":    ("PATCH",  "/api/assets/{id}", ["id"], True, "update asset metadata or recipe: --set tags='[\"starter\"]'"),
    "asset-archive":   ("DELETE", "/api/assets/{id}", ["id"], False, "archive an asset (soft; restore with asset-update --set isArchived=false)"),
    "folders":         ("GET",    "/api/folders", [], False, "list folders (--query projectId=... or scope=all)"),
    "folder-create":   ("POST",   "/api/folders", [], True, "create a folder: --set name=... --set projectId=..."),
    "folder-update":   ("PATCH",  "/api/folders/{id}", ["id"], True, "rename or move a folder"),
    "folder-delete":   ("DELETE", "/api/folders/{id}", ["id"], False, "delete a folder"),
    "timeline":        ("GET",    "/api/videos/{id}/timeline", ["id"], False, "get a video's multi-track timeline"),
    "timeline-layout": ("POST",   "/api/videos/{id}/timeline/from-beats", ["id"], True, "lay the active takes onto the timeline in beat order"),
    "clip-add":        ("POST",   "/api/timeline/clips", [], True, "place a clip: --set trackId=... --set assetId=... --set startTime=0 --set duration=5"),
    "clip-update":     ("PATCH",  "/api/timeline/clips/{id}", ["id"], True, "move, trim or re-level a clip"),
    "clip-delete":     ("DELETE", "/api/timeline/clips/{id}", ["id"], False, "remove a clip"),
    "track-add":       ("POST",   "/api/timeline/tracks", [], True, "add or configure a track"),
    "track-update":    ("PATCH",  "/api/timeline/tracks/{id}", ["id"], True, "mute, rename or re-level a track"),
    "track-delete":    ("DELETE", "/api/timeline/tracks/{id}", ["id"], False, "delete a track"),
    "renders":         ("GET",    "/api/videos/{id}/assemblies", ["id"], False, "list a video's renders"),
    "render":          ("GET",    "/api/assembly/{id}", ["id"], False, "get one render job (status, progress, QA)"),
    "render-delete":   ("DELETE", "/api/assembly/{id}", ["id"], False, "remove a render (an attached asset is kept)"),
    "tags":            ("GET",    "/api/admin/tags", [], False, "list config tags"),
    "tag-add":         ("POST",   "/api/admin/tags", [], True, "add a tag: --set category=asset_tag --set name=..."),
    "tag-update":      ("PATCH",  "/api/admin/tags/{id}", ["id"], True, "rename or recolour a tag"),
    "tag-delete":      ("DELETE", "/api/admin/tags/{id}", ["id"], False, "delete a tag"),
    "webhooks":        ("GET",    "/api/webhooks/subscribe", [], False, "list webhook subscriptions"),
    "webhook-add":     ("POST",   "/api/webhooks/subscribe", [], True, "register a webhook: --set url=https://..."),
    "webhook-delete":  ("DELETE", "/api/webhooks/{id}", ["id"], False, "remove a webhook"),
    "openapi":         ("GET",    "/api/openapi.json", [], False, "the full API description"),
}


def cmd_simple(st, args):
    method, template, ids, has_body, _ = SIMPLE[args.command]
    path = template.format(**{k: getattr(args, k) for k in ids})
    params = dict(q.split("=", 1) for q in (args.query or [])) or None
    body = body_from(args) if has_body else None
    out(st.request(method, path, json=body if has_body else None, params=params))


def cmd_assets(st, args):
    params = {"projectId": args.project, "scope": args.scope or ("project" if args.project else "all"),
              "mediaType": args.media_type, "q": args.q, "tags": args.tags, "sourceType": args.source_type,
              "limit": args.limit, "offset": args.offset,
              "includeArchived": "true" if args.include_archived else None}
    res = st.get("/api/assets", **params)
    if args.full:
        out(res)
        return
    out({"total": res["total"], "items": [
        {"id": a["id"], "name": a["name"], "mediaType": a["mediaType"], "tags": a["tags"],
         "sourceType": a.get("sourceType"), "model": a.get("generatorModel"),
         "duration": a.get("duration"), "fileSize": a["fileSize"], "fileUrl": a["fileUrl"]} for a in res["items"]]})


def cmd_asset_delete(st, args):
    out(st.request("DELETE", f"/api/assets/{args.id}", params={"hard": "true"}))


def cmd_asset_replace(st, args):
    out(st.replace_file(args.id, args.file))


def build_parser():
    p = argparse.ArgumentParser(prog="studio.py", description="SNN Studio API - one command per task.")
    p.add_argument("--base-url", help="Studio address for this call (default: the snn-studio.json config)")
    p.add_argument("--agent-id", help="acting agent name (default: config, else the agent's folder name)")
    p.add_argument("--dry-run", action="store_true",
                   help="show every write (method, path, body) and send none of them; reads still run")
    sub = p.add_subparsers(dest="command", required=True, metavar="<command>")

    def add(name, fn, help_text):
        sp = sub.add_parser(name, help=help_text, description=help_text)
        sp.set_defaults(fn=fn)
        return sp

    add("whoami", cmd_whoami, "show which Studio this is and who the agent is signed in as")

    sp = add("find", cmd_find, "is this local file already in the Studio? (by SHA-256, nothing is uploaded)")
    sp.add_argument("file")

    sp = add("upload", cmd_upload, "upload a file to the library with its recipe")
    sp.add_argument("file")
    sp.add_argument("--project", help="project id (omit for the shared library)")
    sp.add_argument("--folder")
    sp.add_argument("--name")
    sp.add_argument("--tags", help="comma-separated")
    sp.add_argument("--notes")
    add_recipe_args(sp)

    sp = add("upload-dir", cmd_upload_dir, "bring a folder of loose media into the Studio (skips files it already holds)")
    sp.add_argument("dir")
    sp.add_argument("--project", required=True, help="project id the files belong to")
    sp.add_argument("--exclude", action="append", metavar="DIRNAME", help="folder name to skip, repeatable (e.g. temp)")
    sp.add_argument("--tags", help="comma-separated tags for every file")
    sp.add_argument("--source-type", default="uploaded", choices=["uploaded", "stock"],
                    help="loose files have no recipe, so they are recorded as uploaded (default) or stock")
    sp.add_argument("--note", help="prefix for each asset's notes; the file's relative path is appended")
    sp.add_argument("--archive", action="store_true", help="archive each asset after upload (kept, hidden from the default view)")
    sp.add_argument("--dry-run", action="store_true", help="report what would be uploaded, upload nothing")
    sp.add_argument("--list", action="store_true", help="include the per-file lists in the output")

    sp = add("stage", cmd_stage, "upload a finished file with its recipe AND put it on a beat as a take")
    sp.add_argument("--beat", required=True)
    sp.add_argument("--file", required=True)
    sp.add_argument("--tag", required=True, choices=TAKE_TAGS, help="which drawer on the beat")
    sp.add_argument("--label", help="take label, e.g. 'Take 3 - tighter framing'")
    sp.add_argument("--name", help="asset name (default: the file name)")
    sp.add_argument("--tags", help="comma-separated asset tags")
    g = sp.add_mutually_exclusive_group()
    g.add_argument("--active", action="store_true", help="make this the selected take")
    g.add_argument("--inactive", action="store_true", help="keep it as a candidate (use for rejected takes)")
    sp.add_argument("--rating", choices=["winner", "neutral", "needs_work", "needs_review"])
    sp.add_argument("--feedback", help="why it passed or failed QA")
    sp.add_argument("--notes", help="director intent (for reference takes: why it is included)")
    sp.add_argument("--plan", metavar="COMMENT_ID", help="the plan comment this fulfils; it is marked resolved")
    add_recipe_args(sp)

    sp = add("generate", cmd_generate,
             "generate with the comfyui skill and stage every output on a beat with its recipe. "
             "Any flag not listed here (--prompt, --prompt-file -, --seed, --override k=v, --set N.I=v, "
             "--workflow FILE, --model-label, --free-memory-first, ...) goes straight to comfyui generate.py")
    sp.add_argument("workflow_name", nargs="?", help="bundled comfyui workflow (comfyui generate.py list)")
    sp.add_argument("--input", action="append", metavar="KEY=PATH|asset:ID",
                    help="input file for a workflow field; asset:<id> downloads it from the Studio and records the id")
    sp.add_argument("--beat", help="beat to stage the outputs on (omit to keep them local)")
    sp.add_argument("--tag", choices=TAKE_TAGS, help="which drawer on the beat")
    sp.add_argument("--label", help="take label (also stored in the recipe)")
    sp.add_argument("--plan", metavar="COMMENT_ID", help="the plan comment this run fulfils; resolved once staged")
    sp.add_argument("--rating", choices=["winner", "neutral", "needs_work", "needs_review"],
                    help="take rating (default needs_review, none for reference)")
    sp.add_argument("--out-dir", help="where outputs are saved (default <agent root>/temp/comfy-out; "
                                      "use the project's temp/comfy-out on project work)")
    sp.add_argument("--no-wait", action="store_true",
                    help="queue and return at once; finish later with `studio.py collect <promptId>`")

    sp = add("collect", cmd_collect, "finish a `generate --no-wait` run: download the outputs and stage them "
                                     "(exit 3 = still rendering; safe to repeat)")
    sp.add_argument("prompt_id")
    sp.add_argument("--out-dir", help="the same --out-dir the generate used")
    sp.add_argument("--wait", action="store_true", help="wait inside the command (short jobs)")
    sp.add_argument("--timeout", type=int, help="with --wait: seconds to wait")

    sp = add("plan", cmd_plan, "record a generation plan on a beat BEFORE generating")
    sp.add_argument("--beat", required=True)
    sp.add_argument("--kind", required=True, choices=TAKE_TAGS)
    sp.add_argument("--model", required=True)
    sp.add_argument("--prompt")
    sp.add_argument("--prompt-file")
    sp.add_argument("--seed")
    sp.add_argument("--inputs", help="comma-separated asset ids to be used as inputs")
    sp.add_argument("--params", help="JSON object of settings")
    sp.add_argument("--why", help="the directing reason for this take")

    sp = add("comment", cmd_comment, "post a comment on a beat (QA log, retake note), a whole video or a whole project")
    g = sp.add_mutually_exclusive_group(required=True)
    g.add_argument("--beat")
    g.add_argument("--video", help="comment on the video as a whole")
    g.add_argument("--project", help="comment on the project as a whole (id or slug)")
    sp.add_argument("--text")
    sp.add_argument("--text-file")
    sp.add_argument("--timecode", type=float)
    sp.add_argument("--retake", action="store_true", help="also flag the beat needs_retake")
    sp.add_argument("--resolved", action="store_true", help="post it already resolved (a log entry, not an open task)")

    sp = add("resolve", cmd_resolve, "mark comments resolved")
    sp.add_argument("comment", nargs="+")
    sp.add_argument("--reopen", action="store_true")

    sp = add("inbox", cmd_inbox, "what is waiting on the agent: retakes, open comments (beat, video and project), unstaged plans")
    g = sp.add_mutually_exclusive_group(required=True)
    g.add_argument("--video")
    g.add_argument("--project")

    sp = add("events", cmd_events, "poll a project's activity (retake_requested, comment_added, beat_approved, ...)")
    sp.add_argument("--project", required=True)
    sp.add_argument("--since", help="ISO time; only newer events")
    sp.add_argument("--type")
    sp.add_argument("--unread", action="store_true")
    sp.add_argument("--limit", type=int)
    sp.add_argument("--mark-read", action="store_true")

    sp = add("assets", cmd_assets, "search the media library")
    sp.add_argument("--project")
    sp.add_argument("--scope", choices=["all", "project", "shared"])
    sp.add_argument("--media-type", choices=["video", "audio", "image"])
    sp.add_argument("--tags", help="comma-separated; all must match")
    sp.add_argument("--source-type", choices=["generated", "edited", "uploaded", "stock"])
    sp.add_argument("-q", help="search name, notes, tags")
    sp.add_argument("--limit", type=int)
    sp.add_argument("--offset", type=int)
    sp.add_argument("--include-archived", action="store_true")
    sp.add_argument("--full", action="store_true", help="full records instead of the short listing")

    sp = add("asset-delete", cmd_asset_delete, "permanently delete an asset and its file (prefer asset-archive)")
    sp.add_argument("id")

    sp = add("asset-replace", cmd_asset_replace, "replace an asset's file, keeping its id and every place it is used")
    sp.add_argument("id")
    sp.add_argument("file")

    sp = add("download", cmd_download, "download media from the Studio to a local path")
    g = sp.add_mutually_exclusive_group(required=True)
    g.add_argument("--asset", help="asset id")
    g.add_argument("--render", help="render (assembly job) id")
    g.add_argument("--url", help="an /uploads/... URL")
    sp.add_argument("--out", required=True, help="file path, or an existing folder")
    sp.add_argument("--proxy", action="store_true", help="the small 720p proxy instead of the original")

    sp = add("assemble", cmd_assemble, "render a video's timeline with the Studio's assembly engine")
    sp.add_argument("--video", required=True)
    sp.add_argument("--type", required=True, choices=["preview", "master"])
    sp.add_argument("--layout", action="store_true", help="first lay the active takes onto the timeline in beat order")
    sp.add_argument("--wait", action="store_true")
    sp.add_argument("--timeout", type=int, default=3600)

    sp = add("attach-render", cmd_attach_render, "attach a cut made outside the engine as a video's preview or master")
    sp.add_argument("--video", required=True)
    sp.add_argument("--type", required=True, choices=["preview", "master"])
    sp.add_argument("--asset", help="an asset already in the library")
    sp.add_argument("--file", help="or a local file to upload first")
    sp.add_argument("--note")
    add_recipe_args(sp)

    sp = add("call", cmd_call, "any API call: call GET /api/... [--query k=v] [--set k=v | --data '{...}']")
    sp.add_argument("method")
    sp.add_argument("path")
    sp.add_argument("--query", action="append", metavar="k=v")
    sp.add_argument("--set", action="append", metavar="k=v")
    sp.add_argument("--data", help="JSON body")

    for name, (_, _, ids, has_body, help_text) in SIMPLE.items():
        sp = add(name, cmd_simple, help_text)
        for i in ids:
            sp.add_argument(i)
        sp.add_argument("--query", action="append", metavar="k=v")
        if has_body:
            sp.add_argument("--set", action="append", metavar="k=v", help="body field; value is JSON when it parses, else text")
            sp.add_argument("--data", help="JSON body (merged under --set)")
    return p


# generate: studio.py's own flags; everything else goes to comfyui generate.py untouched.
GEN_OWN_VALUE = {"--input", "--beat", "--tag", "--label", "--plan", "--rating", "--out-dir"}
GEN_OWN_FLAG = {"--no-wait", "-h", "--help"}
COMFY_FLAGS_WITHOUT_VALUE = {"--lora", "--refine-prompt", "--free-memory-first"}


def split_generate_args(argv):
    """For `generate`, take comfyui's flags (and their values) out before argparse sees them, so a
    flag's value is never mistaken for the workflow name. Returns (argv for studio.py, comfyui args)."""
    i = 0
    while i < len(argv) and argv[i] in ("--base-url", "--agent-id", "--dry-run"):  # global options come first
        i += 1 if argv[i] == "--dry-run" else 2
    if i >= len(argv) or argv[i] != "generate":
        return argv, []
    i += 1
    keep, extra = argv[:i], []
    while i < len(argv):
        tok = argv[i]
        name = tok.split("=", 1)[0]
        if not tok.startswith("-") or name in GEN_OWN_FLAG:
            keep.append(tok)
        elif name in GEN_OWN_VALUE:
            keep.append(tok)
            if "=" not in tok and i + 1 < len(argv):
                keep.append(argv[i + 1])
                i += 1
        else:
            extra.append(tok)
            if "=" not in tok and name not in COMFY_FLAGS_WITHOUT_VALUE and i + 1 < len(argv) \
                    and not argv[i + 1].startswith("--"):
                extra.append(argv[i + 1])
                i += 1
        i += 1
    return keep, extra


class DryResult(dict):
    """Stand-in answer for a write that a dry run did not send: any field reads as another stand-in."""

    def __missing__(self, key):
        return DryResult(id="<dry-run>")


DRY_REFUSED = {"generate", "collect"}  # they run ComfyUI, which a dry run cannot hold back


def run_dry(st, args):
    """Run the command with every non-GET request recorded instead of sent."""
    sent = []
    real = st.request

    def request(method, path, json=None, params=None, files=None, data=None, timeout=None):
        if method.upper() == "GET":
            return real(method, path, json=json, params=params, files=files, data=data, timeout=timeout)
        sent.append({"method": method.upper(), "path": path, "params": params, "body": json,
                     "files": sorted(files) if files else None, "form": data})
        return DryResult(id="<dry-run>")

    st.request = request
    if getattr(args, "wait", False):
        args.wait = False
    stopped = None
    saved, sys.stdout = sys.stdout, open(os.devnull, "w", encoding="utf-8")
    try:
        args.fn(st, args)
    except (StudioError, KeyError, TypeError, ValueError) as e:
        if isinstance(e, StudioError) and str(e).startswith("SNN Studio is unreachable"):
            raise
        stopped = f"{type(e).__name__}: {e}"
    finally:
        sys.stdout.close()
        sys.stdout = saved
    result = {"dry_run": True, "would_send": sent}
    if stopped:
        result["stopped_early"] = stopped
    out(result)


def main(argv=None):
    # Piped text in (a prompt on stdin) and messages out are UTF-8, not the Windows code page.
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass
    parser = build_parser()
    argv, extra = split_generate_args(list(sys.argv[1:] if argv is None else argv))
    args = parser.parse_args(argv)
    args.extra = extra
    if args.dry_run and args.command in DRY_REFUSED:
        sys.stderr.write(f"studio: --dry-run does not apply to {args.command} (it runs ComfyUI). "
                         "Use comfyui generate.py's own checks, or leave --beat off.\n")
        return 2
    try:
        st = StudioClient(base_url=args.base_url, agent_id=args.agent_id)
        if args.dry_run:
            run_dry(st, args)
        else:
            args.fn(st, args)
    except comfyui_runs.RunError as e:
        sys.stderr.write(f"studio: {e}\n")
        return e.code
    except StudioError as e:
        sys.stderr.write(f"studio: {e}\n")
        if e.details:
            sys.stderr.write(json.dumps(e.details, indent=2, default=str) + "\n")
        return 4 if str(e).startswith("SNN Studio is unreachable") else 1
    except (ValueError, OSError) as e:
        sys.stderr.write(f"studio: {type(e).__name__}: {e}\n")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
