import { z } from "zod";
import { DEMO_EPISODE } from "@/data/demo-episode";
import {
  cloneEpisodeContent,
  createBlankEpisode,
} from "@/lib/episode-library";
import {
  episodeSchema,
  idSchema,
  presetIdSchema,
} from "@/lib/episode-schema";
import {
  createEpisode,
  duplicateEpisode,
  importEpisode,
  listEpisodes,
} from "@/server/episodes-store";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
} from "@/server/http";
import { requirePreset } from "@/server/presets-store";

const titleSchema = z.string().trim().max(300).optional();

const bodySchema = z.discriminatedUnion("action", [
  /** Νέο κενό επεισόδιο ή αντίγραφο του demo. */
  z.object({
    action: z.literal("create"),
    presetId: presetIdSchema.optional(),
    title: titleSchema,
    template: z.literal("demo").optional(),
  }),
  /** Duplicate: ίδιο σενάριο και ρυθμίσεις, δικά του αρχεία, νέο id. */
  z.object({
    action: z.literal("duplicate"),
    sourceId: idSchema,
    title: titleSchema,
  }),
  /** Μεταφορά του επεισοδίου που ήταν στο localStorage (πριν το Milestone 5). */
  z.object({ action: z.literal("import"), episode: episodeSchema }),
]);

/** GET -> { episodes, errors }: όλα τα επεισόδια, τα πιο πρόσφατα πρώτα. */
export async function GET(request: Request) {
  try {
    assertLocalRequest(request);
    return Response.json(await listEpisodes());
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST { action: "create" | "duplicate" | "import", ... } -> 201 { episode } */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const body = await parseJsonBody(request, bodySchema);
    if (body.action === "duplicate") {
      const episode = await duplicateEpisode(body.sourceId, body.title);
      return Response.json({ episode }, { status: 201 });
    }
    if (body.action === "import") {
      const { episode, created } = await importEpisode(body.episode);
      return Response.json({ episode }, { status: created ? 201 : 200 });
    }
    if (body.template === "demo") {
      const { episode } = cloneEpisodeContent(DEMO_EPISODE, {
        title: body.title || DEMO_EPISODE.title,
      });
      return Response.json(
        { episode: await createEpisode(episode) },
        { status: 201 },
      );
    }
    const preset = await requirePreset(body.presetId ?? DEMO_EPISODE.presetId);
    return Response.json(
      { episode: await createEpisode(createBlankEpisode(preset.id, body.title)) },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
