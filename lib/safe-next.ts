/**
 * Path to return to after signing in, or `fallback` when it isn't a page of
 * this app: the value comes from the URL, so it must not lead to another site.
 */
export function safeNext(next: string | null | undefined, fallback = "/b"): string {
  if (!next?.startsWith("/")) return fallback;
  const base = "http://app.invalid";
  let url: URL;
  try {
    // Parsed like a browser would, so "//site" and "/\site" are caught.
    url = new URL(next, base);
  } catch {
    return fallback;
  }
  const path = `${url.pathname}${url.search}`;
  if (url.origin !== base || path.startsWith("//") || path.startsWith("/login")) return fallback;
  return path;
}
