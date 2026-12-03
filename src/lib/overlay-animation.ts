import { Easing, interpolate, spring } from "remotion";

/** Frames πριν το τέλος της σκηνής που η κάρτα σβήνει, πριν από το crossfade. */
export const OVERLAY_EXIT_FRAMES = 10;
const ITEMS_START_FRAME = 8;
const MAX_ITEM_STAGGER = 6;

/** Είσοδος της κάρτας: 0 -> 1 με spring, χωρίς υπερβολικό «αναπήδημα». */
export function getOverlayEntrance(frame: number, fps: number): number {
  return spring({ frame, fps, config: { damping: 200 }, durationInFrames: 18 });
}

/** Έξοδος: 1 -> 0 στα τελευταία frames της σκηνής. */
export function getOverlayExit(
  frame: number,
  durationInFrames: number,
): number {
  const start = Math.max(0, durationInFrames - OVERLAY_EXIT_FRAMES);
  return interpolate(frame, [start, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
}

/**
 * Πόσα frames απέχει η εμφάνιση κάθε υλικού από το προηγούμενο. Σε σύντομη σκηνή η λίστα
 * εμφανίζεται πιο γρήγορα, ώστε όλα τα υλικά να προλάβουν να φανούν.
 */
export function getItemStagger(
  itemCount: number,
  durationInFrames: number,
): number {
  if (itemCount <= 1) return MAX_ITEM_STAGGER;
  const available = Math.max(0, durationInFrames * 0.45 - ITEMS_START_FRAME);
  return Math.max(
    1,
    Math.min(MAX_ITEM_STAGGER, Math.floor(available / itemCount)),
  );
}

/** Πρόοδος εμφάνισης (0..1) του υλικού index. */
export function getItemReveal(
  frame: number,
  index: number,
  fps: number,
  stagger: number,
): number {
  return spring({
    frame: frame - ITEMS_START_FRAME - index * stagger,
    fps,
    config: { damping: 200 },
    durationInFrames: 12,
  });
}

/**
 * Είσοδος ενός στοιχείου της κάρτας με καθυστέρηση, ώστε τα στοιχεία να μπαίνουν το ένα μετά
 * το άλλο. Το «bouncy» έχει ένα μικρό αναπήδημα (badge, κουμπί).
 */
export function getStaggeredEntrance(
  frame: number,
  fps: number,
  delay: number,
  bouncy = false,
): number {
  return spring({
    frame: frame - delay,
    fps,
    config: bouncy ? { damping: 11, stiffness: 170 } : { damping: 200 },
    durationInFrames: bouncy ? undefined : 18,
  });
}

// Ξεκινά αφού φανεί το κείμενο (μπαίνει στο frame 10), ώστε ο θεατής να δει το μέτρημα.
const COUNT_UP_START_FRAME = 12;
const COUNT_UP_FRAMES = 36;

/** Πρόοδος (0..1) του count-up ενός αριθμού: γρήγορα στην αρχή, ομαλό φρενάρισμα στο τέλος. */
export function getCountUpProgress(frame: number): number {
  return interpolate(
    frame,
    [COUNT_UP_START_FRAME, COUNT_UP_START_FRAME + COUNT_UP_FRAMES],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    },
  );
}

/** Το frame που «πατιέται» το κουμπί εγγραφής: γύρω στο 35% της σκηνής, μεταξύ 0,8 και 1,6 δευτ. */
export function getSubscribeClickFrame(
  durationInFrames: number,
  fps: number,
): number {
  return Math.round(
    Math.min(fps * 1.6, Math.max(fps * 0.8, durationInFrames * 0.35)),
  );
}

/** Η κλίμακα του κουμπιού γύρω από το «πάτημα»: βουλιάζει λίγο και επανέρχεται. */
export function getButtonPress(frame: number, clickFrame: number): number {
  return interpolate(
    frame,
    [clickFrame - 4, clickFrame, clickFrame + 6],
    [1, 0.9, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
}
