import { useEffect, useState } from 'react';
import { safeStorage } from '../state/storage';
import type { GameState } from '../state/types';
import { isRetryable, LeaderboardError, submitRun, type RunPayload } from './leaderboard';
import { rememberOwnRun } from './ownRuns';
import { createSubmitQueue, type QueueStatus, type SubmitQueue } from './submitQueue';

// A finished run's one leaderboard row (§3.5.3), through the retrying queue (submitQueue.ts).
// Persisted, so a reload or a dropped connection doesn't lose it. Sending a run again is safe:
// submit_run returns the row it already has for that run's token, so the debrief can ask on every
// visit and still show the rank after a reload.

const KEY = 'ship-it-submit';

export type RunResult =
  | { kind: 'ok'; id: number; rankToday: number | null }
  | { kind: 'rejected'; reason: 'tooQuick' | 'name' | 'other' };

type Listener = (token: string, result: RunResult) => void;
const listeners = new Set<Listener>();
let queue: SubmitQueue | null = null;

const notify = (token: string, r: RunResult) => listeners.forEach((l) => l(token, r));

/** e2e and screenshot builds rank ?debug=1 runs anyway (VITE_ALLOW_DEBUG_SUBMIT). */
const allowDebug = import.meta.env.VITE_ALLOW_DEBUG_SUBMIT === '1';

/** The run's leaderboard row, or null if it isn't ranked (debug, or no nickname). Pure. */
export function runPayload(run: GameState, allowDebugRuns = allowDebug): RunPayload | null {
  if (!run.nickname || !run.token || !run.finishedAt || (run.debug && !allowDebugRuns)) return null;
  return {
    token: run.token,
    nickname: run.nickname,
    families: Math.max(0, Math.min(1200, Math.round(run.scores.finale.familiesReached))),
    durationSec: Math.max(0, Math.min(3600, Math.round((run.finishedAt - run.startedAt) / 1000))),
  };
}

/** The server's exception names (supabase/migrations) mapped to what the debrief says. */
export function rejectReason(message: string): 'tooQuick' | 'name' | 'other' {
  if (message.includes('invalid_duration')) return 'tooQuick';
  if (message.includes('invalid_group_name')) return 'name';
  return 'other';
}

function getQueue(): SubmitQueue {
  if (queue) return queue;
  const q = createSubmitQueue({
    submit: async (p: RunPayload) => {
      try {
        return await submitRun(p);
      } catch (e) {
        // A permanent rejection (e.g. anti-cheat) ends the attempt: tell the player why.
        if (e instanceof LeaderboardError && !isRetryable(e.kind)) notify(p.token, { kind: 'rejected', reason: rejectReason(e.message) });
        throw e;
      }
    },
    load: () => safeStorage.getItem(KEY) as string | null,
    save: (raw) => void safeStorage.setItem(KEY, raw),
    now: () => Date.now(),
    schedule: (fn, ms) => {
      const id = window.setTimeout(fn, ms);
      return () => window.clearTimeout(id);
    },
    onSubmitted: (p, r) => {
      rememberOwnRun(r.id);
      notify(p.token, { kind: 'ok', id: r.id, rankToday: r.rankToday });
    },
  });
  window.addEventListener('online', () => void q.retryNow());
  queue = q;
  return q;
}

/**
 * Debrief: sends this run (once per mount; `payload` null = not ranked, nothing sent) and
 * returns its result, or the queue's status while waiting.
 */
export function useRunSubmission(payload: RunPayload | null): { result: RunResult | null; status: QueueStatus } {
  const [result, setResult] = useState<RunResult | null>(null);
  const [status, setStatus] = useState<QueueStatus>('idle');
  const token = payload?.token ?? null;
  useEffect(() => {
    if (!payload) return;
    const q = getQueue();
    const onResult: Listener = (t, r) => t === payload.token && setResult(r);
    listeners.add(onResult);
    const unsub = q.subscribe(setStatus);
    void q.enqueue(payload);
    return () => {
      listeners.delete(onResult);
      unsub();
    };
    // One send per run: the payload's other fields don't change once the run is finished.
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  return { result, status };
}
