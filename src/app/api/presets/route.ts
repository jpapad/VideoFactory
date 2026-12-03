import { presetIdSchema } from "@/lib/episode-schema";
import {
  buildCustomPreset,
  CUSTOM_PRESET_PREFIX,
  isCustomPresetId,
  MAX_CUSTOM_PRESETS,
  presetInputSchema,
} from "@/lib/preset-schema";
import { isBuiltInPresetId } from "@/presets";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
  UserFacingError,
} from "@/server/http";
import { removeUnusedLogo } from "@/server/logo";
import { customPresetsStore, listAllPresets } from "@/server/presets-store";

const updateSchema = presetInputSchema.extend({ id: presetIdSchema });

function assertEditable(id: string): void {
  if (isBuiltInPresetId(id) || !isCustomPresetId(id)) {
    throw new UserFacingError(
      "Τα έτοιμα presets δεν αλλάζουν. Φτιάξε ένα αντίγραφο και άλλαξε εκείνο.",
      403,
    );
  }
}

function notFound(): never {
  throw new UserFacingError("Το preset δεν βρέθηκε. Ίσως διαγράφηκε ήδη.", 404);
}

/** GET -> { presets }: πρώτα τα έτοιμα, μετά τα custom. */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    return Response.json({ presets: await listAllPresets() });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST <preset χωρίς id> -> 201 { preset }. Έτσι γίνεται και το «Duplicate». */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const input = await parseJsonBody(request, presetInputSchema);
    const preset = await customPresetsStore.update(({ presets }) => {
      if (presets.length >= MAX_CUSTOM_PRESETS) {
        throw new UserFacingError(
          `Υπάρχουν ήδη ${MAX_CUSTOM_PRESETS} custom presets, που είναι το όριο.`,
          422,
        );
      }
      const id = `${CUSTOM_PRESET_PREFIX}${crypto.randomUUID().slice(0, 8)}`;
      const created = buildCustomPreset(id, input);
      return { data: { presets: [...presets, created] }, result: created };
    });
    return Response.json({ preset }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

/** PUT <ολόκληρο το preset με id> -> { preset }. Μόνο custom presets. */
export async function PUT(request: Request) {
  try {
    assertLocalRequest(request);
    const { id, ...input } = await parseJsonBody(request, updateSchema);
    assertEditable(id);
    const { updated, previousLogo, presets } = await customPresetsStore.update(
      ({ presets }) => {
        const index = presets.findIndex((p) => p.id === id);
        if (index < 0) notFound();
        const updated = buildCustomPreset(id, input);
        const next = presets.with(index, updated);
        return {
          data: { presets: next },
          result: { updated, previousLogo: presets[index].logoUrl, presets: next },
        };
      },
    );
    // Ένα λογότυπο που αντικαταστάθηκε σβήνεται, αν δεν το χρησιμοποιεί άλλο κανάλι.
    if (previousLogo !== updated.logoUrl) {
      await removeUnusedLogo(previousLogo, presets).catch(() => false);
    }
    return Response.json({ preset: updated });
  } catch (error) {
    return errorResponse(error);
  }
}

/** DELETE /api/presets?id=custom-... */
export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request);
    const id = presetIdSchema.safeParse(
      new URL(request.url).searchParams.get("id"),
    );
    if (!id.success)
      throw new UserFacingError("Λείπει ή δεν είναι έγκυρο το id.");
    assertEditable(id.data);
    const { removed, presets } = await customPresetsStore.update(({ presets }) => {
      const removed = presets.find((p) => p.id === id.data);
      if (!removed) notFound();
      const next = presets.filter((p) => p.id !== id.data);
      return { data: { presets: next }, result: { removed, presets: next } };
    });
    await removeUnusedLogo(removed.logoUrl, presets).catch(() => false);
    return Response.json({ deleted: id.data });
  } catch (error) {
    return errorResponse(error);
  }
}
