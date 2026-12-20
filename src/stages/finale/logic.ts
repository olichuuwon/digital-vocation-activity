// Finale "Mission Live" + Debrief logic (spec §8, formula §3.2). Pure: no React, no DOM.
import type { FinaleContent, Metric, Team } from '../../content/finaleSchema';
import { TEAMS } from '../../content/finaleSchema';
import { scoredUptime } from '../../sim/cluster';
import { clamp, familiesReached, logicScore, MAX_FAMILIES } from '../../state/scoring';
import type { GameState } from '../../state/types';
import { shuffleInPlace, type Rng } from '../data/logic';

/** Scored Stage 3 core levels (L1–L3). Bonus solves on a replay can only help (capped at 1). */
export const LOGIC_DEALT = 3;

export interface Pipeline {
  /** Stage 1 accuracy, 0–1. */
  data: number;
  /** §3.2 model accuracy, 0.5–0.98. */
  model: number;
  /** §3.2 logic score (hints, extra blocks), 0.55–1. */
  logic: number;
  /** Stage 4 Kubernetes uptime, 0–1. */
  uptime: number;
  /** §3.2 families before Live Ops. */
  families: number;
}

/**
 * The chain shown in the city reveal (§8.1). modelAccuracy was saved by Stage 2; logic uses
 * the saved hints and extra blocks; uptime is the Phase C (Kubernetes) replay.
 */
export function pipeline(run: GameState): Pipeline {
  const { data, ai, logic, cloud } = run.scores;
  const model = clamp(ai.modelAccuracy, 0.5, 0.98);
  // An unsolved core puzzle costs the same as a shown answer (2 hints), so letting the clock run out isn't free.
  const lg = logicScore(logic.hintsUsed + 2 * Math.max(0, LOGIC_DEALT - logic.puzzlesSolved), logic.extraBlocks);
  const uptime = scoredUptime(cloud);
  return { data: clamp(data.accuracy, 0, 1), model, logic: lg, uptime, families: familiesReached(model, lg, uptime) };
}

// --- Incidents from the player's own run (§8.2) ---------------------------------------------

/** The run's numbers that can trigger a personal incident; null = that stage wasn't played. */
export type RunMetrics = Record<Metric, number | null>;

/**
 * The numbers personal incidents look at. `played` says which stages this run really played (a
 * ?debug jump skips some); `auditPlayed` whether Stage 2's audit level was played, so a 0 that
 * was never earned doesn't read as "you trusted every wrong answer".
 */
export function runMetrics(run: GameState, played: Record<Team, boolean>, auditPlayed: boolean): RunMetrics {
  const p = pipeline(run);
  return {
    data: played.data ? p.data : null,
    model: played.ai ? p.model : null,
    audit: played.ai && auditPlayed ? clamp(run.scores.ai.auditCatch, 0, 1) : null,
    logic: played.logic ? p.logic : null,
    uptime: played.cloud ? p.uptime : null,
  };
}

/**
 * Personal incidents whose number is below their threshold, the furthest below first, at most
 * `max`, never two from the same metric. A strong run gets none and plays the standard list.
 */
export function pickRunIncidents(
  defs: FinaleContent['runIncidents'],
  metrics: RunMetrics,
  max: number,
): FinaleContent['runIncidents'] {
  type Def = FinaleContent['runIncidents'][number];
  const hit = defs
    .map((d) => ({ d, v: metrics[d.metric] }))
    .filter((x): x is { d: Def; v: number } => x.v !== null && x.v < x.d.below)
    .sort((a, b) => (b.d.below - b.v) / b.d.below - (a.d.below - a.v) / a.d.below);
  const out: Def[] = [];
  for (const { d } of hit) if (out.length < max && !out.some((o) => o.metric === d.metric)) out.push(d);
  return out;
}

export interface DealtIncident {
  id: string;
  team: Team;
}

/**
 * Deal `count` incidents, shuffled, with at least one per team (§8.2 "one team can't do it
 * alone"), never repeating an incident. Personal incidents (from the run) are always dealt and
 * take the place of the generic incident they replace.
 */
export function dealIncidents(
  all: FinaleContent['incidents'],
  count: number,
  rng: Rng,
  personal: FinaleContent['runIncidents'] = [],
): DealtIncident[] {
  const replaced = new Set(personal.map((p) => p.replaces).filter(Boolean));
  const picked: DealtIncident[] = personal.slice(0, count).map((p) => ({ id: p.id, team: p.team }));
  const pool = shuffleInPlace(
    all.filter((x) => !replaced.has(x.id)),
    rng,
  );
  for (const team of TEAMS) {
    if (picked.some((x) => x.team === team)) continue;
    const i = pool.findIndex((x) => x.team === team);
    if (i >= 0 && picked.length < count) picked.push(...pool.splice(i, 1));
  }
  while (picked.length < count && pool.length) picked.push(pool.shift()!);
  return shuffleInPlace(picked, rng);
}

/** A personal incident (made from the player's own run). */
export const isPersonal = (id: string) => id.startsWith('run');

/**
 * Orders a deal for the shift: personal incidents go in the calm part (before the surge), where
 * there's time to read why they happened, spread out (2nd, 4th, 6th alert). The rest keep their
 * dealt order.
 */
export function orderForShift(dealt: readonly DealtIncident[], calmSlots: number): DealtIncident[] {
  const personal = dealt.filter((d) => isPersonal(d.id));
  const rest = dealt.filter((d) => !isPersonal(d.id));
  const out = rest.slice(0, Math.max(0, calmSlots - personal.length));
  const tail = rest.slice(out.length);
  personal.forEach((p, k) => out.splice(Math.min(out.length, 1 + k * 2), 0, p));
  return [...out, ...tail];
}

export type RouteResult = 'right' | 'wrong' | 'timeout';

export function routeResult(incident: DealtIncident, routed: Team | null): RouteResult {
  if (routed === null) return 'timeout';
  return routed === incident.team ? 'right' : 'wrong';
}

// --- Live Ops shift: a pure state machine, stepped by the screen's clock --------------------

export interface ShiftAlert extends DealtIncident {
  /** Position in the deal (0-based). */
  i: number;
  /** Shift clock (ms) when it appears and when it times out. */
  spawnAt: number;
  deadline: number;
  surge: boolean;
}

/** One settled alert, in the order they were settled. */
export interface Outcome {
  i: number;
  r: RouteResult;
  /** Right within fastSeconds (builds the combo). */
  fast: boolean;
  surge: boolean;
  /** The team tapped (null on a time-out), for the "what went wrong" line. */
  routed: Team | null;
  /** Shift clock (ms) when it was settled. */
  at: number;
}

export type LiveOpsConfig = FinaleContent['liveOps'];

export interface ShiftState {
  /** Shift clock, ms. Jumps ahead when nothing is open (no waiting around). */
  t: number;
  alerts: ShiftAlert[];
  outcomes: Outcome[];
  /** The alert the player tapped; null = the most urgent open alert is used. */
  selected: number | null;
  /** No skipping ahead before this (time to read the feedback). */
  holdUntil: number;
  /** Outcomes before this index were settled before a reload: no feedback for them. */
  shownFrom: number;
  /** Time scale (×1.5 in relaxed mode). */
  factor: number;
  fastMs: number;
  surgeAt: number;
  holdMs: { right: number; miss: number };
}

export type ShiftAction = { kind: 'select'; i: number } | { kind: 'route'; team: Team } | { kind: 'skip' };

/**
 * A shift for a deal. `factor` slows everything (relaxed mode ×1.5). `saved` resumes after a
 * reload: settled alerts stay settled and the clock restarts at the first open one, so a reload
 * never costs an alert its time.
 */
export function startShift(dealt: readonly DealtIncident[], cfg: LiveOpsConfig, factor = 1, saved: readonly Outcome[] = []): ShiftState {
  const life = cfg.secondsEach * 1000 * factor;
  const lastSec = cfg.spawnSec[cfg.spawnSec.length - 1]!;
  const alerts = dealt.map((d, i) => {
    // A deal longer than the schedule (not with today's content) keeps coming every 3 s.
    const sec = cfg.spawnSec[i] ?? lastSec + (i - cfg.spawnSec.length + 1) * 3;
    const spawnAt = Math.round(sec * 1000 * factor);
    return { ...d, i, spawnAt, deadline: spawnAt + life, surge: sec >= cfg.surgeAtSec };
  });
  const outcomes = saved.filter((o, k) => o.i >= 0 && o.i < alerts.length && saved.findIndex((x) => x.i === o.i) === k);
  const firstOpen = alerts.find((a) => !outcomes.some((o) => o.i === a.i));
  return {
    t: firstOpen ? firstOpen.spawnAt : 0,
    alerts,
    outcomes,
    selected: null,
    holdUntil: 0,
    shownFrom: outcomes.length,
    factor,
    fastMs: cfg.fastSeconds * 1000 * factor,
    surgeAt: cfg.surgeAtSec * 1000 * factor,
    holdMs: { right: cfg.holdMs.right * factor, miss: cfg.holdMs.miss * factor },
  };
}

const isSettled = (s: ShiftState, i: number) => s.outcomes.some((o) => o.i === i);

/** Alerts on screen now: appeared, not settled, not timed out. Most urgent first. */
export function openAlerts(s: ShiftState): ShiftAlert[] {
  return s.alerts
    .filter((a) => a.spawnAt <= s.t && s.t < a.deadline && !isSettled(s, a.i))
    .sort((a, b) => a.deadline - b.deadline || a.i - b.i);
}

/** The alert a team tap goes to: the one tapped if still open, else the most urgent. */
export function selectedAlert(s: ShiftState): ShiftAlert | null {
  const open = openAlerts(s);
  return open.find((a) => a.i === s.selected) ?? open[0] ?? null;
}

/** Every alert settled. */
export const shiftDone = (s: ShiftState) => s.outcomes.length >= s.alerts.length;
/** Done, and the last feedback has had its time: go to the results. */
export const shiftOver = (s: ShiftState) => shiftDone(s) && s.t >= s.holdUntil;
/** The surge has started (the last, fastest part of the shift). */
export const inSurge = (s: ShiftState) => s.t >= s.surgeAt;

function settle(s: ShiftState, a: ShiftAlert, routed: Team | null): ShiftState {
  const r = routeResult(a, routed);
  const o: Outcome = { i: a.i, r, fast: r === 'right' && s.t - a.spawnAt <= s.fastMs, surge: a.surge, routed, at: s.t };
  return {
    ...s,
    outcomes: [...s.outcomes, o],
    selected: s.selected === a.i ? null : s.selected,
    holdUntil: Math.max(s.holdUntil, s.t + (r === 'right' ? s.holdMs.right : s.holdMs.miss)),
  };
}

/**
 * Advance the shift by `dtMs` after applying `action`. Alerts past their deadline time out.
 * When nothing is open and the feedback has had its time, the clock skips to the next alert
 * (stopping at the surge's start first, so its warning shows).
 */
export function stepShift(s0: ShiftState, dtMs: number, action: ShiftAction | null): ShiftState {
  let s = s0;
  if (action?.kind === 'select') {
    if (openAlerts(s).some((a) => a.i === action.i)) s = { ...s, selected: action.i };
  } else if (action?.kind === 'route') {
    const a = selectedAlert(s);
    if (a) s = settle(s, a, action.team);
  } else if (action?.kind === 'skip') {
    // Only while nothing waits for an answer: a skip never throws away an open alert.
    if (!openAlerts(s).length) s = { ...s, holdUntil: s.t };
  }
  const t = s.t + Math.max(0, dtMs);
  // Time-outs, in deadline order, each at the moment it ran out.
  const expired = s.alerts
    .filter((a) => a.deadline <= t && !isSettled(s, a.i))
    .sort((a, b) => a.deadline - b.deadline || a.i - b.i);
  for (const a of expired) s = settle({ ...s, t: Math.max(s.t, a.deadline) }, a, null);
  s = { ...s, t };
  if (!openAlerts(s).length && s.t >= s.holdUntil) {
    const next = s.alerts.find((a) => a.spawnAt > s.t && !isSettled(s, a.i));
    if (next) s = { ...s, t: next.surge && s.t < s.surgeAt ? s.surgeAt : next.spawnAt };
  }
  return s;
}

/** Nothing open, more to come: the Next button can pull the next alert in now. */
export function canSkip(s: ShiftState): boolean {
  return !openAlerts(s).length && (s.alerts.some((a) => a.spawnAt > s.t && !isSettled(s, a.i)) || shiftDone(s));
}

// --- Scoring --------------------------------------------------------------------------------

export interface LiveOpsScore {
  /** Families earned (before the maxGain cap). */
  gain: number;
  /** Families lost to wrong routes and time-outs. */
  loss: number;
  /** Combo now: fast rights in a row (a slow right keeps it, a miss resets it). */
  combo: number;
  bestCombo: number;
  /** Families each outcome earned (0 for a miss), in outcome order. */
  each: number[];
}

type ScoreConfig = Pick<LiveOpsConfig, 'reward' | 'comboBonus' | 'comboCap' | 'surgeBonus' | 'penalty' | 'maxGain'>;
type Scored = Pick<Outcome, 'r' | 'fast' | 'surge'>;

/**
 * Live Ops scoring (§8.2). A right route earns `reward`; a fast right also builds the combo and
 * earns comboBonus × combo (capped at comboCap); a right route in the surge adds `surgeBonus`.
 * A wrong route or time-out costs `penalty` and resets the combo.
 */
export function liveOpsScore(outcomes: readonly Scored[], cfg: ScoreConfig): LiveOpsScore {
  let gain = 0;
  let loss = 0;
  let combo = 0;
  let bestCombo = 0;
  const each: number[] = [];
  for (const o of outcomes) {
    if (o.r !== 'right') {
      loss += cfg.penalty;
      combo = 0;
      each.push(0);
      continue;
    }
    let g = cfg.reward;
    if (o.fast) {
      combo += 1;
      g += cfg.comboBonus * Math.min(combo, cfg.comboCap);
    }
    if (o.surge) g += cfg.surgeBonus;
    bestCombo = Math.max(bestCombo, combo);
    gain += g;
    each.push(g);
  }
  return { gain, loss, combo, bestCombo, each };
}

/**
 * Families after Live Ops: base + earned (at most maxGain, spec §3.2 "+120") − lost, clamped
 * 0–1200. The cap applies to what was earned, so a miss always costs, even on a perfect run.
 */
export function liveOpsFamilies(base: number, outcomes: readonly Scored[], cfg: ScoreConfig): number {
  const sc = liveOpsScore(outcomes, cfg);
  return Math.round(clamp(base + Math.min(sc.gain, cfg.maxGain) - sc.loss, 0, MAX_FAMILIES));
}

/** The most a shift of `count` alerts (the last `surge` of them in the surge) can earn before the cap. */
export function maxShiftGain(count: number, surge: number, cfg: ScoreConfig): number {
  return liveOpsScore(
    Array.from({ length: count }, (_, i) => ({ r: 'right' as const, fast: true, surge: i >= count - surge })),
    cfg,
  ).gain;
}

/** Highest rank whose threshold is met. */
export function rankFor(families: number, ranks: FinaleContent['ranks']): string {
  let best = ranks[0]!.id;
  let bestMin = -1;
  for (const r of ranks) if (families >= r.min && r.min > bestMin) {
    best = r.id;
    bestMin = r.min;
  }
  return best;
}

/**
 * "Your C4X Digital match" (§8.3): the four specialisations ranked by normalised stage
 * performance, 0–1 each: data = accuracy; AI = 0.6·labels + 0.4·audit; software = share of
 * puzzles solved × logicScore; cloud = Kubernetes uptime mapped 80% → 0, 99% → 1. Ties keep
 * spec order (data, ai, logic, cloud).
 */
export function matchRanking(run: GameState): { team: Team; score: number }[] {
  const { data, ai, logic, cloud } = run.scores;
  const scores: Record<Team, number> = {
    data: clamp(data.accuracy, 0, 1),
    ai: clamp(0.6 * ai.labelAccuracy + 0.4 * ai.auditCatch, 0, 1),
    logic: clamp((logic.puzzlesSolved / LOGIC_DEALT) * logicScore(logic.hintsUsed, logic.extraBlocks), 0, 1),
    cloud: clamp((cloud.autoUptime - 0.8) / 0.19, 0, 1),
  };
  return TEAMS.map((team) => ({ team, score: scores[team] })).sort((a, b) => b.score - a.score);
}
