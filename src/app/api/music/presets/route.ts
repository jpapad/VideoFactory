import { z } from "zod";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
} from "@/server/http";
import { getMusicPresetTrack, listMusicPresets } from "@/server/music-presets";

/** GET -> { presets: [{ id, name, description }] } */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    return Response.json({ presets: listMusicPresets() });
  } catch (error) {
    return errorResponse(error);
  }
}

const bodySchema = z.object({ id: z.string().max(64) });

/** POST { id } -> { url, name, durationInSeconds } */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { id } = await parseJsonBody(request, bodySchema);
    return Response.json(await getMusicPresetTrack(id));
  } catch (error) {
    return errorResponse(error);
  }
}
