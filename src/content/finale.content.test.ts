import finaleJson from './finale.json';
import finaleCopyJson from './finaleCopy.json';
import { finaleCopySchema, finaleFileSchema, TEAMS } from './finaleSchema';

describe('finale content', () => {
  it('finale.json and finaleCopy.json match their schemas', () => {
    const f = finaleFileSchema.safeParse(finaleJson);
    if (!f.success) console.error(f.error.issues);
    expect(f.success).toBe(true);
    const r = finaleCopySchema.safeParse(finaleCopyJson);
    if (!r.success) console.error(r.error.issues);
    expect(r.success).toBe(true);
  });

  it('copy covers every incident (standard and personal), rank and wrong pick', () => {
    const f = finaleFileSchema.parse(finaleJson);
    const c = finaleCopySchema.parse(finaleCopyJson);
    for (const i of [...f.incidents, ...f.runIncidents]) expect(c.incidents[i.id]).toBeDefined();
    for (const k of f.ranks) {
      expect(c.debrief.ranks[k.id]).toBeTruthy();
      expect(c.debrief.rankLines[k.id]).toBeTruthy();
    }
    // A funny consequence for every wrong team, for every right team.
    for (const right of TEAMS) for (const picked of TEAMS) if (picked !== right) expect(c.oops[right][picked]).toBeTruthy();
    // Personal incidents say the player's own number.
    for (const i of f.runIncidents) expect(c.incidents[i.id]!.why).toContain('{pct}');
  });

  it('personal incidents replace real, same-team incidents, one metric each', () => {
    const f = finaleFileSchema.parse(finaleJson);
    const ids = new Set([...f.incidents, ...f.runIncidents].map((i) => i.id));
    expect(ids.size).toBe(f.incidents.length + f.runIncidents.length);
    for (const r of f.runIncidents) {
      const gen = f.incidents.find((i) => i.id === r.replaces);
      expect(gen?.team).toBe(r.team);
    }
    expect(new Set(f.runIncidents.map((r) => r.metric)).size).toBe(f.runIncidents.length);
  });
});
