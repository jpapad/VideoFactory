// Εφέ εικόνας: κίνηση κάμερας, χρωματικό φίλτρο, ατμοσφαιρικό overlay και μετάβαση σκηνής.
// Ορίζονται για όλο το επεισόδιο (συνήθως από ένα Style Pack) και, προαιρετικά, ανά σκηνή.
// Κοινή λογική για UI, σύνθεση Remotion (preview και render) και tests· χωρίς Remotion.
//
// Κληρονομιά, για κάθε άξονα χωριστά: σκηνή -> επεισόδιο -> «όπως πάντα».
// «Όπως πάντα» είναι ακριβώς η εμφάνιση των επεισοδίων πριν υπάρξουν τα εφέ: η κίνηση του
// scene.motionType, χωρίς φίλτρο και overlay, με crossfade. Ένα επεισόδιο χωρίς effects βγαίνει
// λοιπόν ίδιο καρέ προς καρέ.
import type {
  AtmosphereOverlayId,
  CameraMotionId,
  ColorFilterId,
  Episode,
  Scene,
  SceneEffects,
  SceneTransitionId,
  VisualEffectId,
} from "../types/episode";
import { buildTimeline, type TimelineEntry } from "./timing";

export const CAMERA_MOTION_IDS = [
  "none",
  "zoom-in",
  "zoom-out",
  "pan-left",
  "pan-right",
  "pulse-zoom",
  "impact-shake",
] as const satisfies readonly CameraMotionId[];

export const COLOR_FILTER_IDS = [
  "none",
  "warm-epic",
  "dark-moody",
  "vintage-sepia",
  "vibrant-contrast",
] as const satisfies readonly ColorFilterId[];

export const ATMOSPHERE_OVERLAY_IDS = [
  "none",
  "embers",
  "dust-light",
  "rain-mist",
  "film-grain-vignette",
] as const satisfies readonly AtmosphereOverlayId[];

export const SCENE_TRANSITION_IDS = [
  "none",
  "crossfade",
  "flash-white",
  "dip-black",
  "slide-left",
] as const satisfies readonly SceneTransitionId[];

export type EffectAxis = keyof SceneEffects;
export const EFFECT_AXES = ["motion", "filter", "overlay", "transition"] as const satisfies readonly EffectAxis[];

export const EFFECT_AXIS_LABELS: Record<EffectAxis, string> = {
  motion: "Κίνηση κάμερας",
  filter: "Φίλτρο χρώματος",
  overlay: "Ατμοσφαιρικό overlay",
  transition: "Μετάβαση (είσοδος σκηνής)",
};

export const CAMERA_MOTION_LABELS: Record<CameraMotionId, string> = {
  none: "Στατική (χωρίς κίνηση)",
  "zoom-in": "Zoom In",
  "zoom-out": "Zoom Out",
  "pan-left": "Pan Left",
  "pan-right": "Pan Right",
  "pulse-zoom": "Pulse Zoom (ρυθμικό)",
  "impact-shake": "Impact Shake (κρούση)",
};

export const COLOR_FILTER_LABELS: Record<ColorFilterId, string> = {
  none: "Φυσικό",
  "warm-epic": "Ζεστό / Κινηματογραφικό",
  "dark-moody": "Ψυχρό / Noir",
  "vintage-sepia": "Ρετρό / Αρχαίο",
  "vibrant-contrast": "Shorts / High Contrast",
};

export const ATMOSPHERE_OVERLAY_LABELS: Record<AtmosphereOverlayId, string> = {
  none: "Χωρίς overlay",
  embers: "Σπίθες",
  "dust-light": "Σκόνη & Φως",
  "rain-mist": "Βροχή / Ομίχλη",
  "film-grain-vignette": "Κόκκος & Vignette",
};

export const SCENE_TRANSITION_LABELS: Record<SceneTransitionId, string> = {
  none: "Cut (απότομη αλλαγή)",
  crossfade: "Crossfade",
  "flash-white": "Λευκό φλας",
  "dip-black": "Βύθιση στο μαύρο",
  "slide-left": "Slide (από δεξιά)",
};

export const EFFECT_OPTION_LABELS: { [A in EffectAxis]: Record<NonNullable<SceneEffects[A]>, string> } = {
  motion: CAMERA_MOTION_LABELS,
  filter: COLOR_FILTER_LABELS,
  overlay: ATMOSPHERE_OVERLAY_LABELS,
  transition: SCENE_TRANSITION_LABELS,
};

export const EFFECT_OPTION_IDS: { [A in EffectAxis]: readonly NonNullable<SceneEffects[A]>[] } = {
  motion: CAMERA_MOTION_IDS,
  filter: COLOR_FILTER_IDS,
  overlay: ATMOSPHERE_OVERLAY_IDS,
  transition: SCENE_TRANSITION_IDS,
};

/** Όλοι οι άξονες λυμένοι. */
export type ResolvedSceneEffects = Required<SceneEffects>;

/** Από πού ήρθε κάθε άξονας: η σκηνή, το επεισόδιο ή η εμφάνιση που είχαν πάντα. */
export type EffectSource = "scene" | "episode" | "default";

// --- Style Packs

export type StylePackId =
  | "epic-history-myth"
  | "dark-mystery"
  | "viral-shorts"
  | "warm-lifestyle-food"
  | "clean-documentary-tech";

export interface StylePack {
  id: StylePackId;
  name: string;
  /** Για ποια κανάλια ταιριάζει. */
  description: string;
  effects: ResolvedSceneEffects;
}

/** Έτοιμοι συνδυασμοί για κάθε είδος καναλιού. Εφαρμόζονται με ένα κλικ και αλλάζουν ελεύθερα. */
export const STYLE_PACKS: readonly StylePack[] = [
  {
    id: "epic-history-myth",
    name: "Epic History & Myth",
    description: "Ιστορία, μυθολογία, θρύλοι: αργό zoom, ζεστό κινηματογραφικό χρώμα, σπίθες",
    effects: { motion: "zoom-in", filter: "warm-epic", overlay: "embers", transition: "crossfade" },
  },
  {
    id: "dark-mystery",
    name: "Dark Mystery",
    description: "Μυστήριο, true crime, ανεξήγητα: ψυχρό noir, βροχή και βύθιση στο μαύρο",
    effects: { motion: "zoom-out", filter: "dark-moody", overlay: "rain-mist", transition: "dip-black" },
  },
  {
    id: "viral-shorts",
    name: "Viral Shorts",
    description: "Shorts, Reels, γρήγορα facts: ρυθμικό zoom, έντονα χρώματα, λευκό φλας",
    effects: { motion: "pulse-zoom", filter: "vibrant-contrast", overlay: "none", transition: "flash-white" },
  },
  {
    id: "warm-lifestyle-food",
    name: "Warm Lifestyle & Food",
    description: "Μαγειρική, ταξίδια, lifestyle: απαλό pan, ζεστό φως με σκόνη, crossfade",
    effects: { motion: "pan-right", filter: "warm-epic", overlay: "dust-light", transition: "crossfade" },
  },
  {
    id: "clean-documentary-tech",
    name: "Clean Documentary & Tech",
    description: "Ντοκιμαντέρ, tech, explainers: καθαρή εικόνα, σταθερό zoom out, slide",
    effects: { motion: "zoom-out", filter: "none", overlay: "none", transition: "slide-left" },
  },
];

export function getStylePack(id: string): StylePack | undefined {
  return STYLE_PACKS.find((pack) => pack.id === id);
}

/** Το Style Pack που ταιριάζει ακριβώς με τα εφέ του επεισοδίου, αλλιώς null (προσαρμοσμένα). */
export function findMatchingStylePack(effects: SceneEffects | undefined): StylePack | null {
  if (!effects) return null;
  return (
    STYLE_PACKS.find((pack) =>
      EFFECT_AXES.every((axis) => pack.effects[axis] === effects[axis]),
    ) ?? null
  );
}

// --- Κανονικοποίηση και κληρονομιά

/** Χωρίς κενούς άξονες· undefined όταν δεν μένει κανένας (ώστε να μη μένει «effects: {}» στο JSON). */
export function normalizeEffects(effects: SceneEffects | undefined | null): SceneEffects | undefined {
  if (!effects) return undefined;
  const result: SceneEffects = {};
  for (const axis of EFFECT_AXES) {
    const value = effects[axis];
    if (value !== undefined) (result as Record<EffectAxis, string>)[axis] = value;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}

/** Νέα εφέ με έναν άξονα αλλαγμένο· undefined = κληρονομιά. */
export function withEffectAxis<A extends EffectAxis>(
  effects: SceneEffects | undefined,
  axis: A,
  value: SceneEffects[A] | undefined,
): SceneEffects | undefined {
  return normalizeEffects({ ...effects, [axis]: value });
}

/** Τι ισχύει όταν ούτε η σκηνή ούτε το επεισόδιο ορίζουν κάτι: η εμφάνιση που είχαν πάντα. */
export function getDefaultEffects(scene: Pick<Scene, "motionType">): ResolvedSceneEffects {
  return {
    motion: scene.motionType,
    filter: "none",
    overlay: "none",
    transition: "crossfade",
  };
}

/** Τα εφέ μιας σκηνής: σκηνή -> επεισόδιο -> default, για κάθε άξονα χωριστά. */
export function resolveSceneEffects(
  scene: Pick<Scene, "motionType" | "effects">,
  episode: Pick<Episode, "effects">,
): ResolvedSceneEffects {
  const fallback = getDefaultEffects(scene);
  return {
    motion: scene.effects?.motion ?? episode.effects?.motion ?? fallback.motion,
    filter: scene.effects?.filter ?? episode.effects?.filter ?? fallback.filter,
    overlay: scene.effects?.overlay ?? episode.effects?.overlay ?? fallback.overlay,
    transition:
      scene.effects?.transition ?? episode.effects?.transition ?? fallback.transition,
  };
}

export function getEffectSource(
  scene: Pick<Scene, "effects">,
  episode: Pick<Episode, "effects">,
  axis: EffectAxis,
): EffectSource {
  if (scene.effects?.[axis] !== undefined) return "scene";
  if (episode.effects?.[axis] !== undefined) return "episode";
  return "default";
}

/** Οι άξονες που η σκηνή ορίζει μόνη της (για την ένδειξη στο timeline). */
export function getSceneOverrides(scene: Pick<Scene, "effects">): EffectAxis[] {
  return EFFECT_AXES.filter((axis) => scene.effects?.[axis] !== undefined);
}

export function hasCustomEffects(scene: Pick<Scene, "effects">): boolean {
  return getSceneOverrides(scene).length > 0;
}

/** Η ετικέτα μιας τιμής, π.χ. («filter», «dark-moody») -> «Ψυχρό / Noir». */
export function effectLabel<A extends EffectAxis>(axis: A, value: NonNullable<SceneEffects[A]>): string {
  return (EFFECT_OPTION_LABELS[axis] as Record<string, string>)[value] ?? value;
}

/** Το κείμενο της επιλογής «κληρονομιά» στα controls της σκηνής, π.χ. «Από επεισόδιο: Crossfade». */
export function inheritedEffectLabel(
  scene: Pick<Scene, "motionType">,
  episode: Pick<Episode, "effects">,
  axis: EffectAxis,
): string {
  const value = resolveSceneEffects({ motionType: scene.motionType }, episode)[axis];
  const label = effectLabel(axis, value);
  if (axis === "motion" && episode.effects?.motion === undefined) {
    return `Από επεισόδιο: κίνηση σκηνής (${label})`;
  }
  return `Από επεισόδιο: ${label}`;
}

// --- Φίλτρα χρώματος: CSS filter στην εικόνα + προαιρετικό χρωματικό «πέπλο» από πάνω.
// Το ίδιο CSS αποδίδουν ο Player και το headless Chrome του render.

export interface ColorFilterSpec {
  /** CSS filter της εικόνας· "" για καμία αλλαγή. */
  css: string;
  /** Χρωματικός τόνος πάνω από την εικόνα. */
  tint: { color: string; opacity: number; blend: "soft-light" | "multiply" | "overlay" | "screen" } | null;
}

export const COLOR_FILTERS: Record<ColorFilterId, ColorFilterSpec> = {
  none: { css: "", tint: null },
  "warm-epic": {
    css: "sepia(0.22) saturate(1.25) contrast(1.08) brightness(1.03)",
    tint: { color: "#FF9A3C", opacity: 0.16, blend: "soft-light" },
  },
  "dark-moody": {
    css: "saturate(0.6) contrast(1.18) brightness(0.82)",
    tint: { color: "#1C3A5E", opacity: 0.3, blend: "multiply" },
  },
  "vintage-sepia": {
    css: "sepia(0.72) saturate(0.85) contrast(0.94) brightness(1.04)",
    tint: { color: "#C9A26B", opacity: 0.14, blend: "overlay" },
  },
  "vibrant-contrast": {
    css: "saturate(1.45) contrast(1.2) brightness(1.02)",
    tint: null,
  },
};

// --- Overlays: ποια ατμοσφαιρικά στρώματα ζωγραφίζει το καθένα.

/** Τα overlays χρησιμοποιούν τα έτοιμα ατμοσφαιρικά εφέ, εκτός από τη βροχή που είναι δικό της. */
export const OVERLAY_LAYERS: Record<AtmosphereOverlayId, readonly (VisualEffectId | "rain-mist")[]> = {
  none: [],
  embers: ["warm-embers"],
  "dust-light": ["sunbeams", "gold-dust"],
  "rain-mist": ["rain-mist"],
  "film-grain-vignette": ["film-grain", "vignette-cinema"],
};

// --- Μεταβάσεις

export interface EffectsTimelineEntry extends TimelineEntry {
  effects: ResolvedSceneEffects;
  /** Η μετάβαση προς αυτή τη σκηνή· στην πρώτη σκηνή πάντα "none". */
  transition: SceneTransitionId;
}

/**
 * Το timeline της σύνθεσης με τα εφέ κάθε σκηνής. Η διάρκεια και οι θέσεις των σκηνών είναι
 * ίδιες με το buildTimeline (οι μεταβάσεις δεν αλλάζουν ποτέ τη διάρκεια του βίντεο):
 * - crossfade / slide-left: η νέα σκηνή μπαίνει πάνω από την προηγούμενη, που μένει από κάτω.
 * - none (cut): καμία επικάλυψη.
 * - flash-white / dip-black: απότομη αλλαγή κρυμμένη κάτω από ένα χρώμα που ανεβαίνει πριν
 *   από την αλλαγή και σβήνει μετά (transitionInFrames σε κάθε πλευρά).
 */
export function buildEffectsTimeline(
  episode: Pick<Episode, "scenes" | "effects">,
  fps: number,
): EffectsTimelineEntry[] {
  const entries: EffectsTimelineEntry[] = buildTimeline(episode.scenes, fps).map(
    (entry, index) => {
      const effects = resolveSceneEffects(entry.scene, episode);
      return { ...entry, effects, transition: index === 0 ? "none" : effects.transition };
    },
  );
  entries.forEach((entry, index) => {
    if (index === 0) return;
    const previous = entries[index - 1];
    if (entry.transition === "crossfade" || entry.transition === "slide-left") return;
    previous.visualTailFrames = 0;
    if (entry.transition === "none") entry.transitionInFrames = 0;
  });
  return entries;
}

/** Η εμφάνιση της εικόνας της σκηνής στη μετάβαση εισόδου της (frame σχετικό με τη σκηνή). */
export function getTransitionInStyle(
  transition: SceneTransitionId,
  frame: number,
  transitionInFrames: number,
): { opacity: number; translateXPercent: number } {
  if (transitionInFrames <= 0) return { opacity: 1, translateXPercent: 0 };
  const progress = Math.min(1, Math.max(0, frame / transitionInFrames));
  if (transition === "crossfade") return { opacity: progress, translateXPercent: 0 };
  if (transition === "slide-left") {
    // Ease-out: γρήγορη είσοδος που «κάθεται» μαλακά.
    const eased = 1 - (1 - progress) ** 3;
    return { opacity: 1, translateXPercent: (1 - eased) * 100 };
  }
  return { opacity: 1, translateXPercent: 0 };
}

export interface TransitionFlash {
  sceneId: string;
  color: "#FFFFFF" | "#000000";
  /** Πρώτο frame του χρώματος μέσα στο επεισόδιο. */
  from: number;
  /** Frames ως την κορύφωση, που πέφτει ακριβώς στην αλλαγή σκηνής. */
  halfFrames: number;
}

/** Τα χρώματα των flash-white / dip-black, με κορύφωση στην αρχή κάθε σκηνής. */
export function getTransitionFlashes(timeline: readonly EffectsTimelineEntry[]): TransitionFlash[] {
  return timeline
    .filter(
      (entry) =>
        (entry.transition === "flash-white" || entry.transition === "dip-black") &&
        entry.transitionInFrames > 0,
    )
    .map((entry) => ({
      sceneId: entry.scene.id,
      color: entry.transition === "flash-white" ? "#FFFFFF" : "#000000",
      from: entry.from - entry.transitionInFrames,
      halfFrames: entry.transitionInFrames,
    }));
}

/**
 * Πόσο καλύπτει το χρώμα (0..1) στο frame μέσα στο φλας: ανεβαίνει ως την αλλαγή, πέφτει μετά.
 * Το λευκό φλας ανεβαίνει απότομα και σβήνει αργά· η βύθιση στο μαύρο είναι συμμετρική.
 */
export function getFlashOpacity(frame: number, halfFrames: number, color: TransitionFlash["color"]): number {
  if (halfFrames <= 0) return 0;
  const t = frame - halfFrames;
  if (t < -halfFrames || t > halfFrames) return 0;
  if (t <= 0) {
    const rise = 1 + t / halfFrames;
    return color === "#FFFFFF" ? rise ** 2 : rise;
  }
  const fall = 1 - t / halfFrames;
  return color === "#FFFFFF" ? fall ** 0.6 * 0.95 : fall;
}
