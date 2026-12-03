import { z } from "zod";
import {
  DEFAULT_TARGET_SCENE_SECONDS,
  MAX_SCRIPT_LENGTH,
  MAX_TARGET_SCENE_SECONDS,
  MIN_TARGET_SCENE_SECONDS,
} from "@/lib/script-split";
import { presetIdSchema } from "@/lib/episode-schema";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
} from "@/server/http";
import { requirePreset } from "@/server/presets-store";
import { splitScript } from "@/server/script";

const bodySchema = z.object({
  rawScript: z
    .string()
    .trim()
    .min(1, "Το σενάριο είναι κενό")
    .max(
      MAX_SCRIPT_LENGTH,
      `Το σενάριο ξεπερνά τους ${MAX_SCRIPT_LENGTH} χαρακτήρες`,
    ),
  presetId: presetIdSchema,
  targetSceneSeconds: z
    .number()
    .min(MIN_TARGET_SCENE_SECONDS)
    .max(MAX_TARGET_SCENE_SECONDS)
    .default(DEFAULT_TARGET_SCENE_SECONDS),
});

/**
 * POST { rawScript, presetId, targetSceneSeconds? }
 * -> { scenes: [{ title, narrationText, ttsText, motionType, durationInSeconds }], provider, model?, warning? }
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { presetId, ...body } = await parseJsonBody(request, bodySchema);
    const preset = await requirePreset(presetId);
    return Response.json(
      await splitScript({ ...body, preset, signal: request.signal }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
