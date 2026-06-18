// Line-based windowing for tool reads, so the model can page through long documents
// (pick a start/end, "scroll") instead of receiving an entire note at once.

export const DEFAULT_LIMIT = 200; // lines per window
export const MAX_CHARS = 8000; // hard cap per window (~2k tokens) regardless of line count

export interface Window {
  /** The windowed slice of text. */
  body: string;
  /** One-line range summary, e.g. "Showing lines 1-200 of 540." */
  summary: string;
  /** Continuation guidance for the model; empty when the whole text is shown. */
  hint: string;
  shownStart: number; // 1-based, inclusive
  shownEnd: number; // 1-based, inclusive
  total: number;
}

/**
 * Return a window of `text` starting at 1-based line `offset`, at most `limit` lines and
 * `MAX_CHARS` characters. Reports the visible range and how to fetch adjacent windows.
 */
export function sliceLines(
  text: string,
  offset = 1,
  limit = DEFAULT_LIMIT,
  toolName = 'read_note',
): Window {
  const lines = text.split('\n');
  const total = lines.length;

  const safeLimit = Math.max(1, Math.floor(limit));
  const start = Math.min(Math.max(1, Math.floor(offset)), total); // 1-based, clamped
  let end = Math.min(start + safeLimit - 1, total); // 1-based inclusive

  // Apply the character cap, trimming whole lines off the end so we never split a line.
  let selected = lines.slice(start - 1, end);
  if (selected.join('\n').length > MAX_CHARS) {
    let acc = 0;
    let kept = 0;
    for (const line of selected) {
      const next = acc + line.length + 1;
      if (next > MAX_CHARS && kept > 0) break;
      acc = next;
      kept++;
    }
    selected = selected.slice(0, kept);
    end = start + kept - 1;
  }

  const body = selected.join('\n');
  const showsAll = start === 1 && end === total;
  const summary = showsAll
    ? `Showing all ${total} line${total === 1 ? '' : 's'}.`
    : `Showing lines ${start}-${end} of ${total}.`;

  const hints: string[] = [];
  if (end < total) hints.push(`call ${toolName} again with offset=${end + 1} for the next part`);
  if (start > 1) hints.push(`offset=${Math.max(1, start - safeLimit)} for the previous part`);
  const hint = hints.length ? `To read more, ${hints.join('; ')}.` : '';

  return { body, summary, hint, shownStart: start, shownEnd: end, total };
}
