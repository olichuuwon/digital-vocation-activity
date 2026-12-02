// Game state shape from spec §3.1. All score values are normalised 0–1 unless noted.
export type Stage = 0 | 1 | 2 | 3 | 4 | 5; // 0 = prologue, 5 = finale
export type Discipline = 'data' | 'ai' | 'logic' | 'cloud';
export type StarCount = 0 | 1 | 2 | 3;

export interface Scores {
  data: { accuracy: number; fixedCount: number; ruleChosen: boolean };
  ai: { labelAccuracy: number; earlyGuessBonus: number; auditCatch: number; modelAccuracy: number };
  /** hintsUsed and extraBlocks feed logicScore (§3.2); extraBlocks = blocks over par, summed. */
  logic: { puzzlesSolved: number; hintsUsed: number; efficiency: number; extraBlocks: number };
  /** answerShown: the Stage 4 suggested setup was shown (after 2 tweaks), which caps scored uptime. */
  cloud: { manualUptime: number; autoUptime: number; costEfficiency: number; answerShown: boolean };
  finale: { familiesReached: number; incidentsRouted: number };
}

export interface GameState {
  stage: Stage;
  levelIndex: number;
  scores: Scores;
  stars: Record<Discipline, StarCount>;
  bestFamilies: number;
  startedAt: number;
  /** Set when the run reaches the debrief (finished runs aren't resumed). */
  finishedAt?: number;
  /** Replays of this run (free play; unlocks bonus levels, varies the Live Ops deal). */
  replays?: number;
  /** Set while replaying one stage: when it ends, the run goes back to its debrief. */
  replaying?: Stage;
  /** Played with ?debug=1 on a phone: stage jumps make the score meaningless, so never ranked. */
  debug?: boolean;
  /** The leaderboard nickname typed before the run (stays on this phone until the run is sent). */
  nickname?: string;
  /** This run's leaderboard token: resending it returns the same row (submit_run). */
  token?: string;
}

export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  theme: Theme;
  sound: boolean; // off by default (§3.3)
  relaxed: boolean; // ×1.5 timers (§10)
}
