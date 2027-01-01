"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { FolderOpen, Globe, Import, Search } from "lucide-react";
import type { AssetDTO, AssetListDTO, FolderDTO } from "@/lib/types";
import { api, del, errorMessage, patch, post } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useTags } from "@/hooks/use-tags";
import { Dropzone } from "@/components/media/dropzone";
import { FolderTree } from "@/components/media/folder-tree";
import { AssetCard } from "@/components/media/asset-card";
import { AssetInspector } from "@/components/media/asset-inspector";
import { EmptyState } from "@/components/studio/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";

type Scope = "project" | "all" | "shared";
const MEDIA_FILTERS = ["all", "video", "audio", "image"] as const;

export function MediaPool({
  projectId,
  pickMode = false,
  onPick,
  mediaTypes,
  pickLabel,
}: {
  projectId?: string;
  pickMode?: boolean;
  onPick?: (asset: AssetDTO) => void;
  mediaTypes?: Array<"video" | "audio" | "image">;
  pickLabel?: string;
}) {
  const [scope, setScope] = useState<Scope>(projectId ? "project" : "all");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<(typeof MEDIA_FILTERS)[number]>("all");
  const [tagFilter, setTagFilter] = useState<string[]>([]);
  const [q, setQ] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const { assetTags } = useTags();

  const scopeParam =
    scope === "all"
      ? "scope=all"
      : scope === "shared"
        ? "scope=shared"
        : `projectId=${projectId}`;
  const folderParam = folderId ? `&folderId=${folderId}` : "";
  const params = new URLSearchParams();
  if (mediaType !== "all") params.set("mediaType", mediaType);
  else if (mediaTypes?.length === 1) params.set("mediaType", mediaTypes[0]);
  tagFilter.forEach((t) => params.append("tags", t));
  if (q.trim()) params.set("q", q.trim());
  if (includeArchived) params.set("includeArchived", "true");
  const assetsKey = `/api/assets?${scopeParam}${folderParam}&${params.toString()}`;
  const foldersKey = `/api/folders?${scopeParam}`;

  const { data: assets, mutate: mutateAssets, isLoading } = useSWR<AssetListDTO>(assetsKey);
  const { data: folders = [], mutate: mutateFolders } = useSWR<FolderDTO[]>(foldersKey);

  const visible = useMemo(() => {
    const items = assets?.items ?? [];
    return mediaTypes?.length ? items.filter((a) => mediaTypes.includes(a.mediaType as "video")) : items;
  }, [assets, mediaTypes]);

  const refresh = () => {
    void mutateAssets();
    void mutateFolders();
  };

  async function createFolder(parentId: string | null) {
    const name = prompt("Folder name");
    if (!name?.trim()) return;
    try {
      await post("/api/folders", { name: name.trim(), parentId, projectId: scope === "project" ? projectId : null });
      void mutateFolders();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  async function renameFolder(folder: FolderDTO) {
    const name = prompt("Rename folder", folder.name);
    if (!name?.trim() || name === folder.name) return;
    try {
      await patch(`/api/folders/${folder.id}`, { name: name.trim() });
      void mutateFolders();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  async function deleteFolder(folder: FolderDTO) {
    if (!confirm(`Delete folder "${folder.name}"? Assets inside move to the root; subfolders are removed.`)) return;
    try {
      await del(`/api/folders/${folder.id}`);
      if (folderId === folder.id) setFolderId(null);
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }
  async function moveAsset(assetId: string, target: string | null) {
    try {
      await patch(`/api/assets/${assetId}`, { folderId: target });
      refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="flex min-h-[420px] gap-4">
      <aside className="w-60 shrink-0 space-y-3">
        <div className="flex flex-col gap-1 rounded-lg bg-muted p-1 text-xs">
          {projectId ? (
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => {
                  setScope("project");
                  setFolderId(null);
                }}
                className={cn(
                  "inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-all cursor-pointer",
                  scope === "project" ? "bg-background text-foreground shadow-xs font-semibold" : "text-muted-foreground hover:text-foreground",
                )}
                title="Assets in this project"
              >
                <FolderOpen className="size-3" /> Project
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope("all");
                  setFolderId(null);
                }}
                className={cn(
                  "inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-all cursor-pointer",
                  scope === "all" ? "bg-background text-foreground shadow-xs font-semibold" : "text-muted-foreground hover:text-foreground",
                )}
                title="All assets across all studio projects"
              >
                <Globe className="size-3" /> All
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope("shared");
                  setFolderId(null);
                }}
                className={cn(
                  "inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-all cursor-pointer",
                  scope === "shared" ? "bg-background text-foreground shadow-xs font-semibold" : "text-muted-foreground hover:text-foreground",
                )}
                title="Shared global assets (logos, music, foley)"
              >
                Shared
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => {
                  setScope("all");
                  setFolderId(null);
                }}
                className={cn(
                  "inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-all cursor-pointer",
                  scope === "all" ? "bg-background text-foreground shadow-xs font-semibold" : "text-muted-foreground hover:text-foreground",
                )}
                title="All assets in studio"
              >
                <Globe className="size-3.5" /> All Media
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope("shared");
                  setFolderId(null);
                }}
                className={cn(
                  "inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium transition-all cursor-pointer",
                  scope === "shared" ? "bg-background text-foreground shadow-xs font-semibold" : "text-muted-foreground hover:text-foreground",
                )}
                title="Shared global assets only"
              >
                Shared Only
              </button>
            </div>
          )}
        </div>
        <FolderTree
          folders={folders}
          currentId={folderId}
          rootLabel={scope === "all" ? "All Studio Media" : scope === "shared" ? "Shared Global" : "Project Media"}
          onSelect={setFolderId}
          onCreate={createFolder}
          onRename={renameFolder}
          onDelete={deleteFolder}
          onDropAsset={moveAsset}
        />
      </aside>

      <section className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names, tags, notes…" className="w-64 pl-7" />
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-muted p-0.5 text-xs">
            {MEDIA_FILTERS.filter((m) => m === "all" || !mediaTypes || mediaTypes.includes(m)).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMediaType(m)}
                className={cn("rounded-md px-2 py-1 capitalize", mediaType === m ? "bg-background shadow" : "text-muted-foreground")}
              >
                {m}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {assetTags.map((t) => {
              const active = tagFilter.includes(t.name);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTagFilter((f) => (active ? f.filter((x) => x !== t.name) : [...f, t.name]))}
                  className={cn("rounded-full border px-2 py-0.5 text-[11px]", active ? "border-transparent text-black" : "border-border text-muted-foreground hover:text-foreground")}
                  style={active ? { background: t.color ?? "#888" } : undefined}
                >
                  {t.name}
                </button>
              );
            })}
          </div>
          <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground">
            <Checkbox checked={includeArchived} onCheckedChange={(v) => setIncludeArchived(Boolean(v))} /> archived
          </label>
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
            <Import /> Import by path / URL
          </Button>
        </div>

        <Dropzone projectId={scope === "project" ? projectId : null} folderId={folderId} onUploaded={refresh} compact />

        {isLoading ? (
          <div className="text-sm text-muted-foreground">Loading media…</div>
        ) : visible.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={q || tagFilter.length ? "No assets match these filters" : "This folder is empty"}
            description="Upload files above, import from disk or URL, or drag assets from another folder."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {visible.map((a) => (
              <AssetCard key={a.id} asset={a} selected={inspectId === a.id} onClick={() => setInspectId(a.id)} onPick={pickMode ? onPick : undefined} pickLabel={pickLabel} />
            ))}
          </div>
        )}
        {assets && assets.total > visible.length && <p className="text-xs text-muted-foreground">Showing {visible.length} of {assets.total}.</p>}
      </section>

      <AssetInspector assetId={inspectId} open={Boolean(inspectId)} onOpenChange={(o) => !o && setInspectId(null)} projectId={projectId} folders={folders} onChanged={refresh} />

      <ImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        projectId={scope === "project" ? projectId ?? null : null}
        folderId={folderId}
        onDone={refresh}
      />
    </div>
  );
}

function ImportDialog({
  open,
  onOpenChange,
  projectId,
  folderId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  projectId: string | null;
  folderId: string | null;
  onDone: () => void;
}) {
  const [source, setSource] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const isUrl = /^https?:\/\//i.test(source.trim());

  async function submit() {
    if (!source.trim()) return;
    setBusy(true);
    try {
      const body: Record<string, unknown> = { projectId, folderId };
      if (isUrl) body.sourceUrl = source.trim();
      else body.sourcePath = source.trim();
      if (tags.trim()) body.tags = tags.split(",").map((t) => t.trim()).filter(Boolean);
      const res = await api<{ asset: AssetDTO; deduplicated: boolean }>("/api/assets", { method: "POST", json: body });
      toast.success(res.deduplicated ? "Already in library — linked existing asset" : `Imported ${res.asset.name}`);
      setSource("");
      setTags("");
      onOpenChange(false);
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import media</DialogTitle>
          <DialogDescription>
            Paste an absolute file path on the studio server (inside the allowed import roots) or an http(s) URL. The same call agents use.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="import-source">Path or URL</Label>
            <Input id="import-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="C:/…/renders/seg01_take1.mp4 or https://…" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="import-tags">Tags (comma separated)</Label>
            <Input id="import-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="starter, acme" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !source.trim()}>
            {busy ? "Importing…" : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
