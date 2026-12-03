import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { saveLibraryEpisode } from "@/lib/api-client";
import {
  withoutServerFields,
  type ServerOwnedFields,
} from "@/lib/episode-library";
import { ACTIVE_EPISODE_KEY } from "@/lib/episode-migration";
import { episodeReducer } from "@/lib/episode-reducer";
import type { Episode, EpisodeStatus } from "@/types/episode";

/** Πόση ησυχία περιμένει το auto-save πριν γράψει στον δίσκο. */
const SAVE_DELAY_MS = 700;

export type SaveState =
  | { status: "saved"; at: string | null }
  | { status: "pending" }
  | { status: "saving" }
  | { status: "error"; message: string };

export type EpisodeMeta = ServerOwnedFields & { status?: EpisodeStatus };

const contentOf = (episode: Episode) =>
  JSON.stringify(withoutServerFields(episode));

const metaOf = (episode: Episode): EpisodeMeta => ({
  status: episode.status,
  updatedAt: episode.updatedAt,
  exportedVideoUrl: episode.exportedVideoUrl,
  thumbnailUrl: episode.thumbnailUrl,
});

/**
 * Το επεισόδιο που επεξεργαζόμαστε, με αυτόματη αποθήκευση στο data/episodes/<id>.json.
 * Status, export και thumbnail («meta») τα ορίζει ο server και έρχονται με κάθε αποθήκευση.
 */
export function useEpisode(initial: Episode) {
  const [episode, dispatch] = useReducer(episodeReducer, initial);
  const [meta, setMeta] = useState<EpisodeMeta>(() => metaOf(initial));
  const [save, setSave] = useState<SaveState>({
    status: "saved",
    at: initial.updatedAt ?? null,
  });
  const latest = useRef(episode);
  const savedContent = useRef(contentOf(initial));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);

  const persist = useCallback(async (): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    // Μία αποθήκευση τη φορά, πάντα με την πιο πρόσφατη εκδοχή.
    while (inFlight.current) await inFlight.current;
    const current = latest.current;
    const content = contentOf(current);
    if (content === savedContent.current) return;
    setSave({ status: "saving" });
    inFlight.current = saveLibraryEpisode(current).then(
      (saved) => {
        savedContent.current = content;
        setMeta(metaOf(saved));
        if (contentOf(latest.current) === content) {
          setSave({ status: "saved", at: saved.updatedAt ?? null });
        }
      },
      (error: unknown) =>
        setSave({
          status: "error",
          message: error instanceof Error ? error.message : String(error),
        }),
    );
    try {
      await inFlight.current;
    } finally {
      inFlight.current = null;
    }
  }, []);

  useEffect(() => {
    latest.current = episode;
    if (contentOf(episode) === savedContent.current) return;
    setSave((current) =>
      current.status === "saving" ? current : { status: "pending" },
    );
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(), SAVE_DELAY_MS);
  }, [episode, persist]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_EPISODE_KEY, initial.id);
    } catch {
      // Χωρίς localStorage απλώς ανοίγει το πιο πρόσφατο επεισόδιο την επόμενη φορά.
    }
  }, [initial.id]);

  // Αν η σελίδα κλείσει πριν το auto-save, η τελευταία αλλαγή στέλνεται με keepalive.
  useEffect(() => {
    const onPageHide = () => {
      if (contentOf(latest.current) !== savedContent.current) {
        void saveLibraryEpisode(latest.current, { keepalive: true }).catch(
          () => undefined,
        );
      }
    };
    window.addEventListener("pagehide", onPageHide);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      // Πριν αλλάξει επεισόδιο, το Studio καλεί flush(): εδώ μένει μόνο ο χρονοδιακόπτης.
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  /** Ξαναδιαβάζει status/export/thumbnail από τον server (π.χ. μετά από render). */
  const refreshMeta = useCallback((patch: EpisodeMeta) => {
    setMeta((current) => ({ ...current, ...patch }));
  }, []);

  return { episode, dispatch, meta, refreshMeta, save, flush: persist };
}
