import type {
  BuiltInPresetId,
  ChannelPreset,
  PresetId,
} from "../types/episode";
import explainerShorts from "./explainer-shorts-9-16.json";
import gastronomy from "./gastronomy-16-9.json";
import history from "./history-16-9.json";
import kids from "./kids-16-9.json";
import mythsAndTruths from "./myths-and-truths-9-16.json";

/** Νέο έτοιμο κανάλι: πρόσθεσε ένα JSON εδώ και το id του στο BuiltInPresetId. */
const BUILT_IN_BY_ID: Record<BuiltInPresetId, ChannelPreset> = {
  "history-16-9": history as ChannelPreset,
  "kids-16-9": kids as ChannelPreset,
  "explainer-shorts-9-16": explainerShorts as ChannelPreset,
  "gastronomy-16-9": gastronomy as ChannelPreset,
  "myths-and-truths-9-16": mythsAndTruths as ChannelPreset,
};

/**
 * Τα 4 έτοιμα κανάλια των Milestones 1–3 (Ιστορία, Παιδικά, Explainers, Γαστρονομία), με αυτή τη
 * σειρά. Τα νεότερα έτοιμα κανάλια είναι στο ALL_BUILT_IN_PRESETS, που χρησιμοποιεί η εφαρμογή.
 */
export const BUILT_IN_PRESETS: readonly ChannelPreset[] = [
  BUILT_IN_BY_ID["history-16-9"],
  BUILT_IN_BY_ID["kids-16-9"],
  BUILT_IN_BY_ID["explainer-shorts-9-16"],
  BUILT_IN_BY_ID["gastronomy-16-9"],
];

/** Όλα τα έτοιμα κανάλια, πρώτα τα 4 αρχικά: αυτά δείχνουν το Studio και το /api/presets. */
export const ALL_BUILT_IN_PRESETS: readonly ChannelPreset[] = [
  ...BUILT_IN_PRESETS,
  BUILT_IN_BY_ID["myths-and-truths-9-16"],
];

/** Για παλιό κώδικα και για όταν ένα custom preset έχει διαγραφεί. */
export const DEFAULT_PRESET_ID: BuiltInPresetId = "history-16-9";

export function isBuiltInPresetId(id: string): id is BuiltInPresetId {
  return Object.hasOwn(BUILT_IN_BY_ID, id);
}

export function getBuiltInPreset(id: PresetId): ChannelPreset | undefined {
  return isBuiltInPresetId(id) ? BUILT_IN_BY_ID[id] : undefined;
}

/** Μόνο για τα έτοιμα presets· τα custom τα βρίσκει ο server ή το usePresets. */
export function getPreset(id: BuiltInPresetId): ChannelPreset {
  return BUILT_IN_BY_ID[id];
}

/** Βρίσκει preset σε μια λίστα, με το προεπιλεγμένο αν το id δεν υπάρχει (π.χ. διαγράφηκε). */
export function findPreset(
  presets: readonly ChannelPreset[],
  id: PresetId,
): ChannelPreset {
  return (
    presets.find((preset) => preset.id === id) ??
    BUILT_IN_BY_ID[DEFAULT_PRESET_ID]
  );
}

/** Ο φάκελος της τοπικής μουσικής βιβλιοθήκης που ταιριάζει σε κάθε έτοιμο κανάλι. */
export const MUSIC_LIBRARY_BY_PRESET: Record<BuiltInPresetId, string> = {
  "history-16-9": "history",
  "kids-16-9": "kids",
  "explainer-shorts-9-16": "explainers",
  "gastronomy-16-9": "gastronomy",
  // Μυστήριο και ιστορία: η ίδια ατμοσφαιρική βιβλιοθήκη με την Ιστορία & Μυθολογία.
  "myths-and-truths-9-16": "history",
};
