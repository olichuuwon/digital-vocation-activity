import { z } from 'zod';
import { ICON_NAMES } from '../components/icons';

/** A lucide icon name from src/components/Icon.tsx (never an emoji). */
export const iconName = z.enum(ICON_NAMES);

const hex = z.string().regex(/^#[0-9A-Fa-f]{6}$/);

export const levelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  bonus: z.boolean(),
});

export const stageSchema = z.object({
  stage: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  discipline: z.enum(['data', 'ai', 'logic', 'cloud']),
  specialisation: z.enum([
    'Data Science',
    'Artificial Intelligence Engineering',
    'Software Development',
    'Cloud Engineering',
  ]),
  short: z.string().min(1).max(10),
  title: z.string().min(1),
  icon: iconName,
  colour: hex,
  levels: z.array(levelSchema).min(1),
});

export const stagesFileSchema = z.object({
  stages: z.array(stageSchema).length(4),
});

const text = z.string().min(1);
export const copySchema = z.object({
  home: z.object({ title: text, tagline: text, play: text, leaderboard: text, resume: text, newRun: text, replayStage: text, back: text }),
  /** Before a run: the leaderboard nickname (§3.5.5). The hint must warn against real names. */
  nickname: z.object({
    heading: text, label: text, hint: text.refine((s) => /real name/i.test(s), 'must warn against real names'),
    suggest: text, start: text, back: text, empty: text, tooLong: text, digits: text, blocked: text,
  }),
  /** Top-bar families counter during Stages 1-4 (state/scoring.ts familiesSoFar). label is screen-reader only. */
  counter: z.object({ word: text, label: text, announce: text }),
  /** Free play after a finished run: replays unlock the bonus levels. */
  replay: z.object({ heading: text, intro: text, teaser: text, bonusOne: text, bonusMany: text }),
  settings: z.object({
    heading: text, theme: text, themeSystem: text, themeLight: text, themeDark: text,
    sound: text, relaxed: text, quit: text, close: text,
  }),
  /** Lazy screens: loading state and a failed load (weak booth Wi-Fi, or a redeploy). */
  app: z.object({ loading: text, loadError: text, reload: text }),
  /** Stage 0 (§2 prologue): mission briefing + a 10-second "how to play". */
  prologue: z.object({
    heading: text,
    body: text.refine((s) => s.trim().split(/\s+/).length <= 30, 'max 30 words'),
    tipsHeading: text,
    tips: z.array(z.object({ icon: iconName, text: text.refine((s) => s.trim().split(/\s+/).length <= 14, 'max 14 words') })).length(3),
    go: text,
  }),
  leaderboard: z.object({
    heading: text, tabsLabel: text, today: text, all: text, dateLabel: text, allTime: text,
    allTimeNote: text, dateNote: text, todayNote: text, loading: text, emptyToday: text,
    emptyDate: text, emptyAll: text, error: text, unavailable: text, retry: text, back: text,
    rank: text, families: text, finished: text, runTime: text, minSec: text, you: text, pinned: text,
    count: text, testSubmit: text, testSubmitted: text, testFailed: text,
    session: text, sessionLabel: text, sessionNote: text, emptySession: text, sessionUnavailable: text,
    first: text, second: text, third: text,
  }),
  /** Debrief: where this run landed on today's board. */
  rank: z.object({
    submitting: text, time: text, onBoard: text, notRanked: text, notRankedQuick: text, notRankedName: text,
    notRankedDebug: text, noName: text, retrying: text,
  }),
  host: z.object({
    heading: text, scan: text, qrAlt: text, board: text, updated: text, facilitator: text, facilitatorNote: text, pinLabel: text, unlock: text,
    lock: text, refresh: text, checking: text, wrongPin: text, locked: text, notConfigured: text,
    networkError: text, noneToday: text, hide: text, unhide: text, hiddenTag: text,
    hiddenDone: text, shownDone: text, stale: text,
    sessionBoard: text, startSession: text, sessionStartLabel: text, showToday: text, sessionHint: text,
  }),
  components: z.object({
    timeLeft: text, secondsLeft: text, timeUp: text, paused: text, starsLabel: text, continue: text,
    next: text, done: text, cardOf: text, gotIt: text, tutorialLabel: text, realityCheck: text, howItWorks: text,
    rulebook: text, newRule: text, rulesInPlay: text, close: text, hint: text,
    answer: text, devHeading: text, extend: text, extendLabel: text, extended: text,
    toastSuccess: text, toastError: text, tutorialHint: text,
    practiceTag: text, scoredTag: text, watchTag: text, forRealNote: text,
  }),
});

export type StageContent = z.infer<typeof stageSchema>;
export type Copy = z.infer<typeof copySchema>;

// ---------------------------------------------------------------------------------------
// Shared-component content. Word limits come from CLAUDE.md rule 1 and spec §2/§7.2/§9.
// ---------------------------------------------------------------------------------------
export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const maxWords = (n: number) =>
  z.string().min(1).refine((s) => wordCount(s) <= n, { message: `must be ${n} words or fewer` });

const stageNum = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);

export const briefingsFileSchema = z.object({
  briefings: z
    .array(
      z.object({
        stage: stageNum,
        heading: maxWords(6),
        body: maxWords(25),
        go: maxWords(3),
      }),
    )
    .length(4),
});

export const rulebookFileSchema = z.object({
  heading: maxWords(4),
  rules: z
    .array(
      z.object({
        id: z.number().int().min(1).max(5),
        title: maxWords(6),
        /** Always-on reminder in the strip above the Stage 1 card (no Rulebook trip needed). */
        /** One chip per short reminder; a rule with several kinds of slip lists each one. */
        chip: z.union([maxWords(6), z.array(maxWords(6)).min(1).max(3)]),
        body: maxWords(25),
        examples: z.array(z.object({ before: z.string().min(1), after: z.string().min(1) })).max(3),
      }),
    )
    .length(5),
});

export const realityVisual = z.enum([
  'records-to-millions',
  'training-curve',
  'night-road',
  'blocks-to-python',
  'test-maps',
  'pods',
  'load-balancer',
  'autoscaler',
  'self-healing',
  'rolling-update',
  'sre-alerts',
]);

/** Placeholders a Reality Check card may use, with defaults so `{name}` never shows raw. */
export const REALITY_DEFAULTS = { handCleaned: 20, failing: 0, labelled: 20 };
export type RealityVars = typeof REALITY_DEFAULTS;

export const realityCheckSchema = z.object({
  id: z.enum(['data', 'ai', 'logic', 'cloud-k8s', 'cloud-end']),
  heading: maxWords(6),
  /** Career/DIS-facing copy must be approved by the project owner before release. */
  needsApproval: z.boolean(),
  cards: z.array(z.object({ visual: realityVisual, title: maxWords(5).optional(), body: maxWords(40) })).min(1).max(6),
});

export const realityChecksFileSchema = z
  .object({ checks: z.array(realityCheckSchema).length(5) })
  .refine(
    (f) => f.checks.find((c) => c.id === 'cloud-k8s')?.cards.every((c) => wordCount(c.body) <= 20) ?? false,
    { message: 'Kubernetes cards must be 20 words or fewer (§7.2)' },
  );

export type Briefing = z.infer<typeof briefingsFileSchema>['briefings'][number];
export type Rule = z.infer<typeof rulebookFileSchema>['rules'][number];
export type RealityCheckContent = z.infer<typeof realityCheckSchema>;
export type RealityVisual = z.infer<typeof realityVisual>;

