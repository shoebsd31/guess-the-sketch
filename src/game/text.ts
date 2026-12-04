/** Normalize a word or guess for comparison: lower-case, no accents, letters & digits only. */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Clean a word for display / storage (trim, collapse whitespace). */
export function cleanWord(s: string): string {
  return s.trim().replace(/\s+/g, " ").slice(0, 40);
}

/** "ice cream" → "___ _____"; hyphens and spaces are kept as visible separators. */
export function wordPattern(word: string): string {
  return Array.from(word)
    .map((ch) => (/[\p{L}\p{N}]/u.test(ch) ? "_" : ch))
    .join("");
}

export function letterCount(pattern: string): number {
  return Array.from(pattern).filter((c) => c === "_").length;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** True when a wrong guess is "close" to the answer (typo-level distance). */
export function isClose(guess: string, word: string): boolean {
  const g = normalize(guess);
  const w = normalize(word);
  if (!g || g === w || w.length < 3) return false;
  const allowed = w.length >= 8 ? 2 : 1;
  if (Math.abs(g.length - w.length) > allowed) return false;
  return levenshtein(g, w) <= allowed;
}

/**
 * All candidate phrases contained in a chat message: every contiguous run of
 * whitespace-separated tokens (up to 5 tokens), normalized and de-duplicated.
 * Used so "is it a cat?" is recognised as a correct guess for "cat".
 */
export function candidatePhrases(message: string, maxTokens = 5): string[] {
  const tokens = message.split(/\s+/).map(normalize).filter(Boolean);
  const out = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    let acc = "";
    for (let j = i; j < Math.min(tokens.length, i + maxTokens); j++) {
      acc += tokens[j];
      out.add(acc);
    }
  }
  return [...out];
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function wordHash(turnId: string, word: string): Promise<string> {
  return sha256Hex(`${turnId}:${normalize(word)}`);
}

/** Returns the matching phrase if any phrase in the message matches the hash. */
export async function findMatchingPhrase(turnId: string, message: string, hash: string): Promise<string | null> {
  for (const p of candidatePhrases(message)) {
    if ((await sha256Hex(`${turnId}:${p}`)) === hash) return p;
  }
  return null;
}
