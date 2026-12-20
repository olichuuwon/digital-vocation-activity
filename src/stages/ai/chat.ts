// The chatty AI for Stage 2 (speech bubble in Covered Up and Audit the AI). Pure, no DOM, no
// Math.random: every line is picked from the item id or an index, so tests and replays are stable.
//
// Rules that keep the lesson honest:
//   - Audit lines speak only about the model's own prediction and confidence. They are chosen by
//     confidence band, never by whether the prediction is right, so they can't give the answer away.
//     Sure-sounding lines show up on wrong predictions too: being sure isn't being right.
//   - Covered Up lines never name a label; they react to how much of the picture is showing.
//   - Nothing here touches scoring.
import { fill } from '../../content';
import type { AuditItem, Label, Stage2Copy } from '../../content/stage2Schema';
import type { AuditKind } from './logic';

export type ChatCopy = Stage2Copy['chat'];
export type ConfidenceBand = 'low' | 'mid' | 'high';

/** Small stable string hash (FNV-1a), so one audit item always gets the same line. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** `xs[i mod n]` for any integer i (negative-safe). */
export function pickAt<T>(xs: readonly T[], i: number): T {
  const n = xs.length;
  if (n === 0) throw new Error('pickAt: empty list');
  return xs[((Math.trunc(i) % n) + n) % n] as T;
}

/** high ≥ cfg.high, low < cfg.low, mid otherwise (the same bands buildAuditSet uses). */
export function confidenceBand(confidence: number, cfg: { low: number; high: number }): ConfidenceBand {
  if (confidence >= cfg.high) return 'high';
  if (confidence < cfg.low) return 'low';
  return 'mid';
}

/** Lines the model may say for a prediction in a band (high adds the predicted label's quip). */
export function auditLinePool(band: ConfidenceBand, predicted: Label, copy: ChatCopy): string[] {
  return band === 'high' ? [...copy.audit.high, copy.audit.quips[predicted]] : [...copy.audit[band]];
}

/**
 * What the model says out loud about one audit item, e.g. "I'm 92% sure this is a tent!".
 * Uses only the prediction and its confidence (never the true label).
 */
export function auditGuessLine(item: AuditItem, copy: ChatCopy, cfg: { low: number; high: number }): string {
  const band = confidenceBand(item.confidence, cfg);
  const line = pickAt(auditLinePool(band, item.predicted, copy), hashString(item.id));
  return fill(line, { thing: copy.things[item.predicted], pct: Math.round(item.confidence * 100) });
}

/** The model's comeback after the player's verdict. `n` (e.g. the verdict's index) varies the line. */
export function auditReactionLine(kind: AuditKind, n: number, copy: ChatCopy): string {
  return pickAt(copy.reactions[kind], n);
}

/** Covered Up: 0 below 30% showing, 1 below 60%, 2 below all, 3 when every tile is up. */
export function peekTier(shown: number, total: number): 0 | 1 | 2 | 3 {
  if (total <= 0 || shown >= total) return 3;
  const share = shown / total;
  if (share < 0.3) return 0;
  if (share < 0.6) return 1;
  return 2;
}

/**
 * Covered Up bubble: after a wrong guess, a line for that many misses; otherwise a peek line for
 * how much is showing. `imageIndex` picks the variant, so the line changes only per picture,
 * tier or miss (never on every tile).
 */
export function coveredLine(
  s: { shown: number; total: number; wrongGuesses: number },
  imageIndex: number,
  copy: ChatCopy,
): string {
  if (s.wrongGuesses > 0) return copy.covered.wrong[Math.min(s.wrongGuesses, 3) - 1] as string;
  return pickAt(copy.covered.peek[peekTier(s.shown, s.total)], imageIndex);
}
