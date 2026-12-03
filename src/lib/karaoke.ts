// Χρονισμός λέξεων για τους υπότιτλους «pop-karaoke» (CapCut / Shorts): 2–4 λέξεις τη φορά και
// τονισμός της λέξης που ακούγεται. Δεν υπάρχουν word timestamps από το TTS, οπότε ο χρόνος
// μοιράζεται αναλογικά με το μήκος κάθε λέξης και τις παύσεις της στίξης μέσα στα speechFrames.
import {
  CLAUSE_END,
  isSentenceEnd,
  SENTENCE_PAUSE_WEIGHT,
  splitSentences,
} from "./subtitles";

export const KARAOKE_MIN_WORDS = 2;
export const KARAOKE_MAX_WORDS = 4;
/** Η μικρότερη παύση μετά από κόμμα, άνω τελεία ή παύλα. */
const CLAUSE_PAUSE_WEIGHT = 3;

export interface KaraokeWord {
  text: string;
  startFrame: number;
  /** Το πρώτο frame που η λέξη δεν είναι πια ενεργή. */
  endFrame: number;
}

export interface KaraokeChunk {
  words: KaraokeWord[];
  startFrame: number;
  endFrame: number;
}

export interface KaraokeOptions {
  /** Μέγιστοι χαρακτήρες ανά ομάδα, ώστε να χωρά σε 1–2 γραμμές με μεγάλα γράμματα. */
  maxChars: number;
  minWords?: number;
  maxWords?: number;
}

/** Πόσο «κρατά» μια λέξη στην εκφώνηση: τα γράμματά της και η παύση μετά από στίξη. */
export function getWordWeight(word: string): number {
  const letters = word.replace(/[^\p{L}\p{N}]/gu, "").length;
  const pause = isSentenceEnd(word)
    ? SENTENCE_PAUSE_WEIGHT
    : CLAUSE_END.test(word)
      ? CLAUSE_PAUSE_WEIGHT
      : 0;
  return Math.max(2, letters) + 1 + pause;
}

/** Φράσεις μιας πρότασης: σπάει μετά από κόμμα, άνω τελεία ή παύλα. */
function splitPhrases(sentence: readonly string[]): string[][] {
  const phrases: string[][] = [];
  let current: string[] = [];
  for (const word of sentence) {
    current.push(word);
    if (CLAUSE_END.test(word)) {
      phrases.push(current);
      current = [];
    }
  }
  if (current.length > 0) phrases.push(current);
  return phrases;
}

function splitEvenly(words: readonly string[], count: number): string[][] {
  const base = Math.floor(words.length / count);
  const extra = words.length % count;
  const groups: string[][] = [];
  let index = 0;
  for (let i = 0; i < count; i++) {
    const size = base + (i < extra ? 1 : 0);
    groups.push(words.slice(index, index + size));
    index += size;
  }
  return groups;
}

/** Ισομερείς ομάδες έως maxWords λέξεων, που η καθεμιά χωρά στους maxChars (εκτός από μία πολύ μεγάλη λέξη). */
function balance(
  words: readonly string[],
  maxWords: number,
  maxChars: number,
): string[][] {
  for (
    let count = Math.ceil(words.length / maxWords);
    count < words.length;
    count++
  ) {
    const groups = splitEvenly(words, count);
    if (groups.every((g) => g.length === 1 || g.join(" ").length <= maxChars))
      return groups;
  }
  return words.map((word) => [word]);
}

/**
 * Ομάδες των 2–4 λέξεων. Μια ομάδα δεν περνά ποτέ σε άλλη πρόταση και προτιμά να κλείνει στη
 * στίξη. Μία λέξη μένει μόνη μόνο αν είναι ολόκληρη πρόταση («Ναι!») ή δεν χωρά πουθενά αλλού.
 */
export function chunkKaraokeWords(
  text: string,
  {
    maxChars,
    minWords = KARAOKE_MIN_WORDS,
    maxWords = KARAOKE_MAX_WORDS,
  }: KaraokeOptions,
): string[][] {
  const fits = (a: readonly string[], b: readonly string[]) =>
    a.length + b.length <= maxWords &&
    [...a, ...b].join(" ").length <= maxChars;

  const chunks: string[][] = [];
  for (const sentence of splitSentences(text)) {
    const inSentence: string[][] = [];
    for (const phrase of splitPhrases(sentence)) {
      for (const balanced of balance(phrase, maxWords, maxChars)) {
        let group = balanced;
        const last = inSentence.at(-1);
        if (last && (last.length < minWords || group.length < minWords)) {
          if (fits(last, group)) {
            last.push(...group);
            continue;
          }
          // Δεν χωρούν μαζί: μετακινούνται λέξεις, ώστε καμία ομάδα να μη μείνει με μία λέξη.
          if (last.length < minWords) {
            const need = minWords - last.length;
            if (
              group.length - need >= minWords &&
              fits(last, group.slice(0, need))
            ) {
              last.push(...group.slice(0, need));
              group = group.slice(need);
            }
          } else {
            const need = minWords - group.length;
            const moved = last.slice(-need);
            if (
              last.length - need >= minWords &&
              [...moved, ...group].join(" ").length <= maxChars
            ) {
              last.splice(-need);
              group = [...moved, ...group];
            }
          }
        }
        inSentence.push(group);
      }
    }
    chunks.push(...inSentence);
  }
  return chunks;
}

/**
 * Κάθε λέξη παίρνει frames ανάλογα με το βάρος της μέσα στα speechFrames. Οι ομάδες είναι
 * συνεχόμενες, χωρίς κενά, και η τελευταία μένει στην οθόνη μέχρι το τέλος της σκηνής.
 */
export function buildKaraokeChunks({
  text,
  speechFrames,
  sceneFrames,
  ...options
}: KaraokeOptions & {
  text: string;
  speechFrames: number;
  sceneFrames: number;
}): KaraokeChunk[] {
  const groups = chunkKaraokeWords(text, options);
  const weights = groups.flat().map(getWordWeight);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total === 0) return [];

  let elapsed = 0;
  let index = 0;
  return groups.map((group) => {
    const words = group.map((wordText) => {
      const startFrame = Math.round((elapsed / total) * speechFrames);
      elapsed += weights[index];
      index += 1;
      const endFrame =
        index === weights.length
          ? Math.max(sceneFrames, startFrame + 1)
          : Math.round((elapsed / total) * speechFrames);
      return { text: wordText, startFrame, endFrame };
    });
    return {
      words,
      startFrame: words[0].startFrame,
      endFrame: words[words.length - 1].endFrame,
    };
  });
}

/** Η ομάδα στην οθόνη και ποια λέξη της ακούγεται, ή null πριν/μετά τον λόγο. */
export function findKaraokeFrame(
  chunks: readonly KaraokeChunk[],
  frame: number,
): { chunk: KaraokeChunk; activeIndex: number } | null {
  const chunk = chunks.find((c) => frame >= c.startFrame && frame < c.endFrame);
  if (!chunk) return null;
  return {
    chunk,
    activeIndex: chunk.words.findIndex(
      (word) => frame >= word.startFrame && frame < word.endFrame,
    ),
  };
}
