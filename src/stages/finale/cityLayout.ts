// Finale city map geometry (§8.1 city reveal, §8.2 alert pins). Pure: no React, no DOM.
// Drawing layout, not level data: the numbers are SVG coordinates in a 320×200 viewBox.
import type { Team } from '../../content/finaleSchema';
import { clamp, MAX_FAMILIES } from '../../state/scoring';
import { mulberry32 } from '../data/logic';

export const MAP_W = 320;
export const MAP_H = 200;

export type Point = [number, number];

/** Road centre lines: two across, three down. */
export const ROADS_Y = [56, 140] as const;
export const ROADS_X = [64, 160, 256] as const;
const ROAD_HALF = 5;

/** The depot where every truck starts (left end of the top road). */
export const DEPOT: Point = [12, 56];

export interface House {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Order it lights up in (0 first): nearer the depot first, with a little scatter. */
  order: number;
}

const HOUSE_W = 14;
const HOUSE_H = 11;
const GAP = 6;
const MARGIN = 5;

/** Spans between roads along one axis. */
function spans(roads: readonly number[], size: number): [number, number][] {
  const edges = [0, ...roads.flatMap((r) => [r - ROAD_HALF, r + ROAD_HALF]), size];
  const out: [number, number][] = [];
  for (let k = 0; k < edges.length; k += 2) out.push([edges[k]!, edges[k + 1]!]);
  return out;
}

/** Houses packed into every block between the roads, in a fixed light-up order. */
export function cityHouses(): House[] {
  const raw: Omit<House, 'order'>[] = [];
  for (const [x0, x1] of spans(ROADS_X, MAP_W))
    for (const [y0, y1] of spans(ROADS_Y, MAP_H)) {
      const cols = Math.floor((x1 - x0 - 2 * MARGIN + GAP) / (HOUSE_W + GAP));
      const rows = Math.floor((y1 - y0 - 2 * MARGIN + GAP) / (HOUSE_H + GAP));
      // Centre the grid in its block.
      const ox = x0 + (x1 - x0 - (cols * HOUSE_W + (cols - 1) * GAP)) / 2;
      const oy = y0 + (y1 - y0 - (rows * HOUSE_H + (rows - 1) * GAP)) / 2;
      for (let c = 0; c < cols; c++)
        for (let r = 0; r < rows; r++) raw.push({ x: ox + c * (HOUSE_W + GAP), y: oy + r * (HOUSE_H + GAP), w: HOUSE_W, h: HOUSE_H });
    }
  const rng = mulberry32(2026);
  const keyed = raw.map((h, k) => ({ k, d: Math.hypot(h.x - DEPOT[0], h.y - DEPOT[1]) + rng() * 90 }));
  keyed.sort((a, b) => a.d - b.d);
  const order = new Map(keyed.map((x, n) => [x.k, n]));
  return raw.map((h, k) => ({ ...h, order: order.get(k)! }));
}

/** How many of `total` houses the families light: the share of the 1,200 the run reached. */
export function litCount(families: number, total: number): number {
  return Math.round(total * clamp(families / MAX_FAMILIES, 0, 1));
}

/** One truck per team, each along its own road route from the depot. */
export const TRUCK_ROUTES: Record<Team, Point[]> = {
  data: [DEPOT, [304, 56]],
  ai: [DEPOT, [64, 56], [64, 190]],
  logic: [DEPOT, [160, 56], [160, 140], [304, 140]],
  cloud: [DEPOT, [256, 56], [256, 190]],
};

/** A point `t` (0–1) of the way along a polyline. */
export function pointAlong(poly: readonly Point[], t: number): Point {
  if (poly.length === 1) return poly[0]!;
  const segs = poly.slice(1).map((p, k) => Math.hypot(p[0] - poly[k]![0], p[1] - poly[k]![1]));
  const total = segs.reduce((a, b) => a + b, 0);
  let d = clamp(t, 0, 1) * total;
  for (let k = 0; k < segs.length; k++) {
    const len = segs[k]!;
    if (d <= len || k === segs.length - 1) {
      const f = len === 0 ? 0 : Math.min(1, d / len);
      const a = poly[k]!;
      const b = poly[k + 1]!;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    d -= len;
  }
  return poly[poly.length - 1]!;
}

/** Each truck's share of the reveal: they leave the depot one after another. */
export function truckProgress(p: number, k: number): number {
  return clamp((p - k * 0.08) / 0.76, 0, 1);
}

/** Where alert pins can appear, spread over the city. */
export const PIN_SPOTS: Point[] = [
  [36, 26], [112, 30], [208, 24], [290, 30],
  [34, 100], [112, 98], [208, 102], [290, 98],
  [36, 172], [112, 172], [208, 172], [290, 172],
];

/** The pin spot for alert `i`: consecutive alerts land far apart. */
export function pinSpot(i: number): Point {
  return PIN_SPOTS[(i * 5) % PIN_SPOTS.length]!;
}
