import { z } from "zod";
import { episodeSchema } from "@/lib/episode-schema";
import {
  deleteEpisode,
  episodeFilePath,
  requireEpisode,
  saveEpisode,
} from "@/server/episodes-store";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
  UserFacingError,
} from "@/server/http";

const bodySchema = z.object({ episode: episodeSchema });

type Context = RouteContext<"/api/projects/[id]">;

/** Ελέγχει το id πριν γίνει όνομα αρχείου (400 για «..», κενά, slashes κ.λπ.). */
async function idFrom({ params }: Context): Promise<string> {
  const { id } = await params;
  episodeFilePath(id);
  return id;
}

/** GET -> { episode } */
export async function GET(request: Request, context: Context) {
  try {
    assertLocalRequest(request);
    return Response.json({ episode: await requireEpisode(await idFrom(context)) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** PUT { episode } -> { episode }: auto-save. Status, updatedAt, export και thumbnail τα ορίζει ο server. */
export async function PUT(request: Request, context: Context) {
  try {
    assertLocalRequest(request);
    const id = await idFrom(context);
    const { episode } = await parseJsonBody(request, bodySchema);
    if (episode.id !== id) {
      throw new UserFacingError("Το id του επεισοδίου δεν ταιριάζει με τη διεύθυνση.");
    }
    return Response.json({ episode: await saveEpisode(episode) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** DELETE -> { id, removedFiles, keptFiles } */
export async function DELETE(request: Request, context: Context) {
  try {
    assertLocalRequest(request);
    return Response.json(await deleteEpisode(await idFrom(context)));
  } catch (error) {
    return errorResponse(error);
  }
}
