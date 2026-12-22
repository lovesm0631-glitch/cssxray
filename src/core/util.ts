// Small shared helpers (no DOM, no Node APIs — safe in browser and Node).

const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

export function byteLength(text: string): number {
  if (encoder) return encoder.encode(text).length;
  return unescape(encodeURIComponent(text)).length;
}

export function normalizeSelector(selector: string): string {
  return String(selector || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*([>+~])\s*/g, ' $1 ');
}

export function escapeHtml(s: unknown): string {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** True when `token` occurs in `text` delimited by non-identifier characters on both sides. */
export function mentionsToken(text: string, token: string): boolean {
  if (!text || !token) return false;
  const isWordChar = (ch: string) => /[A-Za-z0-9_-]/.test(ch);
  let from = 0;
  for (;;) {
    const i = text.indexOf(token, from);
    if (i < 0) return false;
    const before = i === 0 ? '' : text[i - 1];
    const after = i + token.length >= text.length ? '' : text[i + token.length];
    if ((!before || !isWordChar(before)) && (!after || !isWordChar(after))) return true;
    from = i + 1;
  }
}

export interface ByteStats {
  before: number;
  after: number;
  saved: number;
  percent: number;
}

export function byteStats(before: number, after: number): ByteStats {
  const saved = Math.max(0, before - after);
  const percent = before > 0 ? Math.round((saved / before) * 1000) / 10 : 0;
  return { before, after, saved, percent };
}

export function fmtKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
}

export function uniq<T>(arr: T[]): T[] {
  return Array.from(new Set(arr));
}
