import { describe, expect, it } from "vitest";
import {
  DUCKING_FADE_FRAMES,
  getMusicVolume,
  getSpeechRanges,
  type MusicVolumeOptions,
} from "@/lib/music";
import { buildTimeline } from "@/lib/timing";
import type { Scene } from "@/types/episode";

const FPS = 30;
const scene = (
  order: number,
  seconds: number,
  audioSeconds?: number,
): Scene => ({
  id: `s${order}`,
  order,
  narrationText: "",
  ttsText: "",
  imageUrl: "",
  motionType: "zoom-in",
  durationInSeconds: seconds,
  ...(audioSeconds !== undefined
    ? {
        audioUrl: `/audio/s${order}.wav`,
        audioMeta: {
          durationInSeconds: audioSeconds,
          sourceText: "",
          provider: "placeholder" as const,
        },
      }
    : {}),
});

const options = (
  speech: MusicVolumeOptions["speech"],
  extra: Partial<MusicVolumeOptions> = {},
): MusicVolumeOptions => ({
  speech,
  volume: 0.25,
  duckingVolume: 0.08,
  totalFrames: 600,
  ...extra,
});

describe("getSpeechRanges", () => {
  it("αφήγηση μόνο όπου υπάρχει audioUrl, για όσο κρατά ο ήχος", () => {
    // Σκηνή 1 χωρίς ήχο (0-90), σκηνή 2 με ήχο 4 δευτ. σε σκηνή 8 δευτ. (90-330), σκηνή 3 χωρίς ήχο.
    const timeline = buildTimeline(
      [scene(0, 3), scene(1, 8, 4), scene(2, 5)],
      FPS,
    );
    expect(getSpeechRanges(timeline, FPS)).toEqual([{ start: 90, end: 210 }]);
  });

  it("σκηνή με ήχο αλλά χωρίς γνωστή διάρκεια: όλη η σκηνή μετρά ως αφήγηση", () => {
    const legacy = { ...scene(0, 4, 2), audioMeta: undefined };
    expect(getSpeechRanges(buildTimeline([legacy], FPS), FPS)).toEqual([
      { start: 0, end: 120 },
    ]);
  });

  it("ενώνει διαδοχικές αφηγήσεις με μικρή παύση, ώστε η μουσική να μην «αναπηδά»", () => {
    // Ήχος 4.8 δευτ. σε σκηνές 5 δευτ.: παύση 6 frames ανάμεσα.
    const timeline = buildTimeline([scene(0, 5, 4.8), scene(1, 5, 4.8)], FPS);
    expect(getSpeechRanges(timeline, FPS)).toEqual([{ start: 0, end: 294 }]);
  });

  it("δεν ενώνει όταν η παύση είναι μεγάλη", () => {
    const timeline = buildTimeline([scene(0, 6, 2), scene(1, 5, 4)], FPS);
    expect(getSpeechRanges(timeline, FPS)).toHaveLength(2);
  });
});

describe("getMusicVolume (auto-ducking)", () => {
  const speech = [{ start: 100, end: 200 }];

  it("πλήρης ένταση μακριά από αφήγηση, ducking μέσα σε αυτή", () => {
    expect(getMusicVolume(0, options(speech))).toBeCloseTo(0.25);
    expect(getMusicVolume(50, options(speech))).toBeCloseTo(0.25);
    expect(getMusicVolume(100, options(speech))).toBeCloseTo(0.08);
    expect(getMusicVolume(150, options(speech))).toBeCloseTo(0.08);
    expect(getMusicVolume(199, options(speech))).toBeCloseTo(0.08);
    expect(getMusicVolume(260, options(speech))).toBeCloseTo(0.25);
  });

  it("χαμηλώνει ομαλά μέσα σε ~10 frames ΠΡΙΝ τη φωνή και ανεβαίνει ομαλά μετά", () => {
    const before = Array.from({ length: DUCKING_FADE_FRAMES + 1 }, (_, i) =>
      getMusicVolume(100 - DUCKING_FADE_FRAMES + i, options(speech)),
    );
    expect(before[0]).toBeCloseTo(0.25);
    expect(before.at(-1)).toBeCloseTo(0.08);
    // Μονότονα φθίνουσα, χωρίς άλματα μεγαλύτερα από το μισό της διαφοράς.
    for (let i = 1; i < before.length; i++) {
      expect(before[i]).toBeLessThanOrEqual(before[i - 1] + 1e-9);
      expect(before[i - 1] - before[i]).toBeLessThan((0.25 - 0.08) / 2);
    }

    const after = Array.from({ length: DUCKING_FADE_FRAMES + 1 }, (_, i) =>
      getMusicVolume(199 + i, options(speech)),
    );
    expect(after[0]).toBeCloseTo(0.08);
    expect(after.at(-1)).toBeCloseTo(0.25);
    for (let i = 1; i < after.length; i++)
      expect(after[i]).toBeGreaterThanOrEqual(after[i - 1] - 1e-9);
  });

  it("χωρίς αφήγηση η μουσική μένει στη βασική ένταση", () => {
    for (const frame of [0, 123, 599])
      expect(getMusicVolume(frame, options([]))).toBe(0.25);
  });

  it("ducking πάνω από τη βασική ένταση αγνοείται (ποτέ δεν δυναμώνει στην ομιλία)", () => {
    expect(
      getMusicVolume(150, options(speech, { duckingVolume: 0.9 })),
    ).toBeCloseTo(0.25);
  });

  it("σβήνει ομαλά στο τέλος όταν ζητηθεί fade-out", () => {
    const opts = options([], { fadeOutFrames: 30 });
    expect(getMusicVolume(569, opts)).toBeCloseTo(0.25);
    expect(getMusicVolume(585, opts)).toBeCloseTo(0.25 * (15 / 30));
    expect(getMusicVolume(600, opts)).toBe(0);
  });

  it("μένει πάντα μέσα στο [0, volume]", () => {
    const ranges = [
      { start: 20, end: 40 },
      { start: 45, end: 60 },
      { start: 300, end: 302 },
    ];
    for (let frame = 0; frame < 600; frame++) {
      const value = getMusicVolume(
        frame,
        options(ranges, { fadeOutFrames: 30 }),
      );
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(0.25 + 1e-9);
    }
  });
});
