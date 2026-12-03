import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { generateSceneAudio } from "@/lib/api-client";
import type { EpisodeAction } from "@/lib/episode-reducer";
import {
  getAudioStatus,
  getSceneTitle,
  getScenesNeedingAudio,
  getTtsInput,
} from "@/lib/scene";
import type { Episode } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";

export type BatchAudioState =
  | { status: "idle" }
  | { status: "running"; done: number; total: number; current: string }
  | { status: "done"; total: number }
  | { status: "cancelled"; done: number; total: number }
  | { status: "error"; done: number; total: number; message: string };

/**
 * «Generate All Audio»: φτιάχνει σειριακά ήχο για όσες σκηνές δεν έχουν ή έχουν ξεπερασμένο.
 * Σε κάθε βήμα διαβάζει την τρέχουσα μορφή της σκηνής, οπότε αλλαγές κατά τη διάρκεια μετράνε.
 * Σταματά στο πρώτο σφάλμα: αν το ElevenLabs απορρίπτει το κλειδί, οι επόμενες θα αποτύχουν κι αυτές.
 */
export function useBatchAudio({
  episode,
  rules,
  voiceId,
  dispatch,
}: {
  episode: Episode;
  rules: readonly PronunciationRule[] | null;
  voiceId: string | undefined;
  dispatch: Dispatch<EpisodeAction>;
}) {
  const [state, setState] = useState<BatchAudioState>({ status: "idle" });
  const episodeRef = useRef(episode);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    episodeRef.current = episode;
  }, [episode]);

  const pending = rules
    ? getScenesNeedingAudio(episode.scenes, rules).length
    : 0;

  const start = useCallback(async () => {
    if (!rules) return;
    const queue = getScenesNeedingAudio(episodeRef.current.scenes, rules).map(
      (scene) => scene.id,
    );
    if (queue.length === 0) return;
    const current = new AbortController();
    controller.current = current;
    let done = 0;

    for (const id of queue) {
      const scene = episodeRef.current.scenes.find((s) => s.id === id);
      // Διαγράφηκε ή διορθώθηκε στο μεταξύ (π.χ. με το κουμπί της σκηνής): προχωράμε.
      if (!scene || getAudioStatus(scene, rules) === "ready") {
        done += 1;
        continue;
      }
      setState({
        status: "running",
        done,
        total: queue.length,
        current: getSceneTitle(scene),
      });
      const text = getTtsInput(scene, rules);
      try {
        const audio = await generateSceneAudio(scene.id, text, {
          voiceId,
          signal: current.signal,
        });
        dispatch({
          type: "audio-generated",
          id: scene.id,
          audio,
          sourceText: text,
        });
        done += 1;
      } catch (error) {
        setState(
          current.signal.aborted
            ? { status: "cancelled", done, total: queue.length }
            : {
                status: "error",
                done,
                total: queue.length,
                message: `«${getSceneTitle(scene)}»: ${error instanceof Error ? error.message : String(error)}`,
              },
        );
        return;
      }
      if (current.signal.aborted) {
        setState({ status: "cancelled", done, total: queue.length });
        return;
      }
    }
    setState({ status: "done", total: queue.length });
  }, [rules, voiceId, dispatch]);

  const cancel = useCallback(() => controller.current?.abort(), []);
  const reset = useCallback(() => setState({ status: "idle" }), []);

  return { state, pending, start, cancel, reset };
}
