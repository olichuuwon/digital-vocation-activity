import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { newRun, useGame } from '../../state/store';
import type { GameState } from '../../state/types';
import FinaleStage from './FinaleStage';
import { useFinaleProgress } from './progress';

/**
 * The finale in jsdom: city reveal → control room → result card. The shift clock runs on
 * requestAnimationFrame, so fake timers drive it. ?debug=1 puts each alert's team on its row.
 */
describe('Finale screens', () => {
  const run: GameState = { ...newRun(1234), stage: 5 };
  const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'Date'] });
    window.history.replaceState(null, '', '/?debug=1&stage=5');
    useFinaleProgress.setState({ runId: null, phase: 'reveal', dealt: [], outcomes: [], families: null, newBest: false });
    useGame.setState({ run, bestFamilies: 0 });
  });
  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
  });

  const mount = () =>
    render(<FinaleStage run={useGame.getState().run!} onHome={() => {}} onLeaderboard={() => {}} onReplay={() => {}} />);

  it('reveal: the city, the four numbers as chips, and one tap into Live Ops', () => {
    mount();
    expect(screen.getByRole('heading', { name: 'Mission live' })).toBeInTheDocument();
    expect(screen.getByTestId('pipeline')).toHaveTextContent('Model accuracy');
    expect(screen.getByTestId('city').querySelector('svg')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start shift' }));
    tick(200);
    expect(screen.getAllByTestId('alert')).toHaveLength(1);
    // One alert open: it's selected for you.
    expect(screen.getByTestId('alert')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('list', { name: 'Open alerts' })).toBeInTheDocument();
  });

  it('a wrong pick shows the funny consequence and the answer; a right one builds the combo', () => {
    useFinaleProgress.setState({ runId: run.startedAt * 100, phase: 'live' });
    mount();
    tick(200);
    const wrongOf = (t: string) => (t === 'data' ? 'ai' : 'data');
    const team = screen.getByTestId('alert').getAttribute('data-team')!;
    const teams = within(screen.getByRole('group', { name: 'Which team fixes this?' }));
    fireEvent.click(teams.getAllByRole('button').find((b) => b.getAttribute('data-team') === wrongOf(team))!);
    tick(50);
    const fb = screen.getByTestId('feedback');
    expect(fb).toHaveAttribute('data-ok', 'false');
    expect(fb).toHaveTextContent('fixes this one.');
    // Next pulls the next alert in.
    fireEvent.click(screen.getByTestId('next-incident'));
    tick(100);
    for (let k = 0; k < 2; k++) {
      const a = screen.getAllByTestId('alert').find((x) => x.getAttribute('aria-pressed') === 'true')!;
      fireEvent.click(teams.getAllByRole('button').find((b) => b.getAttribute('data-team') === a.getAttribute('data-team'))!);
      tick(50);
      expect(screen.getByTestId('feedback')).toHaveAttribute('data-ok', 'true');
      tick(3000);
    }
    expect(screen.getByTestId('combo')).toHaveTextContent('Combo x2');
  });

  it('a full shift ends on the result card, with Read more folded away', () => {
    useFinaleProgress.setState({ runId: run.startedAt * 100, phase: 'live' });
    const { rerender } = mount();
    for (let guard = 0; guard < 400 && !screen.queryByRole('heading', { name: 'Mission complete' }); guard++) {
      tick(250);
      const a = screen.queryAllByTestId('alert').find((x) => x.getAttribute('aria-pressed') === 'true');
      if (a) fireEvent.click(document.querySelector(`button[data-team="${a.getAttribute('data-team')}"]:not([data-testid])`)!);
      // The run's finishedAt is now set: re-render with the saved run, as App does.
      if (useGame.getState().run?.finishedAt)
        rerender(<FinaleStage run={useGame.getState().run!} onHome={() => {}} onLeaderboard={() => {}} onReplay={() => {}} />);
    }
    expect(screen.getByRole('heading', { name: 'Mission complete' })).toBeInTheDocument();
    expect(screen.getByTestId('families')).toHaveTextContent('of 1,200 families reached');
    expect(screen.getByTestId('top-match')).toHaveTextContent('Your top match');
    expect(screen.getByTestId('rank-title')).toHaveTextContent('Rank:');
    expect(screen.getByRole('button', { name: 'Replay with bonus levels' })).toBeInTheDocument();
    expect(screen.getByTestId('read-more')).not.toHaveAttribute('open');
    expect(screen.getByText('What you learned')).toBeInTheDocument();
    // Every alert right and fast: families went up by the most Live Ops allows.
    const saved = useFinaleProgress.getState();
    expect(saved.outcomes.every((o) => o.r === 'right')).toBe(true);
    expect(useGame.getState().run!.scores.finale.incidentsRouted).toBe(saved.outcomes.length);
  });
});
