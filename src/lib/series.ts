// Σειρές μέσα σε κάθε κανάλι. Κοινή λογική για server, UI και tests (χωρίς node: imports).
import { z } from "zod";
import type { PresetId, Series } from "../types/episode";
import { VOICE_ID_PATTERN } from "./voices";

export const MAX_SERIES_NAME = 80;
export const MAX_SERIES_DESCRIPTION = 300;
/** Όριο σειρών ανά κανάλι, για να μένει ο επιλογέας χρήσιμος. */
export const MAX_SERIES_PER_CHANNEL = 100;

export const SERIES_ID_PATTERN = /^series-[a-z0-9]{4,32}$/;

export const seriesIdSchema = z
  .string()
  .regex(SERIES_ID_PATTERN, "Μη έγκυρο αναγνωριστικό σειράς");

/** Ό,τι γράφει ο χρήστης σε μια σειρά. */
export const seriesInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Το όνομα της σειράς δεν μπορεί να είναι κενό")
    .max(MAX_SERIES_NAME, `Το όνομα έως ${MAX_SERIES_NAME} χαρακτήρες`),
  description: z
    .string()
    .trim()
    .max(MAX_SERIES_DESCRIPTION, `Η περιγραφή έως ${MAX_SERIES_DESCRIPTION} χαρακτήρες`)
    .optional()
    .transform((value) => value || undefined),
  defaultVoiceId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{0,64}$/, "Το voice ID έχει μόνο γράμματα και αριθμούς")
    .optional()
    .transform((value) => value || undefined),
});

export type SeriesInput = z.input<typeof seriesInputSchema>;

/** Μια σειρά όπως αποθηκεύεται στο data/series.json. */
export const seriesSchema = z.object({
  id: seriesIdSchema,
  channelId: z.string().regex(/^[a-z0-9-]{1,64}$/),
  name: z.string().trim().min(1).max(MAX_SERIES_NAME),
  description: z.string().max(MAX_SERIES_DESCRIPTION).optional(),
  defaultVoiceId: z.string().regex(VOICE_ID_PATTERN).optional(),
  createdAt: z.string().max(40).optional(),
}) satisfies z.ZodType<Series>;

export function createSeriesId(): string {
  return `series-${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`;
}

/** Μόνο οι σειρές ενός καναλιού, αλφαβητικά (ελληνική σειρά). */
export function seriesForChannel(
  all: readonly Series[],
  channelId: PresetId,
): Series[] {
  return all
    .filter((series) => series.channelId === channelId)
    .sort((a, b) => a.name.localeCompare(b.name, "el", { sensitivity: "base" }));
}

/** Η σειρά ενός επεισοδίου, μόνο αν υπάρχει και ανήκει στο κανάλι του. */
export function findEpisodeSeries(
  all: readonly Series[],
  episode: { presetId: PresetId; seriesId?: string | null },
): Series | null {
  if (!episode.seriesId) return null;
  return (
    all.find(
      (series) => series.id === episode.seriesId && series.channelId === episode.presetId,
    ) ?? null
  );
}

/** Φίλτρο σειράς της βιβλιοθήκης: όλες, μόνο χωρίς σειρά, ή μία σειρά. */
export type SeriesFilter = "all" | "none" | (string & {});

export function matchesSeriesFilter(
  episode: { presetId: PresetId; seriesId?: string | null },
  filter: SeriesFilter,
  all: readonly Series[],
): boolean {
  if (filter === "all") return true;
  const series = findEpisodeSeries(all, episode);
  return filter === "none" ? series === null : series?.id === filter;
}

export interface SeriesGroup<T> {
  /** null: «Χωρίς σειρά». */
  series: Series | null;
  items: T[];
}

/**
 * Ομαδοποίηση ανά σειρά, με τη σειρά των σειρών του καναλιού και «Χωρίς σειρά» στο τέλος.
 * Επεισόδια με σειρά που διαγράφηκε ή ανήκει σε άλλο κανάλι πάνε στο «Χωρίς σειρά».
 * Μέσα σε κάθε ομάδα τα στοιχεία κρατούν τη σειρά τους. Άδειες ομάδες παραλείπονται.
 */
export function groupBySeries<T extends { presetId: PresetId; seriesId?: string | null }>(
  items: readonly T[],
  all: readonly Series[],
): SeriesGroup<T>[] {
  const groups = new Map<string, SeriesGroup<T>>();
  const none: SeriesGroup<T> = { series: null, items: [] };
  const known = [...all].sort((a, b) =>
    a.name.localeCompare(b.name, "el", { sensitivity: "base" }),
  );
  for (const series of known) groups.set(series.id, { series, items: [] });
  for (const item of items) {
    const series = findEpisodeSeries(all, item);
    (series ? groups.get(series.id)! : none).items.push(item);
  }
  return [...groups.values(), none].filter((group) => group.items.length > 0);
}

// --- Ενεργή σειρά ανά κανάλι (στον browser)

const ACTIVE_SERIES_PREFIX = "videofactory:active-series:";

/** Η σειρά που διάλεξε τελευταία ο χρήστης σε ένα κανάλι: εκεί μπαίνουν τα νέα επεισόδια. */
export function readActiveSeries(
  storage: Pick<Storage, "getItem"> | null,
  channelId: PresetId,
): string | undefined {
  try {
    const value = storage?.getItem(ACTIVE_SERIES_PREFIX + channelId) ?? "";
    return SERIES_ID_PATTERN.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function writeActiveSeries(
  storage: Pick<Storage, "setItem" | "removeItem"> | null,
  channelId: PresetId,
  seriesId: string | undefined,
): void {
  try {
    if (seriesId) storage?.setItem(ACTIVE_SERIES_PREFIX + channelId, seriesId);
    else storage?.removeItem(ACTIVE_SERIES_PREFIX + channelId);
  } catch {
    // Χωρίς localStorage απλώς δεν θυμάται την ενεργή σειρά.
  }
}
