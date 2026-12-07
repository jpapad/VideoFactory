import { errorResponse } from "@/server/http";
import { getBrandClipStatuses } from "@/server/brand-clips";

/**
 * GET ?aspect=16:9|9:16 -> { clips: { intro, outro } }. Ποια Intro/Outro βίντεο υπάρχουν στο
 * public/assets/brand/ και πόσο διαρκούν.
 */
export async function GET(request: Request) {
  try {
    const aspect = new URL(request.url).searchParams.get("aspect");
    const clips = await getBrandClipStatuses(aspect === "9:16" ? "9:16" : "16:9");
    return Response.json({ clips }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}
