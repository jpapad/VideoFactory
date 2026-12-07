// Οι σειρές των καναλιών: data/series.json, ένα αρχείο για όλα τα κανάλια.
import { z } from "zod";
import {
  createSeriesId,
  MAX_SERIES_PER_CHANNEL,
  seriesForChannel,
  seriesInputSchema,
  seriesSchema,
} from "../lib/series";
import type { PresetId, Series } from "../types/episode";
import { clearSeriesFromEpisodes } from "./episodes-store";
import { UserFacingError } from "./http";
import { createJsonStore } from "./json-store";
import { requirePreset } from "./presets-store";

export const seriesStore = createJsonStore({
  relativePath: "data/series.json",
  schema: z.object({ series: z.array(seriesSchema).max(5000) }),
  empty: () => ({ series: [] as Series[] }),
});

/** Όλες οι σειρές, ή μόνο ενός καναλιού (αλφαβητικά). */
export async function listSeries(channelId?: PresetId): Promise<Series[]> {
  const { series } = await seriesStore.read();
  return channelId ? seriesForChannel(series, channelId) : series;
}

function notFound(): never {
  throw new UserFacingError("Η σειρά δεν υπάρχει (ίσως διαγράφηκε).", 404);
}

/**
 * Η σειρά, μόνο αν υπάρχει και ανήκει στο κανάλι. Για νέο επεισόδιο ή αλλαγή σειράς: ένα
 * επεισόδιο δεν μπαίνει ποτέ σε σειρά άλλου καναλιού.
 */
export async function requireChannelSeries(
  seriesId: string,
  channelId: PresetId,
): Promise<Series> {
  const series = (await seriesStore.read()).series.find((item) => item.id === seriesId);
  if (!series) notFound();
  if (series.channelId !== channelId) {
    throw new UserFacingError("Η σειρά ανήκει σε άλλο κανάλι.", 422);
  }
  return series;
}

function parseInput(input: z.input<typeof seriesInputSchema>) {
  const result = seriesInputSchema.safeParse(input);
  if (!result.success) throw new UserFacingError(result.error.issues[0].message, 400);
  return result.data;
}

const sameName = (a: string, b: string) =>
  a.localeCompare(b, "el", { sensitivity: "base" }) === 0;

export async function createSeries(
  channelId: PresetId,
  input: z.input<typeof seriesInputSchema>,
  { id }: { id?: string } = {},
): Promise<Series> {
  await requirePreset(channelId, 422);
  const parsed = parseInput(input);
  return seriesStore.update(({ series }) => {
    const siblings = series.filter((item) => item.channelId === channelId);
    if (siblings.length >= MAX_SERIES_PER_CHANNEL) {
      throw new UserFacingError(
        `Το κανάλι έχει ήδη ${MAX_SERIES_PER_CHANNEL} σειρές, που είναι το όριο.`,
        422,
      );
    }
    if (siblings.some((item) => sameName(item.name, parsed.name))) {
      throw new UserFacingError(`Υπάρχει ήδη σειρά «${parsed.name}» σε αυτό το κανάλι.`, 409);
    }
    const created: Series = {
      id: id && !series.some((item) => item.id === id) ? id : createSeriesId(),
      channelId,
      name: parsed.name,
      ...(parsed.description ? { description: parsed.description } : {}),
      ...(parsed.defaultVoiceId ? { defaultVoiceId: parsed.defaultVoiceId } : {}),
      createdAt: new Date().toISOString(),
    };
    return { data: { series: [...series, created] }, result: created };
  });
}

/** Νέο όνομα, περιγραφή ή φωνή. Το κανάλι μιας σειράς δεν αλλάζει. */
export async function updateSeries(
  id: string,
  input: z.input<typeof seriesInputSchema>,
): Promise<Series> {
  const parsed = parseInput(input);
  return seriesStore.update(({ series }) => {
    const index = series.findIndex((item) => item.id === id);
    if (index < 0) notFound();
    const current = series[index];
    if (
      series.some(
        (item) =>
          item.id !== id && item.channelId === current.channelId && sameName(item.name, parsed.name),
      )
    ) {
      throw new UserFacingError(`Υπάρχει ήδη σειρά «${parsed.name}» σε αυτό το κανάλι.`, 409);
    }
    const updated: Series = {
      id,
      channelId: current.channelId,
      name: parsed.name,
      ...(parsed.description ? { description: parsed.description } : {}),
      ...(parsed.defaultVoiceId ? { defaultVoiceId: parsed.defaultVoiceId } : {}),
      ...(current.createdAt ? { createdAt: current.createdAt } : {}),
    };
    return { data: { series: series.with(index, updated) }, result: updated };
  });
}

/** Διαγραφή σειράς: τα επεισόδιά της δεν σβήνονται, μένουν χωρίς σειρά. */
export async function deleteSeries(
  id: string,
): Promise<{ deleted: string; episodesUpdated: number }> {
  await seriesStore.update(({ series }) => {
    if (!series.some((item) => item.id === id)) notFound();
    return { data: { series: series.filter((item) => item.id !== id) }, result: null };
  });
  return { deleted: id, episodesUpdated: await clearSeriesFromEpisodes(id) };
}
