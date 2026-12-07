import { presetIdSchema } from "@/lib/episode-schema";
import { seriesIdSchema, seriesInputSchema } from "@/lib/series";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
  UserFacingError,
} from "@/server/http";
import {
  createSeries,
  deleteSeries,
  listSeries,
  updateSeries,
} from "@/server/series-store";

const createSchema = seriesInputSchema.extend({ channelId: presetIdSchema });
const updateSchema = seriesInputSchema.extend({ id: seriesIdSchema });

/** GET [?channelId=...] -> { series }: όλες ή μόνο του καναλιού, αλφαβητικά. */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    const raw = new URL(request.url).searchParams.get("channelId");
    const channelId = raw === null ? undefined : presetIdSchema.safeParse(raw);
    if (channelId && !channelId.success) {
      throw new UserFacingError("Μη έγκυρο κανάλι.");
    }
    return Response.json({ series: await listSeries(channelId?.data) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST { channelId, name, description?, defaultVoiceId? } -> 201 { series } */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { channelId, ...input } = await parseJsonBody(request, createSchema);
    return Response.json({ series: await createSeries(channelId, input) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

/** PUT { id, name, description?, defaultVoiceId? } -> { series }. Το κανάλι δεν αλλάζει. */
export async function PUT(request: Request) {
  try {
    assertLocalRequest(request);
    const { id, ...input } = await parseJsonBody(request, updateSchema);
    return Response.json({ series: await updateSeries(id, input) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** DELETE ?id=series-... -> { deleted, episodesUpdated }: τα επεισόδια μένουν, χωρίς σειρά. */
export async function DELETE(request: Request) {
  try {
    assertLocalRequest(request);
    const id = seriesIdSchema.safeParse(new URL(request.url).searchParams.get("id"));
    if (!id.success) throw new UserFacingError("Λείπει ή δεν είναι έγκυρο το id της σειράς.");
    return Response.json(await deleteSeries(id.data));
  } catch (error) {
    return errorResponse(error);
  }
}

