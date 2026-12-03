import type {
  PronunciationRule,
  PronunciationRuleInput,
} from "../types/pronunciation";

export interface PronunciationSegment {
  text: string;
  /** Υπάρχει μόνο στα κομμάτια που άλλαξαν από κάποιον κανόνα. */
  rule?: PronunciationRule;
  /** Το αρχικό κείμενο του κομματιού, πριν την αντικατάσταση. */
  original?: string;
}

interface Match {
  start: number;
  end: number;
  rule: PronunciationRule;
  priority: number;
}

// Το \b της JavaScript ξέρει μόνο λατινικά, οπότε τα όρια λέξης ορίζονται με Unicode classes.
const WORD_CHAR = "[\\p{L}\\p{M}\\p{N}_]";
const LETTER_CHAR = "[\\p{L}\\p{M}_]";
const STARTS_WITH_DIGIT = /^\p{N}/u;
const STARTS_WITH_LETTER = /^\p{L}/u;
const ENDS_WITH_DIGIT = /\p{N}$/u;
const compiled = new WeakMap<PronunciationRule, RegExp>();

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getPattern(rule: PronunciationRule): RegExp {
  let pattern = compiled.get(rule);
  if (!pattern) {
    const term = rule.term.normalize("NFC");
    const body = escapeRegExp(term);
    // Μονάδες κολλητά σε αριθμό («200γρ.», «180°C») μετράνε ως ξεχωριστή λέξη. Όρος που
    // ξεκινά με ψηφίο όμως δεν ταιριάζει μέσα σε μεγαλύτερο αριθμό («1453» στο «14530»).
    const before = STARTS_WITH_DIGIT.test(term) ? WORD_CHAR : LETTER_CHAR;
    const source = rule.wholeWord
      ? `(?<!${before})${body}(?!${WORD_CHAR})`
      : body;
    // Το "u" με "i" κάνει σωστό case folding και στα ελληνικά (Σ/σ/ς, Ά/ά).
    pattern = new RegExp(source, rule.caseSensitive ? "gu" : "giu");
    compiled.set(rule, pattern);
  }
  return pattern;
}

/**
 * Βρίσκει όλες τις αντικαταστάσεις σε ένα πέρασμα. Όταν δύο κανόνες επικαλύπτονται κερδίζει
 * αυτός που ξεκινά νωρίτερα, μετά ο μακρύτερος (το «ChatGPT-4» πριν το «ChatGPT») και μετά
 * η σειρά στο λεξικό. Το αποτέλεσμα ενός κανόνα δεν ξαναπερνά από τους άλλους.
 */
function findMatches(
  text: string,
  rules: readonly PronunciationRule[],
): Match[] {
  const candidates: Match[] = [];
  rules.forEach((rule, priority) => {
    if (rule.term.trim() === "") return;
    for (const found of text.matchAll(getPattern(rule))) {
      candidates.push({
        start: found.index,
        end: found.index + found[0].length,
        rule,
        priority,
      });
    }
  });
  candidates.sort(
    (a, b) => a.start - b.start || b.end - a.end || a.priority - b.priority,
  );

  const chosen: Match[] = [];
  let cursor = 0;
  for (const candidate of candidates) {
    if (candidate.start < cursor) continue;
    chosen.push(candidate);
    cursor = candidate.end;
  }
  return chosen;
}

export function segmentByPronunciation(
  text: string,
  rules: readonly PronunciationRule[],
): PronunciationSegment[] {
  const normalized = text.normalize("NFC");
  const segments: PronunciationSegment[] = [];
  let cursor = 0;
  for (const match of findMatches(normalized, rules)) {
    if (match.start > cursor) {
      segments.push({ text: normalized.slice(cursor, match.start) });
    }
    // «200γρ.» -> «200 γραμμάρια», όχι «200γραμμάρια».
    const needsSpace =
      ENDS_WITH_DIGIT.test(normalized.slice(0, match.start)) &&
      STARTS_WITH_LETTER.test(match.rule.spokenForm);
    segments.push({
      text: (needsSpace ? " " : "") + match.rule.spokenForm,
      rule: match.rule,
      original: normalized.slice(match.start, match.end),
    });
    cursor = match.end;
  }
  if (cursor < normalized.length) {
    segments.push({ text: normalized.slice(cursor) });
  }
  return segments;
}

/** Το κείμενο όπως θα το διαβάσει το TTS. Οι υπότιτλοι δεν αλλάζουν ποτέ. */
export function applyPronunciationDictionary(
  text: string,
  rules: readonly PronunciationRule[],
): string {
  return segmentByPronunciation(text, rules)
    .map((segment) => segment.text)
    .join("");
}

/** Δύο κανόνες για τον ίδιο όρο θα συγκρούονταν, οπότε δεν επιτρέπονται. */
export function findDuplicateRule(
  rules: readonly PronunciationRule[],
  candidate: Pick<PronunciationRuleInput, "term" | "caseSensitive">,
  ignoreId?: string,
): PronunciationRule | undefined {
  const term = candidate.term.normalize("NFC");
  return rules.find((rule) => {
    if (rule.id === ignoreId) return false;
    const other = rule.term.normalize("NFC");
    if (other === term) return true;
    const eitherIgnoresCase = !rule.caseSensitive || !candidate.caseSensitive;
    return (
      eitherIgnoresCase &&
      other.toLocaleLowerCase("el") === term.toLocaleLowerCase("el")
    );
  });
}
