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
import { buildTimeline, getEpisodeDurationInFrames } from "../lib/timing";
import type { ChannelPreset, Episode } from "../types/episode";
import { BackgroundMusicTrack } from "./BackgroundMusic";
import { getTitleFont, useFontsReady } from "./fonts";
import { resolveMediaSrc } from "./media";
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
};

export const calculateEpisodeMetadata: CalculateMetadataFunction<
  EpisodeCompositionProps
> = ({ props: { episode, preset } }) => ({
  durationInFrames: getEpisodeDurationInFrames(episode.scenes, preset.fps),
  fps: preset.fps,
  width: preset.width,
  height: preset.height,
});

/**
 * Σειρά στρωμάτων, από κάτω προς τα πάνω:
 * εικόνες σκηνών -> ατμοσφαιρικό εφέ -> κάρτες, υπότιτλοι και αφήγηση -> μπάρα προόδου,
 * υδατογράφημα και λογότυπο καναλιού. Ήχοι μετάβασης και μουσική δεν επηρεάζουν ο ένας τον άλλον: το ducking
 * ακολουθεί μόνο την αφήγηση.
 */
export const EpisodeComposition = ({
  episode,
  preset,
  assetOrigin = "",
}: EpisodeCompositionProps) => {
  const timeline = useMemo(
    () => buildTimeline(episode.scenes, preset.fps),
    [episode.scenes, preset.fps],
  );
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
