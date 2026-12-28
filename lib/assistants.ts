const KNOWN_ASSISTANTS: Record<string, string> = {
  "claude.ai": "Claude",
  "claude.com": "Claude",
  "chatgpt.com": "ChatGPT",
};

export interface RedirectTarget {
  /** Where the user is sent back to, for display. */
  label: string;
  /** Assistant that owns the address, when recognized. */
  assistant: string | null;
  /** An app on the user's own computer. */
  local: boolean;
}

/**
 * An app chooses its own name when it registers, so the only thing that can be
 * trusted about it is the address the access is sent to.
 */
export function describeRedirect(redirectUri: string | undefined): RedirectTarget {
  let url: URL;
  try {
    url = new URL(redirectUri ?? "");
  } catch {
    return { label: "adresse inconnue", assistant: null, local: false };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { label: `application ${url.protocol.slice(0, -1)}`, assistant: null, local: true };
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  return {
    label: local ? "une application sur votre ordinateur" : url.host,
    assistant:
      url.protocol === "https:" && !url.port ? (KNOWN_ASSISTANTS[url.host] ?? null) : null,
    local,
  };
}
