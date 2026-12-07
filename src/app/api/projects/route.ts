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
import { seriesIdSchema } from "@/lib/series";
import {
  createEpisode,
  duplicateEpisode,
  importEpisode,
  listEpisodes,
  requireEpisode,
  setEpisodeSeries,
} from "@/server/episodes-store";
import { requireChannelSeries } from "@/server/series-store";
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
    /** Η ενεργή σειρά του καναλιού: το νέο επεισόδιο μπαίνει εκεί. */
    seriesId: seriesIdSchema.optional(),
  }),
  /** Duplicate: ίδιο σενάριο και ρυθμίσεις, δικά του αρχεία, νέο id. */
  z.object({
    action: z.literal("duplicate"),
    sourceId: idSchema,
    title: titleSchema,
  }),
  /** Μεταφορά του επεισοδίου που ήταν στο localStorage (πριν το Milestone 5). */
  z.object({ action: z.literal("import"), episode: episodeSchema }),
  /** Αλλαγή σειράς ενός επεισοδίου από τη Βιβλιοθήκη· null = χωρίς σειρά. */
  z.object({
    action: z.literal("set-series"),
    id: idSchema,
    seriesId: seriesIdSchema.nullable(),
  }),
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

/** POST { action: "create" | "duplicate" | "import" | "set-series", ... } -> 201 { episode } */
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
    if (body.action === "set-series") {
      const stored = await requireEpisode(body.id);
      if (body.seriesId) await requireChannelSeries(body.seriesId, stored.presetId);
      return Response.json({
        episode: await setEpisodeSeries(body.id, body.seriesId ?? undefined),
      });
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
    const episode = createBlankEpisode(preset.id, body.title);
    if (body.seriesId) {
      // Μόνο σειρά του ίδιου καναλιού· η φωνή της σειράς γίνεται η φωνή του νέου επεισοδίου.
      const series = await requireChannelSeries(body.seriesId, preset.id);
      episode.seriesId = series.id;
      if (series.defaultVoiceId) episode.voiceId = series.defaultVoiceId;
    }
    return Response.json({ episode: await createEpisode(episode) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
