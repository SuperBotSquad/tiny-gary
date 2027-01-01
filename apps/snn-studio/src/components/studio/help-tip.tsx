"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Contextual tooltip wrapper for studio actions. */
export function HelpTip({
  tip,
  children,
  side = "top",
  shortcut,
}: {
  tip: React.ReactNode;
  children: React.ReactElement;
  side?: "top" | "bottom" | "left" | "right";
  shortcut?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>
        <span>{tip}</span>
        {shortcut && <kbd data-slot="kbd" className="ml-1 text-background/80 bg-background/15 border-background/20">{shortcut}</kbd>}
      </TooltipContent>
    </Tooltip>
  );
}
