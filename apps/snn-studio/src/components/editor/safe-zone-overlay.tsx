"use client";

/**
 * Mobile safe-zone overlay for vertical (9:16) cuts: approximates the UI chrome of
 * TikTok / Reels / Shorts (top bar, right-side action rail, bottom caption area)
 * so essential graphics such as phone numbers stay inside the clear region.
 */
export function SafeZoneOverlay({ aspectRatio }: { aspectRatio: string }) {
  if (aspectRatio !== "9:16") {
    return (
      <div className="pointer-events-none absolute inset-0">
        {/* Action-safe (90%) and title-safe (80%) guides for landscape / square */}
        <div className="absolute inset-[5%] border border-dashed border-yellow-300/50" />
        <div className="absolute inset-[10%] border border-dashed border-emerald-300/50" />
        <span className="absolute left-[10%] top-[10%] -translate-y-full px-1 text-[9px] text-emerald-300/80">title safe</span>
      </div>
    );
  }
  return (
    <div className="pointer-events-none absolute inset-0 text-[9px] text-white/80">
      {/* Top: status bar + tabs */}
      <div className="absolute inset-x-0 top-0 h-[12%] bg-red-500/25">
        <span className="absolute bottom-1 left-2">top UI (tabs / search)</span>
      </div>
      {/* Right rail: avatar, like, comment, share */}
      <div className="absolute bottom-[22%] right-0 top-[40%] w-[16%] bg-red-500/25">
        <div className="absolute inset-x-0 top-0 flex flex-col items-center gap-3 pt-2">
          {["avatar", "like", "comment", "share"].map((l) => (
            <span key={l} className="size-6 rounded-full border border-white/60" title={l} />
          ))}
        </div>
      </div>
      {/* Bottom: caption + sound + nav */}
      <div className="absolute inset-x-0 bottom-0 h-[22%] bg-red-500/25">
        <span className="absolute left-2 top-1">caption / username / sound</span>
      </div>
      {/* Clear zone */}
      <div className="absolute inset-x-[6%] bottom-[23%] top-[13%] mr-[12%] border border-dashed border-emerald-300/70">
        <span className="absolute left-1 top-1 text-emerald-300">safe zone</span>
      </div>
    </div>
  );
}
