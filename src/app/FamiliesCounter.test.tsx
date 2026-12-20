import { act, render, screen } from '@testing-library/react';
import { modelAccuracy, stagesDone } from '../state/scoring';
import { newRun } from '../state/store';
import type { Scores } from '../state/types';
import { FamiliesCounter } from './FamiliesCounter';
import { useAnnouncer } from './screenFocus';

// Reduced motion: the number jumps straight to its value, so the test needn't wait on frames.
vi.mock('framer-motion', async (orig) => ({ ...(await orig<typeof import('framer-motion')>()), useReducedMotion: () => true }));

const scores: Scores = {
  ...newRun(0).scores,
  data: { accuracy: 1, fixedCount: 20, ruleChosen: true },
  ai: { labelAccuracy: 1, earlyGuessBonus: 1, auditCatch: 1, modelAccuracy: modelAccuracy(1, 1, 1) },
};

describe('FamiliesCounter', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('counts finished stages from the run stage', () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(stagesDone)).toEqual([0, 0, 1, 2, 3, 4, 4]);
  });

  it('shows 0 during Stage 1 without announcing, then grows and announces as stages end', () => {
    useAnnouncer.setState({ message: '' });
    const { rerender } = render(<FamiliesCounter scores={scores} stage={1} />);
    const counter = screen.getByTestId('families-so-far');
    expect(counter).toHaveTextContent('0 families reached so far');
    act(() => void vi.advanceTimersByTime(100));
    expect(useAnnouncer.getState().message).toBe('');

    rerender(<FamiliesCounter scores={scores} stage={2} />);
    act(() => void vi.advanceTimersByTime(100));
    expect(counter).toHaveTextContent('93 families reached so far');
    expect(useAnnouncer.getState().message).toBe('Families reached so far: 93.');

    rerender(<FamiliesCounter scores={scores} stage={3} />);
    act(() => void vi.advanceTimersByTime(100));
    expect(counter).toHaveTextContent('211 families reached so far');
    expect(useAnnouncer.getState().message).toBe('Families reached so far: 211.');
  });

  it('hides the visible number and truck from screen readers (the label carries it)', () => {
    render(<FamiliesCounter scores={scores} stage={3} />);
    const counter = screen.getByTestId('families-so-far');
    expect(counter.querySelector('[aria-hidden="true"]')).toHaveTextContent('211families');
    expect(counter.querySelector('.visually-hidden')).toHaveTextContent('211 families reached so far');
  });
});
