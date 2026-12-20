import { z } from 'zod';

/*
 * Finale "Mission Live" + Debrief content contract (spec §8). Numbers live in
 * src/content/finale.json (game-designer), words in src/content/finaleCopy.json (content-writer).
 * Families: base from the §3.2 formula (src/state/scoring.ts familiesReached), then Live Ops
 * incidents add or remove families; the total is clamped to 0–1200.
 */
const txt = z.string().min(1);
const words = (n: number) =>
  txt.refine((s) => s.trim().split(/\s+/).length <= n, { message: `must be ${n} words or fewer` });

export const TEAMS = ['data', 'ai', 'logic', 'cloud'] as const;
export const teamSchema = z.enum(TEAMS);
export type Team = z.infer<typeof teamSchema>;

export const incidentSchema = z.object({
  id: z.string().regex(/^inc\d{2}$/),
  team: teamSchema,
});

/** Run numbers a personal incident can be triggered by (all 0–1; see logic.ts runMetrics). */
export const METRICS = ['data', 'model', 'audit', 'logic', 'uptime'] as const;
export type Metric = (typeof METRICS)[number];

/**
 * An incident made from the player's own run (§8.2 "from your own run"): dealt when that stage
 * was played and its number is below `below`. It takes the place of the generic incident it
 * `replaces`, so the same problem never shows twice.
 */
export const runIncidentSchema = z.object({
  id: z.string().regex(/^run\d{2}$/),
  team: teamSchema,
  metric: z.enum(METRICS),
  below: z.number().gt(0).max(1),
  replaces: z.string().regex(/^inc\d{2}$/).optional(),
});

export const finaleFileSchema = z
  .object({
    /** Seconds the city reveal takes: trucks drive out and the families counter climbs (§8.1). */
    revealSeconds: z.number().positive().max(30),
    liveOps: z.object({
      /**
       * When each alert appears, in seconds from the start of the shift (one per alert, so its
       * length is the number dealt). Two close together arrive "at once". When nothing is open
       * the shift skips ahead to the next one.
       */
      spawnSec: z.array(z.number().min(0).max(120)).min(4).max(20),
      /** Alerts from here on are the surge: everything breaks at once and keeping up earns a bonus. */
      surgeAtSec: z.number().min(0).max(120),
      /** Seconds to route each alert (§8.2: 8). Relaxed mode ×1.5. */
      secondsEach: z.number().int().min(3).max(20),
      /** A right route within this many seconds is fast, and fast rights build the combo. */
      fastSeconds: z.number().positive().max(20),
      /** Families for a right route. */
      reward: z.number().int().min(0).max(120),
      /** Fast right: + comboBonus × the combo (capped at comboCap). */
      comboBonus: z.number().int().min(0).max(20),
      comboCap: z.number().int().min(1).max(10),
      /** Extra families for a right route during the surge. */
      surgeBonus: z.number().int().min(0).max(20),
      /** Families lost for a wrong route or a time-out. */
      penalty: z.number().int().min(0).max(120),
      /** Live Ops adds at most this many families (spec §3.2: +120; the total is clamped to 1,200). */
      maxGain: z.number().int().min(0).max(120),
      /** How long feedback stays before the shift skips ahead (ms): after a right, after a miss. */
      holdMs: z.object({ right: z.number().int().min(0).max(6000), miss: z.number().int().min(0).max(8000) }),
      /** At most this many personal incidents per shift. */
      maxRun: z.number().int().min(0).max(5),
    }),
    incidents: z.array(incidentSchema).min(8),
    runIncidents: z.array(runIncidentSchema),
    /** Rank titles by families reached (ascending thresholds; the highest met wins). */
    ranks: z.array(z.object({ id: z.string().min(1), min: z.number().int().min(0).max(1200) })).min(3),
  })
  .refine((f) => f.liveOps.spawnSec.every((t, i, a) => i === 0 || t >= a[i - 1]!), {
    message: 'liveOps.spawnSec must be in order',
  })
  .refine((f) => f.liveOps.spawnSec.some((t) => t >= f.liveOps.surgeAtSec), { message: 'the shift needs a surge' })
  .refine((f) => f.incidents.length >= f.liveOps.spawnSec.length, {
    message: 'not enough incidents to deal a full shift',
  });
export type FinaleContent = z.infer<typeof finaleFileSchema>;

const perTeam = <T extends z.ZodTypeAny>(t: T) => z.object({ data: t, ai: t, logic: t, cloud: t });

export const finaleCopySchema = z.object({
  reveal: z.object({
    heading: words(5),
    intro: words(14),
    data: txt,
    model: txt,
    logic: txt,
    uptime: txt,
    families: txt,
    notPlayed: txt,
  }),
  liveOps: z.object({
    heading: words(4),
    /** The one instruction card before the shift (≤25 words, golden rule 1). */
    intro: words(25),
    start: words(3),
    route: words(6),
    /** Shown in place of `route` while no alert is open. */
    waiting: words(6),
    alertsLeft: txt,
    /** The list of open alerts (the non-map way to pick one). */
    openAlerts: words(4),
    noAlerts: words(6),
    selected: words(2),
    secondsLeft: txt,
    newAlert: txt,
    combo: words(2),
    right: words(12),
    /** Before the answer on a miss: "{team} fixes this one." */
    answer: words(8),
    timeout: words(14),
    families: txt,
    surge: words(10),
    surgeSpoken: words(16),
    done: words(10),
    /** Skip the wait: pull the next alert in now, or go to the results after the last. */
    next: words(3),
    finish: words(3),
    /** Screen-reader name for the city map with alert pins. */
    mapLabel: words(12),
  }),
  /** Incident text keyed by incident id (finale.json incidents and runIncidents; §8.2 table + more). */
  incidents: z.record(z.string().regex(/^(inc|run)\d{2}$/), z.object({ text: words(14), why: words(18) })),
  /**
   * The funny consequence of a wrong pick, by the right team then the team picked ("Cloud tried
   * restarting the data. It didn't help."). The "why" follows it.
   */
  oops: perTeam(z.object({ data: words(16).optional(), ai: words(16).optional(), logic: words(16).optional(), cloud: words(16).optional() })),
  /** Short team names on routing buttons: the specialisation names (§8.2). */
  teamButtons: perTeam(words(4)),
  debrief: z.object({
    heading: words(5),
    familiesOf: txt,
    newBest: words(4),
    rankLabel: txt,
    /** Rank titles keyed by finale.json rank id. */
    ranks: z.record(z.string(), words(5)),
    /** A fun line under each rank title, keyed by rank id. */
    rankLines: z.record(z.string(), words(12)),
    /** "Top match" label on the result card. */
    topMatch: words(4),
    /** The disclosure that holds the longer debrief text. */
    readMore: words(5),
    matchHeading: words(5),
    matchIntro: words(15),
    /** One-liners (§8.3). DIS/career copy: NEEDS OWNER APPROVAL. */
    roles: perTeam(words(15)),
    learnedHeading: words(5),
    whyHeading: words(6),
    /** 2–3 cards on why digital matters to DIS (§8.3). NEEDS OWNER APPROVAL. */
    why: z.array(z.object({ title: words(6), body: words(35) })).min(2).max(3),
    date: txt,
    playAgain: words(3),
    leaderboard: words(3),
    home: words(3),
    back: words(4),
    /** "What you learned" for a stage skipped by a ?debug jump (never invent numbers). */
    skipped: words(10),
  }),
});
export type FinaleCopy = z.infer<typeof finaleCopySchema>;
