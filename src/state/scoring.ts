// Pure scoring functions. Formulas from docs/GAME_SPEC.md §3.2 (cross-stage dependencies).
// All 0–1 inputs are clamped defensively; values are normalised per §3.1.
import type { Scores } from './types';

/** Upper bound of the finale "families reached" figure (spec §3.2 finale formula). */
export const MAX_FAMILIES = 1200;

/** The stage chain's ceiling: Live Ops adds up to +120 on top, so strong runs spread out below 1200 instead of tying (owner, 2 Dec 2026). */
export const BASE_FAMILIES = 1080;

/** Clamp `x` into [lo, hi]. NaN is treated as `lo` so bad input never propagates (spec §3.1: values normalised). */
export function clamp(x: number, lo: number, hi: number): number {
  if (Number.isNaN(x)) return lo;
  return x < lo ? lo : x > hi ? hi : x;
}

const unit = (x: number): number => clamp(x, 0, 1);
const nonNeg = (x: number): number => clamp(x, 0, Number.POSITIVE_INFINITY);

/**
 * Model accuracy built from Stage 1 + Stage 2 results (spec §3.2):
 * clamp(0.50 + 0.48 * (0.55*label + 0.30*data + 0.15*audit), 0.5, 0.98).
 */
export function modelAccuracy(aiLabelAccuracy: number, dataAccuracy: number, aiAuditCatch: number): number {
  const mix = 0.55 * unit(aiLabelAccuracy) + 0.3 * unit(dataAccuracy) + 0.15 * unit(aiAuditCatch);
  return clamp(0.5 + 0.48 * mix, 0.5, 0.98);
}

/** Stage 3 logic score (spec §3.2): clamp(1 - 0.08*hints - 0.05*extraBlocks, 0.55, 1). */
export function logicScore(hints: number, extraBlocks: number): number {
  return clamp(1 - 0.08 * nonNeg(hints) - 0.05 * nonNeg(extraBlocks), 0.55, 1);
}

/**
 * Finale formula (spec §3.2):
 * round(1080 * (0.15 + 0.85 * modelAcc * logicScore * (0.25 + 0.75*cloudUptime))) (was 1200; see BASE_FAMILIES).
 */
export function familiesReached(modelAcc: number, logic: number, cloudUptime: number): number {
  return Math.round(familiesUnrounded(modelAcc, logic, cloudUptime));
}

/** The §3.2 chain before rounding. familiesReached and familiesSoFar share it so they agree to the bit. */
function familiesUnrounded(modelAcc: number, logic: number, cloudUptime: number): number {
  const chain = unit(modelAcc) * unit(logic) * (0.25 + 0.75 * unit(cloudUptime));
  return BASE_FAMILIES * (0.15 + 0.85 * chain);
}

/** Uptime the score counts after the suggested setup was shown (no dead ends, but not full marks). */
export const ANSWER_UPTIME = 0.97;

/**
 * The uptime that scores (families and stars): capped at ANSWER_UPTIME once the answer was shown,
 * and over budget scales it by 0.8 + 0.2 × costEfficiency, so maxing every setting doesn't win.
 * The raw uptime is still what the result screen shows. (Moved here from sim/cluster.ts, which
 * re-exports it.)
 */
export function scoredUptime(c: Scores['cloud']): number {
  const u = c.answerShown ? Math.min(c.autoUptime, ANSWER_UPTIME) : c.autoUptime;
  const e = clamp(c.costEfficiency, 0, 1);
  return clamp(e >= 1 ? u : u * (0.8 + 0.2 * e), 0, 1);
}

/**
 * Scored Stage 3 core puzzles. Must equal LOGIC_DEALT in stages/finale/logic.ts (kept apart so
 * the header doesn't load finale code); familiesSoFar.test.ts checks it against the finale's pipeline().
 */
export const SCORED_LOGIC_PUZZLES = 3;

/** Logic score as the finale counts it: an unsolved core puzzle costs the same as 2 hints. */
export function runLogicScore(logic: Scores['logic']): number {
  const unsolved = Math.max(0, SCORED_LOGIC_PUZZLES - nonNeg(logic.puzzlesSolved));
  return logicScore(nonNeg(logic.hintsUsed) + 2 * unsolved, logic.extraBlocks);
}

/** Lowest value of each chain link (§3.2 clamps): the placeholder for a stage not yet played. */
const MODEL_FLOOR = 0.5;
const LOGIC_FLOOR = 0.55;
const UPTIME_FLOOR = 0;

/** The chain with nothing played: 225 families, which everyone gets whatever they do. */
const FLOOR_FAMILIES = familiesUnrounded(MODEL_FLOOR, LOGIC_FLOOR, UPTIME_FLOOR);

/** How many of Stages 1–4 are finished when the run is on `stage` (a stage is done once the run moves past it). */
export const stagesDone = (stage: number): number => Math.max(0, Math.min(4, stage - 1));

/**
 * Running "families so far" for the top-bar counter during Stages 1–4 (owner, Dec 2026).
 * `finished` = how many of Stages 1–4 are finished (0–4, in order; see stagesDone).
 *
 * 1. Run the §3.2 chain with the stages played so far and each unplayed link at its floor
 *    (model 0.5, logic 0.55, uptime 0). Floors are the lowest a stage can give, so finishing a
 *    stage can only raise the chain: the counter never drops. After Stage 1 the model uses
 *    data accuracy with the AI parts at 0; after Stage 2 it is the saved model accuracy (as in
 *    the finale's pipeline()); Stage 3 adds the logic score; Stage 4 the scored uptime.
 * 2. The floor chain alone is 225 families that nobody earned, so it is handed out evenly
 *    across Stages 1–3 (75 each): the counter starts at 0 and every stage, even a rough one,
 *    adds something visible: families = chain − 225 × (3 − min(finished, 3)) / 3.
 * 3. At finished = 4 it is exactly familiesReached(model, logic, uptime), the finale's base
 *    number before Live Ops.
 *
 * A perfect run reads 0 → 93 → 211 → 387 → up to 1,062. Uptime multiplies everything before
 * it, so Stage 4 (the launch) is the big jump; that is §3.2's formula, not this counter.
 */
export function familiesSoFar(scores: Scores, finished: number): number {
  const done = Math.floor(clamp(finished, 0, 4));
  const { data, ai } = scores;
  const model =
    done >= 2 ? clamp(ai.modelAccuracy, MODEL_FLOOR, 0.98) : done >= 1 ? modelAccuracy(0, data.accuracy, 0) : MODEL_FLOOR;
  const logic = done >= 3 ? runLogicScore(scores.logic) : LOGIC_FLOOR;
  if (done >= 4) return familiesReached(model, logic, scoredUptime(scores.cloud));
  const unearned = (FLOOR_FAMILIES * (3 - done)) / 3;
  return Math.max(0, Math.round(familiesUnrounded(model, logic, UPTIME_FLOOR) - unearned));
}
