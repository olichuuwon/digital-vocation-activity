import { memo } from 'react';
import type { Mood } from './mood';
import s from './cloud.module.css';

/**
 * A server drawn as a little box with a face (no emoji). Decorative: the mood word next to it
 * carries the meaning. Memoised on `mood`, so the 10 Hz sim re-renders don't touch the SVG; the
 * panic shake and the relief pop are CSS animations, off under prefers-reduced-motion.
 */
export const ServerFace = memo(function ServerFace({ mood, size = 40 }: { mood: Mood; size?: number }) {
  return (
    <svg className={s.face} data-mood={mood} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect className={s.faceBody} x="3" y="5" width="34" height="31" rx="8" />
      {/* Status lights on the server's "forehead". */}
      <circle className={s.faceLed} cx="9" cy="10" r="1.4" />
      <circle className={s.faceLed} cx="13.5" cy="10" r="1.4" />
      <Features mood={mood} />
    </svg>
  );
});

const ink = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Drop({ x, y }: { x: number; y: number }) {
  return <path className={s.faceDrop} d={`M${x} ${y} c2 3 3 5 0.5 6.5 c-2.5 -1.5 -2 -3.5 -0.5 -6.5z`} />;
}

function Features({ mood }: { mood: Mood }) {
  switch (mood) {
    case 'calm':
      return (
        <>
          <circle cx="14" cy="19" r="2.2" fill="currentColor" />
          <circle cx="26" cy="19" r="2.2" fill="currentColor" />
          <path {...ink} d="M14 26 Q20 30.5 26 26" />
        </>
      );
    case 'sweating':
      return (
        <>
          <path {...ink} d="M10.5 15 L16.5 13.5 M29.5 15 L23.5 13.5" />
          <circle cx="14" cy="19.5" r="2" fill="currentColor" />
          <circle cx="26" cy="19.5" r="2" fill="currentColor" />
          <path {...ink} d="M13 28 q2 -2 3.5 0 t3.5 0 t3.5 0 t3.5 0" />
          <Drop x={33} y={12} />
        </>
      );
    case 'panicking':
      return (
        <>
          <path {...ink} d="M10 13 L16 11 M30 13 L24 11" />
          <circle cx="14" cy="19" r="4" className={s.faceEyeWhite} stroke="currentColor" strokeWidth="1.8" />
          <circle cx="26" cy="19" r="4" className={s.faceEyeWhite} stroke="currentColor" strokeWidth="1.8" />
          <circle cx="14" cy="19" r="1.5" fill="currentColor" />
          <circle cx="26" cy="19" r="1.5" fill="currentColor" />
          <ellipse cx="20" cy="29" rx="3.2" ry="3.6" fill="currentColor" />
          <Drop x={34} y={11} />
          <Drop x={6} y={17} />
        </>
      );
    case 'crashed':
      return (
        <>
          <path {...ink} d="M11 16 L17 22 M17 16 L11 22 M23 16 L29 22 M29 16 L23 22" />
          <path {...ink} d="M13 29 q2.3 -2.5 4.6 0 t4.6 0 t4.6 0" />
        </>
      );
    case 'rebooting':
      return (
        <>
          <path {...ink} d="M11 19.5 h6 M23 19.5 h6" />
          <circle cx="20" cy="28" r="1.8" fill="currentColor" />
          {/* A small "z": sleeping while it boots. */}
          <path {...ink} strokeWidth={1.6} d="M29 8 h4 l-4 4 h4" />
        </>
      );
    case 'relieved':
      return (
        <>
          <path {...ink} d="M11 20 Q14 16 17 20 M23 20 Q26 16 29 20" />
          <path {...ink} d="M12.5 25 Q20 33 27.5 25 Z" fill="currentColor" />
          {/* A little sparkle. */}
          <path {...ink} strokeWidth={1.5} d="M33 9 v5 M30.5 11.5 h5" />
        </>
      );
  }
}
