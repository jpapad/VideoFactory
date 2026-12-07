import type { BrandClipStatuses } from "./brand-clips";
import type {
  AspectRatio,
  ChannelPreset,
  DurationTargetId,
  Episode,
  PresetId,
  Series,
  StoryBlueprint,
  TtsProvider,
} from "../types/episode";
import type { SeriesInput } from "./series";
import type {
  PronunciationRule,
  PronunciationRuleInput,
} from "../types/pronunciation";
import type { BrainstormResult } from "./brainstorm";
import type { VoiceOption } from "./voices";
import type { EpisodeSummary } from "./episode-library";
import type { EpisodePack } from "./episode-pack";
import type {
  LibraryTrack,
  MusicLibraryCategory,
  MusicPresetInfo,
  MusicTrack,
  OnlineTrack,
} from "./music";
import type { PresetInput } from "./preset-schema";
import {
  NDJSON_MIME,
  type RenderEvent,
  type RenderResult,
  type RenderStage,
} from "./render-events";
import type { FetchedRecipe, RecipeData } from "./recipe";
import type {
  VisualTerm,
  VisualTermInput,
} from "../types/visual-dictionary";
import type { ScriptSplitResult } from "./script-split";

async function ensureOk(response: Response): Promise<Response> {
  if (response.ok) return response;
  const body = (await response.json().catch(() => null)) as {
    error?: string;
  } | null;
  throw new Error(
    body?.error ?? `Ο server απάντησε με σφάλμα ${response.status}.`,
  );
}

async function request(url: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw new Error(
      "Δεν υπάρχει σύνδεση με τον τοπικό server. Τρέχει το npm run dev;",
    );
  }
  return ensureOk(response);
}

function sendJson(
  url: string,
  method: "POST" | "PUT",
  body: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  return request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
}

export interface GeneratedAudio {
  audioUrl: string;
  durationInSeconds: number;
  provider: TtsProvider;
  /** Η φωνή που ζητήθηκε ("" = ELEVENLABS_VOICE_ID). Λείπει σε παλιές απαντήσεις. */
  voiceId?: string;
}

export async function generateSceneAudio(
  sceneId: string,
  ttsText: string,
  options: { voiceId?: string; force?: boolean; signal?: AbortSignal } = {},
): Promise<GeneratedAudio> {
  const response = await sendJson(
    "/api/scenes/audio",
    "POST",
    {
      sceneId,
      ttsText,
      voiceId: options.voiceId || undefined,
      ...(options.force ? { force: true } : {}),
    },
    options.signal,
  );
  return response.json();
}

export interface VoiceList {
  voices: VoiceOption[];
  /** "account": οι φωνές του λογαριασμού ElevenLabs· "builtin": η λίστα της εφαρμογής. */
  source: "account" | "builtin";
  /** Υπάρχει ELEVENLABS_API_KEY: ο ήχος θα είναι πραγματική φωνή. */
  hasElevenLabs: boolean;
  /** Υπάρχει ELEVENLABS_VOICE_ID ως default. */
  hasDefaultVoice: boolean;
  /** Πόσες ελληνικές φωνές υπάρχουν στη λίστα. */
  greekCount?: number;
  notice?: string;
}

export interface VoicePreviewAudio {
  blob: Blob;
  provider: TtsProvider;
  /** Ο server το είχε ήδη: δεν έγινε νέα κλήση στο ElevenLabs. */
  cached: boolean;
}

/** Το ελληνικό δείγμα μιας φωνής, για ακρόαση στον browser. Δεν αγγίζει τις σκηνές. */
export async function fetchVoicePreview(
  voiceId: string | undefined,
  signal?: AbortSignal,
): Promise<VoicePreviewAudio> {
  const response = await sendJson(
    "/api/voices/preview",
    "POST",
    voiceId ? { voiceId } : {},
    signal,
  );
  return {
    blob: await response.blob(),
    provider:
      response.headers.get("x-tts-provider") === "elevenlabs"
        ? "elevenlabs"
        : "placeholder",
    cached: response.headers.get("x-preview-cache") === "hit",
  };
}

export async function fetchVoices(): Promise<VoiceList> {
  const response = await request("/api/voices", { cache: "no-store" });
  return response.json();
}

export async function uploadSceneImage(
  sceneId: string,
  file: File,
): Promise<string> {
  const form = new FormData();
  form.set("sceneId", sceneId);
  form.set("file", file);
  const response = await request("/api/scenes/upload", {
    method: "POST",
    body: form,
  });
  const { imageUrl } = (await response.json()) as { imageUrl: string };
  return imageUrl;
}

// --- Λεξικό προφοράς

export async function fetchPronunciationRules(): Promise<PronunciationRule[]> {
  const response = await request("/api/pronunciations", { cache: "no-store" });
  const { rules } = (await response.json()) as { rules: PronunciationRule[] };
  return rules;
}

export async function createPronunciationRule(
  input: PronunciationRuleInput,
): Promise<PronunciationRule> {
  const response = await sendJson("/api/pronunciations", "POST", input);
  return ((await response.json()) as { rule: PronunciationRule }).rule;
}

export async function updatePronunciationRule(
  rule: PronunciationRule,
): Promise<PronunciationRule> {
  const response = await sendJson("/api/pronunciations", "PUT", rule);
  return ((await response.json()) as { rule: PronunciationRule }).rule;
}

export async function deletePronunciationRule(id: string): Promise<void> {
  await request(`/api/pronunciations?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// --- Σενάριο -> σκηνές

export async function splitScript(
  body: { rawScript: string; presetId: PresetId; targetSceneSeconds: number },
  signal: AbortSignal,
): Promise<ScriptSplitResult> {
  const response = await sendJson("/api/script/split", "POST", body, signal);
  return response.json();
}

// --- Intro / Outro βίντεο

export async function fetchBrandClips(
  aspectRatio: AspectRatio,
  signal?: AbortSignal,
): Promise<BrandClipStatuses> {
  const response = await request(
    `/api/brand-clips?aspect=${encodeURIComponent(aspectRatio)}`,
    { cache: "no-store", signal },
  );
  return ((await response.json()) as { clips: BrandClipStatuses }).clips;
}

// --- Presets

export async function fetchPresets(): Promise<ChannelPreset[]> {
  const response = await request("/api/presets", { cache: "no-store" });
  return ((await response.json()) as { presets: ChannelPreset[] }).presets;
}

export async function createPreset(input: PresetInput): Promise<ChannelPreset> {
  const response = await sendJson("/api/presets", "POST", input);
  return ((await response.json()) as { preset: ChannelPreset }).preset;
}

export async function updatePreset(
  id: string,
  input: PresetInput,
): Promise<ChannelPreset> {
  const response = await sendJson("/api/presets", "PUT", { id, ...input });
  return ((await response.json()) as { preset: ChannelPreset }).preset;
}

export async function deletePreset(id: string): Promise<void> {
  await request(`/api/presets?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

// --- Ιδέα -> επεισόδιο

export type LlmStatus =
  { provider: "anthropic" | "openai"; model: string } | { provider: null };

export async function fetchLlmStatus(): Promise<LlmStatus> {
  const response = await request("/api/episode/generate", {
    cache: "no-store",
  });
  return response.json();
}

export async function generateEpisode(
  body: {
    idea: string;
    presetId: PresetId;
    sceneCount: number;
    recipe?: RecipeData;
    durationTarget?: DurationTargetId;
    blueprint?: StoryBlueprint;
    referenceText?: string;
  },
  signal: AbortSignal,
): Promise<{ pack: EpisodePack; provider: string; model: string }> {
  const response = await sendJson(
    "/api/episode/generate",
    "POST",
    body,
    signal,
  );
  return response.json();
}

/** «Τι θα ήθελες να δημιουργήσεις;»: 6 προτάσεις επεισοδίων (με LLM ή τοπικές). */
export async function brainstormIdeas(
  body: {
    categoryPrompt: string;
    presetId?: PresetId;
    excludeTitles?: string[];
    /** Η επιλεγμένη σειρά του καναλιού. */
    seriesId?: string;
  },
  signal: AbortSignal,
): Promise<BrainstormResult> {
  const response = await sendJson("/api/brainstorm", "POST", body, signal);
  return response.json();
}

// --- Μουσική υπόκρουση

export async function uploadMusic(file: File): Promise<MusicTrack> {
  const form = new FormData();
  form.set("file", file);
  const response = await request("/api/music/upload", {
    method: "POST",
    body: form,
  });
  return response.json();
}

export async function fetchMusicPresets(): Promise<MusicPresetInfo[]> {
  const response = await request("/api/music/presets");
  return ((await response.json()) as { presets: MusicPresetInfo[] }).presets;
}

export async function selectMusicPreset(id: string): Promise<MusicTrack> {
  const response = await sendJson("/api/music/presets", "POST", { id });
  return response.json();
}

export async function fetchMusicLibrary(): Promise<
  Record<MusicLibraryCategory, LibraryTrack[]>
> {
  const response = await request("/api/music/pool?source=local", {
    cache: "no-store",
  });
  return (
    (await response.json()) as {
      categories: Record<MusicLibraryCategory, LibraryTrack[]>;
    }
  ).categories;
}

export function libraryPreviewUrl(track: LibraryTrack): string {
  return `/api/music/pool/file?category=${encodeURIComponent(track.category)}&file=${encodeURIComponent(track.file)}`;
}

export async function searchOnlineMusic(
  query: string,
  signal: AbortSignal,
): Promise<OnlineTrack[]> {
  const response = await request(
    `/api/music/pool?source=freetouse&query=${encodeURIComponent(query)}`,
    { signal, cache: "no-store" },
  );
  return ((await response.json()) as { tracks: OnlineTrack[] }).tracks;
}

export async function selectPoolTrack(
  body:
    | { source: "local"; category: string; file: string }
    | { source: "freetouse"; trackId: string },
): Promise<MusicTrack> {
  const response = await sendJson("/api/music/pool", "POST", body);
  return response.json();
}

export async function deleteMusic(url: string): Promise<void> {
  await request(`/api/music/upload?url=${encodeURIComponent(url)}`, {
    method: "DELETE",
  });
}

// --- Εξαγωγή

async function* readLines(
  stream: ReadableStream<Uint8Array<ArrayBuffer>>,
): AsyncGenerator<string> {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop() ?? "";
    yield* lines;
  }
  if (buffer) yield buffer;
}

export async function renderEpisode({
  episode,
  signal,
  onProgress,
}: {
  episode: Episode;
  signal: AbortSignal;
  onProgress: (stage: RenderStage, progress: number) => void;
}): Promise<RenderResult> {
  const response = await request("/api/render", {
    method: "POST",
    headers: { "content-type": "application/json", accept: NDJSON_MIME },
    body: JSON.stringify({ episode }),
    signal,
  });
  if (response.body) {
    for await (const line of readLines(response.body)) {
      const event = JSON.parse(line) as RenderEvent;
      if (event.type === "done") return event.result;
      if (event.type === "error") throw new Error(event.error);
      onProgress(event.stage, event.progress);
    }
  }
  throw new Error("Η σύνδεση έκλεισε πριν ολοκληρωθεί η εξαγωγή.");
}

// --- Βιβλιοθήκη επεισοδίων

export async function fetchEpisodes(): Promise<{
  episodes: EpisodeSummary[];
  errors: { file: string; error: string }[];
}> {
  return (await request("/api/projects")).json();
}

export async function fetchEpisode(id: string): Promise<Episode> {
  const response = await request(`/api/projects/${encodeURIComponent(id)}`);
  return ((await response.json()) as { episode: Episode }).episode;
}

async function postProject(body: unknown): Promise<Episode> {
  const response = await sendJson("/api/projects", "POST", body);
  return ((await response.json()) as { episode: Episode }).episode;
}

export const createLibraryEpisode = (options: {
  presetId?: PresetId;
  title?: string;
  template?: "demo";
  /** Η ενεργή σειρά του καναλιού. */
  seriesId?: string;
}) => postProject({ action: "create", ...options });

/** Αλλαγή σειράς ενός επεισοδίου που δεν είναι ανοιχτό· null = χωρίς σειρά. */
export const setLibraryEpisodeSeries = (id: string, seriesId: string | null) =>
  postProject({ action: "set-series", id, seriesId });

// --- Σειρές

export async function fetchSeries(channelId?: PresetId): Promise<Series[]> {
  const query = channelId ? `?channelId=${encodeURIComponent(channelId)}` : "";
  const response = await request(`/api/series${query}`);
  return ((await response.json()) as { series: Series[] }).series;
}

export async function createSeries(
  channelId: PresetId,
  input: SeriesInput,
): Promise<Series> {
  const response = await sendJson("/api/series", "POST", { channelId, ...input });
  return ((await response.json()) as { series: Series }).series;
}

export async function updateSeries(id: string, input: SeriesInput): Promise<Series> {
  const response = await sendJson("/api/series", "PUT", { id, ...input });
  return ((await response.json()) as { series: Series }).series;
}

export async function deleteSeries(
  id: string,
): Promise<{ deleted: string; episodesUpdated: number }> {
  const response = await request(`/api/series?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return response.json();
}

export const duplicateLibraryEpisode = (sourceId: string) =>
  postProject({ action: "duplicate", sourceId });

export const importLibraryEpisode = (episode: Episode) =>
  postProject({ action: "import", episode });

/** Auto-save. Με keepalive το αίτημα ολοκληρώνεται ακόμη κι αν η σελίδα κλείνει. */
export async function saveLibraryEpisode(
  episode: Episode,
  { keepalive = false }: { keepalive?: boolean } = {},
): Promise<Episode> {
  const response = await request(
    `/api/projects/${encodeURIComponent(episode.id)}`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ episode }),
      keepalive,
    },
  );
  return ((await response.json()) as { episode: Episode }).episode;
}

export interface DeletedEpisode {
  id: string;
  removedFiles: string[];
  keptFiles: string[];
}

export async function deleteLibraryEpisode(id: string): Promise<DeletedEpisode> {
  const response = await request(`/api/projects/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return response.json();
}

// --- Φάκελος Έργου

/** Η λήψη του Φακέλου Έργου ως .zip (απλός σύνδεσμος: ο browser κατεβάζει το αρχείο). */
export function projectPackageUrl(id: string): string {
  return `/api/projects/${encodeURIComponent(id)}/package`;
}

/** Ο Φάκελος Έργου ως .zip, με το όνομα αρχείου που προτείνει ο server. */
export async function downloadProjectZip(
  id: string,
): Promise<{ blob: Blob; fileName: string }> {
  const response = await request(projectPackageUrl(id));
  const disposition = response.headers.get("content-disposition") ?? "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const fileName = encoded ? decodeURIComponent(encoded) : `${id}.zip`;
  return { blob: await response.blob(), fileName };
}

export interface SavedProjectFolder {
  folderName: string;
  /** Απόλυτη διαδρομή στον δίσκο του υπολογιστή που τρέχει το Studio. */
  folder: string;
  fileCount: number;
  bytes: number;
  /** Αρχεία που ανέφερε το επεισόδιο αλλά δεν βρέθηκαν. */
  missing: string[];
}

/** Γράφει τον Φάκελο Έργου στο project-folders/ του Studio. */
export async function saveProjectFolder(id: string): Promise<SavedProjectFolder> {
  const response = await request(projectPackageUrl(id), { method: "POST" });
  return response.json();
}

export interface ImportedProject {
  episode: Episode;
  notes: string[];
}

/**
 * Άνοιγμα Φακέλου Έργου ως νέο επεισόδιο: τα αρχεία ενός φακέλου (με τη σχετική διαδρομή
 * τους) ή ένα .zip.
 */
export async function importProjectFolder(
  files: readonly { file: File; path: string }[],
): Promise<ImportedProject> {
  const form = new FormData();
  for (const { file, path } of files) {
    form.append("path", path);
    form.append("file", file);
  }
  const response = await request("/api/projects/import", {
    method: "POST",
    body: form,
  });
  return response.json();
}

export async function uploadThumbnail(
  episodeId: string,
  image: Blob,
): Promise<string> {
  const form = new FormData();
  form.set("episodeId", episodeId);
  form.set("file", image, "thumbnail.jpg");
  const response = await request("/api/thumbnail", { method: "POST", body: form });
  return ((await response.json()) as { thumbnailUrl: string }).thumbnailUrl;
}

/** Συνταγή από URL (Recipe URL Importer). */
export async function fetchRecipe(
  url: string,
  signal?: AbortSignal,
): Promise<FetchedRecipe> {
  const response = await sendJson("/api/recipe/fetch-url", "POST", { url }, signal);
  const { recipe } = (await response.json()) as { recipe: FetchedRecipe };
  return recipe;
}

/** Κατεβάζει τη φωτογραφία του άρθρου στο public/assets/ και επιστρέφει το τοπικό URL. */
export async function importRecipeImage(url: string): Promise<string> {
  const response = await sendJson("/api/recipe/image", "POST", { url });
  const { imageUrl } = (await response.json()) as { imageUrl: string };
  return imageUrl;
}

/** Εικαστικό Λεξικό (Milestone 6). */
export async function fetchVisualDictionary(): Promise<VisualTerm[]> {
  const response = await request("/api/visual-dictionary", { cache: "no-store" });
  return ((await response.json()) as { terms: VisualTerm[] }).terms;
}

export async function createVisualTerm(input: VisualTermInput): Promise<VisualTerm> {
  const response = await sendJson("/api/visual-dictionary", "POST", input);
  return ((await response.json()) as { term: VisualTerm }).term;
}

export async function deleteVisualTerm(id: string): Promise<void> {
  await request(`/api/visual-dictionary?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/** Ανεβάζει λογότυπο καναλιού και επιστρέφει το /assets/logo-… URL. */
export async function uploadLogo(file: File): Promise<string> {
  const form = new FormData();
  form.set("file", file);
  const response = await request("/api/presets/logo", { method: "POST", body: form });
  return ((await response.json()) as { logoUrl: string }).logoUrl;
}
