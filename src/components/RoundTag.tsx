import { copy, roundOf } from '../content';
import s from './components.module.css';
import { Icon } from './Icon';

const t = copy.components;

export type Round = 'practice' | 'scored' | 'watch';

const TEXT: Record<Round, string> = { practice: t.practiceTag, scored: t.scoredTag, watch: t.watchTag };
const ICON = { practice: 'hint', scored: 'timer', watch: 'eye' } as const;

/**
 * Says what kind of round is on screen (Dec 2026 MEP feedback: players couldn't tell the
 * practice from the real levels). Practice = untimed and unscored; scored = timed and counts;
 * watch = the player only watches. Text, not colour alone, carries the meaning.
 */
export function RoundTag({ round }: { round: Round }) {
  return (
    <p className={`${s.roundTag} ${s[`round_${round}`] ?? ''}`} data-testid="round-tag" data-round={round}>
      <Icon name={ICON[round]} size={16} />
      {TEXT[round]}
    </p>
  );
}

/** One line on the first scored level's intro, right after the practice round. */
export function ForRealNote() {
  return <p className={s.forReal}>{t.forRealNote}</p>;
}

/**
 * The tag for a level's intro screen: "For real" on scored levels, plus the one-line note on
 * the first level after the practice round. Nothing on bonus levels (replays aren't ranked).
 */
export function LevelRoundTag({ stage, levelId }: { stage: number; levelId: string }) {
  const r = roundOf(stage, levelId);
  if (r.bonus) return null;
  if (r.practice) return <RoundTag round="practice" />;
  return (
    <>
      <RoundTag round="scored" />
      {r.firstScored && <ForRealNote />}
    </>
  );
}
