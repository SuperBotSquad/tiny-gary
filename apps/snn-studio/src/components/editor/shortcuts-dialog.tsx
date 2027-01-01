"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const SHORTCUTS: Array<[string, string]> = [
  ["Space", "Play / pause the preview monitor"],
  ["J / K / L", "Shuttle reverse / pause / fast-forward (press again to double speed)"],
  ["I / O", "Set in-point / out-point of the selected clip at the playhead"],
  ["← / →", "Step one frame back / forward"],
  ["Shift + ← / →", "Jump one second"],
  ["Home / End", "Go to start / end of the timeline"],
  ["Tab", "Toggle Flow View ↔ Filmstrip View"],
  ["Delete / Backspace", "Remove the selected clip from the timeline"],
  ["Esc", "Clear selection"],
  ["?", "Show this cheatsheet"],
];

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Shortcuts are ignored while typing in a text field.</DialogDescription>
        </DialogHeader>
        <table className="w-full text-sm">
          <tbody>
            {SHORTCUTS.map(([k, d]) => (
              <tr key={k} className="border-t border-border">
                <td className="py-1.5 pr-4 whitespace-nowrap">
                  <kbd>{k}</kbd>
                </td>
                <td className="py-1.5 text-muted-foreground">{d}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </DialogContent>
    </Dialog>
  );
}
