"use client";

import { useState } from "react";
import { toast } from "sonner";
import { errorMessage, post } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ScriptImportDialog({
  open,
  onOpenChange,
  videoId,
  hasBeats,
  onImported,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  videoId: string;
  hasBeats: boolean;
  onImported: () => void;
}) {
  const [text, setText] = useState("");
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const blocks = text.split(/\n\s*\n+/).filter((b) => b.trim()).length;

  async function submit() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const beats = await post<unknown[]>(`/api/videos/${videoId}/import-script`, { rawText: text, replace });
      toast.success(`Created ${blocks} beat${blocks === 1 ? "" : "s"} (${beats.length} total)`);
      setText("");
      onOpenChange(false);
      onImported();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Paste script &amp; auto-split</DialogTitle>
          <DialogDescription>
            Each blank-line-separated paragraph becomes a beat. Start a paragraph with <code>TOM:</code> to set the character, or <code># Title</code> on its own line to name the beat.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={14}
          className="font-mono text-xs"
          placeholder={"# The Problem\nTOM: Good evening. Tonight, the water in Scranton has opinions.\n\nBARBARA: Experts call it 'spicy'. Residents call it 'Tuesday'."}
          autoFocus
        />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{blocks} beat{blocks === 1 ? "" : "s"} detected</span>
          {hasBeats && (
            <label className="flex items-center gap-1.5">
              <Checkbox checked={replace} onCheckedChange={(v) => setReplace(Boolean(v))} /> Replace existing beats (otherwise append)
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !text.trim()}>
            {busy ? "Splitting…" : `Create ${blocks} beat${blocks === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
