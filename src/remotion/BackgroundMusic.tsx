import { useCallback, useMemo } from "react";
import { Html5Audio } from "remotion";
import { getMusicVolume, getSpeechRanges } from "../lib/music";
import type { TimelineEntry } from "../lib/timing";
import type { BackgroundMusic } from "../types/episode";
import { resolveMediaSrc } from "./media";

/** Μουσική σε όλο το επεισόδιο, με auto-ducking όσο ακούγεται αφήγηση. */
export const BackgroundMusicTrack = ({
  music,
  timeline,
  fps,
  totalFrames,
}: {
  music: BackgroundMusic;
  timeline: readonly TimelineEntry[];
  fps: number;
  totalFrames: number;
}) => {
  const speech = useMemo(() => getSpeechRanges(timeline, fps), [timeline, fps]);
  // Ένα δευτερόλεπτο σβήσιμο στο τέλος, για να μην κόβεται απότομα η μουσική.
  const fadeOutFrames = totalFrames >= 3 * fps ? fps : 0;

  const volume = useCallback(
    (frame: number) =>
      getMusicVolume(frame, {
        speech,
        volume: music.volume,
        duckingVolume: music.duckingVolume,
        totalFrames,
        fadeOutFrames,
      }),
    [speech, music.volume, music.duckingVolume, totalFrames, fadeOutFrames],
  );

  return (
    <Html5Audio
      name="Μουσική υπόκρουση"
      src={resolveMediaSrc(music.url)}
      loop={music.loop}
      volume={volume}
      // Χωρίς αυτό, σε κάθε επανάληψη του loop το frame του volume ξαναρχίζει από 0 και
      // το ducking πέφτει σε λάθος σημεία· με "extend" μετρά από την αρχή του επεισοδίου.
      loopVolumeCurveBehavior="extend"
    />
  );
};
