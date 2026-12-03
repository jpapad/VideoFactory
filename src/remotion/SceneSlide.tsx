import { useState } from "react";
import {
  AbsoluteFill,
  Html5Audio,
  Img,
  interpolate,
  useCurrentFrame,
  useRemotionEnvironment,
} from "remotion";
import { normalizeOverlayCard, showsPlaceholderTitle } from "../lib/overlay";
import { getSceneDurationInFrames, type TimelineEntry } from "../lib/timing";
import type {
  ChannelPreset,
  Scene,
  CardThemeId,
  SubtitleStyleId,
} from "../types/episode";
import { KenBurns } from "./KenBurns";
import { resolveMediaSrc } from "./media";
import { SceneOverlayCard } from "./SceneOverlayCard";
import { ScenePlaceholder } from "./ScenePlaceholder";
import { getOverlayOffset } from "../lib/paper-note";
import { SubtitleOverlay } from "./SubtitleOverlay";

const SceneVisual = ({
  scene,
  preset,
  showPlaceholderTitle,
}: {
  scene: Scene;
  preset: ChannelPreset;
  showPlaceholderTitle: boolean;
}) => {
  const { isRendering } = useRemotionEnvironment();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  if (!scene.imageUrl || failedUrl === scene.imageUrl) {
    return (
      <ScenePlaceholder
        scene={scene}
        preset={preset}
        showTitle={showPlaceholderTitle}
      />
    );
  }
  return (
    <Img
      src={resolveMediaSrc(scene.imageUrl)}
      alt=""
      // Στο preview πέφτουμε στο placeholder. Στο render η αποτυχία πρέπει να φανεί.
      onError={isRendering ? undefined : () => setFailedUrl(scene.imageUrl)}
      style={{ width: "100%", height: "100%", objectFit: "cover" }}
    />
  );
};

/**
 * Η εικόνα της σκηνής (ή το placeholder) με Ken Burns και crossfade. Μένει visualTailFrames
 * παραπάνω, κάτω από το fade-in της επόμενης σκηνής.
 */
export const SceneVisualLayer = ({
  entry,
  preset,
}: {
  entry: TimelineEntry;
  preset: ChannelPreset;
}) => {
  const frame = useCurrentFrame();
  const { scene, durationInFrames, transitionInFrames, visualTailFrames } =
    entry;

  const opacity =
    transitionInFrames > 0
      ? interpolate(frame, [0, transitionInFrames], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : 1;

  return (
    <AbsoluteFill style={{ opacity, overflow: "hidden" }}>
      <KenBurns
        motion={scene.motionType}
        durationInFrames={durationInFrames + visualTailFrames}
      >
        <SceneVisual
          scene={scene}
          preset={preset}
          showPlaceholderTitle={showsPlaceholderTitle(
            normalizeOverlayCard(scene.overlayCard),
          )}
        />
      </KenBurns>
    </AbsoluteFill>
  );
};

/**
 * Ήχος, κάρτα και υπότιτλοι της σκηνής. Το Sequence που το περιέχει διαρκεί ακριβώς
 * durationInFrames: σταματούν στο τέλος της σκηνής, όχι στο crossfade.
 */
export const SceneTextLayer = ({
  entry,
  preset,
  subtitleStyle,
  cardTheme = "dark-glass",
}: {
  entry: TimelineEntry;
  preset: ChannelPreset;
  subtitleStyle: SubtitleStyleId;
  cardTheme?: CardThemeId;
}) => {
  const { scene, durationInFrames } = entry;
  const overlay = normalizeOverlayCard(scene.overlayCard);

  const speechFrames = scene.audioMeta
    ? Math.min(
        durationInFrames,
        getSceneDurationInFrames(scene.audioMeta, preset.fps),
      )
    : durationInFrames;

  return (
    <AbsoluteFill>
      {scene.audioUrl ? (
        <Html5Audio src={resolveMediaSrc(scene.audioUrl)} />
      ) : null}
      {overlay ? (
        <SceneOverlayCard
          card={overlay}
          preset={preset}
          durationInFrames={durationInFrames}
          offsetTop={getOverlayOffset(subtitleStyle, preset.aspectRatio)}
          cardTheme={cardTheme}
        />
      ) : null}
      <SubtitleOverlay
        text={scene.narrationText}
        preset={preset}
        subtitleStyle={subtitleStyle}
        speechFrames={speechFrames}
        sceneFrames={durationInFrames}
      />
    </AbsoluteFill>
  );
};
