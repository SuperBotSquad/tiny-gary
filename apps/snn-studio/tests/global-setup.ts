import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { FIXTURES, TEST_ENV, TEST_ROOT, TEST_STORAGE } from "./env";

function ff(args: string) {
  execSync(`ffmpeg -y -hide_banner -loglevel error ${args}`, { stdio: "inherit" });
}

/** Runs once per vitest invocation: fresh SQLite DB, storage dir and ffmpeg-generated fixtures. */
export default async function globalSetup() {
  fs.rmSync(TEST_ROOT, { recursive: true, force: true });
  fs.mkdirSync(FIXTURES, { recursive: true });
  fs.mkdirSync(TEST_STORAGE, { recursive: true });

  execSync("npx prisma db push --skip-generate", {
    stdio: "inherit",
    env: { ...process.env, ...TEST_ENV },
  });

  // Fixtures: 2 s test video with tone, 2 s mono tone, 1 PNG still, 1 silent video.
  ff(`-f lavfi -i "testsrc2=size=640x360:rate=30" -f lavfi -i "sine=frequency=440:sample_rate=48000" -t 2 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -c:a aac "${path.join(FIXTURES, "clip-a.mp4")}"`);
  ff(`-f lavfi -i "smptebars=size=640x360:rate=30" -t 2 -c:v libx264 -preset ultrafast -pix_fmt yuv420p -an "${path.join(FIXTURES, "clip-silent.mp4")}"`);
  ff(`-f lavfi -i "sine=frequency=660:sample_rate=48000" -t 2 -c:a libmp3lame -q:a 6 "${path.join(FIXTURES, "voice.mp3")}"`);
  ff(`-f lavfi -i "color=c=orange:size=320x180" -frames:v 1 "${path.join(FIXTURES, "card.png")}"`);

  return () => {
    // Keep artifacts for inspection when VITEST_KEEP=1
    if (!process.env.VITEST_KEEP) fs.rmSync(TEST_ROOT, { recursive: true, force: true });
  };
}
