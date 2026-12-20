import finaleJson from '../../content/finale.json';
import { finaleFileSchema } from '../../content/finaleSchema';
import { newRun } from '../../state/store';
import type { GameState } from '../../state/types';
import { mulberry32 } from '../data/logic';
import {
  canSkip,
  dealIncidents,
  inSurge,
  liveOpsFamilies,
  liveOpsScore,
  matchRanking,
  maxShiftGain,
  openAlerts,
  orderForShift,
  pickRunIncidents,
  pipeline,
  rankFor,
  routeResult,
  runMetrics,
  selectedAlert,
  shiftDone,
  shiftOver,
  startShift,
  stepShift,
  type DealtIncident,
  type Outcome,
  type RunMetrics,
  type ShiftState,
} from './logic';

const finale = finaleFileSchema.parse(finaleJson);

function runWith(p: Partial<GameState['scores']>): GameState {
  const r = newRun();
  return { ...r, scores: { ...r.scores, ...p } };
}

describe('finale content', () => {
  it('finale.json matches its schema with unique incident ids and ascending ranks', () => {
    const ids = finale.incidents.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    const mins = finale.ranks.map((r) => r.min);
    expect([...mins].sort((a, b) => a - b)).toEqual(mins);
    expect(mins[0]).toBe(0);
  });
});

describe('pipeline (§3.2)', () => {
  it('a fresh run sits at the formula floor and a perfect run leaves room for Live Ops', () => {
    // Nothing solved: 3 unsolved puzzles cost 6 hints, so logic sits at its 0.55 floor.
    expect(pipeline(newRun()).families).toBe(Math.round(1080 * (0.15 + 0.85 * 0.5 * 0.55 * 0.25)));
    const perfect = runWith({
      data: { accuracy: 1, fixedCount: 3, ruleChosen: true },
      ai: { labelAccuracy: 1, earlyGuessBonus: 1, auditCatch: 1, modelAccuracy: 0.98 },
      logic: { puzzlesSolved: 3, hintsUsed: 0, efficiency: 1, extraBlocks: 0 },
      cloud: { manualUptime: 0.7, autoUptime: 1, costEfficiency: 1, answerShown: false },
    });
    const p = pipeline(perfect);
    expect(p.model).toBe(0.98);
    expect(p.logic).toBe(1);
    expect(p.families).toBe(Math.round(1080 * (0.15 + 0.85 * 0.98)));
  });

  it('an unsolved puzzle costs as much as a shown answer (2 hints)', () => {
    const timedOut = runWith({ logic: { puzzlesSolved: 2, hintsUsed: 0, efficiency: 1, extraBlocks: 0 } });
    const answered = runWith({ logic: { puzzlesSolved: 3, hintsUsed: 2, efficiency: 1, extraBlocks: 0 } });
    expect(pipeline(timedOut).logic).toBeCloseTo(0.84);
    expect(pipeline(timedOut).logic).toBe(pipeline(answered).logic);
    // Bonus solves on a replay never push it past the 3 core puzzles.
    expect(pipeline(runWith({ logic: { puzzlesSolved: 5, hintsUsed: 0, efficiency: 1, extraBlocks: 0 } })).logic).toBe(1);
  });

  it('Stage 4: the shown answer caps scored uptime, and over budget costs uptime', () => {
    const cloud = (c: Partial<GameState['scores']['cloud']>) =>
      pipeline(runWith({ cloud: { manualUptime: 0.6, autoUptime: 0.9956, costEfficiency: 1, answerShown: false, ...c } })).uptime;
    expect(cloud({})).toBe(0.9956);
    expect(cloud({ answerShown: true })).toBe(0.97);
    // Maxed-out and over budget (99.85%, half the money's worth) loses to a sensible setup.
    expect(cloud({ autoUptime: 0.9985, costEfficiency: 0.5 })).toBeCloseTo(0.9985 * 0.9);
    expect(cloud({ autoUptime: 0.9985, costEfficiency: 0.5 })).toBeLessThan(cloud({}));
  });
});

const COUNT = finale.liveOps.spawnSec.length;
const SURGE = finale.liveOps.spawnSec.filter((t) => t >= finale.liveOps.surgeAtSec).length;
const CALM = COUNT - SURGE;
const cfg = finale.liveOps;
const noMetrics: RunMetrics = { data: null, model: null, audit: null, logic: null, uptime: null };

describe('dealIncidents (§8.2)', () => {
  it('deals the count, no repeats, at least one per team, over many seeds', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const d = dealIncidents(finale.incidents, COUNT, mulberry32(seed));
      expect(d).toHaveLength(COUNT);
      expect(new Set(d.map((x) => x.id)).size).toBe(d.length);
      for (const t of ['data', 'ai', 'logic', 'cloud']) expect(d.some((x) => x.team === t)).toBe(true);
    }
  });

  it('always deals the personal incidents and drops the generic ones they replace', () => {
    const personal = finale.runIncidents.slice(0, 3);
    for (let seed = 1; seed <= 100; seed++) {
      const d = dealIncidents(finale.incidents, COUNT, mulberry32(seed), personal);
      expect(d).toHaveLength(COUNT);
      for (const p of personal) {
        expect(d.some((x) => x.id === p.id && x.team === p.team)).toBe(true);
        if (p.replaces) expect(d.some((x) => x.id === p.replaces)).toBe(false);
      }
      expect(new Set(d.map((x) => x.id)).size).toBe(d.length);
    }
  });

  it('puts personal incidents in the calm part of the shift, spread out', () => {
    const personal = finale.runIncidents.slice(0, 3);
    const d = orderForShift(dealIncidents(finale.incidents, COUNT, mulberry32(9), personal), CALM);
    expect(d).toHaveLength(COUNT);
    const at = d.map((x, i) => (x.id.startsWith('run') ? i : -1)).filter((i) => i >= 0);
    expect(at).toEqual([1, 3, 5]);
    expect(at.every((i) => i < CALM)).toBe(true);
  });
});

describe('personal incidents (from your own run)', () => {
  it('picks the stages furthest below their bar, at most max, never for an unplayed stage', () => {
    const m: RunMetrics = { data: 0.94, model: 0.6, audit: null, logic: 0.55, uptime: 0.99 };
    const picked = pickRunIncidents(finale.runIncidents, m, 3).map((d) => d.metric);
    // model (0.6 vs 0.9) and logic (0.55 vs 0.95) are far below; data just under; uptime is fine.
    expect(picked).toEqual(['logic', 'model', 'data']);
    expect(pickRunIncidents(finale.runIncidents, m, 1).map((d) => d.metric)).toEqual(['logic']);
    expect(pickRunIncidents(finale.runIncidents, noMetrics, 3)).toEqual([]);
    // A strong run plays the standard list.
    expect(pickRunIncidents(finale.runIncidents, { data: 1, model: 0.98, audit: 1, logic: 1, uptime: 0.995 }, 3)).toEqual([]);
  });

  it('reads the run: a ?debug jump with nothing played gives no metrics', () => {
    const r = newRun();
    const none = { data: false, ai: false, logic: false, cloud: false };
    expect(runMetrics(r, none, false)).toEqual(noMetrics);
    const all = { data: true, ai: true, logic: true, cloud: true };
    const m = runMetrics(runWith({ data: { accuracy: 0.7, fixedCount: 0, ruleChosen: false } }), all, false);
    expect(m.data).toBe(0.7);
    // The audit level wasn't played: its 0 means nothing.
    expect(m.audit).toBeNull();
    expect(runMetrics(r, all, true).audit).toBe(0);
  });
});

const deal = (): DealtIncident[] => dealIncidents(finale.incidents, COUNT, mulberry32(4));
const run = (s: ShiftState, ms: number, stepMs = 100) => {
  for (let k = 0; k < ms; k += stepMs) s = stepShift(s, stepMs, null);
  return s;
};
/** Route the selected alert right (or to the wrong team). */
const answer = (s: ShiftState, right = true) => {
  const a = selectedAlert(s)!;
  return stepShift(s, 0, { kind: 'route', team: right ? a.team : a.team === 'data' ? 'ai' : 'data' });
};

describe('Live Ops shift (control room)', () => {
  it('starts with the first alert open, times alerts out, and skips the wait when nothing is open', () => {
    let s = stepShift(startShift(deal(), cfg), 0, null);
    expect(openAlerts(s)).toHaveLength(1);
    expect(s.t).toBe(cfg.spawnSec[0]! * 1000);
    // Nobody answers: it times out at its deadline.
    s = run(s, cfg.secondsEach * 1000);
    expect(s.outcomes[0]).toMatchObject({ i: 0, r: 'timeout', routed: null, fast: false });
    // Once the feedback has had its time, the clock jumps straight to the next alert.
    s = run(s, cfg.holdMs.miss + 100);
    expect(openAlerts(s).map((a) => a.i)).toEqual([1]);
  });

  it('auto-selects the most urgent alert; a tap picks another; fast rights are fast', () => {
    let s = stepShift(startShift(deal(), cfg), 0, null);
    s = answer(s);
    s = run(s, cfg.holdMs.right + 100);
    s = answer(s); // alerts 0 and 1, both right and instant
    expect(s.outcomes.map((o) => [o.i, o.r, o.fast])).toEqual([
      [0, 'right', true],
      [1, 'right', true],
    ]);
    // Alerts 2 and 3 arrive together: two at once.
    s = run(s, cfg.holdMs.right + 1200);
    expect(openAlerts(s).map((a) => a.i)).toEqual([2, 3]);
    expect(selectedAlert(s)!.i).toBe(2);
    s = stepShift(s, 0, { kind: 'select', i: 3 });
    expect(selectedAlert(s)!.i).toBe(3);
    s = answer(s);
    expect(s.outcomes.at(-1)!.i).toBe(3);
    // Back to the remaining one.
    expect(selectedAlert(s)!.i).toBe(2);
    // A slow right isn't fast.
    s = run(s, (cfg.fastSeconds - 1) * 1000);
    s = answer(s);
    expect(s.outcomes.at(-1)).toMatchObject({ i: 2, r: 'right', fast: false });
  });

  it('a skip pulls the next alert in now but never throws away an open one', () => {
    let s = stepShift(startShift(deal(), cfg), 0, null);
    expect(canSkip(s)).toBe(false);
    const before = stepShift(s, 0, { kind: 'skip' });
    expect(openAlerts(before)).toHaveLength(1);
    s = answer(s);
    expect(canSkip(s)).toBe(true);
    s = stepShift(s, 0, { kind: 'skip' });
    s = stepShift(s, 0, null);
    expect(openAlerts(s).map((a) => a.i)).toEqual([1]);
  });

  it('a perfect shift settles every alert, stops at the surge warning, then ends', () => {
    let s = stepShift(startShift(deal(), cfg), 0, null);
    let sawWarning = false;
    for (let guard = 0; guard < 2000 && !shiftOver(s); guard++) {
      if (openAlerts(s).length) s = answer(s);
      else s = stepShift(s, 100, null);
      if (inSurge(s) && !openAlerts(s).length && !shiftDone(s)) sawWarning = true;
    }
    expect(shiftOver(s)).toBe(true);
    expect(s.outcomes).toHaveLength(COUNT);
    expect(s.outcomes.every((o) => o.r === 'right')).toBe(true);
    expect(s.outcomes.filter((o) => o.surge)).toHaveLength(SURGE);
    expect(sawWarning).toBe(true);
    // Skipping ahead keeps the whole shift short: well under the ~90 s budget.
    expect(s.t).toBeLessThanOrEqual(90_000);
  });

  it('the surge brings several alerts at once', () => {
    let s = stepShift(startShift(deal(), cfg), 0, null);
    // Answer the calm part, then just watch the surge.
    while (!inSurge(s)) s = openAlerts(s).length ? answer(s) : stepShift(s, 100, null);
    let most = 0;
    for (let k = 0; k < 300 && !shiftDone(s); k++) {
      s = stepShift(s, 100, null);
      most = Math.max(most, openAlerts(s).length);
    }
    expect(most).toBeGreaterThanOrEqual(2);
  });

  it('with nobody playing, the shift takes about 90 s', () => {
    let s = stepShift(startShift(deal(), cfg), 0, null);
    for (let k = 0; k < 2000 && !shiftOver(s); k++) s = stepShift(s, 100, null);
    expect(s.outcomes.every((o) => o.r === 'timeout')).toBe(true);
    expect(s.t / 1000).toBeGreaterThan(80);
    expect(s.t / 1000).toBeLessThan(100);
  });

  it('relaxed mode gives ×1.5 time per alert', () => {
    const s = stepShift(startShift(deal(), cfg, 1.5), 0, null);
    const a = openAlerts(s)[0]!;
    expect(a.deadline - a.spawnAt).toBe(cfg.secondsEach * 1500);
  });

  it('a reload resumes: settled alerts stay settled and the clock restarts at the first open one', () => {
    const saved: Outcome[] = [
      { i: 0, r: 'right', fast: true, surge: false, routed: 'data', at: 1000 },
      { i: 1, r: 'wrong', fast: false, surge: false, routed: 'ai', at: 9500 },
    ];
    const s = stepShift(startShift(deal(), cfg, 1, saved), 0, null);
    expect(s.outcomes).toHaveLength(2);
    expect(s.shownFrom).toBe(2);
    expect(openAlerts(s)[0]!.i).toBe(2);
    expect(openAlerts(s)[0]!.deadline - s.t).toBe(cfg.secondsEach * 1000);
    // Every alert already settled: over straight away (no dead end).
    const all = deal().map((_, i): Outcome => ({ i, r: 'right', fast: false, surge: false, routed: null, at: 0 }));
    expect(shiftOver(startShift(deal(), cfg, 1, all))).toBe(true);
  });
});

describe('live ops scoring', () => {
  const R = (fast = false, surge = false) => ({ r: 'right' as const, fast, surge });
  const W = { r: 'wrong' as const, fast: false, surge: false };
  const T = { r: 'timeout' as const, fast: false, surge: false };

  it('routeResult', () => {
    const inc = { id: 'inc01', team: 'data' as const };
    expect(routeResult(inc, 'data')).toBe('right');
    expect(routeResult(inc, 'ai')).toBe('wrong');
    expect(routeResult(inc, null)).toBe('timeout');
  });

  it('right adds, fast rights build a combo, a miss resets it, surge rights add a bonus', () => {
    const c = { reward: 5, comboBonus: 1, comboCap: 3, surgeBonus: 2, penalty: 6, maxGain: 120 };
    const sc = liveOpsScore([R(true), R(true), R(false), R(true), R(true), W, R(true, true), T], c);
    // 5+1, 5+2, 5 (slow keeps the combo), 5+3, 5+3 (capped), miss, 5+1+2, miss
    expect(sc.each).toEqual([6, 7, 5, 8, 8, 0, 8, 0]);
    expect(sc.gain).toBe(42);
    expect(sc.loss).toBe(12);
    expect(sc.bestCombo).toBe(4);
    expect(sc.combo).toBe(0);
    expect(liveOpsScore([R(true), R(true), R(true)], c).combo).toBe(3);
    expect(liveOpsFamilies(800, [R(true), R(true), R(false), R(true), R(true), W, R(true, true), T], c)).toBe(830);
  });

  it('Live Ops adds at most +120 (spec §3.2), the total is clamped 0–1200, and a miss always costs', () => {
    const perfect = Array.from({ length: COUNT }, (_, i) => R(true, i >= COUNT - SURGE));
    // The content can reach the cap (and only just): the surge bonus fits inside +120.
    expect(maxShiftGain(COUNT, SURGE, cfg)).toBeGreaterThanOrEqual(cfg.maxGain);
    expect(maxShiftGain(COUNT, SURGE, cfg)).toBeLessThanOrEqual(cfg.maxGain + 10);
    expect(cfg.maxGain).toBe(120);
    expect(liveOpsFamilies(900, perfect, cfg)).toBe(1020);
    expect(liveOpsFamilies(1080, perfect, cfg)).toBe(1200);
    expect(liveOpsFamilies(1195, [R()], cfg)).toBe(1200);
    // One miss on an otherwise perfect shift still costs, even past the cap.
    expect(liveOpsFamilies(900, [...perfect.slice(1), W], cfg)).toBeLessThan(1020);
    expect(liveOpsFamilies(5, [W], cfg)).toBe(0);
    // All right but slow, no surge bonus: less than a fast shift.
    expect(liveOpsFamilies(900, Array.from({ length: COUNT }, () => R()), cfg)).toBe(900 + COUNT * cfg.reward);
  });

  it('ranks by threshold', () => {
    expect(rankFor(0, finale.ranks)).toBe(finale.ranks[0]!.id);
    expect(rankFor(1200, finale.ranks)).toBe(finale.ranks[finale.ranks.length - 1]!.id);
  });
});

describe('matchRanking (§8.3)', () => {
  it('puts the strongest stage first and lists all four', () => {
    const r = runWith({ cloud: { manualUptime: 0.6, autoUptime: 0.995, costEfficiency: 1, answerShown: false } });
    const m = matchRanking(r);
    expect(m).toHaveLength(4);
    expect(m[0]!.team).toBe('cloud');
  });
});
