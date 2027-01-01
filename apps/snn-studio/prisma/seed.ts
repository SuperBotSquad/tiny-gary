/**
 * Demo seed: creates a sample SNN project with FFmpeg-generated media so the studio can be
 * reviewed end to end without external renders. Safe to re-run (skips when the demo exists).
 *
 *   npm run seed
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { prisma } from "../src/server/db";
import { ensureDefaultTags } from "../src/server/services/tags";
import { createProject } from "../src/server/services/projects";
import { createVideo, importScript, cloneVideo } from "../src/server/services/videos";
import { ingestAsset } from "../src/server/services/assets";
import { addTake } from "../src/server/services/takes";
import { updateBeat } from "../src/server/services/beats";
import { addClip, layoutFromBeats } from "../src/server/services/timeline";
import { createAssembly } from "../src/server/services/assembly";
import { createFolder } from "../src/server/services/folders";
import { ensureStorage, storagePath } from "../src/server/media/storage";
import type { Actor } from "../src/server/auth/actor";

const tinyGary: Actor = { type: "agent", id: "tiny-gary", name: "tiny-gary" };
const operator: Actor = { type: "human", id: "operator@snn.local", name: "Operator", email: "operator@snn.local" };

function ff(args: string) {
  execSync(`ffmpeg -y -hide_banner -loglevel error ${args}`, { stdio: "inherit" });
}

function fileInput(p: string) {
  return { name: path.basename(p), mimeType: null, stream: fs.createReadStream(p) };
}

async function main() {
  await ensureDefaultTags();
  const existing = await prisma.project.findUnique({ where: { slug: "snn-demo-scranton-water-psa" } });
  if (existing) {
    console.log("Demo project already exists — nothing to do.");
    return;
  }

  await ensureStorage();
  const work = storagePath("tmp", "seed");
  fs.mkdirSync(work, { recursive: true });

  console.log("Generating demo media with ffmpeg…");
  const media = {
    plateA: path.join(work, "anchor_desk_plate_a.png"),
    plateB: path.join(work, "anchor_desk_plate_b.png"),
    plateC: path.join(work, "field_report_plate.png"),
    seg1: path.join(work, "seg01_take1.mp4"),
    seg1b: path.join(work, "seg01_take2.mp4"),
    seg2: path.join(work, "seg02_take1.mp4"),
    seg3: path.join(work, "seg03_take1.mp4"),
    seg4: path.join(work, "seg04_take1.mp4"),
    vo1: path.join(work, "vo_seg01_tom.mp3"),
    vo2: path.join(work, "vo_seg02_barbara.mp3"),
    vo3: path.join(work, "vo_seg03_tom.mp3"),
    vo4: path.join(work, "vo_seg04_barbara.mp3"),
    music: path.join(work, "snn_news_bed.mp3"),
    sting: path.join(work, "snn_sonic_sting.mp3"),
    logo: path.join(work, "snn_logo_card.png"),
    endCard: path.join(work, "end_card_call_now.png"),
  };
  ff(`-f lavfi -i "testsrc2=size=1280x720:rate=30" -frames:v 1 "${media.plateA}"`);
  ff(`-f lavfi -i "smptebars=size=1280x720:rate=30" -frames:v 1 "${media.plateB}"`);
  ff(`-f lavfi -i "rgbtestsrc=size=1280x720:rate=30" -frames:v 1 "${media.plateC}"`);
  ff(`-f lavfi -i "testsrc2=size=1280x720:rate=30" -f lavfi -i "sine=frequency=330:sample_rate=48000" -t 4 -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -shortest "${media.seg1}"`);
  ff(`-f lavfi -i "testsrc=size=1280x720:rate=30" -f lavfi -i "sine=frequency=392:sample_rate=48000" -t 4 -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -shortest "${media.seg1b}"`);
  ff(`-f lavfi -i "smptebars=size=1280x720:rate=30" -f lavfi -i "sine=frequency=440:sample_rate=48000" -t 3.5 -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -shortest "${media.seg2}"`);
  ff(`-f lavfi -i "rgbtestsrc=size=1280x720:rate=30" -f lavfi -i "sine=frequency=494:sample_rate=48000" -t 3 -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -shortest "${media.seg3}"`);
  ff(`-f lavfi -i "testsrc2=size=1280x720:rate=30" -f lavfi -i "sine=frequency=523:sample_rate=48000" -t 3 -c:v libx264 -preset veryfast -pix_fmt yuv420p -c:a aac -shortest "${media.seg4}"`);
  ff(`-f lavfi -i "sine=frequency=220:sample_rate=48000" -t 4 -af "volume=0.6" -c:a libmp3lame -q:a 4 "${media.vo1}"`);
  ff(`-f lavfi -i "sine=frequency=262:sample_rate=48000" -t 3.5 -af "volume=0.6" -c:a libmp3lame -q:a 4 "${media.vo2}"`);
  ff(`-f lavfi -i "sine=frequency=294:sample_rate=48000" -t 3 -af "volume=0.6" -c:a libmp3lame -q:a 4 "${media.vo3}"`);
  ff(`-f lavfi -i "sine=frequency=330:sample_rate=48000" -t 3 -af "volume=0.6" -c:a libmp3lame -q:a 4 "${media.vo4}"`);
  ff(`-f lavfi -i "sine=frequency=110:sample_rate=48000" -t 20 -af "volume=0.25,tremolo=f=2:d=0.4" -c:a libmp3lame -q:a 4 "${media.music}"`);
  ff(`-f lavfi -i "sine=frequency=880:sample_rate=48000" -t 1 -af "afade=t=out:st=0.4:d=0.6" -c:a libmp3lame -q:a 4 "${media.sting}"`);
  ff(`-f lavfi -i "color=c=0xff8800:size=480x200" -frames:v 1 "${media.logo}"`);
  ff(`-f lavfi -i "color=c=0x101828:size=1280x720" -frames:v 1 "${media.endCard}"`);

  console.log("Global library…");
  const characters = await createFolder({ name: "Characters", projectId: null });
  const anchors = await createFolder({ name: "Hosts", parentId: characters.id });
  const audio = await createFolder({ name: "Audio", projectId: null });
  const sonic = await createFolder({ name: "Sonic Branding", parentId: audio.id });
  const brand = await createFolder({ name: "Brand", projectId: null });
  const g = async (p: string, folderId: string, tags: string[], name?: string) =>
    (await ingestAsset({ folderId, tags, name, projectId: null }, fileInput(p), tinyGary)).asset;
  const plateA = await g(media.plateA, anchors.id, ["starter", "character"], "Tom & Barbara — desk A.png");
  const plateB = await g(media.plateB, anchors.id, ["starter", "character"], "Tom & Barbara — desk B.png");
  const sting = await g(media.sting, sonic.id, ["sfx", "music"], "SNN sonic sting.mp3");
  const bed = await g(media.music, sonic.id, ["music"], "SNN news bed (low).mp3");
  const logo = await g(media.logo, brand.id, ["logo"], "SNN logo card.png");

  console.log("Demo project…");
  const project = await createProject({
    title: "SNN Demo — Scranton Water PSA",
    slug: "snn-demo-scranton-water-psa",
    description: "Seeded sample project: a 4-beat PSA with starter plates, render takes, voice takes and a laid-out timeline. Media is synthetic ffmpeg test footage.",
    tags: ["snn", "psa", "demo"],
  });
  const video = await createVideo(project.id, { title: "PSA: Scranton Water Crisis — Master Cut", aspectRatio: "16:9", targetDuration: 14 }, tinyGary);
  const beats = await importScript(video.id, {
    rawText: [
      "# Cold open\nTOM: Good evening. Tonight, the water in Scranton has developed opinions.",
      "# The experts\nBARBARA: Experts describe the taste as 'assertive'. Residents describe it as 'Tuesday'.",
      "# Field report\nTOM: Our field unit went to the reservoir. The reservoir declined to comment.",
      "# Call to action\nBARBARA: If your tap is talking back, call the number on screen. Operators are standing by, nervously.",
    ].join("\n\n"),
  });

  const renders = await createFolder({ name: "Renders", projectId: project.id });
  const voices = await createFolder({ name: "Voice", projectId: project.id });
  const p = async (file: string, folderId: string, tags: string[], name?: string) =>
    (await ingestAsset({ folderId, tags, name, projectId: project.id }, fileInput(file), tinyGary)).asset;
  const seg1 = await p(media.seg1, renders.id, ["video_render"], "seg01_take1.mp4");
  const seg1b = await p(media.seg1b, renders.id, ["video_render"], "seg01_take2_wide.mp4");
  const seg2 = await p(media.seg2, renders.id, ["video_render"], "seg02_take1.mp4");
  const seg3 = await p(media.seg3, renders.id, ["video_render"], "seg03_take1.mp4");
  const seg4 = await p(media.seg4, renders.id, ["video_render"], "seg04_take1.mp4");
  const plateC = await p(media.plateC, renders.id, ["starter"], "field_report_plate.png");
  const vo = [media.vo1, media.vo2, media.vo3, media.vo4];
  const voAssets = [];
  for (let i = 0; i < vo.length; i++) voAssets.push(await p(vo[i], voices.id, ["voiceover"], path.basename(vo[i])));
  const endCard = await p(media.endCard, renders.id, ["end_card"], "end_card_call_now.png");

  console.log("Takes…");
  const plates = [plateA, plateB, plateC, plateA];
  const segs = [seg1, seg2, seg3, seg4];
  for (let i = 0; i < beats.length; i++) {
    await addTake(beats[i].id, { assetId: plates[i].id, tag: "starter", label: "Starter T1" }, tinyGary);
    await addTake(beats[i].id, { assetId: segs[i].id, tag: "video_render", label: "Render T1" }, tinyGary);
    await addTake(beats[i].id, { assetId: voAssets[i].id, tag: "audio_voice", label: "VO T1" }, tinyGary);
  }
  await addTake(beats[0].id, { assetId: seg1b.id, tag: "video_render", label: "Render T2 (wide)", rating: "winner" }, tinyGary);
  await updateBeat(beats[0].id, { status: "approved" }, operator);
  await updateBeat(beats[1].id, { status: "approved" }, operator);
  await updateBeat(beats[2].id, { status: "needs_retake", notes: "Frame wider on the reservoir shot; the reporter should look more concerned." }, operator);

  console.log("Timeline…");
  const timeline = await layoutFromBeats(video.id, true);
  const v2 = timeline.tracks.find((t) => t.trackType === "V2_OVERLAY")!;
  const a2 = timeline.tracks.find((t) => t.trackType === "A2_MUSIC_SFX")!;
  await addClip({ trackId: v2.id, assetId: logo.id, startTime: 0.5, duration: 2.5, opacity: 0.9 });
  await addClip({ trackId: v2.id, assetId: endCard.id, startTime: Math.max(0, timeline.duration - 2.5), duration: 2.5, opacity: 0.85 });
  await addClip({ trackId: a2.id, assetId: sting.id, startTime: 0, duration: 1, volume: 0.8 });
  await addClip({ trackId: a2.id, assetId: bed.id, startTime: 0, duration: timeline.duration, volume: 0.2 });

  console.log("Second project (multi-video) …");
  const dealers = await createProject({ title: "Acme Dealer Video Ads", description: "Hero cut plus localized dealer variants (demo).", tags: ["client_ad", "acme"] });
  const hero = await createVideo(dealers.id, { title: "Acme — Hero Cut", aspectRatio: "9:16", targetDuration: 10 }, tinyGary);
  const heroBeats = await importScript(hero.id, { rawText: "NARRATOR: Hard water? Acme Man has thoughts.\n\nNARRATOR: Call your local dealer today." });
  await addTake(heroBeats[0].id, { assetId: seg2.id, tag: "video_render" }, tinyGary);
  await addTake(heroBeats[1].id, { assetId: endCard.id, tag: "starter" }, tinyGary);
  await layoutFromBeats(hero.id, true);
  await cloneVideo(hero.id, { title: "Acme — Springfield, OK" }, tinyGary);
  await cloneVideo(hero.id, { title: "Acme — Shelbyville, KS" }, tinyGary);

  console.log("Rendering a preview proxy for the demo master cut (background)…");
  const job = await createAssembly(video.id, "preview_proxy", tinyGary);
  for (let i = 0; i < 120; i++) {
    const j = await prisma.assemblyJob.findUnique({ where: { id: job.id } });
    if (j?.status === "completed" || j?.status === "failed") {
      console.log(`Preview ${j.status}${j.errorMsg ? `: ${j.errorMsg}` : ""}`);
      break;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  // Give proxy/waveform post-processing a moment to finish before exiting.
  await new Promise((r) => setTimeout(r, 3000));
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`Done. Open http://127.0.0.1:3100/projects/${project.id}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
