import blocklistJson from '../content/blocklist.json';
import nameIdeasJson from '../content/nameIdeas.json';
import { blocklistSchema, generatedNamesSchema } from '../content/nameSchema';
import { mulberry32 } from '../stages/data/logic';
import { allGeneratedNames, checkNickname, generateNames, isBlocked } from './moderation';

describe('moderation', () => {
  it.each([
    'fuck',
    'F U C K',
    'fuuuuck squad',
    'Sh1t Happens',
    '$hit',
    'Kan Ni Na',
    'KNN',
    'c b',
    'C.B.',
    'Pukimak',
    'ch33bye',
    'Lan Jiao Team',
    'Nabeh',
    'Big Cocks',
    'sohai',
    'Ass',
    'bitches',
    'fk',
    'FK Team',
    'fking crew',
    'fcuk',
    'mofo',
  ])('blocks %j', (name) => expect(isBlocked(name)).toBe(true));

  it.each([
    'Swift Kingfisher',
    'Grass Hoppers',
    'Peacock Power',
    'Class Act',
    'Snorkeling Squad',
    'Crisis Crew',
    'Thorny Otter',
    'Bass Boosters',
    'Cockatoo Crew',
    'Scrapers',
    'Team 404',
    'Kanbo', // not "kan"
  ])('allows %j', (name) => expect(isBlocked(name)).toBe(false));

  it('checks nicknames', () => {
    expect(checkNickname('')).toBe('empty');
    expect(checkNickname('   ')).toBe('empty');
    expect(checkNickname('A'.repeat(21))).toBe('tooLong');
    expect(checkNickname('A'.repeat(20))).toBeNull();
    expect(checkNickname('  Bold   Merlion ')).toBeNull();
    expect(checkNickname('Bold​Merlion')).toBe('blocked');
    expect(checkNickname('Holy shit')).toBe('blocked');
    // No numbers at all, including other scripts' digits.
    expect(checkNickname('Mei2')).toBe('digits');
    expect(checkNickname('Mei٣')).toBe('digits');
    expect(checkNickname('Mei')).toBeNull();
  });

  it('generates distinct, clean names that fit the limit', () => {
    const all = allGeneratedNames();
    expect(all.length).toBeGreaterThan(500);
    for (const n of all) {
      expect(n.length).toBeLessThanOrEqual(20);
      expect(isBlocked(n)).toBe(false);
    }
    const picks = generateNames(3, mulberry32(3));
    expect(new Set(picks).size).toBe(3);
    for (const p of picks) expect(all).toContain(p);
  });

  it('name content matches its schemas', () => {
    expect(generatedNamesSchema.safeParse(nameIdeasJson).success).toBe(true);
    const b = blocklistSchema.parse(blocklistJson);
    expect(new Set(b.anywhere).size).toBe(b.anywhere.length);
    expect(new Set(b.words).size).toBe(b.words.length);
  });
});
