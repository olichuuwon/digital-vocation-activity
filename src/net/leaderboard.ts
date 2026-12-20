import { z } from 'zod';
import { getSupabase } from './supabase';

// Typed client for the leaderboard RPCs in supabase/migrations/0001_runs.sql.
// Every response is zod-validated; anything unexpected becomes a LeaderboardError.

export type LeaderboardErrorKind =
  | 'unavailable' // not configured, or the backend refuses (migration missing, grants wrong)
  | 'network' // offline, timeout, 5xx: retry later
  | 'rate_limited' // server busy: retry later
  | 'rejected' // the server said the payload is invalid: never retry
  | 'bad_response'; // response didn't match the schema

export class LeaderboardError extends Error {
  constructor(
    readonly kind: LeaderboardErrorKind,
    message: string = kind,
  ) {
    super(message);
    this.name = 'LeaderboardError';
  }
}

/** Retry later? (network trouble, rate limit, or the backend isn't ready yet). */
export const isRetryable = (kind: LeaderboardErrorKind) => kind !== 'rejected';

/** Maps a PostgREST / supabase-js error to a kind. Pure, for tests. */
export function classifyError(err: { code?: string | null; message?: string | null }): LeaderboardErrorKind {
  const code = err.code ?? '';
  if (code === 'PT429') return 'rate_limited';
  if (code === '22023' || code.startsWith('23')) return 'rejected';
  // Permission denied / function missing / bad key: the backend isn't set up for us.
  if (code === '42501' || code === '42883' || code === 'PGRST202' || code.startsWith('PGRST3')) return 'unavailable';
  return 'network';
}

// ---------------------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------------------
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const families = z.number().int().min(0).max(1200);
/**
 * Legacy columns from the team version: `mode` (booth | full) and `group_size`. Every run is solo
 * now (supabase/migrations/0007), so they're sent as 'booth' and 1 and never read back.
 */
const DB_MODE = 'booth';
const DB_SIZE = 1;

const boardRowSchema = z
  .object({
    rank: z.number().int().positive(),
    id: z.number().int().positive(),
    group_name: z.string().min(1).max(40),
    families,
    finished_at: z.string().min(1),
    board_date: isoDate,
    // Added by migration 0009; optional so the board still works before it's applied.
    duration_sec: z.number().int().min(0).max(3600).nullish(),
  })
  .transform((r) => ({
    rank: r.rank,
    id: r.id,
    nickname: r.group_name,
    families: r.families,
    finishedAt: r.finished_at,
    boardDate: r.board_date,
    durationSec: r.duration_sec ?? null,
  }));
export type BoardRow = z.output<typeof boardRowSchema>;

const submitResultSchema = z
  .object({ id: z.number().int().positive(), rank_today: z.number().int().positive().nullable() })
  .transform((r) => ({ id: r.id, rankToday: r.rank_today }));
export type SubmitResult = z.output<typeof submitResultSchema>;

const hostStatus = z.enum(['ok', 'wrong_pin', 'locked', 'not_configured', 'not_found']);
export type HostStatus = z.infer<typeof hostStatus>;

const hostRowSchema = z
  .object({
    id: z.number().int().positive(),
    group_name: z.string().min(1).max(40),
    families,
    finished_at: z.string().min(1),
    hidden: z.boolean(),
  })
  .transform((r) => ({
    id: r.id,
    nickname: r.group_name,
    families: r.families,
    finishedAt: r.finished_at,
    hidden: r.hidden,
  }));
export type HostRow = z.output<typeof hostRowSchema>;

const hostListSchema = z.object({ status: hostStatus, rows: z.array(hostRowSchema) });
const hideResultSchema = z.object({ status: hostStatus });

/** What the client sends when a run finishes: the nickname and score only, no device data. */
export const runPayloadSchema = z.object({
  /** One per run: makes resending safe (submit_run returns the same row). */
  token: z.uuid(),
  nickname: z
    .string()
    .transform((s) => s.trim().replace(/\s+/g, ' '))
    .pipe(z.string().min(1).max(20)),
  families,
  durationSec: z.number().int().min(0).max(3600),
});
export type RunPayload = z.input<typeof runPayloadSchema>;

function parse<S extends z.ZodType>(schema: S, data: unknown): z.output<S> {
  const r = schema.safeParse(data);
  if (!r.success) throw new LeaderboardError('bad_response', r.error.message);
  return r.data;
}

export const parseBoard = (data: unknown): BoardRow[] => parse(z.array(boardRowSchema), data);
export const parseSubmitResult = (data: unknown): SubmitResult => parse(submitResultSchema, data);
export const parseHostList = (data: unknown) => parse(hostListSchema, data);
export const parseHideResult = (data: unknown): HostStatus => parse(hideResultSchema, data).status;

// ---------------------------------------------------------------------------------------
// RPC calls
// ---------------------------------------------------------------------------------------
const TIMEOUT_MS = 10_000;

async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<unknown> {
  let sb;
  try {
    sb = await getSupabase();
  } catch {
    throw new LeaderboardError('network', 'client failed to load');
  }
  if (!sb) throw new LeaderboardError('unavailable', 'not configured');
  let res;
  try {
    res = await sb.rpc(fn, args).abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  } catch (e) {
    throw new LeaderboardError('network', e instanceof Error ? e.message : String(e));
  }
  if (res.error) throw new LeaderboardError(classifyError(res.error), res.error.message);
  return res.data;
}

export async function submitRun(payload: RunPayload): Promise<SubmitResult> {
  const p = runPayloadSchema.safeParse(payload);
  if (!p.success) throw new LeaderboardError('rejected', p.error.message);
  const v = p.data;
  return parseSubmitResult(
    await rpc('submit_run', {
      p_group_token: v.token,
      p_group_name: v.nickname,
      p_group_size: DB_SIZE,
      p_mode: DB_MODE,
      p_families: v.families,
      p_duration_sec: v.durationSec,
    }),
  );
}

export const fetchToday = async () => parseBoard(await rpc('leaderboard_today'));

export const fetchAll = async (date?: string | null) =>
  parseBoard(await rpc('leaderboard_all', { p_date: date ? parse(isoDate, date) : null }));

/** Session board (migration 0010): runs finished since `since` (an ISO instant), best first. */
export const fetchSince = async (since: string) => parseBoard(await rpc('leaderboard_since', { p_since: since }));

export async function fetchRank(id: number): Promise<BoardRow | null> {
  return parseBoard(await rpc('run_rank', { p_id: id }))[0] ?? null;
}

export const setHidden = async (id: number, hidden: boolean, pin: string) =>
  parseHideResult(await rpc('set_run_hidden', { p_id: id, p_hidden: hidden, p_pin: pin }));

export const hostListRecent = async (pin: string) => parseHostList(await rpc('host_list_recent', { p_pin: pin }));
