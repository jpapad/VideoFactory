import { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import {
  COLOR_FILTERS,
  getFlashOpacity,
  OVERLAY_LAYERS,
  type TransitionFlash,
} from "../lib/scene-effects";
import {
  createRainDrops,
  getMistDrift,
  getRainDropState,
  RAIN_SLANT,
} from "../lib/visual-effects";
import type {
  AtmosphereOverlayId,
  ChannelPreset,
  ColorFilterId,
} from "../types/episode";
import { AtmosphereView } from "./VisualEffectsOverlay";

// Όλα εδώ είναι συνάρτηση του frame (κανένα Math.random ή CSS animation): ο Player και το render
// δίνουν το ίδιο καρέ.

/** Ο χρωματικός τόνος του φίλτρου, πάνω από την εικόνα (το CSS filter μπαίνει στην ίδια την εικόνα). */
export const ColorFilterTint = ({ filter }: { filter: ColorFilterId }) => {
  const tint = COLOR_FILTERS[filter].tint;
  if (!tint) return null;
  return (
    <AbsoluteFill
      data-color-filter={filter}
      style={{
        backgroundColor: tint.color,
        opacity: tint.opacity,
        mixBlendMode: tint.blend,
        pointerEvents: "none",
      }}
    />
  );
};

/** Λεπτές πλάγιες γραμμές βροχής και δύο στρώματα ομίχλης που κυλούν αργά. */
export const RainMistView = ({
  preset,
  frame,
  fps,
}: {
  preset: ChannelPreset;
  frame: number;
  fps: number;
}) => {
  const { width, height } = preset;
  const drops = useMemo(() => createRainDrops(), []);
  const [driftA, driftB] = getMistDrift(frame, fps);
  return (
    <AbsoluteFill data-effect="rain-mist" style={{ pointerEvents: "none" }}>
      <AbsoluteFill
        style={{
          background:
            "linear-gradient(to top, rgba(200,214,228,0.34) 0%, rgba(200,214,228,0.1) 38%, rgba(200,214,228,0) 62%)",
          transform: `translateX(${driftA.toFixed(3)}%) scale(1.2)`,
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse 60% 35% at 30% 78%, rgba(220,230,240,0.22) 0%, rgba(220,230,240,0) 100%), radial-gradient(ellipse 55% 30% at 75% 70%, rgba(220,230,240,0.18) 0%, rgba(220,230,240,0) 100%)",
          transform: `translateX(${driftB.toFixed(3)}%) scale(1.25)`,
        }}
      />
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", inset: 0 }}
        aria-hidden
      >
        {drops.map((drop, index) => {
          const { x, y } = getRainDropState(drop, frame, fps);
          const x1 = x * width;
          const y1 = y * height;
          const dy = drop.length * height;
          return (
            <line
              key={index}
              x1={x1}
              y1={y1}
              x2={x1 + dy * RAIN_SLANT}
              y2={y1 + dy}
              stroke="#DCE6F0"
              strokeOpacity={drop.opacity}
              strokeWidth={drop.far ? 1 : 1.8}
              strokeLinecap="round"
            />
          );
        })}
      </svg>
    </AbsoluteFill>
  );
};

/**
 * Το overlay μιας σκηνής για ένα frame, χωρίς hooks (για tests). Το frame είναι του επεισοδίου,
 * ώστε ίδιο overlay σε διαδοχικές σκηνές να συνεχίζει χωρίς «άλμα».
 */
export const SceneOverlayView = ({
  overlay,
  preset,
  frame,
  fps,
}: {
  overlay: AtmosphereOverlayId;
  preset: ChannelPreset;
  frame: number;
  fps: number;
}) => {
  const layers = OVERLAY_LAYERS[overlay];
  if (layers.length === 0) return null;
  return (
    <AbsoluteFill data-scene-overlay={overlay} style={{ pointerEvents: "none" }}>
      {layers.map((layer) =>
        layer === "rain-mist" ? (
          <RainMistView key={layer} preset={preset} frame={frame} fps={fps} />
        ) : (
          <AtmosphereView key={layer} effect={layer} preset={preset} frame={frame} fps={fps} />
        ),
      )}
    </AbsoluteFill>
  );
};

/** Το χρώμα μιας μετάβασης flash-white / dip-black (μέσα σε Sequence που ξεκινά στο flash.from). */
export const TransitionFlashLayer = ({ flash }: { flash: TransitionFlash }) => {
  const frame = useCurrentFrame();
  const opacity = getFlashOpacity(frame, flash.halfFrames, flash.color);
  if (opacity <= 0) return null;
  return (
    <AbsoluteFill
      data-transition-flash={flash.color}
      style={{ backgroundColor: flash.color, opacity, pointerEvents: "none" }}
    />
  );
};
