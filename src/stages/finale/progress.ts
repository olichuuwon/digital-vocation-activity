import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { TEAMS, type Team } from '../../content/finaleSchema';
import { safeStorage } from '../../state/storage';
import type { Outcome, RouteResult } from './logic';

/**
 * Finale progress for this run: which incidents were dealt, how each alert was settled, and the
 * final result once the debrief is reached, so a reload can't replay Live Ops for a better score.
 */
export type FinalePhase = 'reveal' | 'intro' | 'live' | 'debrief';

interface FinaleProgress {
  runId: number | null;
  phase: FinalePhase;
  dealt: string[];
  outcomes: Outcome[];
  families: number | null;
  newBest: boolean;
  patch: (runId: number, p: Partial<Omit<FinaleProgress, 'runId' | 'patch'>>) => void;
}

const empty = { phase: 'reveal' as FinalePhase, dealt: [] as string[], outcomes: [] as Outcome[], families: null, newBest: false };
const PHASES: FinalePhase[] = ['reveal', 'intro', 'live', 'debrief'];
const RESULTS: RouteResult[] = ['right', 'wrong', 'timeout'];

/** Saved data is untrusted: keep only well-formed outcomes. */
function readOutcome(x: unknown): Outcome | null {
  if (!x || typeof x !== 'object') return null;
  const o = x as Partial<Outcome>;
  if (typeof o.i !== 'number' || !Number.isInteger(o.i) || o.i < 0 || !RESULTS.includes(o.r as RouteResult)) return null;
  const routed = TEAMS.includes(o.routed as Team) ? (o.routed as Team) : null;
  return {
    i: o.i,
    r: o.r as RouteResult,
    fast: o.fast === true && o.r === 'right',
    surge: o.surge === true,
    routed,
    at: typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : 0,
  };
}

/** Outcomes, also from a save made before the control room (Dec 2026): `results` in deal order. */
function readOutcomes(p: Partial<FinaleProgress> & { results?: unknown }): Outcome[] {
  if (Array.isArray(p.outcomes)) return p.outcomes.map(readOutcome).filter((o): o is Outcome => !!o);
  if (Array.isArray(p.results))
    return p.results
      .map((r, i) => readOutcome({ i, r, fast: false, surge: false, routed: null, at: 0 }))
      .filter((o): o is Outcome => !!o);
  return [];
}

export const useFinaleProgress = create<FinaleProgress>()(
  persist(
    (set) => ({
      runId: null,
      ...empty,
      patch: (runId, p) => set((s) => (s.runId === runId ? p : { ...empty, runId, ...p })),
    }),
    {
      name: 'ship-it-finale',
      storage: createJSONStorage(() => safeStorage),
      merge: (persisted, current) => {
        const p = persisted as (Partial<FinaleProgress> & { results?: unknown }) | null;
        if (!p || typeof p.runId !== 'number') return current;
        const dealt = Array.isArray(p.dealt) && p.dealt.every((x) => typeof x === 'string') ? p.dealt : [];
        return {
          ...current,
          runId: p.runId,
          phase: PHASES.find((x) => x === p.phase) ?? 'reveal',
          dealt,
          outcomes: readOutcomes(p),
          families: typeof p.families === 'number' ? p.families : null,
          newBest: p.newBest === true,
        };
      },
    },
  ),
);

export function finaleFor(runId: number) {
  const s = useFinaleProgress.getState();
  return s.runId === runId
    ? { phase: s.phase, dealt: s.dealt, outcomes: s.outcomes, families: s.families, newBest: s.newBest }
    : { ...empty };
}
