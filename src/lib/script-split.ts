import type { MotionType } from "../types/episode";
import type { PronunciationRule } from "../types/pronunciation";
import { applyPronunciationDictionary } from "./pronunciation";
import { CLAUSE_END, splitSentences } from "./subtitles";

/** Ρυθμός ελληνικής αφήγησης για την αρχική εκτίμηση διάρκειας, πριν φτιαχτεί ο ήχος. */
export const WORDS_PER_SECOND = 2.5;
export const DEFAULT_TARGET_SCENE_SECONDS = 6;
export const MIN_TARGET_SCENE_SECONDS = 3;
export const MAX_TARGET_SCENE_SECONDS = 20;
export const MAX_SCRIPT_LENGTH = 50_000;

/** Εναλλαγή κίνησης ανά σκηνή: ζουμ και pan εναλλάξ, ώστε διαδοχικές σκηνές να μη μοιάζουν. */
export const MOTION_CYCLE: readonly MotionType[] = [
  "zoom-in",
  "pan-right",
  "zoom-out",
  "pan-left",
];

const MAX_TITLE_WORDS = 6;
const MAX_TITLE_LENGTH = 80;

/** Η μικρότερη ενότητα που δεν σπάει ποτέ σε δύο σκηνές: μια πρόταση ή ένα κομμάτι της. */
export interface ScriptUnit {
  text: string;
  words: number;
  /** Πρώτη ενότητα παραγράφου. Στον τοπικό διαχωρισμό, σκηνή δεν περνά από παράγραφο σε παράγραφο. */
  paragraphStart: boolean;
}

export interface WordTargets {
  min: number;
  max: number;
}

export type ScriptSplitProvider = "anthropic" | "openai" | "local";

/** Η απάντηση του POST /api/script/split. */
export interface ScriptSplitResult {
  scenes: SceneDraft[];
  provider: ScriptSplitProvider;
  model?: string;
  /** Γιατί χρησιμοποιήθηκε ο τοπικός διαχωρισμός ενώ υπήρχε κλειδί LLM. */
  warning?: string;
}

export interface SceneDraft {
  title: string;
  narrationText: string;
  ttsText: string;
  motionType: MotionType;
  durationInSeconds: number;
}

/** 6 δευτερόλεπτα -> 15 λέξεις -> σκηνές των 12-18 λέξεων. */
export function getWordTargets(targetSeconds: number): WordTargets {
  const target = targetSeconds * WORDS_PER_SECOND;
  return {
    min: Math.max(4, Math.round(target * 0.8)),
    max: Math.max(6, Math.round(target * 1.2)),
  };
}

const countWords = (text: string) => text.split(/\s+/u).filter(Boolean).length;

/** Μεγάλη πρόταση -> ισομήκη κομμάτια έως maxWords, με προτίμηση σε κόμματα και άνω τελείες. */
function chunkWords(words: string[], maxWords: number): string[][] {
  if (words.length <= maxWords) return [words];
  const target = words.length / Math.ceil(words.length / maxWords);
  let bestBreak = Math.min(maxWords, words.length - 1);
  let bestCost = Number.POSITIVE_INFINITY;
  for (let size = 1; size <= Math.min(maxWords, words.length - 1); size++) {
    const bonus = CLAUSE_END.test(words[size - 1]) ? target * 0.4 : 0;
    const cost = Math.abs(size - target) - bonus;
    if (cost < bestCost) {
      bestCost = cost;
      bestBreak = size;
    }
  }
  return [
    words.slice(0, bestBreak),
    ...chunkWords(words.slice(bestBreak), maxWords),
  ];
}

export function splitScriptIntoUnits(
  script: string,
  maxWords: number,
): ScriptUnit[] {
  const units: ScriptUnit[] = [];
  const paragraphs = script
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/\s+/gu, " ").trim())
    .filter(Boolean);

  for (const paragraph of paragraphs) {
    let paragraphStart = true;
    for (const sentence of splitSentences(paragraph)) {
      for (const chunk of chunkWords(sentence, maxWords)) {
        units.push({
          text: chunk.join(" "),
          words: chunk.length,
          paragraphStart,
        });
        paragraphStart = false;
      }
    }
  }
  return units;
}

/** Επιστρέφει τον δείκτη της πρώτης ενότητας κάθε σκηνής. */
export function groupUnitsLocally(
  units: readonly ScriptUnit[],
  { min, max }: WordTargets,
): number[] {
  const starts: number[] = [];
  let words = 0;
  units.forEach((unit, index) => {
    const overflows = words + unit.words > max && words >= min / 2;
    if (index === 0 || (unit.paragraphStart && words > 0) || overflows) {
      starts.push(index);
      words = 0;
    }
    words += unit.words;
  });

  // Μια πολύ μικρή τελευταία σκηνή κολλά στην προηγούμενη, αν χωρά και είναι στην ίδια παράγραφο.
  if (starts.length > 1) {
    const last = starts[starts.length - 1];
    const previous = starts[starts.length - 2];
    const lastWords = sumWords(units, last, units.length);
    const previousWords = sumWords(units, previous, last);
    if (
      lastWords < min / 2 &&
      !units[last].paragraphStart &&
      previousWords + lastWords <= Math.round(max * 1.3)
    ) {
      starts.pop();
    }
  }
  return starts;
}

function sumWords(
  units: readonly ScriptUnit[],
  from: number,
  to: number,
): number {
  let total = 0;
  for (let i = from; i < to; i++) total += units[i].words;
  return total;
}

/** Αυτόματος τίτλος από τις πρώτες λέξεις, χωρίς σημεία στίξης στο τέλος. */
export function autoTitle(text: string): string {
  const words = text.split(/\s+/u).filter(Boolean);
  const head = words
    .slice(0, MAX_TITLE_WORDS)
    .join(" ")
    .replace(/[\s.,;:·!?…«»"'“”()–—-]+$/u, "")
    .replace(/^[«"“(]+/u, "")
    .slice(0, MAX_TITLE_LENGTH);
  return words.length > MAX_TITLE_WORDS ? `${head}…` : head;
}

export function cleanTitle(title: string, fallbackText: string): string {
  const trimmed = title
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/^["«“']+|["»”']+$/gu, "")
    .slice(0, MAX_TITLE_LENGTH);
  return trimmed || autoTitle(fallbackText);
}

/**
 * Σκηνές από τα σημεία έναρξης. Το κείμενο είναι πάντα το σενάριο αυτούσιο: εδώ μόνο
 * ενώνονται ενότητες, δεν γράφεται τίποτα από την αρχή.
 */
export function buildSceneDrafts(
  units: readonly ScriptUnit[],
  starts: readonly { index: number; title: string }[],
  rules: readonly PronunciationRule[],
): SceneDraft[] {
  return starts.map(({ index, title }, sceneIndex) => {
    const end = starts[sceneIndex + 1]?.index ?? units.length;
    const narrationText = units
      .slice(index, end)
      .map((unit) => unit.text)
      .join(" ");
    const words = countWords(narrationText);
    return {
      title: cleanTitle(title, narrationText),
      narrationText,
      ttsText: applyPronunciationDictionary(narrationText, rules),
      motionType: MOTION_CYCLE[sceneIndex % MOTION_CYCLE.length],
      durationInSeconds: Math.max(
        2,
        Math.round((words / WORDS_PER_SECOND) * 10) / 10,
      ),
    };
  });
}

/**
 * Κάνει έγκυρο ένα σχέδιο σκηνών (π.χ. από LLM): αγνοεί δείκτες εκτός ορίων και διπλούς,
 * εξασφαλίζει ότι η πρώτη σκηνή ξεκινά από την πρώτη ενότητα, και σπάει όποια σκηνή
 * βγήκε πολύ μεγαλύτερη από το όριο.
 */
export function normalizeScenePlan(
  units: readonly ScriptUnit[],
  plan: readonly { startUnit: number; title: string }[],
  targets: WordTargets,
): { index: number; title: string }[] {
  const titles = new Map<number, string>();
  for (const { startUnit, title } of plan) {
    const index = Math.round(startUnit) - 1;
    if (
      Number.isInteger(index) &&
      index >= 0 &&
      index < units.length &&
      !titles.has(index)
    ) {
      titles.set(index, title);
    }
  }
  if (!titles.has(0)) titles.set(0, "");
  const ordered = [...titles.keys()].sort((a, b) => a - b);

  const hardMax = Math.round(targets.max * 1.6);
  const result: { index: number; title: string }[] = [];
  ordered.forEach((start, position) => {
    const end = ordered[position + 1] ?? units.length;
    if (sumWords(units, start, end) <= hardMax || end - start === 1) {
      result.push({ index: start, title: titles.get(start) ?? "" });
      return;
    }
    const slice = units.slice(start, end).map((unit, i) => ({
      ...unit,
      paragraphStart: i === 0 ? true : unit.paragraphStart,
    }));
    groupUnitsLocally(slice, targets).forEach((offset, piece) => {
      result.push({
        index: start + offset,
        // Η πρώτη υπο-σκηνή κρατά τον τίτλο, οι υπόλοιπες παίρνουν αυτόματο.
        title: piece === 0 ? (titles.get(start) ?? "") : "",
      });
    });
  });
  return result;
}
