"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Folder, FolderOpen, FolderPlus, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import type { FolderDTO } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HelpTip } from "@/components/studio/help-tip";

interface TreeNode extends FolderDTO {
  children: TreeNode[];
}

function buildTree(folders: FolderDTO[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  folders.forEach((f) => map.set(f.id, { ...f, children: [] }));
  const roots: TreeNode[] = [];
  map.forEach((node) => {
    if (node.parentId && map.has(node.parentId)) map.get(node.parentId)!.children.push(node);
    else roots.push(node);
  });
  const sort = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => a.name.localeCompare(b.name));
    nodes.forEach((n) => sort(n.children));
  };
  sort(roots);
  return roots;
}

export function FolderTree({
  folders,
  currentId,
  rootLabel,
  onSelect,
  onCreate,
  onRename,
  onDelete,
  onDropAsset,
}: {
  folders: FolderDTO[];
  currentId: string | null;
  rootLabel: string;
  onSelect: (id: string | null) => void;
  onCreate: (parentId: string | null) => void;
  onRename: (folder: FolderDTO) => void;
  onDelete: (folder: FolderDTO) => void;
  onDropAsset?: (assetId: string, folderId: string | null) => void;
}) {
  const tree = useMemo(() => buildTree(folders), [folders]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const dropProps = (folderId: string | null) =>
    onDropAsset
      ? {
          onDragOver: (e: React.DragEvent) => {
            if (e.dataTransfer.types.includes("application/x-snn-asset")) e.preventDefault();
          },
          onDrop: (e: React.DragEvent) => {
            const id = e.dataTransfer.getData("application/x-snn-asset");
            if (id) {
              e.preventDefault();
              onDropAsset(id, folderId);
            }
          },
        }
      : {};

  const renderNode = (node: TreeNode, depth: number) => {
    const isOpen = !collapsed[node.id];
    const active = currentId === node.id;
    return (
      <div key={node.id}>
        <div
          className={cn(
            "group flex items-center gap-1 rounded-md pr-1 text-sm hover:bg-muted",
            active && "bg-muted text-foreground",
          )}
          style={{ paddingLeft: depth * 12 + 4 }}
          {...dropProps(node.id)}
        >
          <button
            type="button"
            className="inline-flex size-5 items-center justify-center text-muted-foreground"
            onClick={() => setCollapsed((c) => ({ ...c, [node.id]: !c[node.id] }))}
            aria-label={isOpen ? "Collapse" : "Expand"}
          >
            {node.children.length ? isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" /> : <span className="size-3.5" />}
          </button>
          <button type="button" className="flex flex-1 items-center gap-1.5 truncate py-1 text-left" onClick={() => onSelect(node.id)}>
            {active ? <FolderOpen className="size-4 text-[var(--studio-accent)]" /> : <Folder className="size-4 text-muted-foreground" />}
            <span className="truncate">{node.name}</span>
            <span className="ml-auto text-[10px] text-muted-foreground">{node.assetCount || ""}</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-xs" className="opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100" aria-label="Folder actions">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onCreate(node.id)}>
                <FolderPlus /> New subfolder
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onRename(node)}>
                <Pencil /> Rename
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={() => onDelete(node)}>
                <Trash2 /> Delete folder
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {isOpen && node.children.map((c) => renderNode(c, depth + 1))}
      </div>
    );
  };

  return (
    <div className="space-y-0.5">
      <div
        className={cn("flex items-center gap-1 rounded-md pr-1 text-sm hover:bg-muted", currentId === null && "bg-muted")}
        {...dropProps(null)}
      >
        <button type="button" className="flex flex-1 items-center gap-1.5 truncate px-2 py-1 text-left" onClick={() => onSelect(null)}>
          <FolderOpen className={cn("size-4", currentId === null ? "text-[var(--studio-accent)]" : "text-muted-foreground")} />
          <span className="truncate font-medium">{rootLabel}</span>
        </button>
        <HelpTip tip="Create a top-level folder">
          <Button variant="ghost" size="icon-xs" onClick={() => onCreate(null)} aria-label="New folder">
            <FolderPlus />
          </Button>
        </HelpTip>
      </div>
      {tree.map((n) => renderNode(n, 1))}
      {tree.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">No folders yet. Create one to organize media.</p>}
    </div>
  );
}
