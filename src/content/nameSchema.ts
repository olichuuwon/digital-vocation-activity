import { z } from 'zod';
import blocklistJson from './blocklist.json';
import nameIdeasJson from './nameIdeas.json';

/*
 * Nickname content (spec §3.5.5): the word lists behind "Suggest a name" and the profanity
 * blocklist. Parsed at import, like src/content/index.ts, so bad content fails fast.
 */
const nameWord = z.string().regex(/^[A-Z][A-Za-z]+( [A-Z][A-Za-z]+)?$/);
export const generatedNamesSchema = z
  .object({ adjectives: z.array(nameWord).min(10), nouns: z.array(nameWord).min(10) })
  .refine((n) => new Set(n.adjectives).size === n.adjectives.length && new Set(n.nouns).size === n.nouns.length, {
    message: 'duplicate words',
  });

const term = z.string().regex(/^[a-z]{2,}$/, 'lower-case letters only');
export const blocklistSchema = z.object({
  _note: z.string().optional(),
  anywhere: z.array(term).min(1),
  words: z.array(term).min(1),
});

export const generatedNames = generatedNamesSchema.parse(nameIdeasJson);
export const blocklist = blocklistSchema.parse(blocklistJson);
