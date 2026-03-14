/**
 * Text complexity analysis.
 * Implements syllable counting (CMU dict + heuristic fallback)
 * and Flesch-Kincaid readability metrics.
 */

import { CMU_SYLLABLES } from '../data/cmuDict';

export interface ComplexityResult {
  /** Flesch-Kincaid grade level. */
  gradeLevel: number;
  /** Flesch reading ease score (0–100, higher = easier). */
  readingEase: number;
  /** Percentage of words with ≥3 syllables. */
  complexWordPct: number;
  /** Combined complexity index (0–100, higher = more complex). */
  complexityIndex: number;
  /** Basic stats. */
  stats: {
    words: number;
    sentences: number;
    syllables: number;
    avgWordsPerSentence: number;
    avgSyllablesPerWord: number;
  };
}

/**
 * Analyze text complexity.
 */
export function analyzeComplexity(text: string): ComplexityResult {
  const sentences = splitSentences(text);
  const words = text.split(/\s+/).filter(w => /[a-zA-Z]/.test(w));

  const sentenceCount = Math.max(sentences.length, 1);
  const wordCount = Math.max(words.length, 1);

  let totalSyllables = 0;
  let complexWords = 0;

  for (const word of words) {
    const s = countSyllables(word);
    totalSyllables += s;
    if (s >= 3) { complexWords++; }
  }

  const avgWordsPerSentence = wordCount / sentenceCount;
  const avgSyllablesPerWord = totalSyllables / wordCount;

  // Flesch-Kincaid Grade Level
  const gradeLevel = round(
    0.39 * avgWordsPerSentence + 11.8 * avgSyllablesPerWord - 15.59, 1
  );

  // Flesch Reading Ease
  const readingEase = round(
    206.835 - 1.015 * avgWordsPerSentence - 84.6 * avgSyllablesPerWord, 1
  );

  const complexWordPct = round((complexWords / wordCount) * 100, 1);

  // Combined index: blend grade level and complex word percentage
  // Normalized to 0–100 where 100 is maximally complex
  const normalizedGrade = Math.min(gradeLevel / 20, 1) * 100;
  const complexityIndex = round((normalizedGrade * 0.6 + complexWordPct * 0.4), 1);

  return {
    gradeLevel: Math.max(0, gradeLevel),
    readingEase: Math.max(0, Math.min(100, readingEase)),
    complexWordPct,
    complexityIndex: Math.max(0, Math.min(100, complexityIndex)),
    stats: {
      words: wordCount,
      sentences: sentenceCount,
      syllables: totalSyllables,
      avgWordsPerSentence: round(avgWordsPerSentence, 1),
      avgSyllablesPerWord: round(avgSyllablesPerWord, 2),
    },
  };
}

/**
 * Count syllables in a word.
 * Uses CMU Pronouncing Dictionary (30K words) with heuristic fallback.
 * Matches upstream's NLTK cmudict.dict() approach.
 */
function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (w.length <= 2) { return 1; }

  // CMU dictionary lookup (accurate for 30K common words)
  const cmuCount = CMU_SYLLABLES.get(w);
  if (cmuCount !== undefined) { return cmuCount; }

  // Heuristic fallback for words not in CMU dict
  let adjusted = w;
  if (adjusted.endsWith('e') && !adjusted.endsWith('le')) {
    adjusted = adjusted.slice(0, -1);
  }

  const matches = adjusted.match(/[aeiouy]+/g);
  let count = matches ? matches.length : 1;

  if (w.endsWith('le') && w.length > 2 && !/[aeiouy]/.test(w[w.length - 3])) {
    count++;
  }
  if (w.endsWith('ed') && !w.endsWith('ted') && !w.endsWith('ded')) {
    count = Math.max(count - 1, 1);
  }
  if (w.endsWith('es') && !w.endsWith('ses') && !w.endsWith('zes')) {
    count = Math.max(count - 1, 1);
  }

  return Math.max(count, 1);
}

/** Split text into sentences using period/question/exclamation boundaries. */
function splitSentences(text: string): string[] {
  return text
    .split(/[.!?]+/)
    .map(s => s.trim())
    .filter(s => s.length > 0 && /[a-zA-Z]/.test(s));
}

function round(n: number, d: number): number {
  const f = Math.pow(10, d);
  return Math.round(n * f) / f;
}
