import { beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { addTake, updateTake, deleteTake } from "@/server/services/takes";
import { listAssets } from "@/server/services/assets";
import type { Actor } from "@/server/auth/actor";

describe("Reference conditioning takes & multi-active logic", () => {
  let projectId: string;
  let videoId: string;
  let beatId: string;
  let imageAssetId: string;
  let videoAssetId: string;
  let audioAssetId: string;
  const actor: Actor = { type: "agent", id: "tiny-gary", name: "Tiny Gary" };

  beforeAll(async () => {
    // Setup test project, video, beat, and 3 assets
    const project = await prisma.project.create({
      data: { title: "Reference Test Project", slug: `ref-test-${Date.now()}` },
    });
    projectId = project.id;

    const video = await prisma.video.create({
      data: { projectId, title: "Episode 1", slug: "ep-1", targetDuration: 30 },
    });
    videoId = video.id;

    const beat = await prisma.beat.create({
      data: { videoId, order: 1, title: "Beat 1", duration: 5 },
    });
    beatId = beat.id;

    const img = await prisma.asset.create({
      data: {
        projectId,
        name: "Character Headshot.png",
        mediaType: "image",
        mimeType: "image/png",
        fileSize: 1024,
        fileUrl: "/media/headshot.png",
        hash: `hash-img-${Date.now()}`,
        uploadedBy: actor.id,
      },
    });
    imageAssetId = img.id;

    const vid = await prisma.asset.create({
      data: {
        projectId,
        name: "Camera Push.mp4",
        mediaType: "video",
        mimeType: "video/mp4",
        fileSize: 4096,
        fileUrl: "/media/push.mp4",
        hash: `hash-vid-${Date.now()}`,
        uploadedBy: actor.id,
      },
    });
    videoAssetId = vid.id;

    const aud = await prisma.asset.create({
      data: {
        projectId,
        name: "Dialogue Stem.wav",
        mediaType: "audio",
        mimeType: "audio/wav",
        fileSize: 2048,
        fileUrl: "/media/stem.wav",
        hash: `hash-aud-${Date.now()}`,
        uploadedBy: actor.id,
      },
    });
    audioAssetId = aud.id;
  });

  it("stages starter plate and video render as active visual winners", async () => {
    const starterTake = await addTake(
      beatId,
      { assetId: imageAssetId, tag: "start_image", isActive: true },
      actor,
    );
    expect(starterTake.isActive).toBe(true);

    const videoTake = await addTake(
      beatId,
      { assetId: videoAssetId, tag: "video", isActive: true },
      actor,
    );
    expect(videoTake.isActive).toBe(true);

    // Both start_image and video should remain active in their respective single-winner categories
    const refreshedStarter = await prisma.take.findUnique({ where: { id: starterTake.id } });
    expect(refreshedStarter?.isActive).toBe(true);
  });

  it("attaches up to multiple conditioning references with notes without deactivating visual takes", async () => {
    // Add reference 1 (Character)
    const ref1 = await addTake(
      beatId,
      {
        assetId: imageAssetId,
        tag: "ref_character",
        label: "Character",
        isActive: true,
        notes: "Tom Cotton neck posture & tie lighting",
      },
      actor,
    );
    expect(ref1.isActive).toBe(true);
    expect(ref1.notes).toBe("Tom Cotton neck posture & tie lighting");

    // Add reference 2 (Motion guide from video)
    const ref2 = await addTake(
      beatId,
      {
        assetId: videoAssetId,
        tag: "ref_motion",
        label: "Motion",
        isActive: true,
        notes: "Fast 0.8s push-in camera speed reference",
      },
      actor,
    );
    expect(ref2.isActive).toBe(true);
    expect(ref2.notes).toBe("Fast 0.8s push-in camera speed reference");

    // Add reference 3 (Audio drive cue)
    const ref3 = await addTake(
      beatId,
      {
        assetId: audioAssetId,
        tag: "ref_audio",
        label: "Audio Drive",
        isActive: true,
        notes: "Lip-sync audio conditioning track",
      },
      actor,
    );
    expect(ref3.isActive).toBe(true);

    // Verify all 3 references are active concurrently
    const allRefs = await prisma.take.findMany({
      where: { beatId, tag: { startsWith: "ref" } },
    });
    expect(allRefs.length).toBe(3);
    expect(allRefs.every((t) => t.isActive)).toBe(true);

    // CRITICAL: Visual takes (starter image and video render) must NOT have been deactivated!
    const visualTakes = await prisma.take.findMany({
      where: { beatId, tag: { in: ["start_image", "video"] } },
    });
    expect(visualTakes.length).toBe(2);
    expect(visualTakes.every((t) => t.isActive)).toBe(true);
  });

  it("updates reference notes and active toggle smoothly", async () => {
    const ref = await prisma.take.findFirst({
      where: { beatId, tag: "ref_character" },
    });
    expect(ref).not.toBeNull();

    const updated = await updateTake(ref!.id, {
      notes: "Updated: Tom Cotton subtle head nod conditioning",
      isActive: false, // bypass conditioning
    });
    expect(updated.notes).toBe("Updated: Tom Cotton subtle head nod conditioning");
    expect(updated.isActive).toBe(false);

    // Re-enable conditioning
    const reEnabled = await updateTake(ref!.id, { isActive: true });
    expect(reEnabled.isActive).toBe(true);
  });

  it("deletes a reference take cleanly", async () => {
    const ref = await prisma.take.findFirst({
      where: { beatId, tag: "ref_audio" },
    });
    expect(ref).not.toBeNull();

    const res = await deleteTake(ref!.id);
    expect(res.ok).toBe(true);

    const deleted = await prisma.take.findUnique({ where: { id: ref!.id } });
    expect(deleted).toBeNull();
  });

  it("allows adding more than 9 reference assets without constraint", async () => {
    // Add 10 additional reference assets with distinct asset records
    for (let i = 0; i < 10; i++) {
      const asset = await prisma.asset.create({
        data: {
          projectId,
          name: `Ref Asset ${i + 1}.png`,
          mediaType: "image",
          mimeType: "image/png",
          fileSize: 1024,
          fileUrl: `/media/ref-${i + 1}.png`,
          hash: `hash-ref-${i}-${Date.now()}`,
          uploadedBy: actor.id,
        },
      });

      const take = await addTake(
        beatId,
        {
          assetId: asset.id,
          tag: "reference",
          label: `Ref ${i + 1}`,
          isActive: true,
          notes: `Reference asset #${i + 1}`,
        },
        actor,
      );
      expect(take.isActive).toBe(true);
    }

    const allRefs = await prisma.take.findMany({
      where: { beatId, OR: [{ tag: "reference" }, { tag: { startsWith: "ref" } }] },
    });
    expect(allRefs.length).toBeGreaterThanOrEqual(12);
    expect(allRefs.every((t) => t.isActive)).toBe(true);
  });

  it("listAssets with scope=all returns both project and shared assets", async () => {
    const all = await listAssets({ scope: "all" });
    expect(all.total).toBeGreaterThanOrEqual(3);
    const itemIds = all.items.map((i) => i.id);
    expect(itemIds).toContain(imageAssetId);
    expect(itemIds).toContain(videoAssetId);
  });
});
