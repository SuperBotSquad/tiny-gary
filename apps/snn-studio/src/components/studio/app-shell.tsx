"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, CircleHelp, Clapperboard, FolderOpen, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useMe } from "@/hooks/use-me";
import { Badge } from "@/components/ui/badge";

const NAV = [
  { href: "/", label: "Projects", icon: Clapperboard, match: (p: string) => p === "/" || p.startsWith("/projects") || p.startsWith("/videos") },
  { href: "/library", label: "Global Library", icon: FolderOpen, match: (p: string) => p.startsWith("/library") },
  { href: "/settings", label: "Settings", icon: Settings2, match: (p: string) => p.startsWith("/settings") },
];

export function AppShell({ children, fluid = false }: { children: React.ReactNode; fluid?: boolean }) {
  const pathname = usePathname();
  const { me } = useMe();
  return (
    <div className={cn("flex flex-col bg-background text-foreground", fluid ? "h-screen max-h-screen overflow-hidden" : "min-h-screen")}>
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur shrink-0">
        <div className={cn("mx-auto flex h-12 items-center gap-4 px-4", fluid ? "w-full" : "max-w-7xl")}>
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="inline-flex size-6 items-center justify-center rounded bg-[var(--studio-accent)] text-[11px] font-bold text-black">
              S
            </span>
            SNN Studio
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground",
                  n.match(pathname) && "bg-muted text-foreground",
                )}
              >
                <n.icon className="size-4" />
                {n.label}
              </Link>
            ))}
            <Link
              href="/help"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground",
                pathname.startsWith("/help") && "bg-muted text-foreground",
              )}
            >
              <CircleHelp className="size-4" />
              Help
            </Link>
            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <BookOpen className="size-4" />
              API Docs
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            {me ? (
              <>
                <Badge variant="outline" className="font-normal">
                  {me.type === "agent" ? "agent" : "human"}
                </Badge>
                <span>{me.name}</span>
              </>
            ) : null}
          </div>
        </div>
      </header>
      <main className={cn("flex-1 min-w-0", fluid ? "w-full min-h-0 overflow-hidden" : "mx-auto w-full max-w-7xl px-4 py-6")}>{children}</main>
    </div>
  );
}
