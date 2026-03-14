/**
 * Slop detection: identifies overused AI-writing phrases in text.
 * Uses the comprehensive EQ-Bench phrase lists (1,000 unigrams + 200 bigrams + 200 trigrams).
 *
 * Source: https://github.com/EQ-bench/creative-writing-bench
 * Author: Samuel J Paech
 */

import { SLOP_UNIGRAMS, SLOP_BIGRAMS, SLOP_TRIGRAMS } from '../data/slopData';
import { SLOP_WEIGHTS } from '../data/slopWeights';

/** Our original curated multi-word phrases for backward compatibility. */
const CURATED_PHRASES: string[] = [
  // Emotional cliches
  'a wave of', 'a pang of', 'a surge of', 'a flicker of',
  'a rush of', 'a swell of', 'a knot of', 'a stab of',
  'a jolt of', 'a twinge of', 'a spark of',
  // Physical tells
  'breath caught', 'breath hitched', 'eyes widened',
  'jaw clenched', 'fists clenched', 'heart pounded',
  'blood ran cold', 'stomach dropped', 'pulse quickened',
  'shoulders tensed', 'lips parted',
  // Atmosphere
  'hung in the air', 'settled over', 'washed over',
  'crackled with', 'thick with tension', 'electric with',
  'pregnant pause', 'deafening silence',
  // Movement
  'let out a breath', 'released a breath',
  'drew a sharp breath', 'sucked in a breath',
  'squared their shoulders', 'straightened their spine',
  // Purple prose markers
  'tapestry of', 'symphony of', 'mosaic of', 'kaleidoscope of',
  'labyrinth of', 'cascade of', 'ocean of', 'sea of',
  // Transitions
  'in that moment', 'in this moment', 'at that moment',
  'something shifted', 'something stirred', 'something snapped',
  'the world seemed to', 'time seemed to',
  // Telling
  'couldn\'t help but', 'found themselves', 'felt a',
  'realized that', 'understood that', 'knew that',
  // Overwrought
  'seared into', 'etched into', 'burned into',
  'pierced through', 'cut through', 'sliced through',
  'sent shivers down', 'sent a chill down',
];

/** Merged phrase list: curated multi-word + upstream bigrams + trigrams. */
export const SLOP_PHRASES: string[] = (() => {
  const set = new Set<string>();
  // Add curated phrases
  for (const p of CURATED_PHRASES) { set.add(p.toLowerCase()); }
  // Add upstream bigrams and trigrams (multi-word only for phrase detection)
  for (const p of SLOP_BIGRAMS) { set.add(p.toLowerCase()); }
  for (const p of SLOP_TRIGRAMS) { set.add(p.toLowerCase()); }
  return Array.from(set).sort();
})();

/** Upstream single-word slop list for word-level analysis. */
export const SLOP_WORDS: Set<string> = new Set(
  SLOP_UNIGRAMS.map(w => w.toLowerCase())
);

/**
 * Get the probability weight for a slop word.
 * Higher = more indicative of AI writing. Falls back to 0.5 if not in weights map.
 */
function getSlopWeight(word: string): number {
  return SLOP_WEIGHTS.get(word.toLowerCase()) ?? 0.5;
}

export interface SlopHit {
  phrase: string;
  count: number;
  positions: number[]; // character indices
}

export interface SlopResult {
  /** Slop index: hits per 1000 words (multi-word phrases). */
  slopIndex: number;
  totalHits: number;
  totalWords: number;
  hits: SlopHit[];
  /** Slop word index: single slop words per 1000 words. */
  slopWordIndex: number;
  slopWordHits: number;
  /** Total combined: (phrase hits + word hits) per 1000 words. */
  combinedIndex: number;
}

/**
 * Analyze text for slop phrases and words.
 */
export function detectSlop(
  text: string,
  customPhrases?: string[]
): SlopResult {
  const phrases = customPhrases || SLOP_PHRASES;
  const lowerText = text.toLowerCase();
  const words = text.split(/\s+/).filter(w => w.length > 0);
  const totalWords = words.length;

  // --- Multi-word phrase detection ---
  const hits: SlopHit[] = [];

  for (const phrase of phrases) {
    const lowerPhrase = phrase.toLowerCase();
    // Skip single-word entries in phrase detection (handled separately)
    if (!lowerPhrase.includes(' ')) { continue; }
    const positions: number[] = [];
    let idx = 0;

    while (true) {
      idx = lowerText.indexOf(lowerPhrase, idx);
      if (idx === -1) { break; }
      positions.push(idx);
      idx += lowerPhrase.length;
    }

    if (positions.length > 0) {
      hits.push({ phrase, count: positions.length, positions });
    }
  }

  // Sort by count descending
  hits.sort((a, b) => b.count - a.count);

  const totalHits = hits.reduce((sum, h) => sum + h.count, 0);
  const slopIndex = totalWords > 0 ? (totalHits / totalWords) * 1000 : 0;

  // --- Single-word slop detection (probability-weighted) ---
  let slopWordScore = 0;
  let slopWordHits = 0;
  const lowerWords = words.map(w => w.toLowerCase().replace(/[^a-z']/g, ''));
  for (const w of lowerWords) {
    if (w.length > 2 && SLOP_WORDS.has(w)) {
      slopWordScore += getSlopWeight(w);
      slopWordHits++;
    }
  }
  const slopWordIndex = totalWords > 0 ? (slopWordScore / totalWords) * 1000 : 0;

  const combinedIndex = round(slopIndex + slopWordIndex, 2);

  return {
    slopIndex: round(slopIndex, 2),
    totalHits,
    totalWords,
    hits,
    slopWordIndex: round(slopWordIndex, 2),
    slopWordHits,
    combinedIndex,
  };
}

function round(n: number, d: number): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
