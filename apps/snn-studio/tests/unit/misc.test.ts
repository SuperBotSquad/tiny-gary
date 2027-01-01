import { describe, expect, it } from "vitest";
import { normalizeTagList, parseTags, serializeTags } from "@/lib/tags";
import { slugify } from "@/lib/slug";
import { aspectDimensions, formatTimecode, statusLabel } from "@/lib/format";
import { resolveUploadPath, urlFor } from "@/server/media/storage";

describe("tags", () => {
  it("round-trips JSON arrays and tolerates comma lists", () => {
    expect(parseTags('["a","b"]')).toEqual(["a", "b"]);
    expect(parseTags("a, b ,")).toEqual(["a", "b"]);
    expect(parseTags(null)).toEqual([]);
    expect(serializeTags(["B", "a", "a "])).toBe('["b","a"]');
    expect(serializeTags([])).toBeNull();
    expect(normalizeTagList("Starter, END_CARD")).toEqual(["starter", "end_card"]);
  });
});

describe("slugify", () => {
  it("produces url-safe slugs", () => {
    expect(slugify("Acme - Springfield, OK")).toBe("acme-springfield-ok");
    expect(slugify("  ")).toBe("item");
  });
});

describe("format", () => {
  it("formats timecode with frames", () => {
    expect(formatTimecode(4.12, 30)).toBe("00:04.03");
    expect(formatTimecode(65, 30)).toBe("01:05.00");
  });
  it("labels statuses and picks output dimensions", () => {
    expect(statusLabel("needs_retake")).toBe("Needs Retake");
    expect(statusLabel("custom_thing")).toBe("Custom Thing");
    expect(aspectDimensions("9:16", "master")).toEqual({ width: 1080, height: 1920 });
    expect(aspectDimensions("1:1", "preview")).toEqual({ width: 720, height: 720 });
    expect(aspectDimensions("16:9", "preview")).toEqual({ width: 1280, height: 720 });
  });
});

describe("storage paths", () => {
  it("maps /uploads URLs back into the storage root and blocks traversal", () => {
    const url = urlFor("media", "clip one.mp4");
    expect(url).toBe("/uploads/media/clip%20one.mp4");
    const abs = resolveUploadPath(url);
    expect(abs?.replace(/\\/g, "/")).toMatch(/\/storage\/media\/clip one\.mp4$/);
    expect(resolveUploadPath("/uploads/../../etc/passwd")).toBeNull();
    expect(resolveUploadPath("media/..%2F..%2Fsecret")).toBeNull();
  });
});
