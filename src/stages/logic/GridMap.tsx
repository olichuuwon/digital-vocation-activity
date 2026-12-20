import { memo } from 'react';
import type { Dir } from '../../content/stage3Schema';
import s from './logic.module.css';

/*
 * Top-down Stage 3 map (§6.1), one SVG so it scales to any phone. Each tile is 10×10 units.
 * Houses show their need as an icon (not colour alone); "might flood" roads show a warning marker until
 * the run reveals which road actually flooded.
 */

const ANGLE: Record<Dir, number> = { N: 0, E: 90, S: 180, W: 270 };
/** Need marks drawn as tiny paths (centred on cx, cy) so the map never depends on emoji fonts. */
function NeedMark({ need, cx, cy }: { need: string; cx: number; cy: number }) {
  if (need === 'W')
    return <path d={`M${cx} ${cy - 1.4} q1.2 1.4 1.2 2.2 a1.2 1.2 0 0 1 -2.4 0 q0 -0.8 1.2 -2.2z`} fill="#2f7fd0" />;
  if (need === 'F')
    return (
      <g>
        <circle cx={cx} cy={cy - 0.1} r="0.9" fill="#e9d9a8" stroke="#1d2433" strokeWidth="0.25" />
        <path d={`M${cx - 1.4} ${cy + 0.1} h2.8 a1.4 1.3 0 0 1 -2.8 0z`} fill="#b5523b" />
      </g>
    );
  return <path d={`M${cx - 0.45} ${cy - 1.3} h0.9 v0.85 h0.85 v0.9 h-0.85 v0.85 h-0.9 v-0.85 h-0.85 v-0.9 h0.85z`} fill="#d63031" />;
}

export interface TruckPos {
  x: number;
  y: number;
  dir: Dir;
}

/** The route preview drawn on the map: tiles in order from the depot, and where it would go wrong. */
export interface PreviewLine {
  path: readonly { x: number; y: number }[];
  fail: { x: number; y: number } | null;
}

/*
 * Dotted route line (tile centres). The map's colours don't change with the theme, so the line
 * doesn't either: white dots on a dark under-dot read on grey road, green grass and blue water.
 * An end ring marks where the truck stops; a cross marks the square where it would go wrong
 * (shape, not colour alone). The dots drift along the route unless reduced motion is on (CSS).
 */
function RouteLine({ path, fail, size }: PreviewLine & { size: number }) {
  const c = (n: number) => n * 10 + 5;
  const end = path[path.length - 1]!;
  const onMap = (p: { x: number; y: number }) => p.x >= 0 && p.y >= 0 && p.x < size && p.y < size;
  const d = path.map((p, i) => `${i ? 'L' : 'M'}${c(p.x)} ${c(p.y)}`).join(' ');
  // A failed move runs on towards the square it tried to enter, up to the cross: on that square,
  // or just inside the map's edge when the truck would leave the map.
  const moved = !!fail && (fail.x !== end.x || fail.y !== end.y);
  const cross = !fail ? null : onMap(fail) ? { x: c(fail.x), y: c(fail.y) } : { x: c(end.x) + (fail.x - end.x) * 3, y: c(end.y) + (fail.y - end.y) * 3 };
  const last = moved && cross ? ` L${cross.x} ${cross.y}` : '';
  return (
    <g
      data-testid="route-preview"
      data-end={`${end.x},${end.y}`}
      data-fail={fail ? `${fail.x},${fail.y}` : undefined}
      aria-hidden="true"
      pointerEvents="none"
    >
      {path.length > 1 || last ? (
        <>
          <path d={d + last} className={s.routeUnder} />
          <path d={d + last} className={s.routeDots} />
        </>
      ) : null}
      {!fail && (
        <g>
          <circle cx={c(end.x)} cy={c(end.y)} r="3.2" fill="none" stroke="#1d2433" strokeWidth="1.5" />
          <circle cx={c(end.x)} cy={c(end.y)} r="3.2" fill="none" stroke="#fff" strokeWidth="0.8" strokeDasharray="1.6 1" />
        </g>
      )}
      {cross && (
        <g transform={`translate(${cross.x} ${cross.y})${onMap(fail!) ? '' : ' scale(0.75)'}`}>
          <path d="M-2.4 -2.4 L2.4 2.4 M2.4 -2.4 L-2.4 2.4" stroke="#1d2433" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M-2.4 -2.4 L2.4 2.4 M2.4 -2.4 L-2.4 2.4" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" />
        </g>
      )}
    </g>
  );
}

function Tile({ ch, x, y, flooded }: { ch: string; x: number; y: number; flooded: boolean }) {
  const X = x * 10;
  const Y = y * 10;
  if (ch === '.')
    return (
      <g>
        <rect x={X} y={Y} width="10" height="10" fill="#8fc46a" />
        {(x + y) % 3 === 0 && <circle cx={X + 5} cy={Y + 5} r="2.6" fill="#4f8f3a" />}
        {(x + y) % 3 === 1 && (
          <g>
            <circle cx={X + 4} cy={Y + 6} r="1.6" fill="#6aa84f" />
            <circle cx={X + 6} cy={Y + 5.6} r="1.9" fill="#5e9c45" />
          </g>
        )}
      </g>
    );
  return (
    <g>
      <rect x={X} y={Y} width="10" height="10" fill="#555b63" />
      <rect x={X + 0.4} y={Y + 0.4} width="9.2" height="9.2" fill="none" stroke="#6d747d" strokeWidth="0.4" />
      {flooded && (
        <g>
          <rect x={X} y={Y} width="10" height="10" fill="#2f7fd0" />
          <path
            d={`M${X + 1} ${Y + 4} q1.5 -1.5 3 0 t3 0 t3 0 M${X + 1} ${Y + 7} q1.5 -1.5 3 0 t3 0 t3 0`}
            stroke="#dff0ff"
            strokeWidth="0.7"
            fill="none"
          />
        </g>
      )}
      {!flooded && /[abc]/.test(ch) && (
        <g>
          <rect x={X + 0.6} y={Y + 0.6} width="8.8" height="8.8" fill="none" stroke="#f1c40f" strokeWidth="0.7" strokeDasharray="1.4 1" />
          <path d={`M${X + 5} ${Y + 3} l2.2 3.8 h-4.4z`} fill="#ffe680" />
          <path d={`M${X + 5} ${Y + 4.3} v1.3`} stroke="#3b2f1a" strokeWidth="0.45" />
        </g>
      )}
    </g>
  );
}

function House({ x, y, need, delivered, wrong }: { x: number; y: number; need: string; delivered: boolean; wrong: boolean }) {
  const X = x * 10;
  const Y = y * 10;
  return (
    <g>
      <rect x={X + 1.5} y={Y + 4} width="7" height="5" fill={delivered ? '#e8f5e9' : '#f6e7c8'} stroke="#3b2f1a" strokeWidth="0.5" />
      <path d={`M${X + 0.8} ${Y + 4.2} L${X + 5} ${Y + 1} L${X + 9.2} ${Y + 4.2}z`} fill="#b5523b" stroke="#3b2f1a" strokeWidth="0.5" />
      <rect x={X + 4.2} y={Y + 6.2} width="1.6" height="2.8" fill="#6b4a2a" />
      {need !== 'H' && !delivered && (
        <g>
          <circle cx={X + 8.2} cy={Y + 2} r="2" fill="#fff" stroke="#3b2f1a" strokeWidth="0.4" />
          <NeedMark need={need} cx={X + 8.2} cy={Y + 2} />
        </g>
      )}
      {delivered && (
        <g>
          <circle cx={X + 8.2} cy={Y + 2} r="2" fill={wrong ? '#fff3cd' : '#1e8e3e'} stroke="#1d2433" strokeWidth="0.4" />
          <text x={X + 8.2} y={Y + 3.1} fontSize="2.8" textAnchor="middle" fontWeight="700" fill={wrong ? '#8a5a00' : '#fff'}>
            {wrong ? '!' : '✓'}
          </text>
        </g>
      )}
    </g>
  );
}

export const GridMap = memo(function GridMap({
  grid,
  flood,
  truck,
  delivered,
  wrongDrops,
  crashed,
  label,
  describedBy,
  preview,
}: {
  grid: readonly string[];
  /** Active flood group, or null before a run reveals it. */
  flood: string | null;
  truck: TruckPos;
  /** "x,y" of houses that got supplies. */
  delivered: ReadonlySet<string>;
  /** "x,y" of houses the AI gave the wrong supply. */
  wrongDrops: ReadonlySet<string>;
  crashed: boolean;
  /** Accessible summary (the map is one image to screen readers; the text lives in `label`). */
  label: string;
  /** Id of the text description of each row. */
  describedBy?: string;
  /** Where the program would drive if run now (hidden while a run is on screen). */
  preview?: PreviewLine | null;
}) {
  const size = grid.length;
  const tiles: { ch: string; x: number; y: number }[] = [];
  grid.forEach((row, y) => [...row].forEach((ch, x) => tiles.push({ ch, x, y })));
  return (
    <svg viewBox={`0 0 ${size * 10} ${size * 10}`} className={s.map} role="img" aria-label={label} aria-describedby={describedBy} data-testid="grid-map">
      {tiles.map(({ ch, x, y }) => (
        <Tile key={`${x},${y}`} ch={ch} x={x} y={y} flooded={ch === '~' || (flood !== null && ch === flood)} />
      ))}
      {tiles
        .filter((t) => t.ch === 'D')
        .map(({ x, y }) => (
          <g key="depot">
            <rect x={x * 10 + 1} y={y * 10 + 1} width="8" height="8" rx="1" fill="none" stroke="#fff" strokeWidth="0.6" strokeDasharray="1.5 1" />
            <text x={x * 10 + 5} y={y * 10 + 3.4} fontSize="2.6" textAnchor="middle" fill="#fff" fontWeight="800">
              DEPOT
            </text>
          </g>
        ))}
      {tiles
        .filter((t) => /[HWFM]/.test(t.ch))
        .map(({ ch, x, y }) => (
          <House key={`h${x},${y}`} x={x} y={y} need={ch} delivered={delivered.has(`${x},${y}`)} wrong={wrongDrops.has(`${x},${y}`)} />
        ))}
      {preview && <RouteLine path={preview.path} fail={preview.fail} size={size} />}
      <g
        className={s.truck}
        style={{ transform: `translate(${truck.x * 10 + 5}px, ${truck.y * 10 + 5}px) rotate(${ANGLE[truck.dir]}deg)` }}
        data-testid="truck"
        data-pos={`${truck.x},${truck.y},${truck.dir}`}
      >
        {/* Drawn pointing north; rotated to face `dir`. */}
        <rect x="-3" y="-1" width="6" height="5" rx="0.8" fill={crashed ? '#d63031' : '#E8950C'} stroke="#1d2433" strokeWidth="0.5" />
        <rect x="-2.4" y="-4" width="4.8" height="3.4" rx="0.8" fill="#fff" stroke="#1d2433" strokeWidth="0.5" />
        <path d="M0 -4.6 L1.6 -3 L-1.6 -3z" fill="#1d2433" />
        <circle cx="-3" cy="3" r="1" fill="#1d2433" />
        <circle cx="3" cy="3" r="1" fill="#1d2433" />
        <circle cx="-3" cy="-0.5" r="1" fill="#1d2433" />
        <circle cx="3" cy="-0.5" r="1" fill="#1d2433" />
      </g>
    </svg>
  );
});
