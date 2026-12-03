import { z } from "zod";
import { episodeSchema } from "@/lib/episode-schema";
import {
  NDJSON_MIME,
  type RenderEvent,
  type RenderStage,
} from "@/lib/render-events";
import {
  assertLocalRequest,
  errorResponse,
  parseJsonBody,
  toUserMessage,
} from "@/server/http";
import { renderEpisode } from "@/server/render";

const bodySchema = z.object({ episode: episodeSchema });

/** Το Remotion αναφέρει πρόοδο εκατοντάδες φορές το δευτερόλεπτο· η οθόνη δεν χρειάζεται τόσες. */
const PROGRESS_INTERVAL_MS = 100;

/**
 * Προεπιλογή: περιμένει να τελειώσει και επιστρέφει JSON { url, ... }.
 * Με Accept: application/x-ndjson στέλνει ροή από RenderEvent (πρόοδος, μετά done/error).
 * Και στις δύο περιπτώσεις, αν κλείσει η σύνδεση το render ακυρώνεται.
 */
export async function POST(request: Request) {
  try {
    assertLocalRequest(request);
    const { episode } = await parseJsonBody(request, bodySchema);
    const { origin } = new URL(request.url);

    if (!request.headers.get("accept")?.includes(NDJSON_MIME)) {
      return Response.json(
        await renderEpisode({
          episode,
          origin,
          signal: request.signal,
          onProgress: () => undefined,
        }),
      );
    }

    const abort = new AbortController();
    request.signal.addEventListener("abort", () => abort.abort(), {
      once: true,
    });
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: RenderEvent) => {
          if (abort.signal.aborted) return;
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };
        let lastStage: RenderStage | null = null;
        let lastSentAt = 0;
        const sendProgress = (stage: RenderStage, progress: number) => {
          const now = Date.now();
          if (stage === lastStage && now - lastSentAt < PROGRESS_INTERVAL_MS) {
            return;
          }
          lastStage = stage;
          lastSentAt = now;
          send({ type: "progress", stage, progress });
        };
        try {
          const result = await renderEpisode({
            episode,
            origin,
            signal: abort.signal,
            onProgress: sendProgress,
          });
          send({ type: "done", result });
        } catch (error) {
          send({ type: "error", error: toUserMessage(error) });
        }
        if (!abort.signal.aborted) controller.close();
      },
      cancel: () => abort.abort(),
    });
    return new Response(stream, {
      headers: {
        "content-type": NDJSON_MIME,
        // no-transform: χωρίς gzip, που θα κρατούσε την πρόοδο σε buffer.
        "cache-control": "no-store, no-transform",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
