// "Panicking servers": each server (or pod) gets a face that reacts to its load. Pure: no React,
// no DOM. Derived from the sim state only; it never changes the simulation or the score.
import { BOOST_S, TICK_S, type Pod } from '../../sim/cluster';

export type Mood = 'calm' | 'sweating' | 'panicking' | 'crashed' | 'rebooting' | 'relieved';

/** CPU share (load / capacity) at which a server starts sweating. */
export const SWEAT_AT = 0.7;
/** CPU share at which it panics. Over 100% it always panics: it crashes 1.5 s later. */
export const PANIC_AT = 0.95;
/** Once sweating or panicking, the load must drop this much below the line to calm down (no flicker from traffic noise). */
export const MOOD_HYSTERESIS = 0.05;
/** Seconds of "Phew!" right after a Boost starts or a server comes back up. */
export const RELIEF_S = 1.5;

const RELIEF_TICKS = Math.round(RELIEF_S / TICK_S);
const BOOST_TICKS = Math.round(BOOST_S / TICK_S);

/**
 * The face for one pod at sim tick `tick`. `prev` is the mood shown last frame (for hysteresis).
 * Order: crashed > rebooting > relieved (only while not overloaded) > panicking > sweating > calm.
 */
export function serverMood(pod: Pod, tick: number, prev?: Mood): Mood {
  if (pod.status === 'crashed') return 'crashed';
  if (pod.status === 'starting') return 'rebooting';
  const overloaded = pod.cpu > 1;
  // `since < tick`: the pod changed status at some point (pods ready from tick 0 have since === tick),
  // so a pod that has just come back up (Restart, self-healing, a fresh autoscaled pod) is relieved.
  const justRecovered = pod.since < RELIEF_TICKS && pod.since < tick;
  const justBoosted = pod.boostTicks > BOOST_TICKS - RELIEF_TICKS;
  if (!overloaded && (justRecovered || justBoosted)) return 'relieved';
  const panicLine = PANIC_AT - (prev === 'panicking' ? MOOD_HYSTERESIS : 0);
  if (overloaded || pod.cpu >= panicLine) return 'panicking';
  const sweatLine = SWEAT_AT - (prev === 'sweating' || prev === 'panicking' ? MOOD_HYSTERESIS : 0);
  if (pod.cpu >= sweatLine) return 'sweating';
  return 'calm';
}

/**
 * Which crash quip to show (index into `count` quips). Stable for the whole crash (keyed by the
 * pod and the tick it crashed), different from one crash to the next.
 */
export function crashQuipIndex(pod: Pod, tick: number, count: number): number {
  if (count <= 0) return 0;
  const crashedAt = Math.max(0, tick - pod.since);
  // Small integer hash (Knuth multiplicative), so consecutive crashes don't just step through the list.
  const h = Math.imul(pod.id * 7919 + crashedAt + 1, 2654435761) >>> 0;
  return h % count;
}
