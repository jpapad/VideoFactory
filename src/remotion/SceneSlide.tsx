import { useState } from "react";
import {
  AbsoluteFill,
  Html5Audio,
  Img,
  interpolate,
  useCurrentFrame,
  useRemotionEnvironment,
  useVideoConfig,
} from "remotion";
import {
  COLOR_FILTERS,
  getDefaultEffects,
  getTransitionInStyle,
  type EffectsTimelineEntry,
} from "../lib/scene-effects";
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
import { ColorFilterTint, SceneOverlayView } from "./SceneEffectsLayers";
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
 * Η εικόνα της σκηνής (ή το placeholder) με τα εφέ της: κίνηση κάμερας, φίλτρο χρώματος,
 * overlay και μετάβαση εισόδου (crossfade, slide…). Μένει visualTailFrames παραπάνω, κάτω από
 * τη μετάβαση της επόμενης σκηνής. Χωρίς εφέ (απλό TimelineEntry): Ken Burns του
 * scene.motionType και crossfade, όπως πάντα.
 */
export const SceneVisualLayer = ({
  entry,
  preset,
}: {
  entry: TimelineEntry | EffectsTimelineEntry;
  preset: ChannelPreset;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { scene, durationInFrames, transitionInFrames, visualTailFrames } =
    entry;
  const effects = "effects" in entry ? entry.effects : getDefaultEffects(scene);
  const transition = "transition" in entry ? entry.transition : "crossfade";
  const filter = COLOR_FILTERS[effects.filter];

  const opacity =
    transition === "crossfade" && transitionInFrames > 0
      ? interpolate(frame, [0, transitionInFrames], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : getTransitionInStyle(transition, frame, transitionInFrames).opacity;
  const slide =
    transition === "slide-left"
      ? getTransitionInStyle(transition, frame, transitionInFrames).translateXPercent
      : 0;

  const visual = (
    <SceneVisual
      scene={scene}
      preset={preset}
      showPlaceholderTitle={showsPlaceholderTitle(
        normalizeOverlayCard(scene.overlayCard),
      )}
    />
  );

  return (
    <AbsoluteFill
      data-scene-transition={transition}
      style={{
        opacity,
        overflow: "hidden",
        ...(slide > 0 ? { transform: `translateX(${slide.toFixed(3)}%)` } : {}),
      }}
    >
      <KenBurns
        motion={effects.motion}
        durationInFrames={durationInFrames + visualTailFrames}
      >
        {filter.css ? (
          <AbsoluteFill data-filter={effects.filter} style={{ filter: filter.css }}>
            {visual}
          </AbsoluteFill>
        ) : (
          visual
        )}
      </KenBurns>
      <ColorFilterTint filter={effects.filter} />
      {effects.overlay !== "none" ? (
        <SceneOverlayView
          overlay={effects.overlay}
          preset={preset}
          frame={frame + entry.from}
          fps={fps}
        />
      ) : null}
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
