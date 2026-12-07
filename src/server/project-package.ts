// Export και Εισαγωγή Φακέλου Έργου (βλ. lib/project-package.ts για τη δομή του φακέλου).
//
// Export: διαβάζει το επεισόδιο από τη βιβλιοθήκη και μαζεύει project.json + αρχεία, είτε ως
// φάκελο στον δίσκο (project-folders/) είτε ως .zip για λήψη. Δεν αλλάζει τίποτα στο επεισόδιο.
//
// Εισαγωγή: πάντα νέο επεισόδιο, με νέα ids επεισοδίου και σκηνών, ώστε να μην αντικατασταθεί
// ποτέ δουλειά που υπάρχει ήδη (ούτε όταν ο ίδιος φάκελος εισαχθεί δύο φορές). Κάθε αρχείο
// ελέγχεται από τα bytes του και γράφεται με όνομα που διαλέγει η εφαρμογή.
import { randomBytes } from "node:crypto";
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { createEpisodeId, withoutServerFields } from "../lib/episode-library";
import { episodeSchema } from "../lib/episode-schema";
import { channelPresetSchema, isCustomPresetId, MAX_CUSTOM_PRESETS } from "../lib/preset-schema";
import {
  isPackagePath,
  parseProjectManifest,
  PROJECT_FORMAT,
  PROJECT_MANIFEST_FILE,
  PROJECT_SCHEMA_VERSION,
  projectFolderName,
  relativizePackageFiles,
  sceneFileBase,
  urlExtension,
  type ProjectFileEntry,
  type ProjectFileKind,
  type ProjectManifest,
} from "../lib/project-package";
import { computeSceneTimeline } from "../lib/scene-timeline";
import { findMatchingStylePack } from "../lib/scene-effects";
import {
  BRAND_CLIP_KINDS,
  BRAND_CLIPS_FOLDER,
  brandClipsConfigSchema,
  resolveBrandClipSettings,
} from "../lib/brand-clips";
import type { ProjectBrandClipsSummary } from "../lib/project-package";
import { SERIES_ID_PATTERN } from "../lib/series";
import { DEFAULT_PRESET_ID, findPreset, getPreset } from "../presets";
import type { ChannelPreset, Episode, Scene } from "../types/episode";
import {
  createEpisode,
  requireEpisode,
  setEpisodeThumbnail,
  setEpisodeVideo,
  thumbnailFileBase,
} from "./episodes-store";
import { UserFacingError } from "./http";
import { detectImageType } from "./images";
import { checkSvgLogo, detectLogoType } from "./logo";
import { saveMedia } from "./media-store";
import { detectContainer, saveMusicBuffer } from "./music";
import { getMusicPresetTrack, isPresetMusicUrl } from "./music-presets";
import { mediaUrlToPath, projectPath } from "./paths";
import { customPresetsStore, listAllPresets, resolvePreset } from "./presets-store";
import { createSeries, listSeries } from "./series-store";
import { createZip } from "./zip";

const APP_NAME = "VideoFactory Studio";

/** Ο φάκελος όπου γράφονται οι Φάκελοι Έργου στον δίσκο. */
export function projectFoldersDir(): string {
  return projectPath("project-folders");
}

export interface ProjectPackage {
  folderName: string;
  manifest: ProjectManifest;
  /** Αρχεία του φακέλου: σχετική διαδρομή -> απόλυτη διαδρομή στο public/. */
  files: { path: string; source: string }[];
}

async function fileSize(filePath: string | null): Promise<number | null> {
  if (!filePath) return null;
  const info = await stat(filePath).catch(() => null);
  return info?.isFile() ? info.size : null;
}

/** Το περιεχόμενο του Φακέλου Έργου ενός επεισοδίου της βιβλιοθήκης. */
export async function collectProjectPackage(id: string): Promise<ProjectPackage> {
  const stored = await requireEpisode(id);
  const channel: ChannelPreset = {
    ...((await resolvePreset(stored.presetId)) ??
      findPreset(await listAllPresets(), stored.presetId)),
  };
  const folderName = projectFolderName(stored);
  const files: ProjectPackage["files"] = [];
  const entries: ProjectFileEntry[] = [];
  const missing: string[] = [];

  /** Προσθέτει ένα αρχείο της εφαρμογής· null αν λείπει από τον δίσκο. */
  const include = async (
    url: string,
    relative: string,
    kind: ProjectFileKind,
    sceneId?: string,
  ): Promise<string | null> => {
    const source = mediaUrlToPath(url);
    const bytes = await fileSize(source);
    if (!source || bytes === null) {
      missing.push(url.split("?")[0]);
      return null;
    }
    files.push({ path: relative, source });
    entries.push({ path: relative, kind, bytes, ...(sceneId ? { sceneId } : {}) });
    return relative;
  };

  const ordered = [...stored.scenes].sort((a, b) => a.order - b.order);
  const scenes: Scene[] = [];
  for (const [index, scene] of ordered.entries()) {
    const next: Scene = { ...scene, order: index };
    const base = sceneFileBase(index);
    if (scene.imageUrl) {
      next.imageUrl =
        (await include(
          scene.imageUrl,
          `assets/images/${base}.${urlExtension(scene.imageUrl)}`,
          "image",
          scene.id,
        )) ?? "";
    }
    if (scene.audioUrl) {
      const audio = await include(
        scene.audioUrl,
        `assets/audio/${base}.${urlExtension(scene.audioUrl)}`,
        "audio",
        scene.id,
      );
      if (audio) next.audioUrl = audio;
      else {
        delete next.audioUrl;
        delete next.audioMeta;
      }
    }
    scenes.push(next);
  }

  const episode: Episode = { ...withoutServerFields(stored), scenes };
  const series = stored.seriesId
    ? ((await listSeries(stored.presetId)).find((item) => item.id === stored.seriesId) ?? null)
    : null;
  // Μια σειρά που διαγράφηκε δεν ταξιδεύει με τον φάκελο.
  if (!series) delete episode.seriesId;
  if (stored.backgroundMusic) {
    const music = await include(
      stored.backgroundMusic.url,
      `assets/music/background.${urlExtension(stored.backgroundMusic.url)}`,
      "music",
    );
    if (music) episode.backgroundMusic = { ...stored.backgroundMusic, url: music };
    else delete episode.backgroundMusic;
  }
  if (stored.thumbnailUrl) {
    const thumbnail = await include(
      stored.thumbnailUrl,
      `assets/thumbnail.${urlExtension(stored.thumbnailUrl)}`,
      "thumbnail",
    );
    if (thumbnail) episode.thumbnailUrl = thumbnail;
  }
  if (stored.exportedVideoUrl) {
    const video = await include(stored.exportedVideoUrl, `exports/${folderName}.mp4`, "video");
    if (video) episode.exportedVideoUrl = video;
  }
  if (channel.logoUrl) {
    const logo = await include(
      channel.logoUrl,
      `assets/logo.${urlExtension(channel.logoUrl)}`,
      "logo",
    );
    if (logo) channel.logoUrl = logo;
    else delete channel.logoUrl;
  }

  const sceneVoiceIds = Object.fromEntries(
    scenes.filter((scene) => scene.voiceId).map((scene) => [scene.id, scene.voiceId!]),
  );
  const timeline = computeSceneTimeline(scenes);
  const manifest: ProjectManifest = {
    format: PROJECT_FORMAT,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: APP_NAME,
    status: stored.status ?? "draft",
    episode,
    channel,
    series: series
      ? {
          id: series.id,
          name: series.name,
          ...(series.description ? { description: series.description } : {}),
          ...(series.defaultVoiceId ? { defaultVoiceId: series.defaultVoiceId } : {}),
        }
      : null,
    voice: {
      ...(stored.voiceId ? { episodeVoiceId: stored.voiceId } : {}),
      ...(channel.defaultVoiceId ? { channelVoiceId: channel.defaultVoiceId } : {}),
      sceneVoiceIds,
    },
    effects: {
      episode: episode.effects ?? null,
      stylePack: findMatchingStylePack(episode.effects)?.id ?? null,
      sceneOverrides: Object.fromEntries(
        scenes.filter((scene) => scene.effects).map((scene) => [scene.id, scene.effects!]),
      ),
    },
    brandClips: brandClipsSummary(episode, channel),
    timeline: {
      totalSec: timeline.totalSec,
      estimated: timeline.estimated,
      scenes: timeline.scenes,
    },
    files: entries,
    missing,
  };
  return { folderName, manifest, files };
}

const manifestText = (manifest: ProjectManifest) =>
  `${JSON.stringify(manifest, null, 2)}\n`;

export interface WrittenProjectFolder {
  folderName: string;
  /** Απόλυτη διαδρομή του φακέλου στον δίσκο. */
  folder: string;
  fileCount: number;
  bytes: number;
  missing: string[];
}

/**
 * Γράφει τον Φάκελο Έργου στο project-folders/<όνομα>/. Ένα παλιότερο export του ίδιου
 * επεισοδίου αντικαθίσταται μόνο αφού γραφτεί ολόκληρος ο νέος φάκελος.
 */
export async function writeProjectFolder(id: string): Promise<WrittenProjectFolder> {
  const pack = await collectProjectPackage(id);
  const target = path.join(projectFoldersDir(), pack.folderName);
  const temporary = `${target}.${randomBytes(4).toString("hex")}.tmp`;
  await mkdir(temporary, { recursive: true });
  let bytes = 0;
  try {
    for (const file of pack.files) {
      const destination = path.join(temporary, ...file.path.split("/"));
      await mkdir(path.dirname(destination), { recursive: true });
      await copyFile(file.source, destination);
      bytes += (await stat(destination)).size;
    }
    const manifest = manifestText(pack.manifest);
    await writeFile(path.join(temporary, PROJECT_MANIFEST_FILE), manifest, "utf8");
    bytes += Buffer.byteLength(manifest);
    await rm(target, { recursive: true, force: true });
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { recursive: true, force: true });
    throw error;
  }
  return {
    folderName: pack.folderName,
    folder: target,
    fileCount: pack.files.length + 1,
    bytes,
    missing: pack.manifest.missing,
  };
}

/** Ο Φάκελος Έργου ως .zip, με τον φάκελο <όνομα>/ μέσα. */
export async function buildProjectZip(
  id: string,
): Promise<{ fileName: string; data: Uint8Array }> {
  const pack = await collectProjectPackage(id);
  const entries = [
    {
      name: `${pack.folderName}/${PROJECT_MANIFEST_FILE}`,
      data: new TextEncoder().encode(manifestText(pack.manifest)),
    },
  ];
  for (const file of pack.files) {
    entries.push({
      name: `${pack.folderName}/${file.path}`,
      data: new Uint8Array(await readFile(file.source)),
    });
  }
  return { fileName: `${pack.folderName}.zip`, data: createZip(entries) };
}

// --- Εισαγωγή

const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

export interface ImportedProject {
  episode: Episode;
  /** Τι έγινε, για το μήνυμα του Studio (π.χ. κανάλι που προστέθηκε, αρχεία που έλειπαν). */
  notes: string[];
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};

/** Το αρχείο του φακέλου για μια σχετική διαδρομή του project.json (ή undefined). */
function packageFile(
  files: ReadonlyMap<string, Uint8Array>,
  value: unknown,
): Uint8Array | undefined {
  return typeof value === "string" && isPackagePath(value) ? files.get(value) : undefined;
}

/** Το κανάλι του επεισοδίου: αυτό που υπάρχει ήδη, ή το αντίγραφο του φακέλου ως νέο custom κανάλι. */
async function resolveImportedChannel(
  presetId: string,
  channel: Record<string, unknown> | undefined,
  files: ReadonlyMap<string, Uint8Array>,
  notes: string[],
): Promise<string> {
  if (await resolvePreset(presetId)) return presetId;
  const fallback = () => {
    notes.push(
      `Το κανάλι του έργου δεν υπάρχει σε αυτό το Studio· το επεισόδιο άνοιξε στο έτοιμο κανάλι «${getPreset(DEFAULT_PRESET_ID).name}».`,
    );
    return DEFAULT_PRESET_ID;
  };
  if (!channel || channel.id !== presetId || !isCustomPresetId(presetId)) return fallback();

  const candidate = { ...channel };
  delete candidate.logoUrl;
  const logo = packageFile(files, channel.logoUrl);
  if (logo && logo.length <= 2 * 1024 * 1024) {
    const data = Buffer.from(logo);
    const extension = detectLogoType(data);
    if (extension && (extension !== "svg" || checkSvgLogo(data) === null)) {
      candidate.logoUrl = await saveMedia({
        folder: "assets",
        id: `logo-${randomBytes(8).toString("hex")}`,
        extension,
        otherExtensions: [],
        data,
      });
    }
  }
  // Intro/Outro του καναλιού: μια άγνωστη τιμή (νεότερη έκδοση) απλώς αγνοείται.
  const brandClips = brandClipsConfigSchema.parse(candidate.brandClips);
  if (brandClips) candidate.brandClips = brandClips;
  else delete candidate.brandClips;
  const parsed = channelPresetSchema.safeParse(candidate);
  if (!parsed.success) return fallback();
  const added = await customPresetsStore.update(({ presets }) => {
    if (presets.some((preset) => preset.id === presetId)) {
      return { data: { presets }, result: false };
    }
    if (presets.length >= MAX_CUSTOM_PRESETS) return { data: { presets }, result: null };
    return { data: { presets: [...presets, parsed.data] }, result: true };
  });
  if (added === null) return fallback();
  if (added) notes.push(`Το κανάλι «${parsed.data.name}» προστέθηκε στα κανάλια σου.`);
  return presetId;
}

/**
 * Η σειρά του επεισοδίου σε αυτό το Studio: η ίδια (ίδιο id στο ίδιο κανάλι), μια σειρά του
 * καναλιού με το ίδιο όνομα, ή νέα σειρά από το αντίγραφο του φακέλου. Χωρίς σειρά αν το κανάλι
 * δεν είναι το ίδιο ή ο φάκελος δεν έχει σειρά (παλιοί φάκελοι).
 */
async function resolveImportedSeries(
  seriesId: string | undefined,
  channelId: string | null,
  snapshot: { id: string; name: string; description?: string; defaultVoiceId?: string } | null,
  notes: string[],
): Promise<string | undefined> {
  if (!seriesId || !channelId || !snapshot || snapshot.id !== seriesId) return undefined;
  const existing = await listSeries(channelId);
  const sameId = existing.find((item) => item.id === seriesId);
  if (sameId) return sameId.id;
  const sameName = existing.find(
    (item) => item.name.localeCompare(snapshot.name, "el", { sensitivity: "base" }) === 0,
  );
  if (sameName) return sameName.id;
  try {
    const created = await createSeries(
      channelId,
      {
        name: snapshot.name,
        description: snapshot.description,
        defaultVoiceId: snapshot.defaultVoiceId,
      },
      { id: SERIES_ID_PATTERN.test(seriesId) ? seriesId : undefined },
    );
    notes.push(`Η σειρά «${created.name}» προστέθηκε στο κανάλι.`);
    return created.id;
  } catch {
    notes.push(`Η σειρά «${snapshot.name}» δεν προστέθηκε· το επεισόδιο άνοιξε χωρίς σειρά.`);
    return undefined;
  }
}

/**
 * Εισαγωγή Φακέλου Έργου: τα αρχεία του φακέλου (σχετική διαδρομή -> bytes, με ή χωρίς τον
 * εξωτερικό φάκελο) γίνονται νέο επεισόδιο της βιβλιοθήκης.
 */
export async function importProjectPackage(
  input: ReadonlyMap<string, Uint8Array>,
): Promise<ImportedProject> {
  let files: Map<string, Uint8Array>;
  let manifest: ReturnType<typeof parseProjectManifest>;
  try {
    files = relativizePackageFiles(input);
    const text = new TextDecoder("utf-8").decode(files.get(PROJECT_MANIFEST_FILE));
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error("Το project.json δεν είναι έγκυρο JSON.");
    }
    manifest = parseProjectManifest(raw);
  } catch (error) {
    throw new UserFacingError(error instanceof Error ? error.message : String(error), 422);
  }

  const notes: string[] = [];
  const source = asRecord(manifest.episode);
  const presetId = await resolveImportedChannel(
    String(source.presetId),
    manifest.channel ? asRecord(manifest.channel) : undefined,
    files,
    notes,
  );

  const seriesId = await resolveImportedSeries(
    typeof source.seriesId === "string" ? source.seriesId : undefined,
    presetId === source.presetId ? presetId : null,
    manifest.series ?? null,
    notes,
  );

  // 1. Το επεισόδιο με νέα ids και προσωρινά URLs, ώστε να ελεγχθεί ΠΡΙΝ γραφτεί κάποιο αρχείο.
  const episodeId = createEpisodeId();
  const pendingImages = new Map<string, Uint8Array>();
  const pendingAudio = new Map<string, Uint8Array>();
  let missingFiles = 0;
  const rawScenes = [...(manifest.episode.scenes as Record<string, unknown>[])].sort(
    (a, b) => Number(a.order ?? 0) - Number(b.order ?? 0),
  );
  const scenes = rawScenes.map((raw, order) => {
    const scene = asRecord(raw);
    const id = crypto.randomUUID();
    scene.id = id;
    scene.order = order;
    const image = packageFile(files, scene.imageUrl);
    if (image) {
      pendingImages.set(id, image);
      scene.imageUrl = `/assets/${id}.png`;
    } else {
      if (scene.imageUrl) missingFiles += 1;
      scene.imageUrl = "";
    }
    const audio = packageFile(files, scene.audioUrl);
    if (audio) {
      pendingAudio.set(id, audio);
      scene.audioUrl = `/audio/${id}.mp3`;
    } else {
      if (scene.audioUrl) missingFiles += 1;
      delete scene.audioUrl;
      delete scene.audioMeta;
    }
    return scene;
  });

  const candidate: Record<string, unknown> = { ...source, id: episodeId, presetId, scenes };
  if (seriesId) candidate.seriesId = seriesId;
  else delete candidate.seriesId;
  for (const key of ["status", "updatedAt", "exportedVideoUrl", "thumbnailUrl", "exportFingerprint"]) {
    delete candidate[key];
  }
  const music = asRecord(source.backgroundMusic);
  const musicFile = packageFile(files, music.url);
  const presetMusic = typeof music.url === "string" && isPresetMusicUrl(music.url);
  if (musicFile) candidate.backgroundMusic = { ...music, url: "/music/imported.mp3" };
  else if (!presetMusic) {
    if (source.backgroundMusic) missingFiles += 1;
    delete candidate.backgroundMusic;
  }

  const checked = episodeSchema.safeParse(candidate);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    throw new UserFacingError(
      `Το επεισόδιο του project.json δεν έχει τη σωστή μορφή (${issue.path.join(".")}: ${issue.message}).`,
      422,
    );
  }
  const episode = checked.data;

  // 2. Τα αρχεία, με έλεγχο τύπου από τα bytes. Ένα χαλασμένο αρχείο δεν σταματά την εισαγωγή.
  let rejected = 0;
  for (const scene of episode.scenes) {
    const image = pendingImages.get(scene.id);
    if (image) {
      const data = Buffer.from(image);
      const extension = data.length <= MAX_IMAGE_BYTES ? detectImageType(data) : null;
      if (extension) {
        scene.imageUrl = await saveMedia({
          folder: "assets",
          id: scene.id,
          extension,
          otherExtensions: [],
          data,
        });
      } else {
        rejected += 1;
        scene.imageUrl = "";
      }
    }
    const audio = pendingAudio.get(scene.id);
    if (audio) {
      const data = Buffer.from(audio);
      const extension = data.length <= MAX_AUDIO_BYTES ? detectContainer(data) : null;
      if (extension) {
        scene.audioUrl = await saveMedia({
          folder: "audio",
          id: scene.id,
          extension,
          otherExtensions: [],
          data,
        });
      } else {
        rejected += 1;
        delete scene.audioUrl;
        delete scene.audioMeta;
      }
    }
  }
  if (episode.backgroundMusic && musicFile) {
    try {
      const saved = await saveMusicBuffer(Buffer.from(musicFile), episode.backgroundMusic.name);
      episode.backgroundMusic = {
        ...episode.backgroundMusic,
        url: saved.url,
        durationInSeconds: saved.durationInSeconds,
      };
    } catch {
      rejected += 1;
      delete episode.backgroundMusic;
    }
  } else if (episode.backgroundMusic && presetMusic) {
    // Τα έτοιμα κομμάτια ξαναφτιάχνονται στον δίσκο αν λείπουν.
    const id = episode.backgroundMusic.url.split("?")[0].replace(/^\/music\/preset-|\.wav$/g, "");
    await getMusicPresetTrack(id).catch(() => {
      rejected += 1;
      delete episode.backgroundMusic;
    });
  }

  let created = await createEpisode(episode);

  // 3. MP4 και thumbnail: πεδία του server, μετά τη δημιουργία.
  const video = packageFile(files, source.exportedVideoUrl);
  if (video) {
    if (Buffer.from(video.subarray(4, 8)).toString("ascii") === "ftyp") {
      const url = await saveMedia({
        folder: "exports",
        id: created.id,
        extension: "mp4",
        otherExtensions: [],
        data: video,
      });
      // Το MP4 αντιστοιχεί στο περιεχόμενο μόνο αν ήταν «exported» τη στιγμή του export.
      created = await setEpisodeVideo(created.id, url, {
        current: manifest.status === "exported",
      });
      if (manifest.status !== "exported") {
        notes.push("Το MP4 του φακέλου είναι από παλιότερη εκδοχή· κάνε ξανά Export για ενημερωμένο βίντεο.");
      }
    } else rejected += 1;
  }
  const thumbnail = packageFile(files, source.thumbnailUrl);
  if (thumbnail) {
    const data = Buffer.from(thumbnail);
    const extension = data.length <= MAX_IMAGE_BYTES ? detectImageType(data) : null;
    if (extension) {
      const url = await saveMedia({
        folder: "assets",
        id: thumbnailFileBase(created.id),
        extension,
        otherExtensions: ["png", "jpg", "webp"],
        data,
      });
      created = await setEpisodeThumbnail(created.id, url);
    } else rejected += 1;
  }

  if (missingFiles > 0) {
    notes.push(
      missingFiles === 1
        ? "1 αρχείο δεν υπήρχε στον φάκελο· η σκηνή του θέλει ξανά εικόνα ή ήχο."
        : `${missingFiles} αρχεία δεν υπήρχαν στον φάκελο· οι σκηνές τους θέλουν ξανά εικόνα ή ήχο.`,
    );
  }
  if (rejected > 0) {
    notes.push(
      rejected === 1
        ? "1 αρχείο δεν ήταν έγκυρη εικόνα, ήχος ή βίντεο και παραλείφθηκε."
        : `${rejected} αρχεία δεν ήταν έγκυρες εικόνες, ήχοι ή βίντεο και παραλείφθηκαν.`,
    );
  }
  return { episode: created, notes };
}

/** Η σύνοψη Intro/Outro του project.json: τι ισχύει και ποια αρχεία χρειάζονται. */
function brandClipsSummary(
  episode: Pick<Episode, "brandClips">,
  channel: Pick<ChannelPreset, "brandClips">,
): ProjectBrandClipsSummary {
  const settings = resolveBrandClipSettings(episode, channel);
  return {
    episode: episode.brandClips ?? null,
    resolved: { intro: settings.intro.enabled, outro: settings.outro.enabled },
    expectedFiles: BRAND_CLIP_KINDS.filter((kind) => settings[kind].enabled).map(
      (kind) => `${BRAND_CLIPS_FOLDER}/${kind}.mp4`,
    ),
  };
}
