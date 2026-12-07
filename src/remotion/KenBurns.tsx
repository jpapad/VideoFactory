import type { ReactNode } from "react";
import {
  AbsoluteFill,
  Easing,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { CameraMotionId, MotionType } from "../types/episode";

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

/** Pulse Zoom: μια «ανάσα» ανά τόσα δευτερόλεπτα, πάνω σε πολύ αργό zoom in. */
const PULSE_PERIOD_SECONDS = 1.6;
/** Impact Shake: πόσο κρατά η κρούση στην αρχή της σκηνής. */
const IMPACT_SECONDS = 0.55;
/** Το μέγιστο τίναγμα, σε % του καρέ: κάτω από το περιθώριο που αφήνει το scale. */
const IMPACT_SHAKE_PERCENT = 1.6;

/**
 * Το transform της εικόνας σε ένα frame. Οι κλασικές κινήσεις (Ken Burns) δίνουν ακριβώς ό,τι
 * έδιναν πάντα· οι νέες είναι κι αυτές καθαρή συνάρτηση του frame, ώστε preview και render να
 * ταιριάζουν καρέ προς καρέ. Το scale αφήνει πάντα περιθώριο, για να μη φαίνεται η άκρη.
 */
export function getKenBurnsTransform(
  motion: CameraMotionId,
  frame: number,
  durationInFrames: number,
  fps = 30,
): string {
  if (motion === "none") return "translateX(0%) scale(1)";
  if (motion === "pulse-zoom") {
    const seconds = frame / fps;
    const drift = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [1.04, 1.1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const beat = (1 - Math.cos((2 * Math.PI * seconds) / PULSE_PERIOD_SECONDS)) / 2;
    return `translateX(0%) scale(${drift + beat * 0.035})`;
  }
  if (motion === "impact-shake") {
    const impactFrames = Math.max(1, Math.round(IMPACT_SECONDS * fps));
    const punch = interpolate(frame, [0, impactFrames], [1.2, 1.1], {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const settle = interpolate(
      frame,
      [impactFrames, Math.max(impactFrames + 1, durationInFrames - 1)],
      [0, 0.04],
      { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
    );
    const decay = Math.max(0, 1 - frame / impactFrames);
    const shakeX = Math.sin(frame * 2.7) * IMPACT_SHAKE_PERCENT * decay;
    const shakeY = Math.cos(frame * 3.3) * IMPACT_SHAKE_PERCENT * 0.7 * decay;
    return `translate(${shakeX.toFixed(3)}%, ${shakeY.toFixed(3)}%) scale(${punch + settle})`;
  }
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
  motion: CameraMotionId;
  durationInFrames: number;
  children: ReactNode;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill
      style={{
        transform: getKenBurnsTransform(motion, frame, durationInFrames, fps),
        transformOrigin: "center",
      }}
    >
      {children}
    </AbsoluteFill>
  );
};
