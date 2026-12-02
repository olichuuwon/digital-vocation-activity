import { useEffect, useMemo } from 'react';
import { useAnnouncer } from '../../app/screenFocus';
import s from '../../app/screens/Nickname.module.css';
import { Icon } from '../../components/Icon';
import { copy, fill } from '../../content';
import { runPayload, useRunSubmission } from '../../net/soloSubmit';
import type { GameState } from '../../state/types';

const t = copy.rank;

/**
 * Debrief (§8.3): the nickname, the run time and whether the score was saved. No rank here: the
 * facilitator reveals the board at the end of the event (owner, 2 Dec 2026).
 */
export function RunRank({ run }: { run: GameState }) {
  // Built once per run: a replay later moves finishedAt, but the token keeps the original row.
  const payload = useMemo(() => runPayload(run), [run.token]); // eslint-disable-line react-hooks/exhaustive-deps
  const { result, status } = useRunSubmission(payload);
  // The same duration the board's tiebreak uses (soloSubmit.runPayload).
  const seconds = run.finishedAt ? Math.max(0, Math.round((run.finishedAt - run.startedAt) / 1000)) : null;
  const text = !payload
    ? run.debug
      ? t.notRankedDebug
      : t.noName
    : result?.kind === 'ok'
      ? t.onBoard
      : result?.kind === 'rejected'
        ? result.reason === 'tooQuick'
          ? t.notRankedQuick
          : result.reason === 'name'
            ? t.notRankedName
            : t.notRanked
        : status === 'waiting'
          ? t.retrying
          : t.submitting;
  // The outcome is spoken once it arrives, through the shared announcer (no second live region).
  const announce = useAnnouncer((a) => a.announce);
  const settled = result ? text : null;
  useEffect(() => {
    if (settled) announce(settled);
  }, [settled, announce]);
  return (
    <div data-testid="run-rank">
      {run.nickname && <p className={s.rankNote}>{run.nickname}</p>}
      {seconds !== null && (
        <p className={s.rankNote} data-testid="run-time">
          {fill(t.time, { min: Math.floor(seconds / 60), sec: seconds % 60 })}
        </p>
      )}
      <p className={s.rank} data-ranked={result?.kind === 'ok' || undefined}>
        {result?.kind === 'ok' && <Icon name="trophy" />}
        {text}
      </p>
    </div>
  );
}
