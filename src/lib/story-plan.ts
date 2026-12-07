// Στόχος διάρκειας και Δομή αφήγησης (Blueprint) για τη Δημιουργία από Ιδέα. Χωρίς Remotion και
// χωρίς server: το χρησιμοποιούν το modal (Master Prompt) και το /api/episode/generate.
import type {
  ChannelPreset,
  DurationTargetId,
  StoryBlueprint,
} from "../types/episode";
import { WORDS_PER_SECOND } from "./script-split";

export const DURATION_TARGET_IDS = [
  "short-45s",
  "extended-90s",
  "minidoc-4m",
  "full-8m",
] as const satisfies readonly DurationTargetId[];

export interface DurationTarget {
  id: DurationTargetId;
  label: string;
  /** Το εύρος όπως το βλέπει ο χρήστης, π.χ. «30–45 δευτ.». */
  rangeLabel: string;
  minSeconds: number;
  maxSeconds: number;
  /** Οι σκηνές που προτείνονται για αυτή τη διάρκεια. */
  sceneCount: number;
}

export const DURATION_TARGETS: Record<DurationTargetId, DurationTarget> = {
  "short-45s": {
    id: "short-45s",
    label: "Short",
    rangeLabel: "30–45 δευτ.",
    minSeconds: 30,
    maxSeconds: 45,
    sceneCount: 6,
  },
  "extended-90s": {
    id: "extended-90s",
    label: "Extended Short",
    rangeLabel: "60–90 δευτ.",
    minSeconds: 60,
    maxSeconds: 90,
    sceneCount: 9,
  },
  "minidoc-4m": {
    id: "minidoc-4m",
    label: "Mini-Doc",
    rangeLabel: "3–5 λεπτά",
    minSeconds: 180,
    maxSeconds: 300,
    sceneCount: 18,
  },
  "full-8m": {
    id: "full-8m",
    label: "Full Video",
    rangeLabel: "8–10 λεπτά",
    minSeconds: 480,
    maxSeconds: 600,
    sceneCount: 36,
  },
};

/** «Short (30–45 δευτ. • ~6 σκηνές)», για τις επιλογές του modal. */
export function describeDurationTarget(id: DurationTargetId): string {
  const target = DURATION_TARGETS[id];
  return `${target.label} (${target.rangeLabel} • ~${target.sceneCount} σκηνές)`;
}

/**
 * Η προτεινόμενη διάρκεια για ένα κανάλι: τα κάθετα (9:16) είναι Shorts, τα οριζόντια
 * Extended. Ένα κανάλι με λίγες προτεινόμενες σκηνές (≤ 6) μένει Short.
 */
export function defaultDurationTarget(preset: ChannelPreset): DurationTargetId {
  if (preset.aspectRatio === "9:16") return "short-45s";
  if (preset.defaultSceneCount !== undefined && preset.defaultSceneCount <= 6) {
    return "short-45s";
  }
  return "extended-90s";
}

export interface WordBudget {
  totalMin: number;
  totalMax: number;
  perSceneMin: number;
  perSceneMax: number;
}

/** Πόσες λέξεις χρειάζονται για τη διάρκεια, συνολικά και ανά σκηνή (2,5 λέξεις/δευτ.). */
export function getWordBudget(
  id: DurationTargetId,
  sceneCount: number,
): WordBudget {
  const target = DURATION_TARGETS[id];
  const scenes = Math.max(1, sceneCount);
  const totalMin = Math.round(target.minSeconds * WORDS_PER_SECOND);
  const totalMax = Math.round(target.maxSeconds * WORDS_PER_SECOND);
  const perSceneMin = Math.max(5, Math.round(totalMin / scenes));
  return {
    totalMin,
    totalMax,
    perSceneMin,
    perSceneMax: Math.max(perSceneMin + 2, Math.round(totalMax / scenes)),
  };
}

// --- Blueprints

export const STORY_BLUEPRINTS = [
  "auto",
  "fairytale",
  "myth-vs-truth",
  "fact-explainer",
  "recipe-steps",
] as const satisfies readonly StoryBlueprint[];

/** Οι δομές που μπορεί να προτείνει το LLM (όλες εκτός από το «auto»). */
export const CONCRETE_BLUEPRINTS = [
  "fairytale",
  "myth-vs-truth",
  "fact-explainer",
  "recipe-steps",
] as const satisfies readonly Exclude<StoryBlueprint, "auto">[];

export interface StoryBeat {
  /** Ελληνικά, για την προεπισκόπηση της δομής στο modal. */
  label: string;
  /** Αγγλικά, για το prompt. */
  instruction: string;
  /** Πόσο «βάρος» έχει στον καταμερισμό των σκηνών. */
  weight: number;
  /** Το πολύ τόσες σκηνές, όσο μεγάλο κι αν είναι το βίντεο. */
  maxScenes?: number;
}

export interface BlueprintInfo {
  id: StoryBlueprint;
  label: string;
  description: string;
  beats: readonly StoryBeat[];
  /** Οδηγίες για κάρτες και ύφος που ισχύουν μόνο σε αυτή τη δομή. */
  guidance: string;
}

export const BLUEPRINTS: Record<StoryBlueprint, BlueprintInfo> = {
  auto: {
    id: "auto",
    label: "Αυτόματα από το κανάλι",
    description:
      "Ακολουθεί τη δομή και το ύφος που ορίζει το κανάλι (persona σεναρίου).",
    beats: [],
    guidance: "",
  },
  fairytale: {
    id: "fairytale",
    label: "Παραμύθι / Κλασική Ιστορία",
    description:
      "Αρχή, ήρωες, δοκιμασία, ανατροπή/λύτρωση και ηθικό δίδαγμα.",
    beats: [
      {
        label: "Αρχή",
        instruction:
          'Opening: "Once upon a time" — the world of the story and the main hero, drawn in one vivid image.',
        weight: 2,
      },
      {
        label: "Ήρωες",
        instruction:
          "Heroes: who the hero is, what they long for, and the other key characters (friends, villain).",
        weight: 2,
      },
      {
        label: "Δοκιμασία",
        instruction:
          "Trial: the danger, the villain's plan or the hard test, rising tension scene by scene.",
        weight: 3,
      },
      {
        label: "Ανατροπή / Λύτρωση",
        instruction:
          "Twist and redemption: the turning point and how goodness, courage or wit wins.",
        weight: 2,
      },
      {
        label: "Ηθικό δίδαγμα",
        instruction:
          "Moral: the lesson of the story in one warm, simple sentence the viewer remembers.",
        weight: 1,
        maxScenes: 2,
      },
    ],
    guidance: `- This is a classic tale or story. When it is a well-known tale, retell it faithfully (names, order of events) in a warm storyteller voice, suitable for children; soften frightening moments without changing the plot.
- The moral scene may use "fact-callout": heading = the moral in at most 10 words, subheading "Το δίδαγμα".`,
  },
  "myth-vs-truth": {
    id: "myth-vs-truth",
    label: "Μύθος vs Αλήθεια",
    description:
      "Ανατρεπτικό hook, πλαίσιο, αποκάλυψη της αλήθειας και κλείσιμο.",
    beats: [
      {
        label: "Hook",
        instruction:
          "Hook: state the myth exactly as most people believe it, as a surprising claim or question, in the very first sentence.",
        weight: 1,
        maxScenes: 2,
      },
      {
        label: "Πλαίσιο",
        instruction:
          "Context: where the myth comes from and why it sounds true (who spread it, when, why it stuck).",
        weight: 2,
      },
      {
        label: "Αποκάλυψη",
        instruction:
          "Reveal: the documented truth, with the decisive fact (a date, a source, a number) that settles it.",
        weight: 3,
      },
      {
        label: "Κλείσιμο",
        instruction:
          "Closing: a short, clever last line that sticks, without cheap clickbait.",
        weight: 1,
        maxScenes: 2,
      },
    ],
    guidance: `- Always make clear which part is the myth and which part is documented fact. If the truth is uncertain, say so.
- The key reveal scene uses "fact-callout": heading = the truth in at most 10 words, subheading "Η αλήθεια".`,
  },
  "fact-explainer": {
    id: "fact-explainer",
    label: "Did-You-Know / Fact Explainer",
    description:
      "Δυνατό στατιστικό ή γεγονός, ανάλυση βήμα-βήμα και συμπέρασμα.",
    beats: [
      {
        label: "Το γεγονός",
        instruction:
          "Hook: open with the single strongest number or fact, stated plainly.",
        weight: 1,
        maxScenes: 2,
      },
      {
        label: "Ανάλυση",
        instruction:
          "Analysis: explain how and why it is so, step by step, with concrete examples and comparisons the viewer can picture.",
        weight: 4,
      },
      {
        label: "Συμπέρασμα",
        instruction:
          "Conclusion: what it means for the viewer, and one last surprising detail.",
        weight: 1,
        maxScenes: 2,
      },
    ],
    guidance: `- Scene 1 or 2 uses "fact-callout" with the headline number or fact (heading starts with the number when there is one, subheading "Ήξερες ότι;").
- Only use numbers you are sure of; round them and say "περίπου" when they are estimates.`,
  },
  "recipe-steps": {
    id: "recipe-steps",
    label: "Συνταγή / Οδηγός Βήμα-Βήμα",
    description:
      "Αποτέλεσμα, υλικά, «Βήμα 1, 2, 3…» με badge βήματος και σερβίρισμα.",
    beats: [
      {
        label: "Αποτέλεσμα",
        instruction:
          "Result: show the finished dish or result first, and why it is worth making.",
        weight: 1,
        maxScenes: 2,
      },
      {
        label: "Υλικά",
        instruction:
          'Ingredients: what you need, shown with the "ingredients" card (exactly one scene uses it).',
        weight: 1,
        maxScenes: 2,
      },
      {
        label: "Βήματα",
        instruction:
          'Steps: "Βήμα 1, 2, 3…", one step per scene in order, each with a "step-badge" card.',
        weight: 5,
      },
      {
        label: "Σερβίρισμα",
        instruction:
          "Serving: how to serve it, and the secret of success.",
        weight: 1,
        maxScenes: 2,
      },
    ],
    guidance: "",
  },
};

export interface BeatPlanEntry {
  /** Πρώτη και τελευταία σκηνή (από 1). */
  from: number;
  to: number;
  beats: StoryBeat[];
}

/**
 * Μοιράζει τις σκηνές στα στάδια της δομής. Με αρκετές σκηνές, κάθε στάδιο παίρνει
 * τουλάχιστον μία και οι υπόλοιπες πάνε αναλογικά (D'Hondt) με τα βάρη και τα όρια. Με
 * λιγότερες σκηνές από στάδια, γειτονικά στάδια μοιράζονται την ίδια σκηνή.
 */
export function planBeats(
  blueprint: StoryBlueprint,
  sceneCount: number,
): BeatPlanEntry[] {
  const beats = BLUEPRINTS[blueprint].beats;
  const scenes = Math.max(1, Math.round(sceneCount));
  if (beats.length === 0) return [];

  if (scenes < beats.length) {
    const plan: BeatPlanEntry[] = [];
    beats.forEach((beat, index) => {
      const scene = Math.floor((index * scenes) / beats.length) + 1;
      const last = plan[plan.length - 1];
      if (last && last.from === scene) last.beats.push(beat);
      else plan.push({ from: scene, to: scene, beats: [beat] });
    });
    return plan;
  }

  const counts = beats.map(() => 1);
  for (let left = scenes - beats.length; left > 0; left--) {
    let best = -1;
    let bestScore = -1;
    beats.forEach((beat, index) => {
      if (beat.maxScenes !== undefined && counts[index] >= beat.maxScenes) return;
      const score = beat.weight / (counts[index] + 1);
      if (score > bestScore) {
        best = index;
        bestScore = score;
      }
    });
    // Όλα στο όριό τους (δεν συμβαίνει με τις δομές μας): οι υπόλοιπες στο μεγαλύτερο στάδιο.
    if (best < 0) {
      best = beats.reduce(
        (max, beat, index) => (beat.weight > beats[max].weight ? index : max),
        0,
      );
    }
    counts[best]++;
  }

  let next = 1;
  return beats.map((beat, index) => {
    const entry = { from: next, to: next + counts[index] - 1, beats: [beat] };
    next = entry.to + 1;
    return entry;
  });
}

const sceneRange = ({ from, to }: BeatPlanEntry) =>
  from === to ? `Scene ${from}` : `Scenes ${from}-${to}`;

/** Οι οδηγίες δομής για το prompt· κενό για το «auto» (αποφασίζει το κανάλι). */
export function formatBlueprintPrompt(
  blueprint: StoryBlueprint | undefined,
  sceneCount: number,
): string {
  if (!blueprint || blueprint === "auto") return "";
  const info = BLUEPRINTS[blueprint];
  const plan = planBeats(blueprint, sceneCount)
    .map(
      (entry) =>
        `- ${sceneRange(entry)}: ${entry.beats.map((beat) => beat.instruction).join(" ")}`,
    )
    .join("\n");
  return `Narrative structure: "${info.label}". It takes precedence over any structure described in the channel voice; keep the channel's tone.
${plan}${info.guidance ? `\n${info.guidance}` : ""}`;
}

/** Οι οδηγίες διάρκειας για το prompt. */
export function formatDurationPrompt(
  id: DurationTargetId,
  sceneCount: number,
): string {
  const target = DURATION_TARGETS[id];
  const budget = getWordBudget(id, sceneCount);
  const minutes = (seconds: number) =>
    seconds % 60 === 0 && seconds >= 120
      ? `${seconds / 60} minutes`
      : `${seconds} seconds`;
  return `Target length: "${target.label}", ${minutes(target.minSeconds)} to ${minutes(target.maxSeconds)} of narration, about ${budget.totalMin}-${budget.totalMax} Greek words in total (the voice reads about ${WORDS_PER_SECOND} words per second). This length and the scene count take precedence over any length or scene count in the channel voice.`;
}
