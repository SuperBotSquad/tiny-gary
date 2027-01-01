"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Flag } from "lucide-react";
import type { BeatDTO } from "@/lib/types";
import { errorMessage, post } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Revision drawer: posts a retake note and emits `retake_requested` for agents. */
export function RetakeDialog({
  open,
  onOpenChange,
  videoId,
  beat,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  videoId: string;
  beat: BeatDTO | null;
  onDone: () => void;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!beat || !note.trim()) return;
    setBusy(true);
    try {
      await post(`/api/videos/${videoId}/beats/${beat.id}/comments`, { content: note.trim(), requestRetake: true });
      toast.success("Retake requested — agents have been notified");
      setNote("");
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
          <DialogTitle className="flex items-center gap-2">
            <Flag className="size-4 text-red-400" /> Flag {beat?.title ?? "beat"} for retake
          </DialogTitle>
          <DialogDescription>
            Describe what should change. The beat moves to <strong>needs_retake</strong> and a <code>retake_requested</code> event is emitted to polling agents and webhooks.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={5}
          placeholder="Make the character look surprised and frame wider."
          autoFocus
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy || !note.trim()}>
            {busy ? "Sending…" : "Request retake"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
