import { z } from "zod";
import { MAX_RECIPE_URL } from "@/lib/recipe";
import { assertLocalRequest, errorResponse, parseJsonBody } from "@/server/http";
import { fetchRecipeFromUrl } from "@/server/recipe/fetch";

const bodySchema = z.object({
  url: z.string().trim().min(1, "Γράψε ένα URL").max(MAX_RECIPE_URL),
});

/**
 * POST { url } -> { ok: true, recipe }
 * Κατεβάζει μόνο από δημόσιες διευθύνσεις (έλεγχος SSRF σε κάθε redirect), 8 δευτ., έως 2 MB.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { url } = await parseJsonBody(request, bodySchema);
    const recipe = await fetchRecipeFromUrl(url, request.signal);
    return Response.json({ ok: true, recipe });
  } catch (error) {
    return errorResponse(error);
  }
}
