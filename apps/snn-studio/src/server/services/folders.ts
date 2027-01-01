import { prisma } from "@/server/db";
import { badRequest, notFound } from "@/server/http";
import type { z } from "zod";
import type { FolderCreateSchema, FolderQuerySchema, FolderUpdateSchema } from "@/server/schemas";

export async function listFolders(q: z.infer<typeof FolderQuerySchema>) {
  const where =
    q.scope === "all"
      ? {}
      : q.scope === "shared" || q.isGlobal === "true"
        ? { projectId: null }
        : q.scope === "project" && q.projectId
          ? { projectId: q.projectId }
          : q.projectId
            ? { projectId: q.projectId }
            : {};
  const folders = await prisma.folder.findMany({
    where,
    orderBy: { name: "asc" },
    include: { _count: { select: { assets: true, subfolders: true } } },
  });
  return folders.map((f) => ({ ...f, assetCount: f._count.assets, subfolderCount: f._count.subfolders }));
}

export async function createFolder(body: z.infer<typeof FolderCreateSchema>) {
  let projectId = body.projectId ?? null;
  if (body.parentId) {
    const parent = await prisma.folder.findUnique({ where: { id: body.parentId } });
    if (!parent) throw notFound("Parent folder");
    projectId = parent.projectId; // children inherit the parent's scope
  }
  return prisma.folder.create({ data: { name: body.name, parentId: body.parentId ?? null, projectId } });
}

export async function updateFolder(id: string, body: z.infer<typeof FolderUpdateSchema>) {
  if (body.parentId) {
    if (body.parentId === id) throw badRequest("A folder cannot be its own parent");
    // Prevent cycles: walk up from the new parent.
    let cursor: string | null = body.parentId;
    while (cursor) {
      const f: { parentId: string | null } | null = await prisma.folder.findUnique({ where: { id: cursor }, select: { parentId: true } });
      if (!f) throw notFound("Parent folder");
      if (f.parentId === id) throw badRequest("Cannot move a folder inside its own subtree");
      cursor = f.parentId;
    }
  }
  return prisma.folder.update({
    where: { id },
    data: {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.parentId !== undefined ? { parentId: body.parentId } : {}),
    },
  });
}

export async function deleteFolder(id: string) {
  await prisma.folder.delete({ where: { id } });
  return { ok: true };
}
