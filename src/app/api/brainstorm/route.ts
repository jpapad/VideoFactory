import { z } from "zod";
import { MAX_CATEGORY_LENGTH, MAX_EXCLUDED_TITLES } from "@/lib/brainstorm";
import { presetIdSchema } from "@/lib/episode-schema";
import { brainstormIdeas } from "@/server/brainstorm";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
} from "@/server/http";
import { requirePreset } from "@/server/presets-store";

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
});

/**
 * POST { categoryPrompt, presetId?, excludeTitles? }
 * -> { suggestions: [{ title, hook, suggestedBlueprint }], source: "llm" | "local", model?, notice? }
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { categoryPrompt, presetId, excludeTitles } = await parseJsonBody(
      request,
      bodySchema,
    );
    const preset = presetId ? await requirePreset(presetId) : null;
    return Response.json(
      await brainstormIdeas({
        categoryPrompt,
        preset,
        excludeTitles,
        signal: request.signal,
      }),
    );
  } catch (error) {
    return errorResponse(error);
  }
}
