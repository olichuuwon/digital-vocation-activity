import { ICONS } from '../../components/icons';
import { TEAMS } from '../../content/finaleSchema';
import { cityHouses, DEPOT, litCount, MAP_H, MAP_W, pointAlong, ROADS_X, ROADS_Y, TRUCK_ROUTES, truckProgress } from './cityLayout';
import s from './finale.module.css';

const HOUSES = cityHouses();

/**
 * The finale city (§8.1, §8.2). Decorative: the families number next to it says the same in
 * words. `families` sets how many houses end up lit (share of 1,200); `progress` (0–1) is how far
 * the reveal has got: trucks drive out from the depot and houses light up behind them. Lit
 * houses get windows too, so lit vs dark never relies on colour alone.
 */
export function FinaleCity({
  families,
  progress = 1,
  trucks = progress,
  className,
}: {
  families: number;
  /** Share of the lit houses showing (the reveal animates it 0 → 1). */
  progress?: number;
  /** Where the trucks are along their routes (0 = depot, 1 = route end). */
  trucks?: number;
  className?: string;
}) {
  const lit = Math.floor(litCount(families, HOUSES.length) * Math.min(1, Math.max(0, progress)));
  return (
    <svg
      className={`${s.city} ${className ?? ''}`}
      viewBox={`0 0 ${MAP_W} ${MAP_H}`}
      aria-hidden="true"
      focusable="false"
      data-lit={lit}
    >
      <rect className={s.cityGround} x="0" y="0" width={MAP_W} height={MAP_H} rx="14" />
      <g className={s.cityRoad}>
        {ROADS_Y.map((y) => (
          <path key={`y${y}`} d={`M0 ${y} H${MAP_W}`} />
        ))}
        {ROADS_X.map((x) => (
          <path key={`x${x}`} d={`M${x} 0 V${MAP_H}`} />
        ))}
      </g>
      {HOUSES.map((h, k) => {
        const on = h.order < lit;
        return (
          <g key={k} className={on ? s.houseLit : s.houseDark}>
            <rect x={h.x} y={h.y} width={h.w} height={h.h} rx="2" />
            {on && <rect className={s.window} x={h.x + h.w / 2 - 2} y={h.y + 3} width="4" height="4" rx="1" />}
          </g>
        );
      })}
      <rect className={s.depot} x={DEPOT[0] - 9} y={DEPOT[1] - 9} width="18" height="18" rx="4" />
      <ICONS.box x={DEPOT[0] - 6} y={DEPOT[1] - 6} width="12" height="12" className={s.depotIcon} strokeWidth={2} />
      {TEAMS.map((team, k) => {
        const [x, y] = pointAlong(TRUCK_ROUTES[team], truckProgress(trucks, k));
        return (
          <g key={team} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
            <circle r="9" fill={`var(--${team})`} className={s.truck} />
            <ICONS.truck x={-5.5} y={-5.5} width="11" height="11" color={team === 'logic' ? '#1a1200' : '#fff'} strokeWidth={2.25} />
          </g>
        );
      })}
    </svg>
  );
}
