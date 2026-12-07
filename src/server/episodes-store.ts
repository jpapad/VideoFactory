// Η βιβλιοθήκη επεισοδίων στον δίσκο: ένα αρχείο data/episodes/<id>.json ανά επεισόδιο.
// Κάθε εγγραφή είναι ατομική (temp + rename) και οι εγγραφές του ίδιου επεισοδίου μπαίνουν σε
// ουρά. Το id περνά από το idSchema πριν γίνει όνομα αρχείου, άρα δεν φτάνει ποτέ «..» ή «/».
import { createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { DEMO_EPISODE } from "../data/demo-episode";
import {
  cloneEpisodeContent,
  computeContentStatus,
  createEpisodeId,
  duplicateTitle,
  getRenderedContent,
  summarizeEpisode,
  withoutServerFields,
  type EpisodeSummary,
  type ServerOwnedFields,
} from "../lib/episode-library";
import { episodeSchema, idSchema } from "../lib/episode-schema";
import { thumbnailBackgroundId } from "../lib/thumbnail";
import type { Episode } from "../types/episode";
import { UserFacingError } from "./http";
import { moveIntoPlace } from "./media-store";
import { isPresetMusicUrl } from "./music-presets";
import { mediaPath, mediaUrlToPath, projectPath } from "./paths";
import { readPronunciationRules } from "./pronunciation-store";

const FILE_PATTERN = /^([A-Za-z0-9_-]{1,64})\.json$/;

const queues = ((
  globalThis as typeof globalThis & {
    __videoFactoryEpisodeQueues?: Map<string, Promise<unknown>>;
  }
).__videoFactoryEpisodeQueues ??= new Map());

/** Οι αλλαγές του ίδιου επεισοδίου γίνονται μία-μία, ώστε να μη χάνει η μία την άλλη. */
function enqueue<T>(id: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(id) ?? Promise.resolve();
  const next = previous.then(task, task);
  const settled = next.catch(() => undefined);
  queues.set(id, settled);
  void settled.then(() => {
    if (queues.get(id) === settled) queues.delete(id);
  });
  return next;
}

export function episodesDir(): string {
  return projectPath("data", "episodes");
}

/** Η διαδρομή του αρχείου ενός επεισοδίου, μόνο για έγκυρο id. */
export function episodeFilePath(id: string): string {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new UserFacingError("Μη έγκυρο id επεισοδίου.");
  return path.join(episodesDir(), `${parsed.data}.json`);
}

/** SHA-256 του περιεχομένου που φαίνεται στο MP4. */
export function getRenderFingerprint(episode: Episode): string {
  return createHash("sha256").update(getRenderedContent(episode)).digest("hex");
}

async function parseEpisodeFile(filePath: string, label: string) {
  const raw = await readFile(filePath, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new UserFacingError(`Το ${label} δεν είναι έγκυρο JSON.`, 500);
  }
  const result = episodeSchema.safeParse(parsed);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new UserFacingError(
      `Το ${label} δεν έχει τη σωστή μορφή (${issue.path.join(".")}: ${issue.message}).`,
      500,
    );
  }
  return result.data;
}

/** null αν δεν υπάρχει. Χαλασμένο αρχείο = σφάλμα, ώστε να μην το σβήσει μια επόμενη εγγραφή. */
export async function readEpisode(id: string): Promise<Episode | null> {
  const filePath = episodeFilePath(id);
  try {
    return await parseEpisodeFile(filePath, `data/episodes/${id}.json`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function requireEpisode(id: string): Promise<Episode> {
  const episode = await readEpisode(id);
  if (!episode) {
    throw new UserFacingError("Το επεισόδιο δεν υπάρχει (ίσως διαγράφηκε).", 404);
  }
  return episode;
}

async function writeEpisodeFile(episode: Episode): Promise<void> {
  const target = episodeFilePath(episode.id);
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${crypto.randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(episode, null, 2)}\n`, "utf8");
    await moveIntoPlace(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Status και updatedAt, υπολογισμένα από τον server. */
async function finalize(episode: Episode): Promise<Episode> {
  const rules = await readPronunciationRules();
  const exported =
    Boolean(episode.exportedVideoUrl) &&
    episode.exportFingerprint === getRenderFingerprint(episode);
  return {
    ...episode,
    status: exported ? "exported" : computeContentStatus(episode, rules),
    updatedAt: new Date().toISOString(),
  };
}

function serverFields(episode: Episode | null): ServerOwnedFields {
  if (!episode) return {};
  const { exportedVideoUrl, thumbnailUrl, exportFingerprint } = episode;
  return { exportedVideoUrl, thumbnailUrl, exportFingerprint };
}

export interface EpisodeListing {
  episodes: EpisodeSummary[];
  /** Αρχεία που δεν διαβάζονται: μένουν στον δίσκο, ώστε να τα διορθώσει ο χρήστης. */
  errors: { file: string; error: string }[];
}

export async function listEpisodes(): Promise<EpisodeListing> {
  let files: string[];
  try {
    files = await readdir(episodesDir());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { episodes: [], errors: [] };
    }
    throw error;
  }
  const episodes: EpisodeSummary[] = [];
  const errors: EpisodeListing["errors"] = [];
  for (const file of files) {
    if (!FILE_PATTERN.test(file)) continue;
    try {
      const episode = await parseEpisodeFile(
        path.join(episodesDir(), file),
        `data/episodes/${file}`,
      );
      episodes.push(summarizeEpisode(episode));
    } catch (error) {
      errors.push({
        file,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  episodes.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
  return { episodes, errors };
}

async function readAllEpisodes(): Promise<Episode[]> {
  let files: string[];
  try {
    files = await readdir(episodesDir());
  } catch {
    return [];
  }
  const episodes: Episode[] = [];
  for (const file of files) {
    const id = FILE_PATTERN.exec(file)?.[1];
    if (!id) continue;
    const episode = await readEpisode(id).catch(() => null);
    if (episode) episodes.push(episode);
  }
  return episodes;
}

/** Μόνο μέσα στην ουρά του id. */
async function createUnlocked(episode: Episode): Promise<Episode> {
  if (await readEpisode(episode.id)) {
    throw new UserFacingError("Υπάρχει ήδη επεισόδιο με αυτό το id.", 409);
  }
  const saved = await finalize(withoutServerFields(episode));
  await writeEpisodeFile(saved);
  return saved;
}

/** Νέο επεισόδιο. 409 αν υπάρχει ήδη αρχείο με το ίδιο id. */
export function createEpisode(episode: Episode): Promise<Episode> {
  return enqueue(episode.id, () => createUnlocked(episode));
}

/**
 * Αποθήκευση από το Studio (auto-save). Τα πεδία του server (export, thumbnail) έρχονται από το
 * αρχείο, όχι από τον browser.
 */
export function saveEpisode(episode: Episode): Promise<Episode> {
  return enqueue(episode.id, async () => {
    const stored = await readEpisode(episode.id);
    if (!stored) {
      throw new UserFacingError("Το επεισόδιο δεν υπάρχει (ίσως διαγράφηκε).", 404);
    }
    const saved = await finalize({
      ...withoutServerFields(episode),
      ...serverFields(stored),
    });
    await writeEpisodeFile(saved);
    return saved;
  });
}

/**
 * Μεταφορά από το localStorage. Αν δεν υπάρχει αρχείο με αυτό το id, γράφεται όπως είναι. Αν
 * υπάρχει με το ίδιο περιεχόμενο, δεν γίνεται τίποτα. Αν υπάρχει με άλλο, μπαίνει με νέο id:
 * ποτέ δεν αντικαθίσταται δουλειά που είναι ήδη στον δίσκο.
 */
export async function importEpisode(
  episode: Episode,
): Promise<{ episode: Episode; created: boolean }> {
  // Έλεγχος και εγγραφή στην ίδια θέση της ουράς: δύο ταυτόχρονες μεταφορές (π.χ. StrictMode)
  // δεν βλέπουν και οι δύο «δεν υπάρχει».
  const result = await enqueue(episode.id, async () => {
    const existing = await readEpisode(episode.id);
    if (!existing) {
      return { episode: await createUnlocked(episode), created: true };
    }
    if (
      existing.title === episode.title &&
      getRenderedContent(existing) === getRenderedContent(episode)
    ) {
      return { episode: existing, created: false };
    }
    return null;
  });
  return (
    result ?? {
      episode: await createEpisode({ ...episode, id: createEpisodeId() }),
      created: true,
    }
  );
}

/** Αντιγράφει ένα αρχείο του public/ σε νέο όνομα. null αν το αρχικό δεν υπάρχει. */
async function copyMedia(url: string, newBaseName: string): Promise<string | null> {
  const source = mediaUrlToPath(url);
  if (!source) return null;
  const folder = url.split("?")[0].split("/")[1];
  const extension = path.extname(source).slice(1);
  const target = mediaPath(
    folder as Parameters<typeof mediaPath>[0],
    `${newBaseName}.${extension}`,
  );
  if (!target) return null;
  try {
    await copyFile(source, target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  return `/${folder}/${newBaseName}.${extension}?v=${Date.now()}`;
}

/**
 * Duplicate: ίδιο σενάριο και ρυθμίσεις, νέο id, νέα ids σκηνών και δικά του αντίγραφα αρχείων
 * (ήχος, εικόνες, μουσική, thumbnail). Έτσι κάθε επεισόδιο αλλάζει και σβήνεται ανεξάρτητα.
 */
export async function duplicateEpisode(
  sourceId: string,
  title?: string,
): Promise<Episode> {
  const source = await requireEpisode(sourceId);
  const { episode } = cloneEpisodeContent(source, {
    title: title?.trim() || duplicateTitle(source.title),
  });

  episode.scenes = await Promise.all(
    episode.scenes.map(async (scene) => {
      const next = { ...scene };
      if (scene.audioUrl) {
        const audioUrl = await copyMedia(scene.audioUrl, scene.id);
        if (audioUrl) next.audioUrl = audioUrl;
        else {
          delete next.audioUrl;
          delete next.audioMeta;
        }
      }
      if (scene.imageUrl) {
        next.imageUrl = (await copyMedia(scene.imageUrl, scene.id)) ?? "";
      }
      return next;
    }),
  );

  const music = episode.backgroundMusic;
  if (music && !isPresetMusicUrl(music.url)) {
    const url = await copyMedia(music.url, crypto.randomUUID());
    episode.backgroundMusic = url ? { ...music, url } : undefined;
    if (!url) delete episode.backgroundMusic;
  }

  const created = await createEpisode(episode);
  if (source.thumbnailUrl) {
    const thumbnailUrl = await copyMedia(
      source.thumbnailUrl,
      thumbnailFileBase(created.id),
    );
    if (thumbnailUrl) return setEpisodeThumbnail(created.id, thumbnailUrl);
  }
  return created;
}

export function thumbnailFileBase(episodeId: string): string {
  return `thumbnail-${episodeId}`;
}

/** Το Thumbnail Studio αποθήκευσε νέα εικόνα για το επεισόδιο. */
export function setEpisodeThumbnail(
  id: string,
  thumbnailUrl: string,
): Promise<Episode> {
  return enqueue(id, async () => {
    const stored = await requireEpisode(id);
    const saved = await finalize({ ...stored, thumbnailUrl });
    await writeEpisodeFile(saved);
    return saved;
  });
}

/**
 * Μετά από επιτυχημένο render: κρατά το MP4 και το αποτύπωμα του περιεχομένου που αποδόθηκε.
 * Επεισόδια που δεν είναι στη βιβλιοθήκη (π.χ. από tests ή scripts) απλώς αγνοούνται.
 */
export function markEpisodeExported(
  rendered: Episode,
  exportedVideoUrl: string,
): Promise<Episode | null> {
  return enqueue(rendered.id, async () => {
    const stored = await readEpisode(rendered.id).catch(() => null);
    if (!stored) return null;
    const saved = await finalize({
      ...stored,
      exportedVideoUrl,
      exportFingerprint: getRenderFingerprint(rendered),
    });
    await writeEpisodeFile(saved);
    return saved;
  });
}

/**
 * Εισαγωγή Φακέλου Έργου: το MP4 του φακέλου. Με current, το MP4 αντιστοιχεί στο περιεχόμενο
 * (status «exported»)· αλλιώς είναι παλιότερο render και το επεισόδιο θέλει νέο Export.
 */
export function setEpisodeVideo(
  id: string,
  exportedVideoUrl: string,
  { current }: { current: boolean },
): Promise<Episode> {
  return enqueue(id, async () => {
    const stored = await requireEpisode(id);
    const next: Episode = { ...stored, exportedVideoUrl };
    if (current) next.exportFingerprint = getRenderFingerprint(stored);
    else delete next.exportFingerprint;
    const saved = await finalize(next);
    await writeEpisodeFile(saved);
    return saved;
  });
}

/**
 * Αλλαγή σειράς ενός επεισοδίου από τη Βιβλιοθήκη (χωρίς να ανοίξει). undefined = χωρίς σειρά.
 * Η σειρά δεν αλλάζει το βίντεο, άρα ούτε το status.
 */
export function setEpisodeSeries(
  id: string,
  seriesId: string | undefined,
): Promise<Episode> {
  return enqueue(id, async () => {
    const stored = await requireEpisode(id);
    const { seriesId: _previous, ...rest } = stored;
    void _previous;
    const saved = await finalize(seriesId ? { ...rest, seriesId } : rest);
    await writeEpisodeFile(saved);
    return saved;
  });
}

/** Μια σειρά διαγράφηκε: τα επεισόδιά της μένουν, χωρίς σειρά. Επιστρέφει πόσα άλλαξαν. */
export async function clearSeriesFromEpisodes(seriesId: string): Promise<number> {
  let changed = 0;
  for (const episode of await readAllEpisodes()) {
    if (episode.seriesId !== seriesId) continue;
    const updated = await enqueue(episode.id, async () => {
      const stored = await readEpisode(episode.id);
      if (!stored || stored.seriesId !== seriesId) return false;
      const { seriesId: _previous, ...rest } = stored;
      void _previous;
      await writeEpisodeFile(await finalize(rest));
      return true;
    });
    if (updated) changed += 1;
  }
  return changed;
}

/** Όλα τα αρχεία του public/ που αναφέρει ένα επεισόδιο, χωρίς το ?v=. */
export function getEpisodeMediaUrls(episode: Episode): string[] {
  const urls = [
    ...episode.scenes.flatMap((scene) => [scene.audioUrl, scene.imageUrl]),
    episode.backgroundMusic?.url,
    episode.thumbnailUrl,
    episode.exportedVideoUrl,
    // Το MP4 έχει πάντα αυτό το όνομα, ακόμη κι αν το επεισόδιο δεν το θυμάται (παλιά exports).
    `/exports/${episode.id}.mp4`,
    `/assets/${thumbnailFileBase(episode.id)}.jpg`,
    // Το ξεχωριστό φόντο του Thumbnail Studio, όποια μορφή κι αν έχει.
    ...["png", "jpg", "webp"].map(
      (extension) => `/assets/${thumbnailBackgroundId(episode.id)}.${extension}`,
    ),
  ];
  return [
    ...new Set(
      urls
        .filter((url): url is string => Boolean(url))
        .map((url) => url.split("?")[0]),
    ),
  ];
}

export interface DeleteResult {
  id: string;
  removedFiles: string[];
  /** Αρχεία που μένουν γιατί τα χρησιμοποιεί κι άλλο επεισόδιο ή είναι κοινά. */
  keptFiles: string[];
}

/**
 * Διαγραφή με Safe Asset Cleanup: σβήνει μόνο αρχεία του audio/, assets/, exports/ και music/ που
 * δεν αναφέρει κανένα άλλο επεισόδιο ούτε το demo. Τα έτοιμα κομμάτια μουσικής (preset-*), η
 * βιβλιοθήκη public/music/presets/ και τα public/sfx/ δεν αγγίζονται ποτέ: δεν είναι απλά
 * αρχεία αυτών των φακέλων, άρα το mediaUrlToPath δεν τα δέχεται καν.
 */
export async function deleteEpisode(id: string): Promise<DeleteResult> {
  const filePath = episodeFilePath(id);
  return enqueue(id, async () => {
    const episode = await requireEpisode(id);
    await rm(filePath);

    const others = await readAllEpisodes();
    const shared = new Set(
      [...others, DEMO_EPISODE].flatMap((other) =>
        getEpisodeMediaUrls(other).filter(
          // Το /exports/<id>.mp4 του ίδιου επεισοδίου δεν το «κρατά» κανένα άλλο.
          (url) => other.id !== id || url !== `/exports/${id}.mp4`,
        ),
      ),
    );

    const removedFiles: string[] = [];
    const keptFiles: string[] = [];
    for (const url of getEpisodeMediaUrls(episode)) {
      const target = mediaUrlToPath(url);
      if (!target || shared.has(url) || isPresetMusicUrl(url)) {
        keptFiles.push(url);
        continue;
      }
      const exists = await stat(target).then(
        (info) => info.isFile(),
        () => false,
      );
      if (!exists) continue;
      try {
        await rm(target);
        removedFiles.push(url);
      } catch {
        // Ένα αρχείο ανοιχτό σε άλλο πρόγραμμα (Windows) δεν εμποδίζει τη διαγραφή του επεισοδίου.
        keptFiles.push(url);
      }
    }
    return { id, removedFiles, keptFiles };
  });
}
