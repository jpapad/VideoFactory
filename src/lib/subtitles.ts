export interface SubtitleCue {
  text: string;
  startFrame: number;
  endFrame: number;
}

/** Σύντομα «κρατήματα» της φωνής στο τέλος πρότασης, εκφρασμένα σε χαρακτήρες. */
export const SENTENCE_PAUSE_WEIGHT = 8;

export const SENTENCE_END = /[.!?;·…]["'»”’)]*$/u;
export const CLAUSE_END = /[,:–—.!?;·…]["'»”’)]*$/u;
/** π.Χ. / μ.Χ. / κ.ά. / κ.λπ. — η τελεία εδώ δεν κλείνει πρόταση. */
const ABBREVIATION = /^["'«“(]*\p{L}\.\p{L}{1,3}\.["'»”’)]*$/u;

export function isSentenceEnd(word: string): boolean {
  return SENTENCE_END.test(word) && !ABBREVIATION.test(word);
}

/** Λέξεις ανά πρόταση. Το «;» και το «·» κλείνουν πρόταση, οι συντομογραφίες (π.Χ.) όχι. */
export function splitSentences(text: string): string[][] {
  const sentences: string[][] = [];
  let current: string[] = [];
  for (const word of text.split(/\s+/u).filter(Boolean)) {
    current.push(word);
    if (isSentenceEnd(word)) {
      sentences.push(current);
      current = [];
    }
  }
  if (current.length > 0) sentences.push(current);
  return sentences;
}

const lengthOf = (words: string[]) => words.join(" ").length;

/** Σπάει μια μεγάλη πρόταση σε ισορροπημένα κομμάτια, με προτίμηση στα σημεία στίξης. */
function splitLongSentence(words: string[], maxChars: number): string[] {
  const total = lengthOf(words);
  if (total <= maxChars || words.length === 1) return [words.join(" ")];

  const target = total / Math.ceil(total / maxChars);
  let bestBreak = 1;
  let bestCost = Number.POSITIVE_INFINITY;
  let length = 0;
  for (let i = 1; i < words.length; i++) {
    length += words[i - 1].length + (i > 1 ? 1 : 0);
    if (length > maxChars) break;
    const punctuationBonus = CLAUSE_END.test(words[i - 1]) ? target * 0.35 : 0;
    const cost = Math.abs(length - target) - punctuationBonus;
    if (cost < bestCost) {
      bestCost = cost;
      bestBreak = i;
    }
  }
  return [
    words.slice(0, bestBreak).join(" "),
    ...splitLongSentence(words.slice(bestBreak), maxChars),
  ];
}

export function splitIntoCueTexts(text: string, maxChars: number): string[] {
  const cues: string[] = [];
  for (const sentence of splitSentences(text)) {
    const previous = cues.at(-1);
    const joined = sentence.join(" ");
    // Πολύ μικρές προτάσεις («Ναι!») μένουν μαζί με την προηγούμενη, αλλιώς αναβοσβήνουν.
    if (
      previous !== undefined &&
      previous.length + 1 + joined.length <= maxChars
    ) {
      cues[cues.length - 1] = `${previous} ${joined}`;
    } else {
      cues.push(...splitLongSentence(sentence, maxChars));
    }
  }
  return cues;
}

function wrapGreedy(words: string[], width: number): string[] {
  const lines: string[] = [];
  for (const word of words) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= width) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  return lines;
}

/**
 * Σπάει έναν υπότιτλο σε όσο γίνεται ισομήκεις γραμμές. Γίνεται εδώ και όχι με
 * text-wrap: balance, γιατί το CSS αφήνει το πλαίσιο στο πλάτος της πιο μεγάλης γραμμής
 * πριν την εξισορρόπηση.
 */
export function balanceLines(text: string, charsPerLine: number): string[] {
  const words = text.split(" ");
  const lineCount = Math.ceil(text.length / charsPerLine);
  let width = Math.ceil(text.length / lineCount);
  let lines = wrapGreedy(words, width);
  while (lines.length > lineCount && width < text.length) {
    width += 1;
    lines = wrapGreedy(words, width);
  }
  return lines;
}

/**
 * Μοιράζει τους υπότιτλους αναλογικά με το μήκος τους μέσα στα speechFrames.
 * Ο τελευταίος μένει στην οθόνη μέχρι το τέλος της σκηνής.
 */
export function buildSubtitleCues({
  text,
  maxChars,
  speechFrames,
  sceneFrames,
}: {
  text: string;
  maxChars: number;
  speechFrames: number;
  sceneFrames: number;
}): SubtitleCue[] {
  const texts = splitIntoCueTexts(text, maxChars);
  const weights = texts.map(
    (t) => t.length + (SENTENCE_END.test(t) ? SENTENCE_PAUSE_WEIGHT : 0),
  );
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  let elapsed = 0;
  return texts.map((cueText, index) => {
    const startFrame = Math.round((elapsed / totalWeight) * speechFrames);
    elapsed += weights[index];
    const endFrame =
      index === texts.length - 1
        ? sceneFrames
        : Math.round((elapsed / totalWeight) * speechFrames);
    return { text: cueText, startFrame, endFrame };
  });
}
