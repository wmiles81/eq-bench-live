/**
 * Slop detection: identifies overused AI-writing phrases in text.
 * No external dependencies — uses an embedded phrase list.
 */

/** Common AI slop phrases, categorized. */
export const SLOP_PHRASES: string[] = [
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

export interface SlopHit {
  phrase: string;
  count: number;
  positions: number[]; // character indices
}

export interface SlopResult {
  /** Slop index: hits per 1000 words. */
  slopIndex: number;
  totalHits: number;
  totalWords: number;
  hits: SlopHit[];
}

/**
 * Analyze text for slop phrases.
 */
export function detectSlop(
  text: string,
  customPhrases?: string[]
): SlopResult {
  const phrases = customPhrases || SLOP_PHRASES;
  const lowerText = text.toLowerCase();
  const words = text.split(/\s+/).filter(w => w.length > 0);
  const totalWords = words.length;

  const hits: SlopHit[] = [];

  for (const phrase of phrases) {
    const lowerPhrase = phrase.toLowerCase();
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

  return { slopIndex: round(slopIndex, 2), totalHits, totalWords, hits };
}

function round(n: number, d: number): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
