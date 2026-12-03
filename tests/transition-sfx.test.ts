import { readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseBuffer } from "music-metadata";
import { describe, expect, it } from "vitest";
import { GET } from "@/app/api/sfx/[file]/route";
import {
  DEFAULT_SFX_VOLUME,
  getDefaultTransitionSfx,
  getTransitionSfxCues,
  resolveEpisodeLook,
  SFX_SOUNDS,
  SFX_SPECS,
  sfxPath,
} from "@/lib/episode-look";
import { getSpeechRanges } from "@/lib/music";
import { buildTimeline } from "@/lib/timing";
import { BUILT_IN_PRESETS, getPreset } from "@/presets";
import {
  encodeSfx,
  ensureSfxFile,
  SFX_SAMPLE_RATE,
  sfxFilePath,
  synthesizeSfx,
} from "@/server/sfx";
import type { ChannelPreset, Episode, Scene } from "@/types/episode";
import { localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();
const FPS = 30;

const scene = (id: string, order: number, seconds: number): Scene => ({
  id,
  order,
  narrationText: "Κείμενο",
  ttsText: "",
  imageUrl: "",
  motionType: "zoom-in",
  durationInSeconds: seconds,
  audioUrl: `/audio/${id}.wav`,
  audioMeta: {
    durationInSeconds: seconds - 0.5,
    sourceText: "Κείμενο",
    provider: "placeholder",
  },
});

const episode = (patch: Partial<Episode> = {}): Episode => ({
  id: "ep",
  title: "Δοκιμή",
  presetId: "history-16-9",
  scenes: [scene("a", 0, 4), scene("b", 1, 5), scene("c", 2, 3)],
  ...patch,
});

describe("SFX config", () => {
  it("κλειστό από default, με τον ήχο που ταιριάζει στο κανάλι και ένταση 0.15", () => {
    const expected: Record<string, string> = {
      "history-16-9": "cinematic-hit",
      "gastronomy-16-9": "cinematic-hit",
      "kids-16-9": "page-turn",
      "explainer-shorts-9-16": "whoosh",
    };
    for (const preset of BUILT_IN_PRESETS) {
      expect(preset.defaultTransitionSfx, preset.id).toBe(expected[preset.id]);
      expect(resolveEpisodeLook(episode(), preset).sfx).toBeNull();
      const on = resolveEpisodeLook(
        episode({
          transitionSfx: {
            enabled: true,
            type: preset.defaultTransitionSfx!,
            volume: DEFAULT_SFX_VOLUME,
          },
        }),
        preset,
      );
      expect(on.sfx).toEqual({ sound: expected[preset.id], volume: 0.15 });
    }
    expect(DEFAULT_SFX_VOLUME).toBe(0.15);
  });

  it("ενεργό μόνο με ήχο και ένταση πάνω από 0", () => {
    const preset = getPreset("history-16-9");
    const look = (transitionSfx: Episode["transitionSfx"]) =>
      resolveEpisodeLook(episode({ transitionSfx }), preset).sfx;
    expect(look({ enabled: true, type: "none", volume: 0.2 })).toBeNull();
    expect(look({ enabled: true, type: "whoosh", volume: 0 })).toBeNull();
    expect(look({ enabled: false, type: "whoosh", volume: 0.2 })).toBeNull();
    expect(look({ enabled: true, type: "whoosh", volume: 0.2 })).toEqual({
      sound: "whoosh",
      volume: 0.2,
    });
  });

  it("ένας ήχος σε κάθε αλλαγή σκηνής, με την κορύφωση στη μέση του crossfade", () => {
    const timeline = buildTimeline(episode().scenes, FPS);
    for (const sound of SFX_SOUNDS) {
      const cues = getTransitionSfxCues(timeline, FPS, sound);
      expect(cues.map((cue) => cue.sceneId)).toEqual(["b", "c"]);
      const lead = Math.round(SFX_SPECS[sound].peakSeconds * FPS);
      cues.forEach((cue, index) => {
        const entry = timeline[index + 1];
        expect(cue.from + lead).toBe(
          entry.from + Math.floor(entry.transitionInFrames / 2),
        );
        expect(cue.durationInFrames).toBe(
          Math.ceil(SFX_SPECS[sound].seconds * FPS),
        );
      });
    }
  });

  it("ποτέ πριν την αρχή του βίντεο", () => {
    // Με την ελάχιστη σκηνή (0,5 δευτ.) ο ήχος ξεκινά μετά το 0· το όριο ισχύει για κάθε timeline.
    const [shortest] = getTransitionSfxCues(
      buildTimeline([scene("a", 0, 0.5), scene("b", 1, 2)], FPS),
      FPS,
      "whoosh",
    );
    expect(shortest.from).toBeGreaterThanOrEqual(0);
    const [first, second] = buildTimeline(
      [scene("a", 0, 2), scene("b", 1, 2)],
      FPS,
    );
    const [cue] = getTransitionSfxCues(
      [first, { ...second, from: 3, transitionInFrames: 0 }],
      FPS,
      "whoosh",
    );
    expect(cue.from).toBe(0);
  });

  it("δεν αγγίζει το ducking: η μουσική χαμηλώνει μόνο για την αφήγηση", () => {
    const preset = getPreset("history-16-9");
    const plain = episode();
    const withSfx = episode({
      transitionSfx: { enabled: true, type: "cinematic-hit", volume: 0.5 },
    });
    expect(resolveEpisodeLook(withSfx, preset).sfx).not.toBeNull();
    expect(getSpeechRanges(buildTimeline(withSfx.scenes, FPS), FPS)).toEqual(
      getSpeechRanges(buildTimeline(plain.scenes, FPS), FPS),
    );
  });
});

describe("built-in SFX (public/sfx/)", () => {
  it.each(SFX_SOUNDS)("%s: ίδια bytes σε κάθε σύνθεση", (sound) => {
    expect(encodeSfx(sound).equals(encodeSfx(sound))).toBe(true);
  });

  it.each(SFX_SOUNDS)(
    "%s: έγκυρο WAV, σωστή διάρκεια, χωρίς ψαλίδισμα και χωρίς «κλικ» στις άκρες",
    async (sound) => {
      const wav = encodeSfx(sound);
      expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
      expect(wav.toString("ascii", 8, 12)).toBe("WAVE");
      const { format } = await parseBuffer(wav, { mimeType: "audio/wav" });
      expect(format.sampleRate).toBe(SFX_SAMPLE_RATE);
      expect(format.numberOfChannels).toBe(1);
      expect(format.duration).toBeCloseTo(SFX_SPECS[sound].seconds, 2);

      const samples = synthesizeSfx(sound);
      let peak = 0;
      let peakIndex = 0;
      samples.forEach((value, index) => {
        if (Math.abs(value) > peak) {
          peak = Math.abs(value);
          peakIndex = index;
        }
      });
      expect(peak).toBeGreaterThan(0.6);
      expect(peak).toBeLessThan(0.9);
      expect(Math.abs(samples[0])).toBe(0);
      expect(Math.abs(samples.at(-1)!)).toBe(0);
      // Η κορύφωση εκεί που τη δηλώνει το SFX_SPECS, ώστε να πέφτει στην αλλαγή σκηνής.
      expect(
        Math.abs(peakIndex / SFX_SAMPLE_RATE - SFX_SPECS[sound].peakSeconds),
      ).toBeLessThan(0.03);
    },
  );

  it.each(SFX_SOUNDS)(
    "%s: το αρχείο στο public/sfx/ είναι ακριβώς η σύνθεση",
    async (sound) => {
      const committed = await readFile(
        path.join(import.meta.dirname, "..", "public", "sfx", `${sound}.wav`),
      );
      expect(committed.equals(encodeSfx(sound))).toBe(true);
    },
  );

  it("αν λείπει, ξαναφτιάχνεται· αν υπάρχει, δεν ξαναγράφεται", async () => {
    const file = sfxFilePath("whoosh");
    expect(file.startsWith(project.root())).toBe(true);
    await rm(file, { force: true });
    await ensureSfxFile("whoosh");
    expect((await readFile(file)).equals(encodeSfx("whoosh"))).toBe(true);

    await writeFile(file, "δικό μου αρχείο");
    const before = await stat(file);
    await ensureSfxFile("whoosh");
    expect(await readFile(file, "utf8")).toBe("δικό μου αρχείο");
    expect((await stat(file)).mtimeMs).toBe(before.mtimeMs);
    await rm(file);
  });
});

describe("GET /api/sfx/[file] (fallback του /sfx/)", () => {
  const get = (file: string, headers?: HeadersInit) =>
    GET(localRequest(`/api/sfx/${file}`, { headers }), {
      params: Promise.resolve({ file }),
    });

  it("σερβίρει (και φτιάχνει αν λείπει) τα τρία εφέ", async () => {
    for (const sound of SFX_SOUNDS) {
      await rm(sfxFilePath(sound), { force: true });
      const response = await get(`${sound}.wav`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("audio/wav");
      const body = Buffer.from(await response.arrayBuffer());
      expect(body.equals(encodeSfx(sound))).toBe(true);
    }
    expect(sfxPath("whoosh")).toBe("/sfx/whoosh.wav");
  });

  it("υποστηρίζει Range, για seek στον Player", async () => {
    const response = await get("cinematic-hit.wav", { range: "bytes=0-43" });
    expect(response.status).toBe(206);
    expect((await response.arrayBuffer()).byteLength).toBe(44);
  });

  it.each([
    "boom.wav",
    "whoosh.mp3",
    "WHOOSH.wav",
    "..%2F..%2Fdata%2Fpronunciations.json",
    "../whoosh.wav",
    "whoosh.wav.tmp",
    "none.wav",
  ])("απορρίπτει «%s» με 404", async (file) => {
    expect((await get(file)).status).toBe(404);
  });
});

describe("render & custom presets", () => {
  it("το render.ts στέλνει το origin ως assetOrigin", async () => {
    const source = await readFile(
      path.join(import.meta.dirname, "..", "src", "server", "render.ts"),
      "utf8",
    );
    expect(source).toContain("assetOrigin: origin");
    expect(source).toContain("ensureSfxFile(sfx.sound)");
  });

  it("custom preset χωρίς ήχο καναλιού: από το κανάλι βάσης, αλλιώς από τις αναλογίες", () => {
    const base = getPreset("kids-16-9");
    const fromKids: ChannelPreset = {
      ...base,
      id: "custom-aaaa1111",
      defaultTransitionSfx: undefined,
      basedOn: "kids-16-9",
    };
    expect(getDefaultTransitionSfx(fromKids).type).toBe("page-turn");
    const vertical: ChannelPreset = {
      ...fromKids,
      aspectRatio: "9:16",
      basedOn: undefined,
    };
    expect(getDefaultTransitionSfx(vertical)).toEqual({
      enabled: false,
      type: "whoosh",
      volume: 0.15,
    });
  });
});
