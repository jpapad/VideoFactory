import { z } from "zod";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
  UserFacingError,
} from "@/server/http";
import {
  listMusicLibrary,
  searchFreeToUse,
  downloadFreeToUseTrack,
  copyLibraryTrack,
} from "@/server/music-pool";

/**
 * GET ?source=local -> { categories: { history: [...], kids: [...], ... } }
 * GET ?source=freetouse&query=... -> { tracks: [...] } (μόνο δωρεάν, μη premium)
 */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    const params = new URL(request.url).searchParams;
    const source = params.get("source");
    if (source === "local") {
      return Response.json({ categories: await listMusicLibrary() });
    }
    if (source === "freetouse") {
      const query = (params.get("query") ?? "").trim().slice(0, 100);
      if (!query) throw new UserFacingError("Γράψε τι μουσική ψάχνεις.");
      return Response.json({
        tracks: await searchFreeToUse(query, request.signal),
      });
    }
    throw new UserFacingError("Το source πρέπει να είναι local ή freetouse.");
  } catch (error) {
    return errorResponse(error);
  }
}

const bodySchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("local"),
    category: z.string().max(32),
    file: z.string().max(200),
  }),
  z.object({
    source: z.literal("freetouse"),
    trackId: z.string().uuid("Μη έγκυρο id κομματιού"),
  }),
]);

/**
 * POST { source: "local", category, file } | { source: "freetouse", trackId }
 * -> 201 { url, name, durationInSeconds, attribution?, sourceUrl? }
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const body = await parseJsonBody(request, bodySchema);
    const track =
      body.source === "local"
        ? await copyLibraryTrack(body.category, body.file)
        : await downloadFreeToUseTrack(body.trackId, request.signal);
    return Response.json(track, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
