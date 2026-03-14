/**
 * Repetition analysis: detects overused words relative to English baselines.
 */

export interface RepetitionResult {
  /** Words that appear at significantly higher rates than typical English text. */
  overRepresented: OverusedWord[];
  /** Total unique words. */
  uniqueWords: number;
  /** Type/token ratio (lexical diversity). Closer to 1 = more diverse. */
  typeTokenRatio: number;
  /** Hapax legomena ratio (words used exactly once / total unique). */
  hapaxRatio: number;
}

export interface OverusedWord {
  word: string;
  count: number;
  frequency: number; // per 1000 words
  /** How many times more frequent than the English baseline. */
  overRepresentationFactor: number;
}

// Approximate English word frequencies per 1000 words (top common words).
// These are approximations from standard frequency lists.
const ENGLISH_BASELINE: Record<string, number> = {
  the: 70, be: 30, to: 28, of: 26, and: 25, a: 22, in: 20, that: 12,
  have: 10, i: 10, it: 9, for: 8, not: 8, on: 7, with: 7, he: 7,
  as: 6, you: 6, do: 5, at: 5, this: 5, but: 5, his: 5, by: 4,
  from: 4, they: 4, we: 4, say: 3, her: 3, she: 3, or: 3,
  an: 3, will: 3, my: 3, one: 3, all: 3, would: 3, there: 3,
  their: 3, what: 2, so: 2, up: 2, out: 2, if: 2, about: 2,
  who: 2, get: 2, which: 2, go: 2, me: 2, when: 2, make: 2,
  can: 2, like: 2, time: 2, no: 2, just: 2, him: 2, know: 2,
  take: 2, people: 1, into: 1, year: 1, your: 1, good: 1,
  some: 1, could: 1, them: 1, see: 1, other: 1, than: 1,
  then: 1, now: 1, look: 1, only: 1, come: 1, its: 1,
  over: 1, think: 1, also: 1, back: 1, after: 1, use: 1,
  two: 1, how: 1, our: 1, work: 1, first: 1, well: 1,
  way: 1, even: 1, new: 1, want: 1, because: 1, any: 1,
  these: 1, give: 1, day: 1, most: 1, us: 1,
};

/**
 * Analyze text for word repetition and over-representation.
 */
export function analyzeRepetition(
  text: string,
  opts: {
    /** Minimum word length to consider (skip articles etc). */
    minWordLength?: number;
    /** Minimum count to report. */
    minCount?: number;
    /** Minimum over-representation factor to report. */
    minFactor?: number;
  } = {}
): RepetitionResult {
  const { minWordLength = 4, minCount = 3, minFactor = 3.0 } = opts;

  const words = text.toLowerCase().match(/[a-z']+/g) || [];
  const totalWords = words.length;

  // Count frequencies
  const counts = new Map<string, number>();
  for (const w of words) {
    counts.set(w, (counts.get(w) || 0) + 1);
  }

  const uniqueWords = counts.size;
  const typeTokenRatio = totalWords > 0 ? round(uniqueWords / totalWords, 3) : 0;

  // Hapax legomena: words used exactly once
  let hapaxCount = 0;
  for (const c of counts.values()) {
    if (c === 1) { hapaxCount++; }
  }
  const hapaxRatio = uniqueWords > 0 ? round(hapaxCount / uniqueWords, 3) : 0;

  // Find over-represented words
  const overRepresented: OverusedWord[] = [];

  for (const [word, count] of counts) {
    if (word.length < minWordLength || count < minCount) { continue; }

    const freqPer1000 = (count / totalWords) * 1000;
    const baseline = ENGLISH_BASELINE[word] ?? 0.5; // Default baseline for uncommon words
    const factor = freqPer1000 / baseline;

    if (factor >= minFactor) {
      overRepresented.push({
        word,
        count,
        frequency: round(freqPer1000, 2),
        overRepresentationFactor: round(factor, 1),
      });
    }
  }

  // Sort by over-representation factor descending
  overRepresented.sort((a, b) => b.overRepresentationFactor - a.overRepresentationFactor);

  return { overRepresented, uniqueWords, typeTokenRatio, hapaxRatio };
}

function round(n: number, d: number): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
