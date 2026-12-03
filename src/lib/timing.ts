import type { Scene } from "../types/episode";

export const DEFAULT_SCENE_SECONDS = 5;
export const MIN_SCENE_SECONDS = 0.5;
export const MAX_SCENE_SECONDS = 600;

const MAX_TRANSITION_FRAMES = 12;
/** Απορροφά το σφάλμα floating point (π.χ. 1.1 * 30 = 33.00000000000001). */
const FRAME_EPSILON = 1e-6;

export interface TimelineEntry {
  scene: Scene;
  /** Πρώτο frame της σκηνής μέσα στο επεισόδιο. */
  from: number;
  durationInFrames: number;
  /** Frames που η σκηνή κάνει fade-in πάνω από την προηγούμενη. */
  transitionInFrames: number;
  /** Frames που η εικόνα μένει κάτω από το fade-in της επόμενης. Δεν αλλάζουν τη συνολική διάρκεια. */
  visualTailFrames: number;
}

export function clampSceneSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_SCENE_SECONDS;
  return Math.min(MAX_SCENE_SECONDS, Math.max(MIN_SCENE_SECONDS, seconds));
}

export function getSceneDurationInFrames(
  scene: Pick<Scene, "durationInSeconds">,
  fps: number,
): number {
  const frames = Math.ceil(scene.durationInSeconds * fps - FRAME_EPSILON);
  return Number.isFinite(frames) ? Math.max(1, frames) : 1;
}

export function buildTimeline(scenes: Scene[], fps: number): TimelineEntry[] {
  const ordered = [...scenes].sort((a, b) => a.order - b.order);
  const durations = ordered.map((s) => getSceneDurationInFrames(s, fps));
  const transitionInto = (index: number) =>
    index <= 0 || index >= ordered.length
      ? 0
      : Math.min(
          MAX_TRANSITION_FRAMES,
          Math.floor(Math.min(durations[index - 1], durations[index]) / 2),
        );

  let from = 0;
  return ordered.map((scene, index) => {
    const entry: TimelineEntry = {
      scene,
      from,
      durationInFrames: durations[index],
      transitionInFrames: transitionInto(index),
      visualTailFrames: transitionInto(index + 1),
    };
    from += durations[index];
    return entry;
  });
}

export function getEpisodeDurationInFrames(
  scenes: Scene[],
  fps: number,
): number {
  const total = scenes.reduce(
    (sum, scene) => sum + getSceneDurationInFrames(scene, fps),
    0,
  );
  // Το Remotion απαιτεί τουλάχιστον 1 frame, ακόμη και για άδειο επεισόδιο.
  return Math.max(1, total);
}

export function formatClock(totalSeconds: number): string {
  const rounded = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(rounded / 60);
  return `${minutes}:${String(rounded % 60).padStart(2, "0")}`;
}
