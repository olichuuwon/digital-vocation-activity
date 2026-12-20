import { animate, m, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAnnouncer, useScreenHeading } from '../../app/screenFocus';
import { buzz } from '../../app/haptics';
import ui from '../../components/components.module.css';
import { ReplayPicker } from '../../components/ReplayPicker';
import { copy, fill, stageContent, stages } from '../../content';
import { TEAMS, type Team } from '../../content/finaleSchema';
import { formatBoardDate, sgtDate } from '../../net/sgtTime';
import { useGame, useRelaxed } from '../../state/store';
import { familiesSoFar } from '../../state/scoring';
import { formatClock, RELAXED_FACTOR } from '../../state/timer';
import type { GameState, Stage } from '../../state/types';
import { c as aiCopy } from '../ai/content';
import { stage2For } from '../ai/progress';
import { stage4Learned } from '../cloud/learned';
import { c as dataCopy } from '../data/content';
import { mulberry32 } from '../data/logic';
import { stage1For } from '../data/progress';
import { c as logicCopy } from '../logic/content';
import { pinSpot, MAP_H, MAP_W } from './cityLayout';
import { c, finale, t } from './content';
import { FinaleCity } from './FinaleCity';
import {
  canSkip,
  dealIncidents,
  inSurge,
  liveOpsFamilies,
  liveOpsScore,
  matchRanking,
  openAlerts,
  orderForShift,
  pickRunIncidents,
  pipeline,
  rankFor,
  runMetrics,
  selectedAlert,
  shiftDone,
  shiftOver,
  startShift,
  stepShift,
  type DealtIncident,
  type Outcome,
  type RunMetrics,
  type ShiftAction,
  type ShiftAlert,
  type ShiftState,
} from './logic';
import { finaleFor, useFinaleProgress } from './progress';
import { RunRank } from './RunRank';
import s from './finale.module.css';
import { Icon, Stars } from '../../components/Icon';
import type { IconName } from '../../components/Icon';

const nf = new Intl.NumberFormat('en-SG');
/** Finale progress belongs to one play-through: a chapter replay (run.replays) starts fresh. */
const finaleKey = (run: GameState) => run.startedAt * 100 + Math.min(99, run.replays ?? 0);
/** Rounded down, so 99.7% uptime never shows as a perfect 100%. */
const pct = (x: number) => Math.floor(x * 100 + 1e-9);
const TEAM_ICON: Record<Team, IconName> = { data: 'data', ai: 'ai', logic: 'logic', cloud: 'cloud' };
/** A letter per alert, shown on its pin and its list row, so the two match without colour. */
const letter = (i: number) => String.fromCharCode(65 + (i % 26));
const patchFor = (run: GameState) => (x: Parameters<ReturnType<typeof useFinaleProgress.getState>['patch']>[1]) =>
  useFinaleProgress.getState().patch(finaleKey(run), x);

/**
 * A caption under a big number: the number itself is shown big just above, so the caption
 * says it for screen readers only ("{n} families reached" reads "families reached" on screen).
 */
function UnderBigNumber({ template, n }: { template: string; n: string }) {
  const [before, after = ''] = template.split('{n}');
  return (
    <>
      {before}
      <span className="visually-hidden">{n} </span>
      {after.trimStart()}
    </>
  );
}

/**
 * Finale "Mission Live" (§8): city reveal → Live Ops control room → result card. Progress is
 * saved, so a reload resumes where the player was and Live Ops can't be replayed for a better score.
 */
export default function FinaleStage({
  run,
  onHome,
  onLeaderboard,
  onReplay,
}: {
  run: GameState;
  onHome: () => void;
  onLeaderboard: () => void;
  /** Free play: replay one stage with its bonus levels. */
  onReplay: (stage: Stage) => void;
}) {
  const saved = finaleFor(finaleKey(run));
  const [phase, setPhaseState] = useState(saved.phase);
  const p = useMemo(() => pipeline(run), [run]);
  const patch = patchFor(run);
  const go = (ph: typeof phase) => {
    patch({ phase: ph });
    setPhaseState(ph);
  };

  // A finished run always shows its debrief, including at the end of a one-stage replay.
  if (run.finishedAt && phase !== 'debrief') return <Debrief run={run} onHome={onHome} onLeaderboard={onLeaderboard} onReplay={onReplay} />;
  // One tap from the reveal into Live Ops: the reveal also says how Live Ops works. ('intro' is
  // an older saved phase, shown as the reveal.)
  if (phase === 'reveal' || phase === 'intro') return <Reveal p={p} from={Math.min(familiesSoFar(run.scores, 3), p.families)} logicPlayed={played(run).logic} onGo={() => go('live')} />;
  if (phase === 'live')
    return (
      <LiveOps
        run={run}
        base={p.families}
        onDone={(outcomes) => {
          const families = liveOpsFamilies(p.families, outcomes, finale.liveOps);
          const newBest = families > useGame.getState().bestFamilies;
          patch({ outcomes, families, newBest, phase: 'debrief' });
          useGame.getState().finishRun(families, outcomes.filter((o) => o.r === 'right').length);
          setPhaseState('debrief');
        }}
      />
    );
  return <Debrief run={run} onHome={onHome} onLeaderboard={onLeaderboard} onReplay={onReplay} />;
}

/**
 * §8.1 city reveal: trucks drive out of the depot and houses light up while the families count
 * climbs to the run's number. Reduced motion shows the end state straight away. The four stage
 * numbers sit underneath as small chips; Start shift is live from the first frame.
 */
function Reveal({ p, from, logicPlayed, onGo }: { p: ReturnType<typeof pipeline>; from: number; logicPlayed: boolean; onGo: () => void }) {
  const reduce = useReducedMotion();
  const [prog, setProg] = useState(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    const a = animate(0, 1, { duration: finale.revealSeconds, ease: [0.33, 0, 0.2, 1], onUpdate: setProg });
    return () => a.stop();
  }, [reduce]);
  const shown = reduce ? 1 : prog;
  const headingRef = useScreenHeading<HTMLHeadingElement>(c.reveal.heading);
  const chips: [IconName, string][] = [
    ['data', fill(c.reveal.data, { pct: pct(p.data) })],
    ['ai', fill(c.reveal.model, { pct: pct(p.model) })],
    // Display only: the formula still uses logicScore (1 with no hints), but "100%" for a stage
    // nobody played would mislead.
    ['logic', logicPlayed ? fill(c.reveal.logic, { pct: pct(p.logic) }) : c.reveal.notPlayed],
    ['cloud', fill(c.reveal.uptime, { pct: pct(p.uptime) })],
  ];
  return (
    <section className={s.reveal}>
      <h1 ref={headingRef} tabIndex={-1}>
        {c.reveal.heading}
      </h1>
      <p className={s.revealIntro}>{c.reveal.intro}</p>
      <div className={s.revealMap} data-testid="city">
        <FinaleCity families={p.families} progress={shown} trucks={shown} />
      </div>
      <p className={s.bigNumber} aria-hidden="true" data-testid="reveal-count">
        {/* Picks up where the top-bar counter left off (Stage 3's value), so the jump reads as the app going live. */}
        {nf.format(Math.round(from + (p.families - from) * shown))}
      </p>
      <p className={s.under}>
        <UnderBigNumber template={c.reveal.families} n={nf.format(p.families)} />
      </p>
      <ul className={s.chips} data-testid="pipeline" role="list">
        {chips.map(([icon, text]) => (
          <li key={icon} data-team={icon}>
            <Icon name={icon} />
            {text}
          </li>
        ))}
      </ul>
      <p className={s.howTo} data-testid="liveops-intro">
        <Icon name="incident" />
        {c.liveOps.intro}
      </p>
      <div className={ui.actions}>
        <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onGo}>
          {c.liveOps.start}
        </button>
      </div>
    </section>
  );
}

/** Which stages this run actually played (a ?debug jump can skip some). */
function played(run: GameState): Record<Team, boolean> {
  const s1 = stage1For(run.startedAt).outcomes.filter((o) => o.levelId !== 'data-tutorial');
  const o2 = stage2For(run.startedAt).outcomes;
  return {
    data: s1.length > 0 || run.stars.data > 0,
    ai: Object.keys(o2).length > 0 || run.stars.ai > 0,
    logic: run.scores.logic.puzzlesSolved > 0 || run.stars.logic > 0 || run.scores.logic.hintsUsed > 0,
    cloud: run.scores.cloud.autoUptime > 0 || run.scores.cloud.manualUptime > 0,
  };
}

/** The run's numbers for personal incidents (§8.2 "from your own run"). */
function metricsFor(run: GameState): RunMetrics {
  return runMetrics(run, played(run), !!stage2For(run.startedAt).outcomes['ai-l4']);
}

const ALL_INCIDENTS = new Map<string, DealtIncident>([...finale.incidents, ...finale.runIncidents].map((i) => [i.id, { id: i.id, team: i.team }]));

/** This run's deal: personal incidents first in the calm part, then the standard list. */
function dealFor(run: GameState, metrics: RunMetrics): DealtIncident[] {
  const cfg = finale.liveOps;
  const personal = pickRunIncidents(finale.runIncidents, metrics, cfg.maxRun);
  // A chapter replay deals a different set, so answers can't be memorised for a better best.
  const rng = mulberry32(run.startedAt + 77 + (run.replays ?? 0) * 1009);
  const calm = cfg.spawnSec.filter((x) => x < cfg.surgeAtSec).length;
  return orderForShift(dealIncidents(finale.incidents, cfg.spawnSec.length, rng, personal), calm);
}

/**
 * Drives a shift from requestAnimationFrame (like the Stage 4 sim loop). Pauses while `running`
 * is false or the tab is hidden; each frame is capped so time away never counts. Taps go through
 * `act` and apply on the next frame. Re-renders on every tap or settled alert, else every 100 ms.
 */
function useShift(init: () => ShiftState, running: boolean) {
  const [state, setState] = useState(init);
  const ref = useRef(state);
  const queue = useRef<ShiftAction[]>([]);
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    let lastRender = 0;
    const onVisible = () => {
      last = performance.now();
    };
    document.addEventListener('visibilitychange', onVisible);
    const frame = (now: number) => {
      const dt = Math.min(Math.max(0, now - last), 250);
      last = now;
      if (!document.hidden) {
        const acts = queue.current;
        queue.current = [];
        const prev = ref.current;
        let next = prev;
        for (const a of acts) next = stepShift(next, 0, a);
        next = stepShift(next, dt, null);
        ref.current = next;
        if (acts.length || next.outcomes.length !== prev.outcomes.length || now - lastRender >= 100) {
          lastRender = now;
          setState(next);
        }
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [running]);
  const act = useCallback((a: ShiftAction) => {
    queue.current.push(a);
  }, []);
  return [state, act] as const;
}

interface Feedback {
  ok: boolean;
  /** "Sorted. +7 families." or the funny consequence of the wrong pick. */
  line: string;
  /** On a miss: "{team} fixes this one." */
  answer: string;
  why: string;
}

/**
 * §8.2 Live Ops as a control room: alerts pop up as pins on the city, sometimes two at once.
 * Tap an alert (the most urgent is picked for you), then the team that fixes it. Fast right
 * answers build a combo; the last part of the shift is a surge where everything breaks at once.
 * The list of open alerts is the non-map way to pick one.
 */
function LiveOps({ run, base, onDone }: { run: GameState; base: number; onDone: (o: Outcome[]) => void }) {
  const relaxed = useRelaxed();
  const settingsOpen = useGame((g) => g.settingsOpen);
  const reduce = useReducedMotion();
  const announce = useAnnouncer((a) => a.announce);
  const headingRef = useScreenHeading<HTMLHeadingElement>(c.liveOps.heading);
  const [metrics] = useState(() => metricsFor(run));
  const [state, act] = useShift(() => {
    const saved = finaleFor(finaleKey(run));
    const back = saved.dealt.map((id) => ALL_INCIDENTS.get(id)).filter((x): x is DealtIncident => !!x);
    let dealt = back.length === saved.dealt.length && back.length ? back : null;
    if (!dealt) {
      dealt = dealFor(run, metrics);
      patchFor(run)({ dealt: dealt.map((x) => x.id), outcomes: [] });
    }
    return startShift(dealt, finale.liveOps, relaxed ? RELAXED_FACTOR : 1, dealt === back ? saved.outcomes : []);
  }, !settingsOpen);

  const open = openAlerts(state);
  const current = selectedAlert(state);
  const score = liveOpsScore(state.outcomes, finale.liveOps);
  const families = liveOpsFamilies(base, state.outcomes, finale.liveOps);
  const surge = inSurge(state);
  const done = shiftDone(state);
  const over = shiftOver(state);
  const life = finale.liveOps.secondsEach * 1000 * state.factor;
  const alertsLeft = state.alerts.length - state.outcomes.length;

  const text = (a: ShiftAlert) => c.incidents[a.id]?.text ?? '';
  const why = useCallback(
    (a: ShiftAlert) => {
      const def = finale.runIncidents.find((d) => d.id === a.id);
      const v = def ? metrics[def.metric] : null;
      return fill(c.incidents[a.id]?.why ?? '', { pct: v === null ? '' : pct(v) });
    },
    [metrics],
  );
  const feedbackFor = useCallback(
    (o: Outcome, gained: number): Feedback => {
      const a = state.alerts[o.i]!;
      const team = c.teamButtons[a.team];
      if (o.r === 'right') return { ok: true, line: fill(c.liveOps.right, { n: gained }), answer: '', why: why(a) };
      if (o.r === 'timeout') return { ok: false, line: fill(c.liveOps.timeout, { team }), answer: '', why: why(a) };
      return { ok: false, line: (o.routed && c.oops[a.team][o.routed]) || '', answer: fill(c.liveOps.answer, { team }), why: why(a) };
    },
    [state.alerts, why],
  );

  // The last settled alert's feedback, while it has its time (settled before a reload: none).
  const lastIdx = state.outcomes.length - 1;
  const last = lastIdx >= state.shownFrom ? state.outcomes[lastIdx] : undefined;
  const feedback =
    last && state.t - last.at < (last.r === 'right' ? state.holdMs.right : state.holdMs.miss) + (done ? 60_000 : 0)
      ? feedbackFor(last, score.each[lastIdx] ?? 0)
      : null;

  // Persist every settled alert, so a reload resumes and can't replay an alert for a better score.
  useEffect(() => {
    patchFor(run)({ outcomes: state.outcomes });
  }, [state.outcomes, run]);

  // Speak what changed (settled alerts, new alerts, the surge) through the shared announcer,
  // and buzz on each answer.
  const seen = useRef<{ n: number; open: Set<number>; surge: boolean }>({ n: state.shownFrom, open: new Set(), surge: false });
  useEffect(() => {
    const prev = seen.current;
    const parts: string[] = [];
    const sc = liveOpsScore(state.outcomes, finale.liveOps);
    for (let k = prev.n; k < state.outcomes.length; k++) {
      const o = state.outcomes[k]!;
      const f = feedbackFor(o, sc.each[k] ?? 0);
      buzz(f.ok ? 'success' : 'error');
      parts.push(`${f.ok ? t.toastSuccess : t.toastError} ${f.line} ${f.answer} ${f.ok ? '' : f.why}`.replace(/\s+/g, ' ').trim());
    }
    if (state.outcomes.length > prev.n && sc.combo >= 2) parts.push(fill(c.liveOps.combo, { n: sc.combo }));
    const nowSurge = inSurge(state) && !shiftDone(state);
    if (nowSurge && !prev.surge) parts.push(c.liveOps.surgeSpoken);
    const nowOpen = openAlerts(state);
    for (const a of nowOpen) if (!prev.open.has(a.i)) parts.push(fill(c.liveOps.newAlert, { text: c.incidents[a.id]?.text ?? '' }));
    if (shiftDone(state) && state.outcomes.length > prev.n) parts.push(c.liveOps.done);
    seen.current = { n: state.outcomes.length, open: new Set(nowOpen.map((a) => a.i)), surge: nowSurge || prev.surge };
    if (parts.length) announce(parts.join(' '));
  }, [state, announce, feedbackFor]);

  // Shift over: on to the results (once; also straight away after a reload with every alert settled).
  const finished = useRef(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  useEffect(() => {
    if (over && !finished.current) {
      finished.current = true;
      onDoneRef.current(state.outcomes);
    }
  }, [over, state.outcomes]);

  const debug = new URLSearchParams(window.location.search).get('debug') === '1';
  const skip = canSkip(state);
  const route = (team: Team) => {
    if (open.length) act({ kind: 'route', team });
  };
  const truckT = reduce ? 1 : 1 - Math.abs(((state.t / 9000) % 2) - 1);

  return (
    <section className={s.level} data-surge={surge && !done ? true : undefined}>
      <h1 className="visually-hidden" ref={headingRef} tabIndex={-1}>
        {c.liveOps.heading}
      </h1>
      <div className={s.stats}>
        <span data-testid="alerts-left">{fill(c.liveOps.alertsLeft, { n: alertsLeft })}</span>
        {score.combo >= 2 && (
          // Spoken with each answer; shown here for sighted players.
          <m.span
            key={score.combo}
            className={s.combo}
            data-testid="combo"
            aria-hidden="true"
            initial={reduce ? false : { scale: 1.35 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 500, damping: 18 }}
          >
            <Icon name="combo" />
            {fill(c.liveOps.combo, { n: score.combo })}
          </m.span>
        )}
        <span data-testid="live-families">{fill(c.liveOps.families, { n: nf.format(families) })}</span>
      </div>
      {surge && !done && (
        <p className={s.surge} data-testid="surge">
          <Icon name="warning" />
          {c.liveOps.surge}
        </p>
      )}
      <div className={s.mapWrap}>
        <FinaleCity families={families} trucks={truckT} />
        {/* Pins are a shortcut for sighted players; the list of open alerts below is the accessible way. */}
        <div className={s.pins} aria-hidden="true">
          {open.map((a) => {
            const [x, y] = pinSpot(a.i);
            const left = Math.max(0, a.deadline - state.t) / life;
            return (
              <button
                key={a.i}
                type="button"
                tabIndex={-1}
                className={s.pin}
                style={{ left: `${(100 * x) / MAP_W}%`, top: `${(100 * y) / MAP_H}%` }}
                data-selected={current?.i === a.i || undefined}
                data-urgent={a.deadline - state.t <= 3000 || undefined}
                data-testid="pin"
                onClick={() => act({ kind: 'select', i: a.i })}
              >
                <svg viewBox="0 0 36 36" className={s.pinRing} focusable="false">
                  <circle cx="18" cy="18" r="15" pathLength="100" className={s.pinTrack} />
                  <circle cx="18" cy="18" r="15" pathLength="100" className={s.pinTime} strokeDasharray={`${(left * 100).toFixed(1)} 100`} />
                </svg>
                <span className={s.pinLetter}>{letter(a.i)}</span>
              </button>
            );
          })}
        </div>
      </div>
      {feedback && (
        // Already spoken via the announcer; shown here for sighted players.
        <div className={s.feedback} data-ok={feedback.ok} aria-hidden="true" data-testid="feedback">
          <strong>
            <Icon name={feedback.ok ? 'check' : 'wrong'} />
            {feedback.line}
          </strong>
          {(feedback.answer || feedback.why) && <span>{`${feedback.answer} ${feedback.why}`.trim()}</span>}
        </div>
      )}
      <div className={s.prompt}>
        <p className={s.question}>{open.length ? c.liveOps.route : done ? c.liveOps.done : c.liveOps.waiting}</p>
        {skip && (
          <button type="button" className={`${ui.btn} ${s.nextBtn}`} data-testid="next-incident" onClick={() => act({ kind: 'skip' })}>
            {done ? c.liveOps.finish : c.liveOps.next}
            <Icon name={done ? 'flag' : 'next'} />
          </button>
        )}
      </div>
      {open.length > 0 && (
        <ul className={s.alerts} aria-label={c.liveOps.openAlerts}>
          {open.map((a) => {
            const sel = current?.i === a.i;
            const msLeft = Math.max(0, a.deadline - state.t);
            return (
              <li key={a.i}>
                <button
                  type="button"
                  className={s.alert}
                  aria-pressed={sel}
                  data-testid="alert"
                  data-alert={a.i}
                  data-team={debug ? a.team : undefined}
                  data-urgent={msLeft <= 3000 || undefined}
                  onClick={() => act({ kind: 'select', i: a.i })}
                >
                  <span className={s.alertLetter} aria-hidden="true">
                    {letter(a.i)}
                  </span>
                  <span className={s.alertBody}>
                    <span className={s.alertText}>
                      <Icon name="incident" />
                      {text(a)}
                    </span>
                    <span className={s.alertMeta}>
                      <span className={s.alertTime}>
                        <span className="visually-hidden">{t.timeLeft} </span>
                        {formatClock(Math.ceil(msLeft / 1000))}
                      </span>
                      <span className={s.alertTrack} aria-hidden="true">
                        <span style={{ width: `${(100 * msLeft) / life}%` }} />
                      </span>
                      {sel && (
                        <span className={s.selTag}>
                          <Icon name="check" />
                          {c.liveOps.selected}
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <div className={s.teams} role="group" aria-label={c.liveOps.route} data-waiting={open.length ? undefined : true}>
        {TEAMS.map((team) => (
          <button
            key={team}
            type="button"
            className={s.team}
            data-team={team}
            aria-disabled={open.length ? undefined : true}
            onClick={() => route(team)}
          >
            <Icon name={TEAM_ICON[team]} />
            {c.teamButtons[team]}
          </button>
        ))}
      </div>
    </section>
  );
}

/** One line per stage from the player's real numbers; a skipped stage says so (never invent). */
function learnedLines(run: GameState): string[] {
  const p = played(run);
  const s1 = stage1For(run.startedAt).outcomes.filter((o) => o.levelId !== 'data-tutorial');
  const cleaned = s1.reduce((n, o) => n + o.results.length, 0);
  const o2 = stage2For(run.startedAt).outcomes;
  const labelled = (o2['ai-l1']?.points.length ?? 0) + (o2['ai-l2']?.points.filter((x) => x > 0).length ?? 0);
  return [
    // No local counts (e.g. a run saved by an older version): a count-free line.
    p.data ? (cleaned ? fill(dataCopy.learned, { count: cleaned }) : dataCopy.learnedNoCount) : c.debrief.skipped,
    p.ai ? (labelled ? fill(aiCopy.learned, { count: labelled }) : aiCopy.learnedNoCount) : c.debrief.skipped,
    p.logic ? fill(logicCopy.learned, { count: run.scores.logic.puzzlesSolved }) : c.debrief.skipped,
    p.cloud ? stage4Learned(run.scores.cloud.manualUptime, run.scores.cloud.autoUptime) : c.debrief.skipped,
  ];
}

/**
 * §8.3 debrief. The result card fits one 360×740 screen for a screenshot (name-free): the score,
 * a fun rank title, the top C4X match, the lit city, nickname, date and run time. The longer
 * text (full match, what you learned, why digital matters) sits behind "Read more".
 */
function Debrief({
  run,
  onHome,
  onLeaderboard,
  onReplay,
}: {
  run: GameState;
  onHome: () => void;
  onLeaderboard: () => void;
  onReplay: (stage: Stage) => void;
}) {
  const reduce = useReducedMotion();
  const saved = finaleFor(finaleKey(run));
  const families = saved.families ?? run.scores.finale.familiesReached;
  const rank = rankFor(families, finale.ranks);
  const headingRef = useScreenHeading<HTMLHeadingElement>(c.debrief.heading);
  const [chapters, setChapters] = useState(false);
  const match = matchRanking(run);
  const specialisation = (team: Team) => stageContent(stages.find((x) => x.discipline === team)!.stage)!.specialisation;
  const top = match[0]!;
  // finishedAt is set when Live Ops ends; fall back to the run start for old saves.
  const date = formatBoardDate(sgtDate(run.finishedAt ?? run.startedAt));

  if (chapters)
    return (
      <ReplayPicker
        onPick={onReplay}
        backLabel={c.debrief.back}
        onBack={() => {
          setChapters(false);
          // Back on the results: put focus on the button that opened the picker (2.4.3).
          requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="replay-stage"]')?.focus());
        }}
      />
    );

  return (
    <section className={s.debrief}>
      <div className={s.card} data-testid="end-card">
        <h1 ref={headingRef} tabIndex={-1}>
          {c.debrief.heading}
        </h1>
        <div className={s.scoreRow}>
          <div className={s.scoreText}>
            <m.p
              className={s.bigNumber}
              aria-hidden="true"
              initial={reduce ? false : { scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18 }}
            >
              {nf.format(families)}
            </m.p>
            <p className={s.of} data-testid="families">
              <UnderBigNumber template={c.debrief.familiesOf} n={nf.format(families)} />
            </p>
          </div>
          <FinaleCity families={families} className={s.cardCity} />
        </div>
        <p className={s.rank} data-testid="rank-title">
          {fill(c.debrief.rankLabel, { rank: c.debrief.ranks[rank] ?? rank })}
        </p>
        <p className={s.rankLine}>{c.debrief.rankLines[rank] ?? ''}</p>
        {saved.newBest && (
          <p className={s.best}>
            <Icon name="trophy" />
            {c.debrief.newBest}
          </p>
        )}
        <p className={s.topMatch} data-testid="top-match">
          <span>{c.debrief.topMatch}</span>
          <strong>
            <Icon name={TEAM_ICON[top.team]} />
            {specialisation(top.team)}
          </strong>
        </p>
        <ul className={s.stars} role="list">
          {stages.map((st) => (
            <li key={st.stage}>
              <Icon name={st.icon} />
              <span className="visually-hidden">{st.short}</span>
              <span role="img" aria-label={fill(t.starsLabel, { n: run.stars[st.discipline] })}>
                <Stars n={run.stars[st.discipline]} size={14} />
              </span>
            </li>
          ))}
        </ul>
        <p className={s.date}>{fill(c.debrief.date, { date })}</p>
        <RunRank run={run} />
      </div>

      {/* Free play: replays add bonus levels (never ranked). */}
      <p className={s.more} data-testid="more-teaser">
        <Icon name="unlock" />
        {copy.replay.teaser}
      </p>
      <div className={s.buttons}>
        {/* The replay (there's more) leads; a new run starts over from the beginning. */}
        <button type="button" className={`${ui.btn} ${ui.primary}`} data-testid="replay-stage" onClick={() => setChapters(true)}>
          {copy.home.replayStage}
        </button>
        <button type="button" className={ui.btn} onClick={onHome}>
          {c.debrief.playAgain}
        </button>
        <button type="button" className={ui.btn} onClick={onLeaderboard}>
          {c.debrief.leaderboard}
        </button>
      </div>

      <details className={s.readMore} data-testid="read-more">
        <summary>
          {c.debrief.readMore}
          <Icon name="expand" className={s.chevron} />
        </summary>
        <section aria-labelledby="match-h" className={s.block}>
          <h2 id="match-h">{c.debrief.matchHeading}</h2>
          <p className={ui.muted}>{c.debrief.matchIntro}</p>
          <ol className={s.match}>
            {match.map((mt) => (
              <li key={mt.team}>
                <strong>
                  <Icon name={TEAM_ICON[mt.team]} />
                  {specialisation(mt.team)}
                </strong>
                <span>{c.debrief.roles[mt.team]}</span>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="learned-h" className={s.block}>
          <h2 id="learned-h">{c.debrief.learnedHeading}</h2>
          <ul className={s.learned}>
            {learnedLines(run).map((l, i) => (
              <li key={i}>
                <Icon name={TEAM_ICON[TEAMS[i]!]} />
                {l}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="why-h" className={s.block}>
          <h2 id="why-h">{c.debrief.whyHeading}</h2>
          {/* NEEDS OWNER APPROVAL: src/content/finaleCopy.json debrief.why and roles */}
          {c.debrief.why.map((w) => (
            <div key={w.title} className={s.why}>
              <h3>{w.title}</h3>
              <p>{w.body}</p>
            </div>
          ))}
        </section>
      </details>
    </section>
  );
}
