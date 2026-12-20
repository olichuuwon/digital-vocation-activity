import { render } from '@testing-library/react';
import { c } from './content';
import type { Mood } from './mood';
import { ServerFace } from './ServerFace';

const MOODS: Mood[] = ['calm', 'sweating', 'panicking', 'crashed', 'rebooting', 'relieved'];

describe('ServerFace', () => {
  it.each(MOODS)('draws a decorative %s face', (mood) => {
    const { container } = render(<ServerFace mood={mood} />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('data-mood', mood);
    // Each mood has its own features on top of the shared body and status lights.
    expect(svg.childElementCount).toBeGreaterThan(3);
  });

  it('every mood has a word, so the face is never the only cue', () => {
    for (const mood of MOODS) expect(c.mood[mood].length).toBeGreaterThan(0);
    expect(new Set(MOODS.map((m) => c.mood[m])).size).toBe(MOODS.length);
  });
});
