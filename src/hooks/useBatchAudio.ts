import { useCallback, useEffect, useRef, useState, type Dispatch } from "react";
import { generateSceneAudio } from "@/lib/api-client";
import type { EpisodeAction } from "@/lib/episode-reducer";
import {
  getAudioStatus,
  getBatchAudioQueue,
  getSceneAudioRequest,
  getSceneTitle,
  getScenesNeedingAudio,
  getSpokenText,
} from "@/lib/scene";
import type { ChannelPreset, Episode } from "@/types/episode";
import type { PronunciationRule } from "@/types/pronunciation";

/** force: «Επαναδημιουργία ήχου σε όλες τις σκηνές», αλλιώς «Generate All Audio». */
export type BatchAudioState =
  | { status: "idle" }
  | {
      status: "running";
      done: number;
      total: number;
      current: string;
      force: boolean;
    }
  | { status: "done"; total: number; force: boolean }
  | { status: "cancelled"; done: number; total: number; force: boolean }
  | {
      status: "error";
      done: number;
      total: number;
      message: string;
      force: boolean;
    };

/**
 * Μαζικός ήχος, σειριακά, σκηνή-σκηνή.
 * - «Generate All Audio»: όσες σκηνές δεν έχουν ή έχουν ξεπερασμένο ήχο.
 * - «Επαναδημιουργία ήχου σε όλες τις σκηνές» (force): όλες οι σκηνές με κείμενο, π.χ. μετά από
 *   αλλαγή φωνής. Αλλάζει μόνο ο ήχος και η διάρκεια· εικόνες, prompts και κάρτες μένουν.
 * Σε κάθε βήμα διαβάζει την τρέχουσα μορφή της σκηνής και του επεισοδίου, οπότε αλλαγές κατά τη
 * διάρκεια μετράνε. Σταματά στο πρώτο σφάλμα: αν το ElevenLabs απορρίπτει το κλειδί, οι επόμενες
 * θα αποτύχουν κι αυτές.
 */
export function useBatchAudio({
  episode,
  rules,
  preset,
  dispatch,
}: {
  episode: Episode;
  rules: readonly PronunciationRule[] | null;
  /** Για την προεπιλεγμένη φωνή του καναλιού. */
  preset: Pick<ChannelPreset, "defaultVoiceId">;
  dispatch: Dispatch<EpisodeAction>;
}) {
  const [state, setState] = useState<BatchAudioState>({ status: "idle" });
  const episodeRef = useRef(episode);
  const presetRef = useRef(preset);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    episodeRef.current = episode;
    presetRef.current = preset;
  }, [episode, preset]);

  const pending = rules
    ? getScenesNeedingAudio(episode.scenes, rules).length
    : 0;

  const start = useCallback(
    async ({ force = false }: { force?: boolean } = {}) => {
      if (!rules) return;
      const queue = getBatchAudioQueue(episodeRef.current.scenes, rules, {
        force,
      }).map((scene) => scene.id);
      if (queue.length === 0) return;
      const current = new AbortController();
      controller.current = current;
      let done = 0;
      const total = queue.length;

      for (const id of queue) {
        const scene = episodeRef.current.scenes.find((s) => s.id === id);
        // Διαγράφηκε, άδειασε, ή (χωρίς force) διορθώθηκε στο μεταξύ με το κουμπί της σκηνής.
        if (
          !scene ||
          getSpokenText(scene) === "" ||
          (!force && getAudioStatus(scene, rules) === "ready")
        ) {
          done += 1;
          continue;
        }
        setState({
          status: "running",
          done,
          total,
          current: getSceneTitle(scene),
          force,
        });
        const { text, voiceId } = getSceneAudioRequest(
          scene,
          episodeRef.current,
          presetRef.current,
          rules,
        );
        try {
          const audio = await generateSceneAudio(scene.id, text, {
            voiceId,
            force,
            signal: current.signal,
          });
          dispatch({
            type: "audio-generated",
            id: scene.id,
            audio,
            sourceText: text,
            voiceId,
          });
          done += 1;
        } catch (error) {
          setState(
            current.signal.aborted
              ? { status: "cancelled", done, total, force }
              : {
                  status: "error",
                  done,
                  total,
                  force,
                  message: `«${getSceneTitle(scene)}»: ${error instanceof Error ? error.message : String(error)}`,
                },
          );
          return;
        }
        if (current.signal.aborted) {
          setState({ status: "cancelled", done, total, force });
          return;
        }
      }
      setState({ status: "done", total, force });
    },
    [rules, dispatch],
  );

  const cancel = useCallback(() => controller.current?.abort(), []);
  const reset = useCallback(() => setState({ status: "idle" }), []);

  return { state, pending, start, cancel, reset };
}
