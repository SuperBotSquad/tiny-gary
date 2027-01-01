import type { z } from "zod";
import { prisma } from "@/server/db";
import { notFound } from "@/server/http";
import type { Actor } from "@/server/auth/actor";
import type { NoteCreateSchema } from "@/server/schemas";
import { emitEvent } from "@/server/services/events";
import { findProjectId } from "@/server/services/projects";

// Comments on a whole project or a whole video. Beat comments (which can also request a retake)
// live in services/beats.ts. All three kinds share the Comment table and /api/comments/{id}.

export async function listProjectComments(idOrSlug: string) {
  const projectId = await findProjectId(idOrSlug);
  return prisma.comment.findMany({ where: { projectId }, orderBy: { createdAt: "asc" } });
}

export async function addProjectComment(idOrSlug: string, body: z.infer<typeof NoteCreateSchema>, actor: Actor) {
  const projectId = await findProjectId(idOrSlug);
  const comment = await prisma.comment.create({
    data: { projectId, authorName: actor.name, authorType: actor.type, content: body.content.trim() },
  });
  await emitEvent({
    projectId,
    eventType: "comment_added",
    actor,
    message: `${actor.name} commented on the project: ${body.content.slice(0, 140)}`,
    payload: { commentId: comment.id, scope: "project" },
  });
  return comment;
}

export async function listVideoComments(videoId: string) {
  const video = await prisma.video.findUnique({ where: { id: videoId }, select: { id: true } });
  if (!video) throw notFound("Video");
  return prisma.comment.findMany({ where: { videoId }, orderBy: { createdAt: "asc" } });
}

export async function addVideoComment(videoId: string, body: z.infer<typeof NoteCreateSchema>, actor: Actor) {
  const video = await prisma.video.findUnique({ where: { id: videoId }, select: { id: true, title: true, projectId: true } });
  if (!video) throw notFound("Video");
  const comment = await prisma.comment.create({
    data: { videoId, authorName: actor.name, authorType: actor.type, content: body.content.trim() },
  });
  await emitEvent({
    projectId: video.projectId,
    videoId,
    eventType: "comment_added",
    actor,
    message: `${actor.name} commented on video "${video.title}": ${body.content.slice(0, 140)}`,
    payload: { commentId: comment.id, scope: "video" },
  });
  return comment;
}
