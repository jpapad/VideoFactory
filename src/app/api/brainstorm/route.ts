import { z } from "zod";
import { MAX_CATEGORY_LENGTH, MAX_EXCLUDED_TITLES } from "@/lib/brainstorm";
import { presetIdSchema } from "@/lib/episode-schema";
import { brainstormIdeas } from "@/server/brainstorm";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
} from "@/server/http";
import { seriesIdSchema } from "@/lib/series";
import { requirePreset } from "@/server/presets-store";
import { requireChannelSeries } from "@/server/series-store";

const bodySchema = z.object({
  categoryPrompt: z
    .string()
    .trim()
    .min(2, "Γράψε τι είδους επεισόδια θέλεις, π.χ. «Παραμύθια για παιδιά»")
    .max(MAX_CATEGORY_LENGTH, `Έως ${MAX_CATEGORY_LENGTH} χαρακτήρες`),
  presetId: presetIdSchema.optional(),
  /** Οι τίτλοι που έχουν ήδη προταθεί («Άλλες προτάσεις»). */
  excludeTitles: z
    .array(z.string().max(200))
    .max(MAX_EXCLUDED_TITLES)
    .default([]),
  /** Η επιλεγμένη σειρά του καναλιού: οι ιδέες ταιριάζουν σε αυτήν. */
  seriesId: seriesIdSchema.optional(),
});

/**
 * POST { categoryPrompt, presetId?, excludeTitles?, seriesId? }
 * -> { suggestions: [{ title, hook, suggestedBlueprint }], source: "llm" | "local", model?, notice? }
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { categoryPrompt, presetId, excludeTitles, seriesId } =
      await parseJsonBody(request, bodySchema);
    const preset = presetId ? await requirePreset(presetId) : null;
    const series =
      seriesId && preset ? await requireChannelSeries(seriesId, preset.id) : null;
    return Response.json(
      await brainstormIdeas({
        categoryPrompt,
        preset,
        excludeTitles,
        series,
        signal: request.signal,
      }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
