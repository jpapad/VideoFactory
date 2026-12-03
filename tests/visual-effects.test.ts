import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createParticles,
  createRandom,
  getFilmDefects,
  getGrainOffset,
  getParticleState,
  getProgress,
} from "@/lib/visual-effects";
import { getPreset } from "@/presets";
import {
  AtmosphereView,
  ChannelChromeView,
} from "@/remotion/VisualEffectsOverlay";
import type { ChannelPreset, VisualEffectId } from "@/types/episode";

const FPS = 30;
const history = getPreset("history-16-9");
const shorts = getPreset("explainer-shorts-9-16");
const EFFECTS = ["gold-dust", "film-grain", "storybook-sparkles"] as const;

const atmosphere = (
  effect: VisualEffectId,
  frame: number,
  preset: ChannelPreset = history,
) =>
  renderToStaticMarkup(
    createElement(AtmosphereView, { effect, preset, frame, fps: FPS }),
  );

const chrome = (
  frame: number,
  options: {
    preset?: ChannelPreset;
    showProgressBar?: boolean;
    watermarkText?: string;
    totalFrames?: number;
  } = {},
) =>
  renderToStaticMarkup(
    createElement(ChannelChromeView, {
      preset: options.preset ?? history,
      frame,
      totalFrames: options.totalFrames ?? 301,
      showProgressBar: options.showProgressBar ?? true,
      watermarkText: options.watermarkText ?? "",
    }),
  );

afterEach(() => vi.restoreAllMocks());

describe("ντετερμινιστικό rendering", () => {
  it("createRandom: ίδιο seed, ίδια ακολουθία· τιμές στο [0, 1)", () => {
    const a = createRandom(42);
    const b = createRandom(42);
    const values = Array.from({ length: 200 }, () => a());
    expect(Array.from({ length: 200 }, () => b())).toEqual(values);
    expect(values.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(createRandom(43)()).not.toBe(createRandom(42)());
  });

  it.each(EFFECTS)("%s: δεν καλεί ποτέ το Math.random()", (effect) => {
    vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random() δεν επιτρέπεται στο rendering");
    });
    for (const frame of [0, 1, 45, 299, 5000]) {
      expect(() => atmosphere(effect, frame)).not.toThrow();
    }
    expect(() => chrome(10, { watermarkText: "Ιστορία" })).not.toThrow();
  });

  it.each(EFFECTS)(
    "%s: το ίδιο frame βγαίνει ίδιο, με οποιαδήποτε σειρά rendering",
    (effect) => {
      const first = atmosphere(effect, 137);
      // Άλλα frames ενδιάμεσα, και ανάποδα: κανένα κρυφό state.
      for (const frame of [500, 3, 136, 138, 0]) atmosphere(effect, frame);
      expect(atmosphere(effect, 137)).toBe(first);
    },
  );

  it.each(EFFECTS)("%s: κινείται από frame σε frame", (effect) => {
    expect(atmosphere(effect, 10)).not.toBe(atmosphere(effect, 40));
  });

  it("none: δεν ζωγραφίζει τίποτα", () => {
    expect(atmosphere("none", 10)).toBe("");
  });
});

describe("σωματίδια", () => {
  it.each(["gold-dust", "storybook-sparkles"] as const)(
    "%s: ίδια σωματίδια σε κάθε render, πάντα μέσα στο καρέ",
    (effect) => {
      const particles = createParticles(effect);
      expect(createParticles(effect)).toEqual(particles);
      for (let frame = 0; frame < 1800; frame += 7) {
        for (const particle of particles) {
          const state = getParticleState(particle, frame, FPS, effect);
          expect(state.x).toBeGreaterThan(-0.1);
          expect(state.x).toBeLessThan(1.1);
          expect(state.y).toBeGreaterThanOrEqual(-0.08);
          expect(state.y).toBeLessThanOrEqual(1.08);
          expect(state.opacity).toBeGreaterThanOrEqual(0);
          expect(state.opacity).toBeLessThanOrEqual(1);
        }
      }
    },
  );

  it("η χρυσή σκόνη ανεβαίνει αργά", () => {
    const [particle] = createParticles("gold-dust");
    const at = (frame: number) =>
      getParticleState(particle, frame, FPS, "gold-dust").y;
    // Σε ένα δευτερόλεπτο μετακινείται λιγότερο από 4% του ύψους.
    expect(Math.abs(at(30) - at(0))).toBeLessThan(0.04);
  });

  it("τα αστεράκια αναβοσβήνουν: κάποια στιγμή σβηστά, κάποια λαμπερά", () => {
    const [particle] = createParticles("storybook-sparkles");
    const opacities = Array.from(
      { length: 600 },
      (_, frame) =>
        getParticleState(particle, frame, FPS, "storybook-sparkles").opacity,
    );
    expect(Math.min(...opacities)).toBe(0);
    expect(Math.max(...opacities)).toBeGreaterThan(0.6);
  });

  it("οι χρυσοί κόκκοι αναμειγνύονται με «screen», τα αστεράκια κανονικά", () => {
    expect(atmosphere("gold-dust", 5)).toContain("mix-blend-mode:screen");
    expect(atmosphere("storybook-sparkles", 5)).toContain("mix-blend-mode:normal");
  });
});

describe("κόκκος φιλμ", () => {
  it("ο θόρυβος μετατοπίζεται ντετερμινιστικά μέσα στο tile", () => {
    const offsets = Array.from({ length: 60 }, (_, f) => getGrainOffset(f, 240));
    expect(Array.from({ length: 60 }, (_, f) => getGrainOffset(f, 240))).toEqual(offsets);
    for (const { x, y } of offsets) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(240);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(240);
    }
    expect(new Set(offsets.map((o) => `${o.x},${o.y}`)).size).toBeGreaterThan(50);
  });

  it("γρατσουνιές και σκόνη: σπάνια και διακριτικά", () => {
    const defects = Array.from({ length: 1000 }, (_, f) => getFilmDefects(f));
    expect(getFilmDefects(321)).toEqual(defects[321]);
    const withScratch = defects.filter((d) => d.scratches.length > 0).length;
    expect(withScratch).toBeGreaterThan(100);
    expect(withScratch).toBeLessThan(300);
    for (const { flicker, scratches } of defects) {
      expect(flicker).toBeLessThanOrEqual(0.05);
      for (const scratch of scratches) expect(scratch.opacity).toBeLessThanOrEqual(0.2);
    }
  });

  it("το tile θορύβου είναι SVG feTurbulence με σταθερό seed", () => {
    const html = atmosphere("film-grain", 12);
    expect(html).toContain("feTurbulence");
    expect(html).toContain("seed%3D");
    expect(html).toContain(`data-grain-offset="${getGrainOffset(12, 240).x},${getGrainOffset(12, 240).y}"`);
  });
});

describe("μπάρα προόδου & υδατογράφημα", () => {
  it("getProgress: 0 στο πρώτο frame, 1 στο τελευταίο", () => {
    expect(getProgress(0, 301)).toBe(0);
    expect(getProgress(150, 301)).toBe(0.5);
    expect(getProgress(300, 301)).toBe(1);
    expect(getProgress(0, 1)).toBe(1);
  });

  it("η μπάρα γεμίζει με το χρώμα έμφασης", () => {
    expect(chrome(0)).toContain('data-progress="0.0000"');
    expect(chrome(150)).toContain('data-progress="0.5000"');
    const end = chrome(300);
    expect(end).toContain('data-progress="1.0000"');
    expect(end).toContain("width:100.000%");
    expect(end).toContain(`background-color:${history.theme.accentColor}`);
  });

  it("9:16 στο πάνω άκρο (κάτω είναι τα κουμπιά), 16:9 στο κάτω", () => {
    expect(chrome(10, { preset: shorts })).toMatch(/data-progress="[\d.]+" style="[^"]*top:0/);
    expect(chrome(10, { preset: history })).toMatch(/data-progress="[\d.]+" style="[^"]*bottom:0/);
  });

  it("υδατογράφημα στη γωνία, μόνο όταν υπάρχει κείμενο", () => {
    const html = chrome(10, { showProgressBar: false, watermarkText: "Ιστορία & Μυθολογία" });
    expect(html).toContain("data-watermark");
    expect(html).toContain("Ιστορία &amp; Μυθολογία");
    expect(html).toContain("right:3.2%");
    expect(html).not.toContain("data-progress");
    expect(chrome(10, { watermarkText: "" })).not.toContain("data-watermark");
  });

  it("χωρίς μπάρα και υδατογράφημα δεν ζωγραφίζει τίποτα", () => {
    expect(chrome(10, { showProgressBar: false })).toBe("");
  });
});
