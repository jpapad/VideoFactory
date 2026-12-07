import type {
  BackgroundMusic,
  Episode,
  EpisodeSeo,
  PresetId,
  Scene,
  SceneEffects,
} from "../types/episode";
import type { GeneratedAudio } from "./api-client";
import { normalizeBrandClips, type BrandClipKind } from "./brand-clips";
import { normalizeEffects } from "./scene-effects";
import { insertSceneAt, moveSceneTo } from "./scene-timeline";
import { clampSceneSeconds } from "./timing";
import { voiceKey } from "./voices";

export type EditableSceneFields = Pick<
  Scene,
  | "title"
  | "narrationText"
  | "ttsText"
  | "imageUrl"
  | "motionType"
  | "imagePrompt"
  | "overlayCard"
  | "voiceId"
>;

/** Οι ρυθμίσεις εμφάνισης του επεισοδίου. undefined = το default του καναλιού. */
export type EpisodeLookFields = Pick<
  Episode,
  | "subtitleStyleOverride"
  | "cardThemeOverride"
  | "visualEffect"
  | "showProgressBar"
  | "watermarkText"
  | "transitionSfx"
>;

export type EpisodeAction =
  | { type: "replace"; episode: Episode }
  | { type: "set-title"; title: string }
  | { type: "set-preset"; presetId: PresetId }
  /** Η σκηνή φτιάχνεται εκτός reducer (τυχαίο id), ώστε ο reducer να μένει καθαρός. */
  | { type: "add-scene"; scene: Scene }
  | { type: "remove-scene"; id: string }
  | { type: "move-scene"; id: string; offset: -1 | 1 }
  /** Timeline: μετακίνηση σε οποιαδήποτε θέση (drag & drop). */
  | { type: "move-scene-to"; id: string; index: number }
  /** Timeline: νέα σκηνή σε συγκεκριμένη θέση (π.χ. μετά την επιλεγμένη). */
  | { type: "insert-scene"; scene: Scene; index: number }
  | { type: "edit-scene"; id: string; patch: Partial<EditableSceneFields> }
  | { type: "set-duration"; id: string; seconds: number }
  | { type: "reset-duration"; id: string }
  | { type: "import-scenes"; scenes: Scene[]; mode: "replace" | "append" }
  | { type: "set-music"; music: BackgroundMusic | undefined }
  | {
      type: "load-pack";
      title: string;
      presetId: PresetId;
      scenes: Scene[];
      seo: EpisodeSeo;
      mode: "replace" | "append";
      /**
       * Η σειρά που διαλέχτηκε στη Δημιουργία από Ιδέα (μόνο με replace). null = χωρίς σειρά·
       * λείπει = όπως ήταν (ή καμία, αν άλλαξε το κανάλι).
       */
      seriesId?: string | null;
    }
  | { type: "set-seo"; seo: EpisodeSeo | undefined }
  | { type: "set-look"; patch: Partial<EpisodeLookFields> }
  /** Η σειρά του καναλιού όπου ανήκει το επεισόδιο· undefined = χωρίς σειρά. */
  | { type: "set-series"; seriesId: string | undefined }
  /** Φωνή αφήγησης του επεισοδίου· undefined = η φωνή του καναλιού. */
  | { type: "set-voice"; voiceId: string | undefined }
  /**
   * Εφέ εικόνας του επεισοδίου (π.χ. ένα Style Pack). Με patch αλλάζουν μόνο οι άξονες που δίνονται
   * (undefined = όπως πάντα)· με null σβήνουν όλα.
   */
  | { type: "set-episode-effects"; patch: Partial<SceneEffects> | null }
  /**
   * Εφέ μιας σκηνής (override). undefined σε άξονα = κληρονομιά από το επεισόδιο· null = η σκηνή
   * κληρονομεί τα πάντα.
   */
  | { type: "set-scene-effects"; id: string; patch: Partial<SceneEffects> | null }
  /**
   * Intro/Outro βίντεο του επεισοδίου: true/false, ή undefined = ό,τι ορίζει το κανάλι. Χωρίς
   * τιμές το πεδίο σβήνεται, όπως στα παλιά επεισόδια.
   */
  | { type: "set-brand-clip"; kind: BrandClipKind; value: boolean | undefined }
  | {
      type: "update-music";
      patch: Partial<
        Pick<BackgroundMusic, "volume" | "duckingVolume" | "loop">
      >;
    }
  | {
      type: "audio-generated";
      id: string;
      audio: GeneratedAudio;
      sourceText: string;
      /** Η φωνή που ζητήθηκε (undefined = ELEVENLABS_VOICE_ID). Μένει στο audioMeta. */
      voiceId?: string;
    };

function withScenes(episode: Episode, scenes: Scene[]): Episode {
  return {
    ...episode,
    scenes: scenes.map((scene, order) =>
      scene.order === order ? scene : { ...scene, order },
    ),
  };
}

/** Με ή χωρίς σειρά: χωρίς σειρά, το πεδίο δεν μένει καθόλου στο JSON. */
function withSeries(episode: Episode, seriesId: string | null | undefined): Episode {
  const { seriesId: _previous, ...rest } = episode;
  void _previous;
  return seriesId ? { ...rest, seriesId } : rest;
}

/** Τα εφέ μετά από ένα patch· χωρίς άξονες, το πεδίο δεν μένει καθόλου στο JSON. */
function withEffects<T extends { effects?: SceneEffects }>(
  target: T,
  patch: Partial<SceneEffects> | null,
): T {
  const { effects: previous, ...rest } = target;
  const effects = patch === null ? undefined : normalizeEffects({ ...previous, ...patch });
  return (effects ? { ...rest, effects } : rest) as T;
}

function mapScene(
  episode: Episode,
  id: string,
  update: (scene: Scene) => Scene,
): Episode {
  return {
    ...episode,
    scenes: episode.scenes.map((s) => (s.id === id ? update(s) : s)),
  };
}

export function episodeReducer(
  episode: Episode,
  action: EpisodeAction,
): Episode {
  switch (action.type) {
    case "replace":
      return action.episode;
    case "set-title":
      return { ...episode, title: action.title };
    case "set-preset":
      // Μια σειρά ανήκει σε ένα κανάλι: σε άλλο κανάλι το επεισόδιο μένει χωρίς σειρά.
      return action.presetId === episode.presetId
        ? episode
        : withSeries({ ...episode, presetId: action.presetId }, null);
    case "set-series":
      return withSeries(episode, action.seriesId);
    case "add-scene":
      return withScenes(episode, [...episode.scenes, action.scene]);
    case "remove-scene":
      return withScenes(
        episode,
        episode.scenes.filter((scene) => scene.id !== action.id),
      );
    case "move-scene": {
      const from = episode.scenes.findIndex((s) => s.id === action.id);
      const to = from + action.offset;
      if (from < 0 || to < 0 || to >= episode.scenes.length) return episode;
      const scenes = [...episode.scenes];
      [scenes[from], scenes[to]] = [scenes[to], scenes[from]];
      return withScenes(episode, scenes);
    }
    case "move-scene-to": {
      const from = episode.scenes.findIndex((s) => s.id === action.id);
      if (from < 0 || from === action.index) return episode;
      return { ...episode, scenes: moveSceneTo(episode.scenes, action.id, action.index) };
    }
    case "insert-scene":
      return {
        ...episode,
        scenes: insertSceneAt(episode.scenes, action.scene, action.index),
      };
    case "edit-scene":
      return mapScene(episode, action.id, (s) => ({ ...s, ...action.patch }));
    case "set-duration":
      return mapScene(episode, action.id, (s) => ({
        ...s,
        durationInSeconds: clampSceneSeconds(action.seconds),
        isDurationManual: true,
      }));
    case "reset-duration":
      return mapScene(episode, action.id, (s) => ({
        ...s,
        durationInSeconds: clampSceneSeconds(
          s.audioMeta?.durationInSeconds ?? s.durationInSeconds,
        ),
        isDurationManual: false,
      }));
    case "import-scenes":
      return withScenes(
        episode,
        action.mode === "replace"
          ? action.scenes
          : [...episode.scenes, ...action.scenes],
      );
    case "set-music":
      return { ...episode, backgroundMusic: action.music };
    case "load-pack": {
      const replace = action.mode === "replace";
      const next = withScenes(
        {
          ...episode,
          title: replace ? action.title : episode.title,
          presetId: replace ? action.presetId : episode.presetId,
          seo: replace || !episode.seo ? action.seo : episode.seo,
        },
        replace ? action.scenes : [...episode.scenes, ...action.scenes],
      );
      if (!replace) return next;
      if (action.seriesId !== undefined) return withSeries(next, action.seriesId);
      return action.presetId === episode.presetId ? next : withSeries(next, null);
    }
    case "set-seo":
      return { ...episode, seo: action.seo };
    case "set-look": {
      const next: Episode = { ...episode, ...action.patch };
      // Ένα πεδίο undefined σημαίνει «όπως το κανάλι»: δεν το κρατάμε καθόλου στο JSON.
      for (const key of Object.keys(action.patch) as (keyof EpisodeLookFields)[]) {
        if (next[key] === undefined) delete next[key];
      }
      return next;
    }
    case "set-episode-effects":
      return withEffects(episode, action.patch);
    case "set-scene-effects":
      return mapScene(episode, action.id, (scene) => withEffects(scene, action.patch));
    case "set-brand-clip": {
      const { brandClips: previous, ...rest } = episode;
      const brandClips = normalizeBrandClips({ ...previous, [action.kind]: action.value });
      return brandClips ? { ...rest, brandClips } : rest;
    }
    case "update-music": {
      if (!episode.backgroundMusic) return episode;
      const music = { ...episode.backgroundMusic, ...action.patch };
      // Το ducking χαμηλώνει τη μουσική, άρα δεν μπορεί να είναι πάνω από τη βασική ένταση.
      music.duckingVolume = Math.min(music.duckingVolume, music.volume);
      return { ...episode, backgroundMusic: music };
    }
    case "set-voice": {
      const voiceId = action.voiceId?.trim() || undefined;
      const { voiceId: _previous, ...rest } = episode;
      void _previous;
      return voiceId ? { ...rest, voiceId } : rest;
    }
    case "audio-generated":
      return mapScene(episode, action.id, (s) => ({
        ...s,
        audioUrl: action.audio.audioUrl,
        audioMeta: {
          durationInSeconds: action.audio.durationInSeconds,
          sourceText: action.sourceText,
          provider: action.audio.provider,
          voiceId: voiceKey(action.voiceId),
        },
        durationInSeconds: s.isDurationManual
          ? s.durationInSeconds
          : clampSceneSeconds(action.audio.durationInSeconds),
      }));
  }
}
