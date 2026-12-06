import { z } from "zod";
import {
  DEFAULT_PACK_SCENES,
  MAX_IDEA_LENGTH,
  MAX_PACK_SCENES,
  MAX_REFERENCE_LENGTH,
  MIN_PACK_SCENES,
} from "@/lib/episode-pack";
import { DURATION_TARGET_IDS, STORY_BLUEPRINTS } from "@/lib/story-plan";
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
  /** Στόχος διάρκειας: λέξεις ανά σκηνή και συνολικά. */
  durationTarget: z.enum(DURATION_TARGET_IDS).optional(),
  /** Δομή αφήγησης· «auto» = όπως ορίζει το κανάλι. */
  blueprint: z.enum(STORY_BLUEPRINTS).default("auto"),
  /** Κείμενο Αναφοράς / Σημειώσεις του χρήστη. */
  referenceText: z
    .string()
    .trim()
    .max(
      MAX_REFERENCE_LENGTH,
      `Το κείμενο αναφοράς έως ${MAX_REFERENCE_LENGTH} χαρακτήρες`,
    )
    .optional(),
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
 * POST { idea, presetId, sceneCount?, recipe?, durationTarget?, blueprint?, referenceText? }
 * -> { pack: { title, scenes, seo }, provider, model }
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const {
      idea,
      presetId,
      sceneCount,
      recipe,
      durationTarget,
      blueprint,
      referenceText,
    } = await parseJsonBody(request, bodySchema);
    const preset = await requirePreset(presetId);
    return Response.json(
      await generateEpisodePack({
        idea,
        preset,
        sceneCount,
        recipe,
        durationTarget,
        blueprint,
        referenceText: referenceText || undefined,
        signal: request.signal,
      }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
