import { LazyMotion, MotionConfig } from 'framer-motion';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ToastHost } from '../components/Toast';
import { useGame } from '../state/store';
import type { Stage } from '../state/types';
import { DebugPanel } from './DebugPanel';
import { FamiliesCounter } from './FamiliesCounter';
import { isDevComponentsPath, isHostPath, parseParams } from './params';
import { PipelineStrip } from './PipelineStrip';
import { useAnnouncer } from './screenFocus';
import { ScreenBoundary } from './ScreenBoundary';
import { Home } from './screens/Home';
import { Prologue } from './screens/Prologue';
import { SettingsDialog } from './SettingsDialog';
import ui from './ui.module.css';
import { useTheme } from './useTheme';
import { Icon } from '../components/Icon';

// Booth screen code (incl. the QR encoder) only loads on /host.
const Host = lazy(() => import('./screens/Host'));
const DevComponents = lazy(() => import('./screens/DevComponents'));
// Everything past Home loads on demand too (performance budget: Lighthouse mobile ≥ 90). Stage 1 is
// prefetched once Home has painted, so Play starts without a wait.
const loadDataStage = () => import('../stages/data/DataStage');
const DataStage = lazy(() => loadDataStage().then((m) => ({ default: m.DataStage })));
const Leaderboard = lazy(() => import('./screens/Leaderboard').then((m) => ({ default: m.Leaderboard })));
// Stages after the first load on demand, keeping the first load small (§11 perf budget).
const AiStage = lazy(() => import('../stages/ai/AiStage'));
const LogicStage = lazy(() => import('../stages/logic/LogicStage'));
const CloudStage = lazy(() => import('../stages/cloud/CloudStage'));
const FinaleStage = lazy(() => import('../stages/finale/FinaleStage'));

const loadMotion = () => import('./motionFeatures').then((r) => r.default);

export function App() {
  const route = useMemo(() => {
    const { pathname } = window.location;
    const base = import.meta.env.BASE_URL;
    return isHostPath(pathname, base) ? 'host' : isDevComponentsPath(pathname, base) ? 'dev' : 'game';
  }, []);
  // Framer Motion honours prefers-reduced-motion everywhere (§10). Its features load after first
  // paint (`m` components, LazyMotion strict), keeping ~30 KB gz off the critical path (performance).
  return (
    <LazyMotion features={loadMotion} strict>
      <MotionConfig reducedMotion="user">
        {route === 'host' ? <HostApp /> : route === 'dev' ? <DevApp /> : <GameApp />}
      </MotionConfig>
    </LazyMotion>
  );
}

function DevApp() {
  const theme = useGame((s) => s.settings.theme);
  const announcement = useAnnouncer((s) => s.message);
  useTheme(theme);
  return (
    <div className={ui.shell}>
      <Suspense fallback={null}>
        <DevComponents />
      </Suspense>
      <p role="status" aria-live="polite" className="visually-hidden">
        {announcement}
      </p>
    </div>
  );
}

function HostApp() {
  const theme = useGame((s) => s.settings.theme);
  useTheme(theme);
  return (
    <Suspense fallback={null}>
      <Host />
    </Suspense>
  );
}

function GameApp() {
  const params = useMemo(() => parseParams(window.location.search), []);
  const run = useGame((s) => s.run);
  const theme = useGame((s) => s.settings.theme);
  const announcement = useAnnouncer((s) => s.message);
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 1500));
    // Stage 1, which every player reaches next, fetched while Home sits idle.
    idle(() => void loadDataStage().catch(() => {}));
  }, []);
  // Reopening with a saved run lands on Home so the player can choose Resume (§3.1).
  const [onHome, setOnHome] = useState(() => !(params.debug && params.stage !== null));
  const [boardOpen, setBoardOpen] = useState(false);
  const settingsOpen = useGame((s) => s.settingsOpen);
  const setSettingsOpen = (open: boolean) => useGame.setState({ settingsOpen: open });
  useTheme(theme);

  // Facilitator and debug params apply once on load.
  useEffect(() => {
    const g = useGame.getState();
    if (params.relaxed) useGame.setState({ relaxedThisSession: true });
    if (params.debug && params.stage !== null) {
      if (!g.run) g.startRun();
      // Only jump if not already there, so reloading mid-stage still resumes the level.
      if (useGame.getState().run?.stage !== params.stage) useGame.getState().jumpToStage(params.stage);
    }
    if (!params.debug) return;
    // Debug can jump stages and shows Live Ops answers: mark every run it touches as unranked.
    const mark = () => {
      const r = useGame.getState().run;
      if (r && !r.debug) useGame.setState({ run: { ...r, debug: true } });
    };
    mark();
    return useGame.subscribe(mark);
  }, [params]);

  const inRun = run !== null && !onHome;
  // Free play (§8.3): any stage of the finished run, on this phone.
  const replayStage = (stage: Stage) => {
    useGame.getState().replayFrom(stage);
    setOnHome(false);
  };

  return (
    <div className={ui.shell}>
      <header className={ui.topbar}>
        {run && inRun ? <PipelineStrip stage={run.stage} /> : <span style={{ flex: 1 }} />}
        {/* Families so far during Stages 1-4 of the run itself: the finale reveals the total, and a one-stage replay goes back to the run's results. */}
        {run && inRun && run.stage >= 1 && run.stage <= 4 && run.replaying === undefined && (
          <FamiliesCounter scores={run.scores} stage={run.stage} />
        )}
        <button
          type="button"
          className={ui.iconBtn}
          aria-label="Settings"
          onClick={() => setSettingsOpen(true)}
        >
          <Icon name="settings" size={20} />
        </button>
      </header>
      <ScreenBoundary>
      {inRun && run.stage === 1 ? (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <DataStage key={`${run.startedAt}-1-${run.levelIndex}`} run={run} debug={params.debug} />
        </main>
      ) : inRun && run.stage === 2 ? (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <AiStage key={`${run.startedAt}-2-${run.levelIndex}`} run={run} debug={params.debug} />
        </main>
      ) : inRun && run.stage === 3 ? (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <LogicStage key={`${run.startedAt}-3-${run.levelIndex}`} run={run} debug={params.debug} />
        </main>
      ) : inRun && run.stage === 4 ? (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <CloudStage key={`${run.startedAt}-4-${run.levelIndex}`} run={run} debug={params.debug} />
        </main>
      ) : inRun && run.stage === 5 ? (
        <main style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <FinaleStage
            key={`${run.startedAt}-5`}
            run={run}
            onHome={() => setOnHome(true)}
            onReplay={replayStage}
            onLeaderboard={() => {
              setOnHome(true);
              setBoardOpen(true);
            }}
          />
        </main>
      ) : inRun ? (
        // Stage 0: mission briefing, then Stage 1.
        <Prologue onGo={() => useGame.getState().completeLevel()} />
      ) : boardOpen ? (
        <Leaderboard debug={params.debug} onBack={() => setBoardOpen(false)} />
      ) : (
        <Home onEnter={() => setOnHome(false)} onLeaderboard={() => setBoardOpen(true)} />
      )}
      </ScreenBoundary>
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <p role="status" aria-live="polite" className="visually-hidden">
        {announcement}
      </p>
      <ToastHost />
      {params.debug && <DebugPanel />}
    </div>
  );
}
