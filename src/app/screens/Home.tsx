import { useState } from 'react';
import { ReplayPicker } from '../../components/ReplayPicker';
import { copy } from '../../content';
import { useGame } from '../../state/store';
import { useScreenHeading } from '../screenFocus';
import ui from '../ui.module.css';
import { Icon } from '../../components/Icon';
import { CityMap } from './CityMap';
import { Nickname } from './Nickname';

const t = copy.home;

/** Entry screen: Play (nickname first), Resume, Replay, Leaderboard. */
export function Home({ onEnter, onLeaderboard }: { onEnter: () => void; onLeaderboard: () => void }) {
  // A finished run isn't resumed: its debrief is done (§3.1).
  const hasRun = useGame((s) => s.run !== null && !s.run.finishedAt);
  const lastNickname = useGame((s) => s.run?.nickname ?? '');
  const startRun = useGame((s) => s.startRun);
  // Free play (§8.3): once a run is finished, replay any stage of it with the bonus levels.
  const canReplay = useGame((s) => !!s.run?.finishedAt);
  const replayFrom = useGame((s) => s.replayFrom);
  const [screen, setScreen] = useState<'main' | 'replay' | 'nickname'>('main');
  // The replay picker and the nickname screen name themselves.
  const headingRef = useScreenHeading<HTMLHeadingElement>(screen === 'main' ? t.title : '');

  if (screen === 'nickname') {
    return (
      <Nickname
        initial={lastNickname}
        onBack={() => setScreen('main')}
        onStart={(nickname) => {
          startRun(nickname);
          onEnter();
        }}
      />
    );
  }

  if (screen === 'replay') {
    return (
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <ReplayPicker
          backLabel={t.back}
          onBack={() => setScreen('main')}
          onPick={(stage) => {
            replayFrom(stage);
            onEnter();
          }}
        />
      </main>
    );
  }

  return (
    <main className={ui.screen}>
      <div className={ui.hero}>
        <h1 ref={headingRef} tabIndex={-1}>
          {t.title}
        </h1>
        <p className={ui.lede}>{t.tagline}</p>
      </div>
      <CityMap />
      <div className={ui.actions}>
        {hasRun && (
          <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onEnter}>
            {t.resume}
          </button>
        )}
        <button type="button" className={`${ui.btn} ${hasRun ? '' : ui.primary}`} onClick={() => setScreen('nickname')}>
          {hasRun ? t.newRun : t.play}
        </button>
        {canReplay && (
          <button type="button" className={ui.btn} data-testid="home-replay" onClick={() => setScreen('replay')}>
            <Icon name="unlock" />
            {t.replayStage}
          </button>
        )}
        <button type="button" className={ui.btn} onClick={onLeaderboard}>
          {t.leaderboard}
        </button>
      </div>
    </main>
  );
}
