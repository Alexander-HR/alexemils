const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const INTERNAL_ORIGIN = "https://app.local";

export function safeNextPath(
  raw: string | null | undefined,
  fallback = "/wish-list",
): string {
  if (typeof raw !== "string" || raw.length === 0) {
    return fallback;
  }
  if (
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\") ||
    CONTROL_CHAR_RE.test(raw)
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(raw, INTERNAL_ORIGIN);
    if (parsed.origin !== INTERNAL_ORIGIN || !parsed.pathname.startsWith("/")) {
      return fallback;
    }
  } catch {
    return fallback;
  }

  return raw;
}
