import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { newRun } from '../../state/store';
import type { GameState } from '../../state/types';
import LogicStage from './LogicStage';

/** The Stage 3 tutorial in jsdom: arrow blocks, the guide, and the dotted route preview. */
describe('Stage 3 tutorial screen', () => {
  const start = () => {
    const run: GameState = { ...newRun(1), stage: 3, levelIndex: 0 };
    render(<LogicStage run={run} debug={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start building' }));
  };
  const palette = () => within(screen.getByRole('group', { name: 'Blocks' }));
  const tap = (name: string) => act(() => fireEvent.click(palette().getByRole('button', { name })));

  it('shows four arrow blocks and guides the first one', () => {
    start();
    for (const n of ['Go up', 'Go down', 'Go left', 'Go right']) expect(palette().getByRole('button', { name: n })).toBeInTheDocument();
    expect(screen.getByTestId('coach')).toHaveTextContent('Step 1 of 3: tap Go right');
    expect(palette().getByRole('button', { name: 'Go right' })).toHaveAttribute('data-guide', 'true');
    // Nothing to preview yet.
    expect(screen.queryByTestId('route-preview')).toBeNull();
  });

  it('draws the route preview as blocks are added, with a text alternative', () => {
    start();
    tap('Go left');
    expect(screen.getByTestId('route-preview')).toHaveAttribute('data-fail', '0,2');
    expect(screen.getByTestId('grid-map').getAttribute('aria-label')).toContain('Route preview: goes wrong at the depot.');
    fireEvent.click(within(screen.getByTestId('program')).getByRole('button', { name: /Go left/ }));
    fireEvent.click(screen.getByTestId('remove-block'));
    tap('Go right');
    tap('Go down');
    expect(screen.getByTestId('route-preview')).toHaveAttribute('data-end', '2,3');
    expect(screen.getByTestId('grid-map').getAttribute('aria-label')).toContain('ends at row 4, column 3, 0 of 1 houses');
    tap('Drop supplies');
    expect(screen.getByTestId('grid-map').getAttribute('aria-label')).toContain('every house gets supplies, ending at row 4, column 3');
    expect(screen.getByTestId('coach')).toHaveTextContent('Tap Run');
    // Run: the preview hides while the run is on screen.
    fireEvent.click(screen.getByRole('button', { name: /^Run$/ }));
    expect(screen.queryByTestId('route-preview')).toBeNull();
  });
});
