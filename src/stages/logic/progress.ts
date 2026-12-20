import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { programSchema, type Program } from '../../content/stage3Schema';
import { safeStorage } from '../../state/storage';
import type { LevelOutcome } from './logic';

/**
 * Stage 3 level outcomes, kept until the stage result is saved to the run. Persisted so a reload
 * between levels keeps earlier results. Keyed by run (startedAt); a new run starts empty.
 * `programs` keeps the player's solved programs: the Reality Check turns one into Python.
 */
export type EndPhase = 'reality' | 'result' | 'handoff';

/**
 * Saved programs that still match today's blocks. Older saves may hold blocks that no longer exist
 * (Move forward / Turn left / Turn right before the arrow blocks, Dec 2026): those programs are
 * dropped, and the Reality Check falls back to another level's program or the solution. Pure.
 */
export function sanitizePrograms(raw: unknown): Record<string, Program> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: Record<string, Program> = {};
  for (const [id, prog] of Object.entries(raw)) {
    const r = programSchema.safeParse(prog);
    if (r.success) out[id] = r.data;
  }
  return out;
}

interface Stage3Progress {
  runId: number | null;
  outcomes: Record<string, LevelOutcome>;
  programs: Record<string, Program>;
  endPhase: EndPhase | null;
  saveLevel: (runId: number, outcome: LevelOutcome, program: Program | null) => void;
  setEnd: (runId: number, endPhase: EndPhase | null) => void;
}

export const useStage3Progress = create<Stage3Progress>()(
  persist(
    (set) => ({
      runId: null,
      outcomes: {},
      programs: {},
      endPhase: null,
      saveLevel: (runId, outcome, program) =>
        set((s) => {
          const same = s.runId === runId;
          const programs = { ...(same ? s.programs : {}) };
          if (program) programs[outcome.levelId] = program;
          return {
            runId,
            endPhase: same ? s.endPhase : null,
            outcomes: { ...(same ? s.outcomes : {}), [outcome.levelId]: outcome },
            programs,
          };
        }),
      setEnd: (runId, endPhase) =>
        set((s) => (s.runId === runId ? { endPhase } : { runId, outcomes: {}, programs: {}, endPhase })),
    }),
    {
      name: 'ship-it-stage3',
      storage: createJSONStorage(() => safeStorage),
      // Saved data is untrusted: malformed outcomes start the stage's tally fresh; programs that no
      // longer parse (old block names) are dropped one by one, keeping the outcomes.
      merge: (persisted, current) => {
        const p = persisted as Partial<Stage3Progress> | null;
        const ok =
          p &&
          typeof p.runId === 'number' &&
          typeof p.outcomes === 'object' &&
          p.outcomes !== null &&
          Object.values(p.outcomes).every((o) => o && typeof o.solved === 'boolean' && typeof o.blocks === 'number');
        return ok
          ? {
              ...current,
              runId: p.runId!,
              outcomes: p.outcomes!,
              programs: sanitizePrograms(p.programs),
              endPhase: (['reality', 'result', 'handoff'] as const).find((x) => x === p.endPhase) ?? null,
            }
          : current;
      },
    },
  ),
);

/** This run's outcomes and programs only. */
export function stage3For(runId: number) {
  const s = useStage3Progress.getState();
  return s.runId === runId
    ? { outcomes: s.outcomes, programs: s.programs, endPhase: s.endPhase }
    : { outcomes: {} as Record<string, LevelOutcome>, programs: {} as Record<string, Program>, endPhase: null };
}
