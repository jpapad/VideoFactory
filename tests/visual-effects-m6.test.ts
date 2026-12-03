import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getDefaultVisualEffect,
  resolveEpisodeLook,
  VISUAL_EFFECT_IDS,
  VISUAL_EFFECT_LABELS,
} from "@/lib/episode-look";
import { episodeSchema } from "@/lib/episode-schema";
import { presetInputSchema } from "@/lib/preset-schema";
import {
  createParticles,
  createSteamWisps,
  createSunbeams,
  getParticleState,
  getSteamWispState,
  getSunbeamState,
  MAX_STEAM_OPACITY,
} from "@/lib/visual-effects";
import { getPreset } from "@/presets";
import { AtmosphereView } from "@/remotion/VisualEffectsOverlay";
import type { ChannelPreset, VisualEffectId } from "@/types/episode";

const FPS = 30;
const gastronomy = getPreset("gastronomy-16-9");
const shorts = getPreset("explainer-shorts-9-16");
const NEW_EFFECTS = ["steam-wisps", "warm-embers", "sunbeams", "vignette-cinema"] as const;
const ANIMATED = ["steam-wisps", "warm-embers", "sunbeams"] as const;

const atmosphere = (effect: VisualEffectId, frame: number, preset: ChannelPreset = gastronomy) =>
  renderToStaticMarkup(createElement(AtmosphereView, { effect, preset, frame, fps: FPS }));

afterEach(() => vi.restoreAllMocks());

describe("νέα εφέ: επιλογές", () => {
  it("τα 4 παλιά μένουν πρώτα, με τη σειρά τους· τα 4 νέα έχουν ελληνικά ονόματα", () => {
    expect(VISUAL_EFFECT_IDS).toEqual([
      "none",
      "gold-dust",
      "film-grain",
      "storybook-sparkles",
      ...NEW_EFFECTS,
    ]);
    for (const effect of NEW_EFFECTS) expect(VISUAL_EFFECT_LABELS[effect]).toBeTruthy();
  });

  it("διαλέγονται στο επεισόδιο και ως default ενός custom preset", () => {
    const episode = { id: "ep", title: "x", presetId: "gastronomy-16-9", scenes: [], visualEffect: "sunbeams" };
    expect(episodeSchema.safeParse(episode).success).toBe(true);
    expect(resolveEpisodeLook({ ...episode, visualEffect: "vignette-cinema" }, gastronomy).visualEffect).toBe(
      "vignette-cinema",
    );
    const preset = {
      ...gastronomy,
      id: "custom-x",
      basedOn: "gastronomy-16-9",
      defaultVisualEffect: "sunbeams" as const,
    };
    expect(presetInputSchema.safeParse(preset).success).toBe(true);
    expect(getDefaultVisualEffect(preset)).toBe("sunbeams");
    expect(episodeSchema.safeParse({ ...episode, visualEffect: "lens-flare" }).success).toBe(false);
  });

  it("τα έτοιμα κανάλια κρατούν τα defaults του Milestone 4", () => {
    expect(getDefaultVisualEffect(gastronomy)).toBe(gastronomy.defaultVisualEffect ?? "none");
    expect(resolveEpisodeLook({ id: "e", title: "x", presetId: gastronomy.id, scenes: [] }, gastronomy).visualEffect).toBe(
      gastronomy.defaultVisualEffect ?? "none",
    );
  });
});

describe("νέα εφέ: ντετερμινιστικό rendering", () => {
  it.each(NEW_EFFECTS)("%s: χωρίς Math.random(), ίδιο frame = ίδια εικόνα", (effect) => {
    const random = vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random() στο render");
    });
    const html = atmosphere(effect, 47);
    expect(html).toContain(`data-effect="${effect}"`);
    expect(atmosphere(effect, 47)).toBe(html);
    expect(atmosphere(effect, 47, shorts)).toBe(atmosphere(effect, 47, shorts));
    expect(random).not.toHaveBeenCalled();
  });

  it.each(ANIMATED)("%s: κινείται από frame σε frame", (effect) => {
    expect(atmosphere(effect, 10)).not.toBe(atmosphere(effect, 40));
  });

  it("vignette-cinema: σταθερή σε κάθε frame, σκοτεινές άκρες", () => {
    const html = atmosphere("vignette-cinema", 0);
    expect(atmosphere("vignette-cinema", 900)).toBe(html);
    expect(html).toContain("radial-gradient");
    expect(html).toContain("rgba(0,0,0,0.72)");
  });

  it("τα παλιά εφέ βγάζουν ακριβώς ό,τι και πριν (το none τίποτα)", () => {
    expect(atmosphere("none", 10)).toBe("");
    expect(atmosphere("gold-dust", 10)).toContain('data-effect="gold-dust"');
    expect(atmosphere("film-grain", 10)).toContain('data-effect="film-grain"');
  });
});

describe("νέα εφέ: η κίνηση", () => {
  it("ατμός: ανεβαίνει, εμφανίζεται και σβήνει ομαλά, μένει διακριτικός", () => {
    const wisps = createSteamWisps();
    expect(createSteamWisps()).toEqual(wisps);
    for (const wisp of wisps) {
      let previous = getSteamWispState(wisp, 0, FPS);
      for (let frame = 1; frame < 600; frame += 1) {
        const state = getSteamWispState(wisp, frame, FPS);
        expect(state.opacity).toBeGreaterThanOrEqual(0);
        expect(state.opacity).toBeLessThanOrEqual(MAX_STEAM_OPACITY);
        // Καμία απότομη αλλαγή φωτεινότητας από frame σε frame.
        expect(Math.abs(state.opacity - previous.opacity)).toBeLessThan(0.05);
        // Ή ανεβαίνει, ή ξεκινά νέο κύκλο από κάτω.
        if (state.life > previous.life) expect(state.y).toBeLessThan(previous.y);
        previous = state;
      }
    }
  });

  it("σπίθες: ανεβαίνουν γρήγορα και σβήνουν στο πάνω μέρος", () => {
    const embers = createParticles("warm-embers");
    expect(embers).toHaveLength(42);
    for (const ember of embers) {
      const a = getParticleState(ember, 0, FPS, "warm-embers");
      const b = getParticleState(ember, 6, FPS, "warm-embers");
      expect(a.opacity).toBeGreaterThanOrEqual(0);
      expect(a.opacity).toBeLessThanOrEqual(1);
      if (b.y < a.y) expect(a.y - b.y).toBeGreaterThan(0.005);
      if (a.y < 0.05) expect(a.opacity).toBe(0);
    }
    // Πιο γρήγορες από τη χρυσή σκόνη.
    const speed = (effect: "warm-embers" | "gold-dust") =>
      createParticles(effect).reduce((sum, p) => sum + p.rise, 0) / createParticles(effect).length;
    expect(speed("warm-embers")).toBeGreaterThan(speed("gold-dust") * 3);
  });

  it("ηλιαχτίδες: αναπνέουν απαλά, χωρίς να σβήνουν ή να «καίνε»", () => {
    const beams = createSunbeams();
    expect(createSunbeams()).toEqual(beams);
    for (const beam of beams) {
      for (let frame = 0; frame < 900; frame += 15) {
        const state = getSunbeamState(beam, frame, FPS);
        expect(state.opacity).toBeGreaterThan(0.15);
        expect(state.opacity).toBeLessThanOrEqual(1);
        expect(Math.abs(state.angle - beam.angle)).toBeLessThanOrEqual(1.5);
      }
    }
    // Διαγώνιες, από πάνω αριστερά προς τα κάτω δεξιά.
    expect(Math.min(...beams.map((b) => b.angle))).toBeGreaterThan(10);
    expect(Math.max(...beams.map((b) => b.angle))).toBeLessThan(80);
  });
});
