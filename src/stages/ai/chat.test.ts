import stage2CopyJson from '../../content/stage2Copy.json';
import stage2Json from '../../content/stage2.json';
import aiImagesJson from '../../content/aiImages.json';
import { aiImagesFileSchema, LABELS, stage2CopySchema, stage2FileSchema, type AuditItem } from '../../content/stage2Schema';
import {
  auditGuessLine,
  auditLinePool,
  auditReactionLine,
  confidenceBand,
  coveredLine,
  hashString,
  peekTier,
  pickAt,
} from './chat';
import { buildAuditSet, createAuditState, auditReducer, indexImages, isPredictionWrong, mulberry32 } from './logic';

const copy = stage2CopySchema.parse(stage2CopyJson);
const chat = copy.chat;
const stage2 = stage2FileSchema.parse(stage2Json);
const cfg = stage2.audit;
const byId = indexImages(aiImagesFileSchema.parse(aiImagesJson).images);
const words = (s: string) => s.trim().split(/\s+/).length;
const labelWords = (l: (typeof LABELS)[number]) => copy.labels[l].toLowerCase();

const item = (id: string, predicted: AuditItem['predicted'], confidence: number): AuditItem => ({
  id,
  imageId: 'ai01',
  predicted,
  confidence,
});

describe('chatty AI helpers', () => {
  it('hashString is stable and pickAt wraps (negative-safe)', () => {
    expect(hashString('au01')).toBe(hashString('au01'));
    expect(hashString('au01')).not.toBe(hashString('au02'));
    expect(pickAt(['a', 'b', 'c'], 4)).toBe('b');
    expect(pickAt(['a', 'b', 'c'], -1)).toBe('c');
    expect(() => pickAt([], 0)).toThrow();
  });

  it('confidence bands use the audit thresholds', () => {
    expect(confidenceBand(cfg.high, cfg)).toBe('high');
    expect(confidenceBand(cfg.high - 0.01, cfg)).toBe('mid');
    expect(confidenceBand(cfg.low, cfg)).toBe('mid');
    expect(confidenceBand(cfg.low - 0.01, cfg)).toBe('low');
  });

  it('the guess line says the real prediction and its real confidence', () => {
    const line = auditGuessLine(item('au01', 'tent', 0.92), chat, cfg);
    expect(auditLinePool('high', 'tent', chat).map((l) => l.replace('{thing}', chat.things.tent).replace('{pct}', '92'))).toContain(line);
    expect(line).not.toMatch(/\{\w+\}/);
    // Every line in every band, for every label: fully filled, short, and only names the prediction.
    for (const l of LABELS) {
      for (const [band, conf] of [
        ['high', 0.93],
        ['mid', 0.72],
        ['low', 0.47],
      ] as const) {
        for (let n = 0; n < 12; n++) {
          const it = item(`au${String(n).padStart(2, '0')}`, l, conf);
          expect(confidenceBand(conf, cfg)).toBe(band);
          const said = auditGuessLine(it, chat, cfg);
          expect(said).not.toMatch(/\{\w+\}/);
          expect(words(said)).toBeLessThanOrEqual(14);
          for (const other of LABELS) {
            if (other !== l) expect(said.toLowerCase()).not.toContain(labelWords(other));
          }
        }
      }
    }
  });

  it('lines mentioning a % always use the item’s own confidence', () => {
    for (let n = 0; n < 20; n++) {
      const it = item(`au${String(n).padStart(2, '0')}`, 'generator', 0.66);
      const said = auditGuessLine(it, chat, cfg);
      const m = said.match(/(\d+)%/);
      if (m) expect(m[1]).toBe('66');
    }
  });

  it('never depends on whether the prediction is right: same item, same line', () => {
    // auditGuessLine takes no image, so a right and a wrong prediction with the same id, label and
    // confidence say exactly the same thing. Check over real dealt sets too.
    for (let seed = 1; seed <= 50; seed++) {
      const set = buildAuditSet(cfg.pool, byId, cfg, mulberry32(seed));
      for (const it of set) {
        const said = auditGuessLine(it, chat, cfg);
        const truth = byId.get(it.imageId)!.label;
        if (isPredictionWrong(it, byId)) expect(said.toLowerCase()).not.toContain(labelWords(truth));
      }
    }
  });

  it('confident-but-wrong happens: the high-confidence wrong item still sounds sure', () => {
    const set = buildAuditSet(cfg.pool, byId, cfg, mulberry32(7));
    const sureWrong = set.find((it) => isPredictionWrong(it, byId) && it.confidence >= cfg.high)!;
    expect(auditLinePool('high', sureWrong.predicted, chat)).toContain(chat.audit.quips[sureWrong.predicted]);
    expect(confidenceBand(sureWrong.confidence, cfg)).toBe('high');
  });

  it('reactions match the outcome and are picked by index', () => {
    expect(auditReactionLine('caught', 0, chat)).toBe(chat.reactions.caught[0]);
    expect(auditReactionLine('trusted', 0, chat)).toBe(chat.reactions.trusted[0]);
    expect(auditReactionLine('caught', chat.reactions.caught.length, chat)).toBe(chat.reactions.caught[0]);
    for (const kind of ['caught', 'trusted', 'missed', 'falseFlag'] as const)
      for (const l of chat.reactions[kind]) expect(words(l)).toBeLessThanOrEqual(12);
  });

  it('a full audit run gives a reaction per verdict (deterministic)', () => {
    const set = buildAuditSet(cfg.pool, byId, cfg, mulberry32(3));
    let st = createAuditState(set, byId);
    const said: string[] = [];
    while (!st.done) {
      st = auditReducer(st, { type: 'judge', verdict: st.wrong[st.index] ? 'flag' : 'right' });
      const r = st.results[st.results.length - 1]!;
      said.push(auditReactionLine(r.kind, st.results.length - 1, chat));
      expect(chat.reactions[r.kind]).toContain(said[said.length - 1]);
    }
    expect(said).toHaveLength(cfg.count);
  });
});

describe('Covered Up chatter', () => {
  it('peek tiers follow how much of the picture is showing', () => {
    expect(peekTier(0, 16)).toBe(0);
    expect(peekTier(4, 16)).toBe(0);
    expect(peekTier(5, 16)).toBe(1);
    expect(peekTier(9, 16)).toBe(1);
    expect(peekTier(10, 16)).toBe(2);
    expect(peekTier(15, 16)).toBe(2);
    expect(peekTier(16, 16)).toBe(3);
  });

  it('lines change by tier and miss count, never per tile within a tier', () => {
    const a = coveredLine({ shown: 1, total: 16, wrongGuesses: 0 }, 0, chat);
    const b = coveredLine({ shown: 4, total: 16, wrongGuesses: 0 }, 0, chat);
    expect(a).toBe(b);
    expect(chat.covered.peek[0]).toContain(a);
    expect(coveredLine({ shown: 16, total: 16, wrongGuesses: 0 }, 1, chat)).toBe(pickAt(chat.covered.peek[3], 1));
    expect(coveredLine({ shown: 3, total: 16, wrongGuesses: 1 }, 0, chat)).toBe(chat.covered.wrong[0]);
    expect(coveredLine({ shown: 3, total: 16, wrongGuesses: 2 }, 0, chat)).toBe(chat.covered.wrong[1]);
    expect(coveredLine({ shown: 3, total: 16, wrongGuesses: 5 }, 0, chat)).toBe(chat.covered.wrong[2]);
  });

  it('never names a label or uses a placeholder, so it can’t give the answer away', () => {
    const all = [...chat.covered.peek.flat(), ...chat.covered.wrong];
    for (const line of all) {
      expect(line).not.toMatch(/\{\w+\}/);
      for (const l of LABELS) expect(line.toLowerCase()).not.toContain(labelWords(l));
    }
  });
});
