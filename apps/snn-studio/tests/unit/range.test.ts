import { describe, expect, it } from "vitest";
import { mediaTypeFromMime, mimeFromName, parseRange } from "@/server/media/range";

describe("parseRange", () => {
  it("returns null without a header", () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange(undefined, 100)).toBeNull();
  });
  it("parses open-ended, closed and suffix ranges", () => {
    expect(parseRange("bytes=0-", 100)).toEqual({ start: 0, end: 99 });
    expect(parseRange("bytes=10-19", 100)).toEqual({ start: 10, end: 19 });
    expect(parseRange("bytes=10-500", 100)).toEqual({ start: 10, end: 99 });
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
  });
  it("rejects unsatisfiable or malformed ranges", () => {
    expect(parseRange("bytes=100-", 100)).toBe("invalid");
    expect(parseRange("bytes=20-10", 100)).toBe("invalid");
    expect(parseRange("bytes=-", 100)).toBe("invalid");
    expect(parseRange("items=0-1", 100)).toBe("invalid");
    expect(parseRange("bytes=0-", 0)).toBe("invalid");
  });
});

describe("mime helpers", () => {
  it("maps extensions and media types", () => {
    expect(mimeFromName("a.MP4")).toBe("video/mp4");
    expect(mimeFromName("voice.mp3")).toBe("audio/mpeg");
    expect(mimeFromName("x.unknown")).toBe("application/octet-stream");
    expect(mediaTypeFromMime("image/png")).toBe("image");
    expect(mediaTypeFromMime("text/plain")).toBeNull();
  });
});
