import { useMemo } from "react";
import {
  AbsoluteFill,
  Html5Audio,
  Sequence,
  type CalculateMetadataFunction,
} from "remotion";
import {
  getCardPalette,
  getOutroTexts,
  resolveCardTheme,
} from "../lib/card-theme";
import {
  getChannelName,
  getLogoHiddenRanges,
  getTransitionSfxCues,
  resolveEpisodeLook,
  sfxPath,
} from "../lib/episode-look";
import { getOverlayText } from "../lib/overlay";
import { getSceneTitle } from "../lib/scene";
import {
  buildEffectsTimeline,
  getTransitionFlashes,
} from "../lib/scene-effects";
import {
  getBrandClipsLayout,
  getCompositionDurationInFrames,
  type BrandClipsProps,
} from "../lib/brand-clips";
import { getEpisodeDurationInFrames } from "../lib/timing";
import type { ChannelPreset, Episode } from "../types/episode";
import { BackgroundMusicTrack } from "./BackgroundMusic";
import { BrandClipVideo } from "./BrandClipVideo";
import { getTitleFont, useFontsReady } from "./fonts";
import { resolveMediaSrc } from "./media";
import { TransitionFlashLayer } from "./SceneEffectsLayers";
import { SceneTextLayer, SceneVisualLayer } from "./SceneSlide";
import {
  ChannelChromeOverlay,
  VisualEffectsOverlay,
} from "./VisualEffectsOverlay";

// type (όχι interface): το Remotion απαιτεί props συμβατά με Record<string, unknown>.
export type EpisodeCompositionProps = {
  episode: Episode;
  preset: ChannelPreset;
  /**
   * Από πού φορτώνονται τα built-in αρχεία (π.χ. /sfx/). Στο render ο server δίνει το
   * http://127.0.0.1:...· στον Player μένει κενό και τα URLs είναι σχετικά.
   */
  assetOrigin?: string;
  /**
   * Intro/Outro βίντεο που παίζουν πραγματικά (ενεργά και υπάρχοντα). Λείπει: μόνο οι σκηνές,
   * ακριβώς όπως πάντα.
   */
  brandClips?: BrandClipsProps;
};

export const calculateEpisodeMetadata: CalculateMetadataFunction<
  EpisodeCompositionProps
> = ({ props: { episode, preset, brandClips } }) => ({
  durationInFrames: getCompositionDurationInFrames(episode, preset.fps, brandClips),
  fps: preset.fps,
  width: preset.width,
  height: preset.height,
});

/**
 * Σειρά στρωμάτων, από κάτω προς τα πάνω:
 * εικόνες σκηνών (με φίλτρο και overlay της σκηνής) -> ατμοσφαιρικό εφέ -> χρώμα μεταβάσεων
 * (λευκό φλας, μαύρο) -> κάρτες, υπότιτλοι και αφήγηση -> μπάρα προόδου,
 * υδατογράφημα και λογότυπο καναλιού. Ήχοι μετάβασης και μουσική δεν επηρεάζουν ο ένας τον άλλον: το ducking
 * ακολουθεί μόνο την αφήγηση.
 */
export const EpisodeComposition = ({
  episode,
  preset,
  assetOrigin = "",
  brandClips,
}: EpisodeCompositionProps) => {
  const scenes = (
    <EpisodeScenes episode={episode} preset={preset} assetOrigin={assetOrigin} />
  );
  if (!brandClips?.intro && !brandClips?.outro) return scenes;

  // Οι σκηνές μένουν ίδιες και απλώς ξεκινούν μετά το intro: μέσα στο Sequence τα frames τους
  // (εφέ, υπότιτλοι, μπάρα προόδου, μουσική) μετρούν από το 0, όπως χωρίς clips.
  const layout = getBrandClipsLayout(episode, preset.fps, brandClips);
  return (
    <AbsoluteFill style={{ backgroundColor: preset.theme.backgroundColor }}>
      {brandClips.intro ? (
        <Sequence name="Intro βίντεο" durationInFrames={layout.introFrames}>
          <BrandClipVideo kind="intro" clip={brandClips.intro} />
        </Sequence>
      ) : null}
      <Sequence
        name="Σκηνές"
        from={layout.introFrames}
        durationInFrames={layout.mainFrames}
        premountFor={preset.fps}
      >
        {scenes}
      </Sequence>
      {brandClips.outro ? (
        <Sequence
          name="Outro βίντεο"
          from={layout.outroFrom}
          durationInFrames={layout.outroFrames}
          premountFor={preset.fps}
        >
          <BrandClipVideo kind="outro" clip={brandClips.outro} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};

/** Οι σκηνές του επεισοδίου, χωρίς Intro/Outro βίντεο. */
const EpisodeScenes = ({
  episode,
  preset,
  assetOrigin,
}: Required<Omit<EpisodeCompositionProps, "brandClips">>) => {
  // Οι θέσεις και οι διάρκειες είναι του buildTimeline· τα εφέ (lib/scene-effects.ts) προσθέτουν
  // κίνηση, φίλτρο, overlay και μετάβαση ανά σκηνή, χωρίς να αλλάζουν τη διάρκεια.
  const timeline = useMemo(
    () => buildEffectsTimeline(episode, preset.fps),
    [episode, preset.fps],
  );
  const flashes = useMemo(() => getTransitionFlashes(timeline), [timeline]);
  const look = resolveEpisodeLook(episode, preset);
  const cardTheme = resolveCardTheme(episode, preset);
  const cardFont = getCardPalette(cardTheme, preset.theme).font;
  const outro = getOutroTexts({}, preset);
  const totalFrames = getEpisodeDurationInFrames(episode.scenes, preset.fps);

  const sampleText = useMemo(
    () =>
      timeline
        .map(
          ({ scene }) =>
            getSceneTitle(scene) +
            scene.narrationText +
            getOverlayText(scene.overlayCard),
        )
        .join("") +
      look.watermarkText +
      getChannelName(preset) +
      (outro.headline ?? "") +
      (outro.subline ?? ""),
    [timeline, look.watermarkText, preset, outro.headline, outro.subline],
  );
  useFontsReady(
    [
      preset.theme.fontFamily,
      getTitleFont(preset.theme),
      // Η χάρτινη κάρτα έχει δική της serif γραμματοσειρά, όποιο κι αν είναι το θέμα.
      ...(look.subtitleStyle === "paper-note-top" || cardFont === "serif"
        ? (["Noto Serif"] as const)
        : []),
      // Το θέμα «Υψηλή αντίθεση» έχει σταθερή sans-serif.
      ...(cardFont === "sans" ? (["Noto Sans"] as const) : []),
    ],
    sampleText,
  );

  const { sfx } = look;
  const sfxCues = sfx
    ? getTransitionSfxCues(timeline, preset.fps, sfx.sound)
    : [];

  return (
    <AbsoluteFill style={{ backgroundColor: preset.theme.backgroundColor }}>
      {timeline.map((entry) => (
        <Sequence
          key={entry.scene.id}
          name={getSceneTitle(entry.scene)}
          from={entry.from}
          durationInFrames={entry.durationInFrames + entry.visualTailFrames}
          premountFor={preset.fps}
        >
          <SceneVisualLayer entry={entry} preset={preset} />
        </Sequence>
      ))}

      {look.visualEffect !== "none" ? (
        <VisualEffectsOverlay effect={look.visualEffect} preset={preset} />
      ) : null}

      {flashes.map((flash) => (
        <Sequence
          key={`flash-${flash.sceneId}`}
          name="Μετάβαση"
          from={flash.from}
          durationInFrames={flash.halfFrames * 2 + 1}
        >
          <TransitionFlashLayer flash={flash} />
        </Sequence>
      ))}

      {timeline.map((entry) => (
        <Sequence
          key={`${entry.scene.id}-text`}
          name={`${getSceneTitle(entry.scene)} · αφήγηση & υπότιτλοι`}
          from={entry.from}
          durationInFrames={entry.durationInFrames}
          premountFor={preset.fps}
        >
          <SceneTextLayer
            entry={entry}
            preset={preset}
            subtitleStyle={look.subtitleStyle}
            cardTheme={cardTheme}
          />
        </Sequence>
      ))}

      <ChannelChromeOverlay
        preset={preset}
        showProgressBar={look.showProgressBar && timeline.length > 0}
        watermarkText={look.watermarkText}
        logoHiddenRanges={getLogoHiddenRanges(timeline, preset)}
      />

      {sfx
        ? sfxCues.map((cue) => (
            <Sequence
              key={`sfx-${cue.sceneId}`}
              name="Ήχος μετάβασης"
              from={cue.from}
              durationInFrames={cue.durationInFrames}
              layout="none"
            >
              <Html5Audio
                src={resolveMediaSrc(assetOrigin + sfxPath(sfx.sound))}
                volume={sfx.volume}
              />
            </Sequence>
          ))
        : null}

      {episode.backgroundMusic && timeline.length > 0 ? (
        <BackgroundMusicTrack
          music={episode.backgroundMusic}
          timeline={timeline}
          fps={preset.fps}
          totalFrames={totalFrames}
        />
      ) : null}
    </AbsoluteFill>
  );
};
