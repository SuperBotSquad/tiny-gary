import { describe, expect, it } from "vitest";
import { estimateDuration, splitScript } from "@/lib/script-split";

describe("splitScript", () => {
  it("splits on blank lines and numbers beats sequentially", () => {
    const beats = splitScript("First beat.\n\nSecond beat.\n\n\n\nThird beat.");
    expect(beats.map((b) => b.order)).toEqual([1, 2, 3]);
    expect(beats.map((b) => b.scriptText)).toEqual(["First beat.", "Second beat.", "Third beat."]);
    expect(beats[0].title).toBe("Beat 1");
  });

  it("handles CRLF input and trims whitespace", () => {
    const beats = splitScript("  Hello there.  \r\n\r\n  Second.  ");
    expect(beats).toHaveLength(2);
    expect(beats[1].scriptText).toBe("Second.");
  });

  it("extracts SPEAKER: prefixes as the character", () => {
    const [a, b] = splitScript("TOM: Good evening.\n\nBARBARA JONES: Experts disagree.\n\nplain line");
    expect(a.character).toBe("TOM");
    expect(a.scriptText).toBe("Good evening.");
    expect(b.character).toBe("BARBARA JONES");
    expect(splitScript("plain line")[0].character).toBeNull();
  });

  it("uses a leading # Title or [Title] line as the beat title", () => {
    const [a, b] = splitScript("# The Problem\nTOM: Water.\n\n[Act Two]\nMore water.");
    expect(a.title).toBe("The Problem");
    expect(a.character).toBe("TOM");
    expect(a.scriptText).toBe("Water.");
    expect(b.title).toBe("Act Two");
    expect(b.scriptText).toBe("More water.");
  });

  it("respects startOrder, defaultCharacter and defaultDuration", () => {
    const beats = splitScript("a\n\nb", { startOrder: 4, defaultCharacter: "NARRATOR", defaultDuration: 3 });
    expect(beats.map((b) => b.order)).toEqual([4, 5]);
    expect(beats[0].character).toBe("NARRATOR");
    expect(beats[0].duration).toBe(3);
  });

  it("estimates duration from word count with a 2s floor", () => {
    expect(estimateDuration("one")).toBe(2);
    expect(estimateDuration(Array(25).fill("word").join(" "))).toBe(10);
  });
});
