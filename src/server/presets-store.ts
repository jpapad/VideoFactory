import { z } from "zod";
import { channelPresetSchema, isCustomPresetId } from "../lib/preset-schema";
import { ALL_BUILT_IN_PRESETS, getBuiltInPreset } from "../presets";
import type { ChannelPreset, PresetId } from "../types/episode";
import { UserFacingError } from "./http";
import { createJsonStore } from "./json-store";

const presetsFileSchema = z.object({
  presets: z
    .array(
      channelPresetSchema.refine((preset) => isCustomPresetId(preset.id), {
        message: "Τα custom presets έχουν id που ξεκινά με custom-",
      }),
    )
    .max(500),
});

export const customPresetsStore = createJsonStore({
  relativePath: "data/presets.json",
  schema: presetsFileSchema,
  empty: () => ({ presets: [] }),
});

export async function listCustomPresets(): Promise<ChannelPreset[]> {
  return (await customPresetsStore.read()).presets;
}

export async function listAllPresets(): Promise<ChannelPreset[]> {
  return [...ALL_BUILT_IN_PRESETS, ...(await listCustomPresets())];
}

/** Όπως το resolvePreset, αλλά με καθαρό μήνυμα λάθους όταν το preset δεν υπάρχει. */
export async function requirePreset(
  id: PresetId,
  status = 400,
): Promise<ChannelPreset> {
  const preset = await resolvePreset(id);
  if (!preset) {
    throw new UserFacingError(
      `Το preset «${id}» δεν υπάρχει. Ίσως διαγράφηκε· διάλεξε άλλο κανάλι.`,
      status,
    );
  }
  return preset;
}

/** Έτοιμο ή custom preset· null αν δεν υπάρχει (π.χ. διαγράφηκε). */
export async function resolvePreset(
  id: PresetId,
): Promise<ChannelPreset | null> {
  const builtIn = getBuiltInPreset(id);
  if (builtIn) return builtIn;
  if (!isCustomPresetId(id)) return null;
  return (await listCustomPresets()).find((preset) => preset.id === id) ?? null;
}
