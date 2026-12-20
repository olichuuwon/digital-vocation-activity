import { TEAMS } from '../../content/finaleSchema';
import { cityHouses, litCount, MAP_H, MAP_W, pinSpot, PIN_SPOTS, pointAlong, ROADS_X, ROADS_Y, TRUCK_ROUTES, truckProgress } from './cityLayout';

describe('finale city layout', () => {
  const houses = cityHouses();

  it('packs houses inside the map, off the roads, each with its own light-up order', () => {
    expect(houses.length).toBeGreaterThan(60);
    for (const h of houses) {
      expect(h.x).toBeGreaterThanOrEqual(0);
      expect(h.y).toBeGreaterThanOrEqual(0);
      expect(h.x + h.w).toBeLessThanOrEqual(MAP_W);
      expect(h.y + h.h).toBeLessThanOrEqual(MAP_H);
      for (const rx of ROADS_X) expect(h.x + h.w <= rx - 5 || h.x >= rx + 5).toBe(true);
      for (const ry of ROADS_Y) expect(h.y + h.h <= ry - 5 || h.y >= ry + 5).toBe(true);
    }
    expect(new Set(houses.map((h) => h.order)).size).toBe(houses.length);
    expect(Math.min(...houses.map((h) => h.order))).toBe(0);
    // Same layout every time (the screenshot card looks the same for the same score).
    expect(cityHouses()).toEqual(houses);
  });

  it('lights the share of 1,200 the run reached', () => {
    expect(litCount(0, 100)).toBe(0);
    expect(litCount(600, 100)).toBe(50);
    expect(litCount(1200, 100)).toBe(100);
    expect(litCount(5000, 100)).toBe(100);
    expect(litCount(-5, 100)).toBe(0);
  });

  it('moves trucks along their road routes, depot first, end last', () => {
    for (const team of TEAMS) {
      const route = TRUCK_ROUTES[team];
      expect(pointAlong(route, 0)).toEqual(route[0]);
      expect(pointAlong(route, 1)).toEqual(route[route.length - 1]);
    }
    expect(pointAlong([[0, 0], [10, 0], [10, 10]], 0.75)).toEqual([10, 5]);
    expect(truckProgress(0, 0)).toBe(0);
    expect(truckProgress(1, 3)).toBe(1);
    // Trucks leave one after another.
    expect(truckProgress(0.2, 0)).toBeGreaterThan(truckProgress(0.2, 2));
  });

  it('spreads alert pins: alerts close in the deal land on different spots', () => {
    for (let i = 0; i < 20; i++) {
      const near = [pinSpot(i), pinSpot(i + 1), pinSpot(i + 2)].map((p) => p.join());
      expect(new Set(near).size).toBe(3);
    }
    for (const [x, y] of PIN_SPOTS) {
      expect(x).toBeGreaterThan(20);
      expect(x).toBeLessThan(MAP_W - 20);
      expect(y).toBeGreaterThan(20);
      expect(y).toBeLessThan(MAP_H - 20);
    }
  });
});
