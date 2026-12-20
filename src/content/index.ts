import stagesJson from './stages.json';
import copyJson from './copy.json';
import briefingsJson from './briefings.json';
import rulebookJson from './rulebook.json';
import realityChecksJson from './realityChecks.json';
import {
  briefingsFileSchema,
  copySchema,
  realityChecksFileSchema,
  rulebookFileSchema,
  stagesFileSchema,
  type Briefing,
  type RealityCheckContent,
  type StageContent,
} from './schemas';

// Parsed at import so bad content fails fast in dev, tests and the build.
export const stages: StageContent[] = stagesFileSchema.parse(stagesJson).stages;
export const copy = copySchema.parse(copyJson);
export const briefings = briefingsFileSchema.parse(briefingsJson).briefings;
export const rulebook = rulebookFileSchema.parse(rulebookJson);
export const realityChecks = realityChecksFileSchema.parse(realityChecksJson).checks;

export function briefingFor(stage: number): Briefing | undefined {
  return briefings.find((b) => b.stage === stage);
}

export function realityCheck(id: RealityCheckContent['id']): RealityCheckContent {
  const c = realityChecks.find((r) => r.id === id);
  if (!c) throw new Error(`Missing reality check ${id}`);
  return c;
}

/**
 * The levels a run plays in a stage. The first play-through is the core levels only; replays
 * (free play after the debrief) unlock the levels flagged `bonus`.
 */
export function levelsFor(stage: StageContent, bonus = false) {
  return bonus ? stage.levels : stage.levels.filter((l) => !l.bonus);
}

/** Bonus levels are unlocked once a finished run is replayed (`replays` counts replays). */
export const hasBonus = (run: { replays?: number }) => (run.replays ?? 0) > 0;

/** How many bonus levels a stage adds on a replay (the replay picker's tag). */
export const bonusCount = (stage: StageContent) => stage.levels.filter((l) => l.bonus).length;

export function stageContent(stage: number): StageContent | undefined {
  return stages.find((s) => s.stage === stage);
}

/**
 * What kind of round a level is (Dec 2026 MEP feedback: make practice and the real levels
 * clearly different). `practice` = the untimed, unscored first level of a stage; `bonus` =
 * replay-only; `firstScored` = the level straight after the practice round.
 */
export function roundOf(stage: number, levelId: string) {
  const levels = stageContent(stage)?.levels ?? [];
  const i = levels.findIndex((l) => l.id === levelId);
  const level = levels[i];
  const practice = levelId.endsWith('-tutorial');
  const bonus = level?.bonus ?? false;
  const firstScored = !practice && !bonus && (levels[i - 1]?.id.endsWith('-tutorial') ?? false);
  return { practice, bonus, firstScored };
}

/** Fills `{name}` placeholders in copy strings. Unknown placeholders are left as-is. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
