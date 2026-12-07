import { bundle } from "@remotion/bundler";
import {
  ensureBrowser,
  makeCancelSignal,
  renderMedia,
  selectComposition,
} from "@remotion/renderer";
import { access, mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { resolveEpisodeLook } from "../lib/episode-look";
import type { RenderResult, RenderStage } from "../lib/render-events";
import { getSceneTitle } from "../lib/scene";
import { EPISODE_COMPOSITION_ID } from "../remotion/composition-id";
import type { Episode } from "../types/episode";
import { markEpisodeExported } from "./episodes-store";
import { UserFacingError } from "./http";
import { moveIntoPlace } from "./media-store";
import { mediaPath, mediaUrlToPath, projectPath } from "./paths";
import { requirePreset } from "./presets-store";
import { withRenderableLogo } from "./logo";
import { resolveRenderBrandClips } from "./brand-clips";
import { ensureSfxFile } from "./sfx";

interface RenderOptions {
  episode: Episode;
  /** Από πού θα κατεβάσει το Remotion εικόνες και ήχο, π.χ. http://127.0.0.1:3000 */
  origin: string;
  signal: AbortSignal;
  onProgress: (stage: RenderStage, progress: number) => void;
}

// Στο globalThis, ώστε το hot reload του dev server να μη μηδενίζει το κλείδωμα.
const renderLock = globalThis as typeof globalThis & {
  __videoFactoryRenderBusy?: boolean;
};

function throwIfCancelled(signal: AbortSignal): void {
  if (signal.aborted) throw new UserFacingError("Η εξαγωγή ακυρώθηκε.", 499);
}

async function assertMediaExists(episode: Episode): Promise<void> {
  const music = episode.backgroundMusic;
  const files: [label: string, url: string | undefined][] = [
    ...episode.scenes.flatMap((scene): [string, string | undefined][] => [
      [`η εικόνα της σκηνής «${getSceneTitle(scene)}»`, scene.imageUrl],
      [`ο ήχος της σκηνής «${getSceneTitle(scene)}»`, scene.audioUrl],
    ]),
    [`η μουσική υπόκρουση «${music?.name}»`, music?.url],
  ];
  for (const [label, url] of files) {
    if (!url) continue;
    const filePath = mediaUrlToPath(url);
    const exists =
      filePath !== null &&
      (await access(filePath).then(
        () => true,
        () => false,
      ));
    if (!exists) {
      throw new UserFacingError(
        `Λείπει ${label} (${url}). Ξαναφτιάξε ή ανέβασε ξανά το αρχείο και δοκίμασε πάλι.`,
        422,
      );
    }
  }
}

function withAbsoluteMediaUrls(episode: Episode, origin: string): Episode {
  const music = episode.backgroundMusic;
  return {
    ...episode,
    backgroundMusic: music && { ...music, url: origin + music.url },
    scenes: episode.scenes.map((scene) => ({
      ...scene,
      imageUrl: scene.imageUrl && origin + scene.imageUrl,
      audioUrl: scene.audioUrl && origin + scene.audioUrl,
    })),
  };
}

async function bundleComposition(
  onProgress: (progress: number) => void,
): Promise<string> {
  const outDir = projectPath(".remotion", "bundle");
  // Κενό publicDir: τα media έρχονται με HTTP, οπότε δεν αντιγράφουμε σε κάθε render
  // ολόκληρο το public/ (μαζί με τα παλιά MP4).
  const publicDir = projectPath(".remotion", "empty-public");
  await rm(outDir, { recursive: true, force: true });
  await mkdir(publicDir, { recursive: true });
  return bundle({
    entryPoint: projectPath("src", "remotion", "index.ts"),
    rootDir: projectPath(),
    outDir,
    publicDir,
    onProgress: (percent) => onProgress(percent / 100),
  });
}

async function renderUnlocked({
  episode,
  origin,
  signal,
  onProgress,
}: RenderOptions): Promise<RenderResult> {
  const fileName = `${episode.id}.mp4`;
  const outputPath = mediaPath("exports", fileName);
  if (!outputPath) throw new UserFacingError("Μη έγκυρο id επεισοδίου.");
  await assertMediaExists(episode);
  // Πριν το bundling: ένα preset που διαγράφηκε πρέπει να φανεί αμέσως, όχι μετά από δευτερόλεπτα.
  const preset = await withRenderableLogo(
    await requirePreset(episode.presetId, 422),
    origin,
  );
  // Τα built-in SFX υπάρχουν στο public/sfx/· αν κάποιος τα έσβησε, ξαναφτιάχνονται τώρα.
  const { sfx } = resolveEpisodeLook(episode, preset);
  if (sfx) await ensureSfxFile(sfx.sound);
  // Intro/Outro βίντεο: μόνο όσα είναι ενεργά και υπάρχουν· ένα που λείπει παραλείπεται.
  const brandClips = await resolveRenderBrandClips(episode, preset, origin);

  onProgress("browser", 0);
  await ensureBrowser({
    onBrowserDownload: () => ({
      version: null,
      onProgress: ({ percent }) => onProgress("browser", percent),
    }),
  });
  throwIfCancelled(signal);

  onProgress("bundling", 0);
  const serveUrl = await bundleComposition((p) => onProgress("bundling", p));
  throwIfCancelled(signal);

  const inputProps = {
    episode: withAbsoluteMediaUrls(episode, origin),
    preset,
    assetOrigin: origin,
    ...(brandClips ? { brandClips } : {}),
  };
  const composition = await selectComposition({
    serveUrl,
    id: EPISODE_COMPOSITION_ID,
    inputProps,
  });
  throwIfCancelled(signal);

  const { cancelSignal, cancel } = makeCancelSignal();
  signal.addEventListener("abort", cancel, { once: true });

  // Γράφουμε σε προσωρινό αρχείο, ώστε ένα αποτυχημένο render να μη χαλάει το προηγούμενο MP4.
  const temporaryPath = projectPath(
    ".remotion",
    `${episode.id}-${crypto.randomUUID()}.mp4`,
  );
  try {
    await renderMedia({
      serveUrl,
      composition,
      inputProps,
      codec: "h264",
      crf: 18,
      colorSpace: "bt709",
      imageFormat: "jpeg",
      jpegQuality: 92,
      // Και χωρίς αφήγηση το MP4 έχει audio track, αλλιώς κάποιες πλατφόρμες το απορρίπτουν.
      enforceAudioTrack: true,
      outputLocation: temporaryPath,
      overwrite: true,
      cancelSignal,
      onProgress: ({ progress, stitchStage }) =>
        onProgress(
          stitchStage === "muxing" ? "encoding" : "rendering",
          progress,
        ),
    });
    await mkdir(path.dirname(outputPath), { recursive: true });
    await moveIntoPlace(temporaryPath, outputPath);
  } catch (error) {
    if (signal.aborted) {
      throw new UserFacingError("Η εξαγωγή ακυρώθηκε.", 499, { cause: error });
    }
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    await rm(temporaryPath, { force: true }).catch(() => undefined);
  }

  const { size } = await stat(outputPath);
  const url = `/exports/${fileName}?v=${Date.now()}`;
  // Η βιβλιοθήκη κρατά το MP4 και ότι αυτό το περιεχόμενο έγινε render (status "exported").
  await markEpisodeExported(episode, url).catch((error: unknown) =>
    console.warn("Το export δεν καταγράφηκε στη βιβλιοθήκη:", error),
  );
  return {
    url,
    fileName,
    durationInSeconds: composition.durationInFrames / composition.fps,
    sizeInBytes: size,
  };
}

/** Ένα render τη φορά: δύο μαζί θα μοιράζονταν τους ίδιους πυρήνες και τον ίδιο φάκελο bundle. */
export async function renderEpisode(
  options: RenderOptions,
): Promise<RenderResult> {
  if (options.episode.scenes.length === 0) {
    throw new UserFacingError("Το επεισόδιο δεν έχει σκηνές.");
  }
  if (renderLock.__videoFactoryRenderBusy) {
    throw new UserFacingError(
      "Τρέχει ήδη μια εξαγωγή. Περίμενε να τελειώσει.",
      409,
    );
  }
  renderLock.__videoFactoryRenderBusy = true;
  try {
    return await renderUnlocked(options);
  } finally {
    renderLock.__videoFactoryRenderBusy = false;
  }
}
