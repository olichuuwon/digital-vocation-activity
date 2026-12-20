import { describe, expect, it } from 'vitest';
import { sanitizePrograms, useStage3Progress } from './progress';

describe('saved Stage 3 programs', () => {
  it('drops programs with old or unknown blocks and keeps the rest', () => {
    const good = [{ op: 'repeat', n: 2, body: [{ op: 'goRight' }] }, { op: 'drop' }];
    const old = [{ op: 'forward' }, { op: 'left' }, { op: 'drop' }];
    expect(sanitizePrograms({ 'logic-l1': old, 'logic-l2': good, 'logic-l3': 'junk' })).toEqual({ 'logic-l2': good });
    expect(sanitizePrograms(null)).toEqual({});
    expect(sanitizePrograms([good])).toEqual({});
  });

  it('a save from before the arrow blocks loads without crashing and keeps its outcomes', async () => {
    const outcome = { levelId: 'logic-l1', solved: true, assist: 'none', blocks: 7, par: 7, failedRuns: 0 };
    localStorage.setItem(
      'ship-it-stage3',
      JSON.stringify({
        state: { runId: 42, outcomes: { 'logic-l1': outcome }, programs: { 'logic-l1': [{ op: 'forward' }, { op: 'right' }] }, endPhase: 'reality' },
        version: 0,
      }),
    );
    await useStage3Progress.persist.rehydrate();
    const s = useStage3Progress.getState();
    expect(s.runId).toBe(42);
    expect(s.outcomes['logic-l1']).toEqual(outcome);
    expect(s.programs).toEqual({});
    expect(s.endPhase).toBe('reality');
    localStorage.removeItem('ship-it-stage3');
  });
});
