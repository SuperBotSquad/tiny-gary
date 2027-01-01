"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { errorMessage, uploadForm } from "@/lib/api";
import type { AssetDTO } from "@/lib/types";
import { cn } from "@/lib/utils";

interface UploadState {
  name: string;
  pct: number;
  done?: boolean;
  dedup?: boolean;
  error?: string;
}

export function Dropzone({
  projectId,
  folderId,
  tags,
  onUploaded,
  compact = false,
  className,
}: {
  projectId?: string | null;
  folderId?: string | null;
  tags?: string[];
  onUploaded?: (asset: AssetDTO, deduplicated: boolean) => void;
  compact?: boolean;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [uploads, setUploads] = useState<UploadState[]>([]);

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files);
    for (const file of list) {
      const idx = uploads.length;
      setUploads((u) => [...u, { name: file.name, pct: 0 }]);
      const form = new FormData();
      form.append("file", file);
      if (projectId) form.append("projectId", projectId);
      if (folderId) form.append("folderId", folderId);
      if (tags?.length) form.append("tags", JSON.stringify(tags));
      try {
        const res = await uploadForm<{ asset: AssetDTO; deduplicated: boolean }>("/api/assets", form, (pct) =>
          setUploads((u) => u.map((x, i) => (i === idx ? { ...x, pct } : x))),
        );
        setUploads((u) => u.map((x, i) => (i === idx ? { ...x, pct: 100, done: true, dedup: res.deduplicated } : x)));
        onUploaded?.(res.asset, res.deduplicated);
        toast.success(res.deduplicated ? `${file.name} already in library — linked existing asset` : `Uploaded ${file.name}`);
      } catch (err) {
        const msg = errorMessage(err);
        setUploads((u) => u.map((x, i) => (i === idx ? { ...x, error: msg } : x)));
        toast.error(`Upload failed: ${msg}`);
      }
    }
    setTimeout(() => setUploads((u) => u.filter((x) => !x.done)), 2500);
  }

  return (
    <div className={className}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files?.length) void handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed text-xs text-muted-foreground transition-colors",
          compact ? "px-3 py-2" : "px-4 py-6",
          over ? "border-[var(--studio-accent)] bg-[var(--studio-accent)]/10 text-foreground" : "border-border hover:border-foreground/30",
        )}
      >
        <Upload className="size-4" />
        <span>
          {compact ? "Drop files or click to upload" : "Drag & drop video, audio or images here — or click to browse"}
          {folderId ? " (into current folder)" : ""}
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          accept="video/*,audio/*,image/*"
          onChange={(e) => {
            if (e.target.files?.length) void handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {uploads.length > 0 && (
        <ul className="mt-2 space-y-1">
          {uploads.map((u, i) => (
            <li key={i} className="flex items-center gap-2 text-xs">
              <span className="w-48 truncate">{u.name}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded bg-muted">
                <div className={cn("h-full", u.error ? "bg-destructive" : "bg-[var(--studio-accent)]")} style={{ width: `${u.pct}%` }} />
              </div>
              <span className="w-24 text-right text-muted-foreground">{u.error ? "failed" : u.done ? (u.dedup ? "deduplicated" : "done") : `${u.pct}%`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
