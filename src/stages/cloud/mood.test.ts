import { createTraffic, initManual, stepManual, TICK_MS, type Pod, type SimState } from '../../sim/cluster';
import { crashQuipIndex, MOOD_HYSTERESIS, PANIC_AT, serverMood, SWEAT_AT } from './mood';

const pod = (p: Partial<Pod> = {}): Pod => ({
  id: 0,
  status: 'ready',
  since: 100,
  timer: 0,
  registered: true,
  overTicks: 0,
  load: 0,
  cpu: 0,
  boostTicks: 0,
  boostCooldown: 0,
  ...p,
});
// A pod that has been ready since tick 0 (since === tick): no "just recovered" relief.
const at = (cpu: number, extra: Partial<Pod> = {}) => serverMood(pod({ cpu, ...extra }), 100);

describe('serverMood (panicking servers)', () => {
  it('maps load to calm, sweating and panicking', () => {
    expect(at(0)).toBe('calm');
    expect(at(SWEAT_AT - 0.01)).toBe('calm');
    expect(at(SWEAT_AT)).toBe('sweating');
    expect(at(PANIC_AT - 0.01)).toBe('sweating');
    expect(at(PANIC_AT)).toBe('panicking');
    expect(at(1.4)).toBe('panicking');
  });

  it('shows crashed and rebooting from the pod status, whatever the load', () => {
    expect(at(0, { status: 'crashed' })).toBe('crashed');
    expect(at(0, { status: 'starting' })).toBe('rebooting');
  });

  it('is relieved right after a Boost, unless still overloaded', () => {
    expect(at(0.5, { boostTicks: 40 })).toBe('relieved');
    expect(at(0.5, { boostTicks: 20 })).toBe('calm'); // halfway through the boost: back to normal
    expect(at(1.2, { boostTicks: 40 })).toBe('panicking');
  });

  it('is relieved right after coming back up, but not at the very start of the storm', () => {
    expect(serverMood(pod({ cpu: 0.8, since: 3 }), 100)).toBe('relieved');
    expect(serverMood(pod({ cpu: 0.8, since: 30 }), 100)).toBe('sweating');
    expect(serverMood(pod({ cpu: 0, since: 3 }), 3)).toBe('calm');
  });

  it('uses hysteresis so traffic noise near a line does not flicker the face', () => {
    const justUnder = PANIC_AT - MOOD_HYSTERESIS / 2;
    expect(serverMood(pod({ cpu: justUnder }), 100, 'sweating')).toBe('sweating');
    expect(serverMood(pod({ cpu: justUnder }), 100, 'panicking')).toBe('panicking');
    expect(serverMood(pod({ cpu: PANIC_AT - MOOD_HYSTERESIS - 0.01 }), 100, 'panicking')).toBe('sweating');
    const calmEdge = SWEAT_AT - MOOD_HYSTERESIS / 2;
    expect(serverMood(pod({ cpu: calmEdge }), 100, 'calm')).toBe('calm');
    expect(serverMood(pod({ cpu: calmEdge }), 100, 'sweating')).toBe('sweating');
  });

  it('follows a real manual storm: the hot server panics before it crashes', () => {
    const tr = createTraffic(3);
    let s: SimState = initManual(tr);
    const seen = new Set<string>();
    let prev: ReturnType<typeof serverMood> | undefined;
    while (!s.done && s.totals.crashes === 0) {
      s = stepManual(s, TICK_MS);
      const hot = s.pods.find((p) => p.id === tr.hot)!;
      prev = serverMood(hot, s.tick, prev);
      seen.add(prev);
    }
    expect(seen.has('panicking')).toBe(true);
    expect(prev).toBe('crashed');
  });
});

describe('crashQuipIndex', () => {
  it('is in range and stable for the whole crash', () => {
    const p = pod({ id: 1, status: 'crashed', since: 5 });
    const i = crashQuipIndex(p, 200, 5);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(5);
    // Ten ticks later, same crash (crashed at tick 195): same quip.
    expect(crashQuipIndex({ ...p, since: 15 }, 210, 5)).toBe(i);
  });

  it('varies across pods and crashes', () => {
    const picks = new Set<number>();
    for (let id = 0; id < 3; id++) for (let t = 100; t < 400; t += 37) picks.add(crashQuipIndex(pod({ id, since: 0 }), t, 5));
    expect(picks.size).toBeGreaterThan(2);
  });

  it('copes with an empty list', () => expect(crashQuipIndex(pod(), 0, 0)).toBe(0));
});
