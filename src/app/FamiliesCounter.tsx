import { m, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { copy, fill } from '../content';
import { familiesSoFar, stagesDone } from '../state/scoring';
import type { Scores } from '../state/types';
import styles from './FamiliesCounter.module.css';
import { useAnnouncer } from './screenFocus';

const nf = new Intl.NumberFormat('en-SG');
const COUNT_MS = 900;

/**
 * Ease-out count from `from` to `to` over `ms` on animation frames; returns a stop function.
 * A tiny rAF loop rather than framer-motion's animate(), which would add ~8 KB gz to first load.
 */
function countUp(from: number, to: number, ms: number, onUpdate: (v: number) => void): () => void {
  if (ms <= 0) {
    onUpdate(to);
    return () => {};
  }
  let raf = 0;
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    onUpdate(from + (to - from) * (1 - (1 - t) ** 3));
    if (t < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => cancelAnimationFrame(raf);
}

/**
 * Families reached so far, beside the pipeline strip during Stages 1–4 (owner, Dec 2026). It grows
 * as each stage ends (state/scoring.ts familiesSoFar) and, after Stage 4, equals the finale's base
 * number. The visible part is aria-hidden; screen readers get one label and a polite announcement
 * through the shared live region when it grows.
 */
export function FamiliesCounter({ scores, stage }: { scores: Scores; stage: number }) {
  const value = familiesSoFar(scores, stagesDone(stage));
  const reduce = useReducedMotion();
  const announce = useAnnouncer((a) => a.announce);
  const [shown, setShown] = useState(value);
  // The value when this mounted (no pop or announcement on resume) and the last target.
  const [mounted] = useState(value);
  const target = useRef(value);
  const current = useRef(value);

  useEffect(() => {
    const before = target.current;
    target.current = value;
    if (value > before) announce(fill(copy.counter.announce, { n: nf.format(value) }));
    if (current.current === value) return;
    // Count up from whatever is on screen; reduced motion jumps straight there (and renders `value`).
    return countUp(current.current, value, reduce ? 0 : COUNT_MS, (v) => {
      current.current = v;
      setShown(Math.round(v));
    });
  }, [value, reduce, announce]);

  const n = reduce ? value : shown;
  return (
    <div className={styles.counter} data-testid="families-so-far" data-value={value}>
      <m.span
        key={value}
        className={styles.visual}
        aria-hidden="true"
        initial={value === mounted || reduce ? false : { scale: 1.3 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <span className={styles.top}>
          <Icon name="truck" size={16} strokeWidth={2} />
          <span className={styles.num}>{nf.format(n)}</span>
        </span>
        <span className={styles.word}>{copy.counter.word}</span>
      </m.span>
      <span className="visually-hidden">{fill(copy.counter.label, { n: nf.format(value) })}</span>
    </div>
  );
}
