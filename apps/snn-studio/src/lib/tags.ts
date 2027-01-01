/** Tags are stored as a JSON array string in SQLite/Postgres text columns. */
export function parseTags(raw: string | null | undefined): string[] {
  if (!raw || typeof raw !== "string" || !raw.trim().length) return [];
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v)) return v.filter((x): x is string => typeof x === "string");
  } catch {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function serializeTags(tags: string[] | null | undefined): string | null {
  if (!tags || tags.length === 0) return null;
  const clean = Array.from(new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean)));
  return clean.length ? JSON.stringify(clean) : null;
}

export function normalizeTagList(input: string | string[] | undefined): string[] {
  if (!input) return [];
  const arr = Array.isArray(input) ? input : input.split(",");
  return Array.from(new Set(arr.map((s) => s.trim().toLowerCase()).filter(Boolean)));
}
