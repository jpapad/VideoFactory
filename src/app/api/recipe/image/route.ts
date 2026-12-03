import { z } from "zod";
import { MAX_RECIPE_URL } from "@/lib/recipe";
import { assertLocalRequest, errorResponse, parseJsonBody } from "@/server/http";
import { downloadRecipeImage } from "@/server/recipe/fetch";

const bodySchema = z.object({
  url: z.string().trim().min(1, "Λείπει το URL της φωτογραφίας").max(MAX_RECIPE_URL),
});

/**
 * POST { url } -> 201 { imageUrl }
 * Η φωτογραφία του άρθρου στο public/assets/ με τυχαίο όνομα (PNG/JPG/WebP, έως 10 MB).
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { url } = await parseJsonBody(request, bodySchema);
    const imageUrl = await downloadRecipeImage(url, request.signal);
    return Response.json({ imageUrl }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
