import { gameUrl, isHostPath, parseParams } from './params';

describe('parseParams', () => {
  it('returns defaults for an empty query', () => {
    expect(parseParams('')).toEqual({ debug: false, stage: null, relaxed: false });
  });

  it('ignores the retired ?mode= param', () => {
    expect(parseParams('?mode=full')).toEqual(parseParams(''));
  });

  it('accepts stages 0–5 only', () => {
    expect(parseParams('?stage=3').stage).toBe(3);
    expect(parseParams('?stage=0').stage).toBe(0);
    expect(parseParams('?stage=6').stage).toBeNull();
    expect(parseParams('?stage=2.5').stage).toBeNull();
    expect(parseParams('?stage=').stage).toBeNull();
  });

  it('reads debug and relaxed, and ignores the retired team params', () => {
    expect(parseParams('?debug=1&relaxed=true&fakePeers=3&join=K7QM')).toEqual({ debug: true, stage: null, relaxed: true });
  });
});

describe('isHostPath', () => {
  it('matches /host with or without a trailing slash', () => {
    expect(isHostPath('/host')).toBe(true);
    expect(isHostPath('/host/')).toBe(true);
    expect(isHostPath('/')).toBe(false);
    expect(isHostPath('/hosting')).toBe(false);
    expect(isHostPath('/x/host')).toBe(false);
  });

  it('respects a deploy sub-path', () => {
    expect(isHostPath('/ship-it/host', '/ship-it/')).toBe(true);
    expect(isHostPath('/host', '/ship-it/')).toBe(false);
  });
});

describe('gameUrl', () => {
  it('links to the game root', () => {
    expect(gameUrl('https://game.example', '/')).toBe('https://game.example/');
    expect(gameUrl('https://game.example', '/ship-it/')).toBe('https://game.example/ship-it/');
  });
});
