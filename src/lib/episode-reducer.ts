import type {
  BackgroundMusic,
  Episode,
  EpisodeSeo,
  PresetId,
  Scene,
} from "../types/episode";
import type { GeneratedAudio } from "./api-client";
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
    }
  | { type: "set-seo"; seo: EpisodeSeo | undefined }
  | { type: "set-look"; patch: Partial<EpisodeLookFields> }
  /** Φωνή αφήγησης του επεισοδίου· undefined = η φωνή του καναλιού. */
  | { type: "set-voice"; voiceId: string | undefined }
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
      return { ...episode, presetId: action.presetId };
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
      return withScenes(
        {
          ...episode,
          title: replace ? action.title : episode.title,
          presetId: replace ? action.presetId : episode.presetId,
          seo: replace || !episode.seo ? action.seo : episode.seo,
        },
        replace ? action.scenes : [...episode.scenes, ...action.scenes],
      );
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
