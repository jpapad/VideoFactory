import type { TimelineEntry } from "./timing";
import { getSceneDurationInFrames } from "./timing";

/** Ένα κομμάτι όπως το επιστρέφουν τα /api/music/upload, /presets και /pool. */
export interface MusicTrack {
  url: string;
  name: string;
  durationInSeconds: number;
  /** Ό,τι πρέπει να μπει στην περιγραφή του βίντεο (π.χ. για Free To Use). */
  attribution?: string;
  sourceUrl?: string;
}

/** Οι υποφάκελοι του public/music/presets/: η τοπική βιβλιοθήκη μουσικής. */
export const MUSIC_LIBRARY_CATEGORIES = [
  "history",
  "kids",
  "explainers",
  "gastronomy",
] as const;
export type MusicLibraryCategory = (typeof MUSIC_LIBRARY_CATEGORIES)[number];

export const MUSIC_LIBRARY_LABELS: Record<MusicLibraryCategory, string> = {
  history: "Ιστορία",
  kids: "Παιδικά",
  explainers: "Explainers",
  gastronomy: "Γαστρονομία",
};

export interface LibraryTrack {
  category: MusicLibraryCategory;
  /** Το όνομα του αρχείου μέσα στον φάκελο της κατηγορίας. */
  file: string;
  name: string;
  sizeInBytes: number;
}

/** Αποτέλεσμα αναζήτησης στο Free To Use (μόνο δωρεάν, μη premium κομμάτια). */
export interface OnlineTrack {
  id: string;
  title: string;
  artist: string;
  durationInSeconds: number;
  genre?: string;
  previewUrl: string;
  coverUrl?: string;
}

export interface MusicPresetInfo {
  id: string;
  name: string;
  description: string;
}

export const DEFAULT_MUSIC_VOLUME = 0.25;
export const DEFAULT_DUCKING_VOLUME = 0.08;
/** Πόσα frames διαρκεί το χαμήλωμα και το ανέβασμα της μουσικής. */
export const DUCKING_FADE_FRAMES = 10;

/** Διάστημα frames [start, end), με το end να μην περιλαμβάνεται. */
export interface FrameRange {
  start: number;
  end: number;
}

export interface MusicVolumeOptions {
  speech: readonly FrameRange[];
  volume: number;
  duckingVolume: number;
  totalFrames: number;
  fadeFrames?: number;
  /** Σβήσιμο της μουσικής στο τέλος του βίντεο. 0 = καθόλου. */
  fadeOutFrames?: number;
}

/**
 * Πότε ακούγεται αφήγηση: από την αρχή κάθε σκηνής με ήχο, για όσο κρατά ο ήχος (όχι όλη η
 * σκηνή). Κενά μικρότερα από mergeGapFrames ενώνονται, ώστε η μουσική να μην ανεβοκατεβαίνει
 * σε κάθε σύντομη παύση.
 */
export function getSpeechRanges(
  timeline: readonly TimelineEntry[],
  fps: number,
  mergeGapFrames = 2 * DUCKING_FADE_FRAMES + Math.round(fps * 0.4),
): FrameRange[] {
  const ranges: FrameRange[] = [];
  for (const { scene, from, durationInFrames } of timeline) {
    if (!scene.audioUrl) continue;
    const speechFrames = scene.audioMeta
      ? Math.min(
          durationInFrames,
          getSceneDurationInFrames(scene.audioMeta, fps),
        )
      : durationInFrames;
    const range = { start: from, end: from + speechFrames };
    const previous = ranges.at(-1);
    if (previous && range.start - previous.end <= mergeGapFrames) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      ranges.push(range);
    }
  }
  return ranges;
}

const smoothstep = (x: number) => x * x * (3 - 2 * x);

/** 1 μέσα σε αφήγηση, 0 μακριά της, με ομαλή μετάβαση fadeFrames πριν και μετά. */
function duckAmount(
  frame: number,
  speech: readonly FrameRange[],
  fadeFrames: number,
): number {
  let amount = 0;
  for (const { start, end } of speech) {
    if (frame >= start && frame < end) return 1;
    const distance = frame < start ? start - frame : frame - end + 1;
    if (distance < fadeFrames) {
      amount = Math.max(amount, smoothstep(1 - distance / fadeFrames));
    }
  }
  return amount;
}

/**
 * Η ένταση της μουσικής σε κάθε frame (το volume callback του Remotion).
 * Η μουσική έχει ήδη χαμηλώσει όταν ξεκινά η φωνή: η μετάβαση γίνεται στα fadeFrames πριν.
 */
export function getMusicVolume(
  frame: number,
  {
    speech,
    volume,
    duckingVolume,
    totalFrames,
    fadeFrames = DUCKING_FADE_FRAMES,
    fadeOutFrames = 0,
  }: MusicVolumeOptions,
): number {
  const ducked = Math.min(duckingVolume, volume);
  const level =
    volume + (ducked - volume) * duckAmount(frame, speech, fadeFrames);
  if (fadeOutFrames <= 0) return level;
  const remaining = totalFrames - frame;
  return level * Math.min(1, Math.max(0, remaining / fadeOutFrames));
}
