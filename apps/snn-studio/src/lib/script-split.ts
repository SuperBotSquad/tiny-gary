export interface SplitBeat {
  order: number;
  title: string;
  scriptText: string;
  character: string | null;
  duration: number;
}

export interface SplitOptions {
  startOrder?: number;
  defaultCharacter?: string | null;
  /** Fixed duration for every beat; when omitted a reading-pace estimate is used. */
  defaultDuration?: number;
  wordsPerSecond?: number;
}

const SPEAKER_RE = /^([A-Z][A-Z0-9 .'&-]{0,40}?):\s+(.*)$/s;

/** Estimate spoken duration from word count (default ~2.5 words/sec), snapped to 0.5 s, min 2 s. */
export function estimateDuration(text: string, wordsPerSecond = 2.5): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const raw = words / wordsPerSecond;
  return Math.max(2, Math.round(raw * 2) / 2);
}

/**
 * Split a pasted script into sequential beats on blank lines.
 * Lines like `TOM: Good evening.` set the beat's character.
 * A leading `# Title` / `[Title]` line becomes the beat title.
 */
export function splitScript(rawText: string, opts: SplitOptions = {}): SplitBeat[] {
  const startOrder = opts.startOrder ?? 1;
  const blocks = rawText
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map((block, i) => {
    const order = startOrder + i;
    let title = `Beat ${order}`;
    let character: string | null = opts.defaultCharacter ?? null;
    let lines = block.split("\n");

    const first = lines[0]?.trim() ?? "";
    const titleMatch = /^(?:#+\s*(.+)|\[(.+)\])$/.exec(first);
    if (titleMatch && lines.length > 1) {
      title = (titleMatch[1] ?? titleMatch[2] ?? title).trim();
      lines = lines.slice(1);
    }

    let text = lines.join("\n").trim();
    const speaker = SPEAKER_RE.exec(text);
    if (speaker) {
      character = speaker[1].trim();
      text = speaker[2].trim();
    }

    return {
      order,
      title,
      scriptText: text,
      character,
      duration: opts.defaultDuration ?? estimateDuration(text, opts.wordsPerSecond),
    };
  });
}
