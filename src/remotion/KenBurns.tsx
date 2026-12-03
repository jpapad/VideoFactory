import type { ReactNode } from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from "remotion";
import type { MotionType } from "../types/episode";

const ZOOM_SCALE = 1.15;
const PAN_SCALE = 1.15;
/** Κάτω από το (PAN_SCALE - 1) / 2 = 7.5%, ώστε να μη φαίνεται ποτέ η άκρη της εικόνας. */
const PAN_SHIFT_PERCENT = 6;

/**
 * Pan Left / Pan Right περιγράφουν την κίνηση της κάμερας:
 * στο Pan Left η κάμερα πάει αριστερά, άρα η εικόνα κυλά προς τα δεξιά.
 */
const MOTION_KEYFRAMES: Record<
  MotionType,
  { scale: [number, number]; x: [number, number] }
> = {
  "zoom-in": { scale: [1, ZOOM_SCALE], x: [0, 0] },
  "zoom-out": { scale: [ZOOM_SCALE, 1], x: [0, 0] },
  "pan-left": {
    scale: [PAN_SCALE, PAN_SCALE],
    x: [-PAN_SHIFT_PERCENT, PAN_SHIFT_PERCENT],
  },
  "pan-right": {
    scale: [PAN_SCALE, PAN_SCALE],
    x: [PAN_SHIFT_PERCENT, -PAN_SHIFT_PERCENT],
  },
};

/** Σχεδόν γραμμικό, με ελαφρώς μαλακό ξεκίνημα και τελείωμα. */
const KEN_BURNS_EASING = Easing.bezier(0.4, 0.15, 0.6, 0.85);

export function getKenBurnsTransform(
  motion: MotionType,
  frame: number,
  durationInFrames: number,
): string {
  const { scale, x } = MOTION_KEYFRAMES[motion];
  const range = [0, Math.max(1, durationInFrames - 1)];
  const options = {
    easing: KEN_BURNS_EASING,
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  } as const;
  const currentX = interpolate(frame, range, x, options);
  const currentScale = interpolate(frame, range, scale, options);
  return `translateX(${currentX}%) scale(${currentScale})`;
}

export const KenBurns = ({
  motion,
  durationInFrames,
  children,
}: {
  motion: MotionType;
  durationInFrames: number;
  children: ReactNode;
}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        transform: getKenBurnsTransform(motion, frame, durationInFrames),
        transformOrigin: "center",
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
