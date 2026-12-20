// Singapore time helpers (§3.6, §11.2). Singapore is UTC+8 all year (no DST since 1982),
// so plain arithmetic is exact and doesn't depend on the device's time zone or ICU data.
const SGT_OFFSET_MS = 8 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, '0');

/** Parses a Postgres/PostgREST timestamp (e.g. `2026-10-07T12:34:56.123456+00:00`). */
export function parseTimestamp(iso: string): number {
  // Some engines reject more than 3 fractional digits (Postgres sends 6) or a bare `+08`.
  const norm = iso
    .trim()
    .replace(' ', 'T')
    .replace(/(\.\d{3})\d+/, '$1')
    .replace(/(T[\d:.]+[+-]\d{2})$/, '$1:00');
  const ms = Date.parse(norm);
  return Number.isFinite(ms) ? ms : NaN;
}

/** Clock time a run finished, `HH:MM` in SGT. `--:--` if the input can't be read. */
export function formatSgtTime(iso: string): string {
  const ms = parseTimestamp(iso);
  if (Number.isNaN(ms)) return '--:--';
  const d = new Date(ms + SGT_OFFSET_MS);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** The SGT calendar date (`YYYY-MM-DD`) for an instant; matches the server's board_date. */
export function sgtDate(at: Date | number = Date.now()): string {
  const d = new Date((typeof at === 'number' ? at : at.getTime()) + SGT_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-10-07` → `7 Oct 2026` (used on the all-time board, where rows span days). */
export function formatBoardDate(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/**
 * A Singapore wall-clock time from a `datetime-local` input (`YYYY-MM-DDTHH:MM`) as an ISO
 * instant (`…+08:00`), or null if it can't be read. Used for the session board's start time.
 */
export function sgtLocalToIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+08:00`;
  return Number.isFinite(Date.parse(iso)) ? iso : null;
}

/** An instant as a `datetime-local` value in Singapore time (`YYYY-MM-DDTHH:MM`). */
export function sgtLocal(at: Date | number = Date.now()): string {
  const d = new Date((typeof at === 'number' ? at : at.getTime()) + SGT_OFFSET_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** `2026-12-20T14:30` → `20 Dec, 14:30` (the session board's label). */
export function formatSgtLocal(local: string): string {
  const [date = '', time = ''] = local.split('T');
  const day = formatBoardDate(date).replace(/ \d{4}$/, ',');
  return `${day} ${time}`;
}
