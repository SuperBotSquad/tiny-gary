"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Check, Copy, Globe, Link2, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import type { AssetDetailDTO, FolderDTO } from "@/lib/types";
import { api, errorMessage, patch, uploadForm } from "@/lib/api";
import { formatBytes, formatDuration, formatRelative } from "@/lib/format";
import { useTags } from "@/hooks/use-tags";
import { MediaPreview } from "@/components/media/media-preview";
import { TagBadge } from "@/components/studio/tag-badge";
import { HelpTip } from "@/components/studio/help-tip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";

export function AssetInspector({
  assetId,
  open,
  onOpenChange,
  projectId,
  folders,
  onChanged,
}: {
  assetId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId?: string | null;
  folders: FolderDTO[];
  onChanged: () => void;
}) {
  const { data: asset, mutate } = useSWR<AssetDetailDTO>(assetId && open ? `/api/assets/${assetId}` : null);
  const { assetTags } = useTags();
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [newTag, setNewTag] = useState("");
  const [sourceType, setSourceType] = useState("uploaded");
  const [generatorModel, setGeneratorModel] = useState("");
  const [prompt, setPrompt] = useState("");
  const [negativePrompt, setNegativePrompt] = useState("");
  const [seed, setSeed] = useState("");
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const replaceRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (asset) {
      setName(asset.name);
      setNotes(asset.notes ?? "");
      setSourceType(asset.sourceType ?? (asset.generatorModel ? "generated" : "uploaded"));
      setGeneratorModel(asset.generatorModel ?? "");
      setPrompt(asset.prompt ?? "");
      setNegativePrompt(asset.negativePrompt ?? "");
      setSeed(asset.seed ?? "");
    }
  }, [asset]);

  async function save(body: Record<string, unknown>) {
    if (!asset) return;
    try {
      await patch(`/api/assets/${asset.id}`, body);
      await mutate();
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {asset ? (
          <>
            <SheetHeader>
              <SheetTitle className="truncate pr-6">{asset.name}</SheetTitle>
              <SheetDescription>
                {asset.mediaType} · {formatBytes(asset.fileSize)}
                {asset.width ? ` · ${asset.width}×${asset.height}` : ""}
                {asset.duration != null ? ` · ${formatDuration(asset.duration)}` : ""} · added {formatRelative(asset.createdAt)}
                {asset.uploadedBy ? ` by ${asset.uploadedBy}` : ""}
              </SheetDescription>
            </SheetHeader>

            <div className="space-y-5 px-4 pb-6">
              <div className="overflow-hidden rounded-lg border border-border bg-black/40">
                <div className={asset.mediaType === "audio" ? "h-16 text-[var(--studio-a1)]" : "aspect-video"}>
                  <MediaPreview asset={asset} />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asset-name">Name</Label>
                <Input id="asset-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== asset.name && save({ name })} />
              </div>

              <div className="space-y-1.5">
                <Label>Tags</Label>
                <div className="flex flex-wrap gap-1">
                  {asset.tags.map((t) => (
                    <TagBadge key={t} tag={t} onRemove={() => save({ tags: asset.tags.filter((x) => x !== t) })} />
                  ))}
                  {asset.tags.length === 0 && <span className="text-xs text-muted-foreground">No tags</span>}
                </div>
                <div className="flex gap-2">
                  <Input
                    list="asset-tag-options"
                    placeholder="add tag…"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && newTag.trim()) {
                        void save({ tags: [...asset.tags, newTag.trim().toLowerCase()] });
                        setNewTag("");
                      }
                    }}
                  />
                  <datalist id="asset-tag-options">
                    {assetTags.map((t) => (
                      <option key={t.id} value={t.name} />
                    ))}
                  </datalist>
                  <Button
                    variant="outline"
                    onClick={() => {
                      if (!newTag.trim()) return;
                      void save({ tags: [...asset.tags, newTag.trim().toLowerCase()] });
                      setNewTag("");
                    }}
                  >
                    Add
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Folder</Label>
                <Select value={asset.folderId ?? "root"} onValueChange={(v) => save({ folderId: v === "root" ? null : v })}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Root" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="root">(root)</SelectItem>
                    {folders.map((f) => (
                      <SelectItem key={f.id} value={f.id}>
                        {f.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="asset-notes">Notes</Label>
                <Textarea id="asset-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (asset.notes ?? "") && save({ notes })} />
              </div>

              <div className="space-y-3 rounded-lg border border-border/80 bg-muted/20 p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Sparkles className="size-3.5 text-amber-400" />
                    <span>Generation Recipe & Provenance</span>
                  </div>
                  <span className="rounded bg-muted/60 px-1.5 py-0.5 text-[10px] font-mono uppercase text-muted-foreground">
                    {sourceType}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Source Type</Label>
                    <Select
                      value={sourceType}
                      onValueChange={(v) => {
                        setSourceType(v);
                        void save({ sourceType: v });
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="uploaded">Uploaded</SelectItem>
                        <SelectItem value="generated">AI Generated</SelectItem>
                        <SelectItem value="stock">Stock</SelectItem>
                        <SelectItem value="edited">Edited (FFmpeg / manual)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Generator Model</Label>
                    <Input
                      className="h-8 text-xs font-mono"
                      placeholder="e.g. video-i2v-model"
                      value={generatorModel}
                      onChange={(e) => setGeneratorModel(e.target.value)}
                      onBlur={() => generatorModel !== (asset.generatorModel ?? "") && save({ generatorModel })}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="asset-prompt" className="text-[11px] text-muted-foreground">Prompt</Label>
                    {prompt && (
                      <Button
                        variant="ghost"
                        size="xs"
                        className="h-5 gap-1 px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          void navigator.clipboard.writeText(prompt);
                          setCopiedPrompt(true);
                          setTimeout(() => setCopiedPrompt(false), 1500);
                        }}
                      >
                        {copiedPrompt ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                        {copiedPrompt ? "Copied" : "Copy"}
                      </Button>
                    )}
                  </div>
                  <Textarea
                    id="asset-prompt"
                    rows={3}
                    className="text-xs font-mono"
                    placeholder="Positive generation prompt..."
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onBlur={() => prompt !== (asset.prompt ?? "") && save({ prompt })}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="asset-seed" className="text-[11px] text-muted-foreground">Seed</Label>
                    <Input
                      id="asset-seed"
                      className="h-8 text-xs font-mono"
                      placeholder="e.g. 4281903"
                      value={seed}
                      onChange={(e) => setSeed(e.target.value)}
                      onBlur={() => seed !== (asset.seed ?? "") && save({ seed })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="asset-neg" className="text-[11px] text-muted-foreground">Negative Prompt</Label>
                    <Input
                      id="asset-neg"
                      className="h-8 text-xs"
                      placeholder="blurry, distorted..."
                      value={negativePrompt}
                      onChange={(e) => setNegativePrompt(e.target.value)}
                      onBlur={() => negativePrompt !== (asset.negativePrompt ?? "") && save({ negativePrompt })}
                    />
                  </div>
                </div>

                {asset.inputAssetIds && (
                  <div className="rounded bg-muted/40 p-1.5 text-[10px] text-muted-foreground font-mono">
                    <span className="font-semibold text-foreground/80">Input Assets:</span> {asset.inputAssetIds}
                  </div>
                )}
                {asset.paramsJson && (
                  <div className="rounded bg-muted/40 p-1.5 text-[10px] text-muted-foreground font-mono">
                    <span className="font-semibold text-foreground/80">Params:</span> {asset.paramsJson}
                  </div>
                )}
              </div>

              <Separator />

              <div>
                <div className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Usage</div>
                {asset.usage.videoCount === 0 ? (
                  <p className="text-xs text-muted-foreground">Not used in any video yet.</p>
                ) : (
                  <>
                    <p className="text-sm">
                      Used in {asset.usage.videoCount} video{asset.usage.videoCount === 1 ? "" : "s"} ({asset.usage.takeCount} takes, {asset.usage.clipCount} clips)
                    </p>
                    <ul className="mt-1 space-y-0.5 text-xs">
                      {asset.usage.videos.map((v) => (
                        <li key={v.id}>
                          <a className="hover:underline" href={`/videos/${v.id}`}>
                            {v.title}
                          </a>
                          <span className="text-muted-foreground">
                            {" "}
                            — {v.viaTakes ? `${v.viaTakes} take${v.viaTakes === 1 ? "" : "s"}` : ""}
                            {v.viaTakes && v.viaClips ? ", " : ""}
                            {v.viaClips ? `${v.viaClips} clip${v.viaClips === 1 ? "" : "s"}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>

              <Separator />

              <div className="flex flex-wrap gap-2">
                {projectId && asset.projectId !== projectId && (
                  <HelpTip tip="Move this asset into the current project's media pool">
                    <Button variant="outline" size="sm" onClick={() => save({ projectId })}>
                      <Link2 /> Link to this project
                    </Button>
                  </HelpTip>
                )}
                {asset.projectId && (
                  <HelpTip tip="Promote to the Global Workspace Library so every project can use it">
                    <Button variant="outline" size="sm" onClick={() => save({ projectId: null })}>
                      <Globe /> Make global
                    </Button>
                  </HelpTip>
                )}
                <HelpTip tip="Swap the media file. The asset id and every take/clip referencing it are preserved.">
                  <Button variant="outline" size="sm" onClick={() => replaceRef.current?.click()}>
                    <RefreshCw /> Replace media file
                  </Button>
                </HelpTip>
                <input
                  ref={replaceRef}
                  type="file"
                  className="hidden"
                  accept="video/*,audio/*,image/*"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    const form = new FormData();
                    form.append("file", file);
                    try {
                      await uploadForm(`/api/assets/${asset.id}/replace`, form);
                      toast.success("Media replaced");
                      await mutate();
                      onChanged();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                />
                {asset.isArchived ? (
                  <Button variant="outline" size="sm" onClick={() => save({ isArchived: false })}>
                    <ArchiveRestore /> Restore
                  </Button>
                ) : (
                  <HelpTip tip="Hide from the library without deleting. Existing takes and clips keep working.">
                    <Button variant="outline" size="sm" onClick={() => save({ isArchived: true })}>
                      <Archive /> Archive
                    </Button>
                  </HelpTip>
                )}
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={async () => {
                    if (!confirm(`Permanently delete "${asset.name}"? Takes and clips using it will be removed.`)) return;
                    try {
                      await api(`/api/assets/${asset.id}?hard=true`, { method: "DELETE" });
                      toast.success("Asset deleted");
                      onOpenChange(false);
                      onChanged();
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                >
                  <Trash2 /> Delete
                </Button>
              </div>

              <div className="rounded-md bg-muted/50 p-2 text-[10px] text-muted-foreground">
                <div>id: {asset.id}</div>
                <div className="truncate">file: {asset.fileUrl}</div>
                {asset.proxyUrl && <div className="truncate">proxy: {asset.proxyUrl}</div>}
                {asset.hash && <div className="truncate">sha256: {asset.hash}</div>}
              </div>
            </div>
          </>
        ) : (
          <div className="p-6 text-sm text-muted-foreground">Loading…</div>
        )}
      </SheetContent>
    </Sheet>
  );
}
