import { z } from "zod";
import {
  DEFAULT_PACK_SCENES,
  MAX_IDEA_LENGTH,
  MAX_PACK_SCENES,
  MIN_PACK_SCENES,
} from "@/lib/episode-pack";
import { presetIdSchema } from "@/lib/episode-schema";
import { recipeSchema } from "@/lib/recipe";
import { generateEpisodePack } from "@/server/episode-generate";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
} from "@/server/http";
import { getLlmProvider } from "@/server/llm";
import { requirePreset } from "@/server/presets-store";

const bodySchema = z.object({
  idea: z
    .string()
    .trim()
    .min(3, "Γράψε μια ιδέα για το επεισόδιο")
    .max(MAX_IDEA_LENGTH, `Η ιδέα έως ${MAX_IDEA_LENGTH} χαρακτήρες`),
  presetId: presetIdSchema,
  sceneCount: z
    .number()
    .int()
    .min(MIN_PACK_SCENES)
    .max(MAX_PACK_SCENES)
    .default(DEFAULT_PACK_SCENES),
  /** Συνταγή από /api/recipe/fetch-url: περνά αυτούσια στο prompt. */
  recipe: recipeSchema.optional(),
});

/** GET -> { provider, model }: ποιο LLM θα χρησιμοποιηθεί, ή provider: null αν δεν υπάρχει κλειδί. */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    const llm = getLlmProvider();
    return Response.json(
      llm ? { provider: llm.provider, model: llm.model } : { provider: null },
    );
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * POST { idea, presetId, sceneCount?, recipe? }
 * -> { pack: { title, scenes, seo }, provider, model }
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { idea, presetId, sceneCount, recipe } = await parseJsonBody(
      request,
      bodySchema,
    );
    const preset = await requirePreset(presetId);
    return Response.json(
      await generateEpisodePack({
        idea,
        preset,
        sceneCount,
        recipe,
        signal: request.signal,
      }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
