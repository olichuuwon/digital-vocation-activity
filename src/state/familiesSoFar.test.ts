import { LOGIC_DEALT, pipeline } from '../stages/finale/logic';
import { familiesReached, familiesSoFar, modelAccuracy, runLogicScore, SCORED_LOGIC_PUZZLES, scoredUptime } from './scoring';
import { newRun } from './store';
import type { GameState, Scores } from './types';

/** Small deterministic PRNG so the property checks are repeatable. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Scores the way the stages save them (Stage 2 saves the §3.2 model built from its own and Stage 1's results). */
function randomScores(r: () => number): Scores {
  const base = newRun(0).scores;
  const accuracy = r();
  const labelAccuracy = r();
  const auditCatch = r();
  return {
    ...base,
    data: { accuracy, fixedCount: Math.floor(r() * 20), ruleChosen: r() > 0.5 },
    ai: { labelAccuracy, earlyGuessBonus: r(), auditCatch, modelAccuracy: modelAccuracy(labelAccuracy, accuracy, auditCatch) },
    logic: { puzzlesSolved: Math.floor(r() * 4), hintsUsed: Math.floor(r() * 7), efficiency: r(), extraBlocks: Math.floor(r() * 6) },
    cloud: { manualUptime: r(), autoUptime: r() < 0.1 ? 0 : 0.6 + 0.4 * r(), costEfficiency: r() < 0.5 ? 1 : r(), answerShown: r() > 0.7 },
  };
}

const perfect: Scores = {
  ...newRun(0).scores,
  data: { accuracy: 1, fixedCount: 20, ruleChosen: true },
  ai: { labelAccuracy: 1, earlyGuessBonus: 1, auditCatch: 1, modelAccuracy: modelAccuracy(1, 1, 1) },
  logic: { puzzlesSolved: 3, hintsUsed: 0, efficiency: 1, extraBlocks: 0 },
  cloud: { manualUptime: 0.5, autoUptime: 1, costEfficiency: 1, answerShown: false },
};

describe('familiesSoFar (top-bar counter, Stages 1-4)', () => {
  it('starts at 0 before any stage is finished', () => {
    expect(familiesSoFar(newRun(0).scores, 0)).toBe(0);
    expect(familiesSoFar(perfect, 0)).toBe(0); // unplayed stages count at their floor, whatever is saved
  });

  it('a perfect run reads 0, 93, 211, 387, 1062', () => {
    expect([0, 1, 2, 3, 4].map((d) => familiesSoFar(perfect, d))).toEqual([0, 93, 211, 387, 1062]);
  });

  it('every stage adds families even at the worst scores, and Stage 4 adds nothing below the floor', () => {
    const worst = newRun(0).scores; // all zeros: model floor, 3 unsolved puzzles, 0 uptime
    expect([0, 1, 2, 3, 4].map((d) => familiesSoFar(worst, d))).toEqual([0, 75, 150, 225, 225]);
  });

  it('never drops from one finished stage to the next (500 random runs)', () => {
    const r = rng(42);
    for (let i = 0; i < 500; i++) {
      const s = randomScores(r);
      const seq = [0, 1, 2, 3, 4].map((d) => familiesSoFar(s, d));
      for (let d = 1; d <= 3; d++) expect(seq[d]!).toBeGreaterThan(seq[d - 1]!);
      expect(seq[4]!).toBeGreaterThanOrEqual(seq[3]!);
      expect(seq[4]!).toBeLessThanOrEqual(1080);
    }
  });

  it('after Stage 4 it is exactly the finale base: familiesReached and the finale pipeline() agree', () => {
    expect(SCORED_LOGIC_PUZZLES).toBe(LOGIC_DEALT);
    const r = rng(7);
    for (let i = 0; i < 500; i++) {
      const scores = randomScores(r);
      const run: GameState = { ...newRun(0), stage: 5, scores };
      const expected = familiesReached(scores.ai.modelAccuracy, runLogicScore(scores.logic), scoredUptime(scores.cloud));
      expect(familiesSoFar(scores, 4)).toBe(expected);
      expect(familiesSoFar(scores, 4)).toBe(pipeline(run).families);
    }
  });

  it('treats out-of-range stage counts sensibly', () => {
    expect(familiesSoFar(perfect, -2)).toBe(0);
    expect(familiesSoFar(perfect, 9)).toBe(familiesSoFar(perfect, 4));
    expect(familiesSoFar(perfect, 2.7)).toBe(familiesSoFar(perfect, 2));
    expect(familiesSoFar(perfect, NaN)).toBe(0);
  });
});
