import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GET as packageGET } from "@/app/api/projects/[id]/package/route";
import { PUT } from "@/app/api/projects/[id]/route";
import { POST as importPOST } from "@/app/api/projects/import/route";
import { EpisodeEffectsPanel, SceneEffectsPanel } from "@/components/studio/EffectsFields";
import { MotionField } from "@/components/studio/MotionField";
import { SceneTimeline } from "@/components/studio/SceneTimeline";
import { getRenderedContent } from "@/lib/episode-library";
import { episodeReducer, type EpisodeAction } from "@/lib/episode-reducer";
import { episodeSchema } from "@/lib/episode-schema";
import { PROJECT_FORMAT, type ProjectManifest } from "@/lib/project-package";
import {
  ATMOSPHERE_OVERLAY_IDS,
  buildEffectsTimeline,
  CAMERA_MOTION_IDS,
  COLOR_FILTER_IDS,
  COLOR_FILTERS,
  EFFECT_AXES,
  findMatchingStylePack,
  getEffectSource,
  getFlashOpacity,
  getSceneOverrides,
  getStylePack,
  getTransitionFlashes,
  getTransitionInStyle,
  inheritedEffectLabel,
  normalizeEffects,
  OVERLAY_LAYERS,
  resolveSceneEffects,
  SCENE_TRANSITION_IDS,
  STYLE_PACKS,
  withEffectAxis,
} from "@/lib/scene-effects";
import { buildTimeline } from "@/lib/timing";
import { createRainDrops, getRainDropState } from "@/lib/visual-effects";
import { BUILT_IN_VOICES } from "@/lib/voices";
import { getPreset } from "@/presets";
import { getKenBurnsTransform } from "@/remotion/KenBurns";
import { ColorFilterTint, SceneOverlayView } from "@/remotion/SceneEffectsLayers";
import { createEpisode, markEpisodeExported, requireEpisode } from "@/server/episodes-store";
import { createZip, readZip } from "@/server/zip";
import type { Episode, Scene, SceneEffects } from "@/types/episode";
import { FIXTURES, localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();
const FPS = 30;
const PRESET = getPreset("history-16-9");
const context = (id: string) => ({ params: Promise.resolve({ id }) });

function scene(id: string, order: number, patch: Partial<Scene> = {}): Scene {
  return {
    id,
    order,
    title: `Σκηνή ${id}`,
    narrationText: "",
    ttsText: "",
    imageUrl: "",
    motionType: "pan-left",
    durationInSeconds: 2,
    ...patch,
  };
}

function episode(patch: Partial<Episode> = {}): Episode {
  return {
    id: "ep-fx",
    title: "Εφέ",
    presetId: PRESET.id,
    scenes: [scene("a", 0), scene("b", 1, { motionType: "zoom-out" }), scene("c", 2)],
    ...patch,
  };
}

const reduce = (start: Episode, ...actions: EpisodeAction[]) => actions.reduce(episodeReducer, start);

// --- Style Packs & κληρονομιά

describe("Style Packs", () => {
  it("πέντε έτοιμα packs για διαφορετικά κανάλια, με έγκυρη τιμή σε κάθε άξονα", () => {
    expect(STYLE_PACKS.map((pack) => pack.name)).toEqual([
      "Epic History & Myth",
      "Dark Mystery",
      "Viral Shorts",
      "Warm Lifestyle & Food",
      "Clean Documentary & Tech",
    ]);
    for (const pack of STYLE_PACKS) {
      expect(CAMERA_MOTION_IDS).toContain(pack.effects.motion);
      expect(COLOR_FILTER_IDS).toContain(pack.effects.filter);
      expect(ATMOSPHERE_OVERLAY_IDS).toContain(pack.effects.overlay);
      expect(SCENE_TRANSITION_IDS).toContain(pack.effects.transition);
      expect(pack.description.length).toBeGreaterThan(20);
    }
    // Κάθε pack ξεχωρίζει: αλλιώς η ένδειξη του ενεργού pack θα ήταν διφορούμενη.
    const signatures = STYLE_PACKS.map((pack) => EFFECT_AXES.map((axis) => pack.effects[axis]).join("|"));
    expect(new Set(signatures).size).toBe(STYLE_PACKS.length);
  });

  it("οι τέσσερις άξονες έχουν όλες τις ζητούμενες επιλογές", () => {
    expect(CAMERA_MOTION_IDS).toEqual(["none", "zoom-in", "zoom-out", "pan-left", "pan-right", "pulse-zoom", "impact-shake"]);
    expect(COLOR_FILTER_IDS).toEqual(["none", "warm-epic", "dark-moody", "vintage-sepia", "vibrant-contrast"]);
    expect(ATMOSPHERE_OVERLAY_IDS).toEqual(["none", "embers", "dust-light", "rain-mist", "film-grain-vignette"]);
    expect(SCENE_TRANSITION_IDS).toEqual(["none", "crossfade", "flash-white", "dip-black", "slide-left"]);
  });

  it("ένα κλικ εφαρμόζει το pack· μια αλλαγή μετά το κάνει «προσαρμοσμένο»", () => {
    const mystery = getStylePack("dark-mystery")!;
    const applied = reduce(episode(), { type: "set-episode-effects", patch: mystery.effects });
    expect(applied.effects).toEqual(mystery.effects);
    expect(findMatchingStylePack(applied.effects)?.id).toBe("dark-mystery");

    const tweaked = reduce(applied, { type: "set-episode-effects", patch: { overlay: "none" } });
    expect(tweaked.effects).toEqual({ ...mystery.effects, overlay: "none" });
    expect(findMatchingStylePack(tweaked.effects)).toBeNull();
    expect(findMatchingStylePack(undefined)).toBeNull();
  });
});

describe("κληρονομιά εφέ: σκηνή -> επεισόδιο -> όπως πάντα", () => {
  it("χωρίς εφέ: η κλασική εμφάνιση (κίνηση της σκηνής, φυσικό, χωρίς overlay, crossfade)", () => {
    const ep = episode();
    expect(resolveSceneEffects(ep.scenes[1], ep)).toEqual({
      motion: "zoom-out",
      filter: "none",
      overlay: "none",
      transition: "crossfade",
    });
    expect(getEffectSource(ep.scenes[1], ep, "motion")).toBe("default");
  });

  it("το επεισόδιο ορίζει, η σκηνή αλλάζει μόνο όποιον άξονα θέλει", () => {
    const ep = episode({
      effects: { motion: "pulse-zoom", filter: "vibrant-contrast" },
      scenes: [scene("a", 0), scene("b", 1, { effects: { filter: "vintage-sepia", transition: "dip-black" } })],
    });
    expect(resolveSceneEffects(ep.scenes[0], ep)).toEqual({
      motion: "pulse-zoom",
      filter: "vibrant-contrast",
      overlay: "none",
      transition: "crossfade",
    });
    expect(resolveSceneEffects(ep.scenes[1], ep)).toEqual({
      motion: "pulse-zoom",
      filter: "vintage-sepia",
      overlay: "none",
      transition: "dip-black",
    });
    expect(getEffectSource(ep.scenes[1], ep, "filter")).toBe("scene");
    expect(getEffectSource(ep.scenes[1], ep, "motion")).toBe("episode");
    expect(getEffectSource(ep.scenes[1], ep, "overlay")).toBe("default");
    expect(getSceneOverrides(ep.scenes[1])).toEqual(["filter", "transition"]);
    expect(inheritedEffectLabel(ep.scenes[1], ep, "filter")).toBe("Από επεισόδιο: Shorts / High Contrast");
    expect(inheritedEffectLabel(ep.scenes[0], episode(), "motion")).toBe(
      "Από επεισόδιο: κίνηση σκηνής (Pan Left)",
    );
  });

  it("χωρίς άξονες δεν μένει κενό «effects» στο JSON", () => {
    expect(normalizeEffects({})).toBeUndefined();
    expect(normalizeEffects({ motion: undefined })).toBeUndefined();
    expect(withEffectAxis({ filter: "warm-epic" }, "filter", undefined)).toBeUndefined();
    expect(withEffectAxis(undefined, "overlay", "embers")).toEqual({ overlay: "embers" });
  });
});

describe("reducer: εφέ επεισοδίου και σκηνής", () => {
  it("override σκηνής ανά άξονα, επιστροφή στην κληρονομιά, χωρίς να αγγίζει τις άλλες σκηνές", () => {
    const start = episode();
    const next = reduce(start, { type: "set-scene-effects", id: "b", patch: { overlay: "rain-mist" } });
    expect(next.scenes[1].effects).toEqual({ overlay: "rain-mist" });
    expect(next.scenes[0]).toBe(start.scenes[0]);
    expect(next.scenes[2]).toBe(start.scenes[2]);

    const two = reduce(next, { type: "set-scene-effects", id: "b", patch: { motion: "impact-shake" } });
    expect(two.scenes[1].effects).toEqual({ overlay: "rain-mist", motion: "impact-shake" });

    const back = reduce(two, { type: "set-scene-effects", id: "b", patch: { overlay: undefined, motion: undefined } });
    expect(back.scenes[1]).not.toHaveProperty("effects");
    const cleared = reduce(two, { type: "set-scene-effects", id: "b", patch: null });
    expect(cleared.scenes[1]).not.toHaveProperty("effects");
    // Η «Κίνηση» της σκηνής (motionType) μένει όπως ήταν.
    expect(cleared.scenes[1].motionType).toBe("zoom-out");
  });

  it("«Χωρίς εφέ» σβήνει τα εφέ του επεισοδίου, όχι όμως τα overrides των σκηνών", () => {
    const ep = reduce(
      episode(),
      { type: "set-episode-effects", patch: getStylePack("viral-shorts")!.effects },
      { type: "set-scene-effects", id: "a", patch: { filter: "dark-moody" } },
      { type: "set-episode-effects", patch: null },
    );
    expect(ep).not.toHaveProperty("effects");
    expect(ep.scenes[0].effects).toEqual({ filter: "dark-moody" });
  });

  it("τα εφέ ταξιδεύουν με τη σκηνή στο Timeline (μετακίνηση)", () => {
    const ep = reduce(
      episode(),
      { type: "set-scene-effects", id: "c", patch: { transition: "slide-left" } },
      { type: "move-scene-to", id: "c", index: 0 },
    );
    expect(ep.scenes.map((s) => s.id)).toEqual(["c", "a", "b"]);
    expect(ep.scenes[0].effects).toEqual({ transition: "slide-left" });
  });
});

// --- Σύνθεση: ίδια για Preview (Player) και render

describe("μεταβάσεις στο timeline της σύνθεσης", () => {
  const frames = (entries: { from: number; durationInFrames: number; transitionInFrames: number; visualTailFrames: number }[]) =>
    entries.map(({ from, durationInFrames, transitionInFrames, visualTailFrames }) => [
      from,
      durationInFrames,
      transitionInFrames,
      visualTailFrames,
    ]);

  it("χωρίς εφέ: ακριβώς τα ίδια frames με πριν (crossfade παντού)", () => {
    const ep = episode();
    const timeline = buildEffectsTimeline(ep, FPS);
    expect(frames(timeline)).toEqual(frames(buildTimeline(ep.scenes, FPS)));
    expect(timeline.map((entry) => entry.transition)).toEqual(["none", "crossfade", "crossfade"]);
    expect(getTransitionFlashes(timeline)).toEqual([]);
  });

  it("cut, φλας και βύθιση: ίδιες θέσεις και διάρκεια, χωρίς επικάλυψη εικόνων", () => {
    const ep = episode({
      effects: { transition: "none" },
      scenes: [
        scene("a", 0),
        scene("b", 1),
        scene("c", 2, { effects: { transition: "flash-white" } }),
        scene("d", 3, { effects: { transition: "dip-black" } }),
        scene("e", 4, { effects: { transition: "slide-left" } }),
      ],
    });
    const timeline = buildEffectsTimeline(ep, FPS);
    const plain = buildTimeline(ep.scenes, FPS);
    expect(timeline.map((e) => [e.from, e.durationInFrames])).toEqual(plain.map((e) => [e.from, e.durationInFrames]));
    expect(timeline.map((e) => e.transition)).toEqual(["none", "none", "flash-white", "dip-black", "slide-left"]);
    // Cut: καμία επικάλυψη.
    expect(timeline[1].transitionInFrames).toBe(0);
    expect(timeline[0].visualTailFrames).toBe(0);
    // Φλας/βύθιση: απότομη αλλαγή κάτω από το χρώμα.
    expect(timeline[1].visualTailFrames).toBe(0);
    expect(timeline[2].visualTailFrames).toBe(0);
    // Slide: η προηγούμενη σκηνή μένει από κάτω.
    expect(timeline[3].visualTailFrames).toBe(12);
    expect(getTransitionFlashes(timeline)).toEqual([
      { sceneId: "c", color: "#FFFFFF", from: 120 - 12, halfFrames: 12 },
      { sceneId: "d", color: "#000000", from: 180 - 12, halfFrames: 12 },
    ]);
  });

  it("το χρώμα κορυφώνεται ακριβώς στην αλλαγή σκηνής και σβήνει εντελώς", () => {
    for (const color of ["#FFFFFF", "#000000"] as const) {
      expect(getFlashOpacity(0, 12, color)).toBe(0);
      expect(getFlashOpacity(12, 12, color)).toBe(1);
      expect(getFlashOpacity(24, 12, color)).toBe(0);
      expect(getFlashOpacity(30, 12, color)).toBe(0);
      expect(getFlashOpacity(6, 12, color)).toBeGreaterThan(0);
    }
    expect(getTransitionInStyle("slide-left", 0, 12)).toEqual({ opacity: 1, translateXPercent: 100 });
    expect(getTransitionInStyle("slide-left", 12, 12)).toEqual({ opacity: 1, translateXPercent: 0 });
    expect(getTransitionInStyle("crossfade", 6, 12).opacity).toBe(0.5);
    expect(getTransitionInStyle("none", 0, 0)).toEqual({ opacity: 1, translateXPercent: 0 });
  });
});

describe("κίνηση κάμερας, φίλτρα και overlays", () => {
  const parse = (transform: string) => {
    const numbers = [...transform.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
    return { scale: numbers.at(-1)!, shifts: numbers.slice(0, -1) };
  };

  it("οι κλασικές κινήσεις δίνουν ό,τι έδιναν πάντα· «Στατική» δεν κινείται", () => {
    expect(getKenBurnsTransform("zoom-in", 0, 90)).toBe("translateX(0%) scale(1)");
    expect(getKenBurnsTransform("zoom-in", 89, 90)).toBe("translateX(0%) scale(1.15)");
    expect(getKenBurnsTransform("pan-left", 0, 90)).toBe("translateX(-6%) scale(1.15)");
    expect(getKenBurnsTransform("none", 45, 90)).toBe("translateX(0%) scale(1)");
  });

  it("Pulse Zoom και Impact Shake: ντετερμινιστικά, χωρίς να φαίνεται ποτέ η άκρη της εικόνας", () => {
    for (const motion of ["pulse-zoom", "impact-shake"] as const) {
      const run = Array.from({ length: 150 }, (_, frame) => getKenBurnsTransform(motion, frame, 150, FPS));
      expect(Array.from({ length: 150 }, (_, frame) => getKenBurnsTransform(motion, frame, 150, FPS))).toEqual(run);
      expect(new Set(run).size).toBeGreaterThan(10);
      for (const transform of run) {
        const { scale, shifts } = parse(transform);
        expect(scale).toBeGreaterThanOrEqual(1.04);
        for (const shift of shifts) expect(Math.abs(shift)).toBeLessThanOrEqual(((scale - 1) / 2) * 100);
      }
    }
    // Η κρούση τελειώνει: μετά από 0,55″ δεν τρέμει πια.
    expect(parse(getKenBurnsTransform("impact-shake", 40, 150, FPS)).shifts.every((s) => s === 0)).toBe(true);
  });

  it("κάθε φίλτρο αλλάζει την εικόνα (εκτός του «Φυσικό») και ο τόνος του φαίνεται", () => {
    expect(COLOR_FILTERS.none).toEqual({ css: "", tint: null });
    for (const id of COLOR_FILTER_IDS.filter((f) => f !== "none")) expect(COLOR_FILTERS[id].css).not.toBe("");
    expect(renderToStaticMarkup(createElement(ColorFilterTint, { filter: "none" }))).toBe("");
    expect(renderToStaticMarkup(createElement(ColorFilterTint, { filter: "dark-moody" }))).toContain(
      'data-color-filter="dark-moody"',
    );
  });

  it("τα overlays ζωγραφίζουν τα στρώματά τους· η βροχή είναι ντετερμινιστική", () => {
    const render = (overlay: (typeof ATMOSPHERE_OVERLAY_IDS)[number], frame = 40) =>
      renderToStaticMarkup(createElement(SceneOverlayView, { overlay, preset: PRESET, frame, fps: FPS }));
    expect(render("none")).toBe("");
    for (const overlay of ATMOSPHERE_OVERLAY_IDS.filter((o) => o !== "none")) {
      const html = render(overlay);
      expect(html).toContain(`data-scene-overlay="${overlay}"`);
      for (const layer of OVERLAY_LAYERS[overlay]) expect(html, layer).toContain(`data-effect="${layer}"`);
    }
    expect(render("rain-mist", 77)).toBe(render("rain-mist", 77));
    expect(render("rain-mist", 77)).not.toBe(render("rain-mist", 78));
    const drops = createRainDrops();
    expect(createRainDrops()).toEqual(drops);
    for (const frame of [0, 31, 999]) {
      for (const drop of drops) {
        const { x, y } = getRainDropState(drop, frame, FPS);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThan(1);
        expect(y).toBeGreaterThanOrEqual(-drop.length);
        expect(y).toBeLessThanOrEqual(1);
      }
    }
  });
});

// --- Συμβατότητα & αποθήκευση

describe("schema: παλιά επεισόδια χωρίς εφέ και άγνωστες τιμές", () => {
  it("επεισόδιο χωρίς εφέ: ίδιο περιεχόμενο και αποτύπωμα render με πριν", () => {
    const legacy = episode();
    const parsed = episodeSchema.parse(legacy);
    expect(JSON.stringify(parsed)).toBe(JSON.stringify(legacy));
    expect(getRenderedContent(parsed)).toBe(getRenderedContent(legacy));
    expect(getRenderedContent(parsed)).not.toContain("effects");
  });

  it("έγκυρα εφέ κρατιούνται· άγνωστη τιμή (π.χ. νεότερης έκδοσης) αγνοείται χωρίς σφάλμα", () => {
    const parsed = episodeSchema.parse({
      ...episode(),
      effects: { motion: "zoom-in", filter: "hologram", transition: "dip-black" },
      scenes: [
        scene("a", 0, { effects: { overlay: "embers" } }),
        scene("b", 1, { effects: { overlay: "lasers" } as unknown as SceneEffects }),
        scene("c", 2, { effects: "λάθος" as unknown as SceneEffects }),
      ],
    });
    expect(parsed.effects).toEqual({ motion: "zoom-in", transition: "dip-black" });
    expect(parsed.scenes[0].effects).toEqual({ overlay: "embers" });
    expect(parsed.scenes[1].effects).toBeUndefined();
    expect(parsed.scenes[2].effects).toBeUndefined();
  });
});

async function copyFixture(fixture: string, relative: string) {
  const target = path.join(project.root(), "public", relative);
  await mkdir(path.dirname(target), { recursive: true });
  await copyFile(path.join(FIXTURES, fixture), target);
}

async function exportedEpisode(id: string): Promise<Episode> {
  await copyFixture("thumb-640x360.jpg", `assets/${id}-a.jpg`);
  await copyFixture("video-only.mp4", `exports/${id}.mp4`);
  const content: Episode = {
    id,
    title: "Το μυστήριο του φάρου",
    presetId: PRESET.id,
    voiceId: BUILT_IN_VOICES[0].id,
    effects: getStylePack("dark-mystery")!.effects,
    scenes: [
      scene(`${id}-a`, 0, { imageUrl: `/assets/${id}-a.jpg?v=1`, effects: { motion: "impact-shake" } }),
      scene(`${id}-b`, 1),
    ],
  };
  await createEpisode(content);
  await markEpisodeExported(content, `/exports/${id}.mp4?v=1`);
  const stored = await requireEpisode(id);
  expect(stored.status).toBe("exported");
  return stored;
}

async function put(ep: Episode): Promise<Episode> {
  const response = await PUT(
    localRequest(`/api/projects/${ep.id}`, { method: "PUT", json: { episode: ep } }),
    context(ep.id),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { episode: Episode }).episode;
}

describe("εφέ σκηνής σε ολοκληρωμένο έργο (από το Timeline)", () => {
  it("αλλαγή εφέ σε Exported επεισόδιο: θέλει νέο Export, το MP4 μένει· η επαναφορά το ξανακάνει Exported", async () => {
    const stored = await exportedEpisode("ep-fxdone1");
    const sceneId = stored.scenes[1].id;
    const edited = await put(
      episodeReducer(stored, { type: "set-scene-effects", id: sceneId, patch: { filter: "vintage-sepia" } }),
    );
    expect(edited.scenes[1].effects).toEqual({ filter: "vintage-sepia" });
    expect(edited.status).toBe("draft");
    expect(edited.exportedVideoUrl).toBe(stored.exportedVideoUrl);
    expect(edited.effects).toEqual(stored.effects);

    const reverted = await put(episodeReducer(edited, { type: "set-scene-effects", id: sceneId, patch: null }));
    expect(reverted.status).toBe("exported");
  });
});

describe("Φάκελος Έργου με εφέ", () => {
  const zipOf = async (id: string) =>
    new Uint8Array(await (await packageGET(localRequest(`/api/projects/${id}/package`), context(id))).arrayBuffer());
  const manifestOf = (data: Uint8Array) => {
    const [, json] = [...readZip(data)].find(([name]) => name.endsWith("project.json"))!;
    return JSON.parse(new TextDecoder().decode(json)) as ProjectManifest;
  };
  const importZip = async (data: Uint8Array) => {
    const form = new FormData();
    form.append("file", new File([data as Uint8Array<ArrayBuffer>], "p.zip"));
    const response = await importPOST(localRequest("/api/projects/import", { method: "POST", body: form }));
    return { status: response.status, episode: ((await response.json()) as { episode: Episode }).episode };
  };
  const manifestZip = (manifest: unknown) =>
    createZip([{ name: "project.json", data: new TextEncoder().encode(JSON.stringify(manifest)) }]);

  it("project.json κρατά εφέ επεισοδίου και σκηνών· η εισαγωγή τα επαναφέρει στις νέες σκηνές", async () => {
    const stored = await exportedEpisode("ep-fxpack1");
    const data = await zipOf(stored.id);
    const manifest = manifestOf(data);
    expect(manifest.episode.effects).toEqual(getStylePack("dark-mystery")!.effects);
    expect(manifest.episode.scenes[0].effects).toEqual({ motion: "impact-shake" });
    expect(manifest.effects).toEqual({
      episode: getStylePack("dark-mystery")!.effects,
      stylePack: "dark-mystery",
      sceneOverrides: { [stored.scenes[0].id]: { motion: "impact-shake" } },
    });

    const imported = await importZip(data);
    expect(imported.status).toBe(201);
    expect(imported.episode.id).not.toBe(stored.id);
    expect(imported.episode.effects).toEqual(stored.effects);
    expect(imported.episode.scenes[0].id).not.toBe(stored.scenes[0].id);
    expect(imported.episode.scenes[0].effects).toEqual({ motion: "impact-shake" });
    expect(imported.episode.scenes[1]).not.toHaveProperty("effects");
  });

  it("παλιός φάκελος χωρίς εφέ ανοίγει όπως πάντα· άγνωστο εφέ δεν σταματά την εισαγωγή", async () => {
    const legacy = await importZip(
      manifestZip({
        format: PROJECT_FORMAT,
        schemaVersion: 1,
        episode: { title: "Παλιό", presetId: PRESET.id, scenes: [scene("old1", 0)] },
      }),
    );
    expect(legacy.status).toBe(201);
    expect(legacy.episode).not.toHaveProperty("effects");
    expect(legacy.episode.scenes[0]).not.toHaveProperty("effects");

    const future = await importZip(
      manifestZip({
        format: PROJECT_FORMAT,
        schemaVersion: 1,
        effects: { something: "new" },
        episode: {
          title: "Νεότερο",
          presetId: PRESET.id,
          effects: { filter: "warm-epic", overlay: "snow-storm" },
          scenes: [scene("new1", 0, { effects: { transition: "spin-3d" } as unknown as SceneEffects })],
        },
      }),
    );
    expect(future.status).toBe(201);
    expect(future.episode.effects).toEqual({ filter: "warm-epic" });
    expect(future.episode.scenes[0]).not.toHaveProperty("effects");
  });
});

// --- UI

describe("UI εφέ", () => {
  const ep = episode({
    effects: getStylePack("epic-history-myth")!.effects,
    scenes: [scene("a", 0), scene("b", 1, { effects: { filter: "dark-moody", overlay: "rain-mist" } })],
  });

  it("Timeline: ένδειξη «✦ Εφέ» στη σκηνή με δικά της εφέ και controls για την επιλεγμένη", () => {
    const render = (selectedId: string | null) =>
      renderToStaticMarkup(
        createElement(SceneTimeline, {
          episode: ep,
          preset: PRESET,
          rules: [],
          voices: BUILT_IN_VOICES,
          selectedId,
          onEdit: () => undefined,
          onInsertAfter: () => undefined,
          onRemove: () => undefined,
          dispatch: () => undefined,
        }),
      );
    const html = render("b");
    expect(html.match(/data-custom-effects=/g)).toHaveLength(1);
    expect(html).toContain('data-custom-effects="filter overlay"');
    expect(html).toContain('data-scene-effects="b"');
    expect(html).toContain("Εφέ σκηνής 02");
    expect(html).toContain("Από επεισόδιο: Zoom In");
    expect(html).toContain("Από επεισόδιο: Crossfade");
    expect(html).toMatch(/<option value="dark-moody" selected="">Ψυχρό \/ Noir<\/option>/);
    expect(html).toContain("Όλα από το επεισόδιο");
    // Χωρίς επιλεγμένη σκηνή: χωρίς controls.
    expect(render(null)).not.toContain("data-scene-effects");
  });

  it("Εφέ σκηνής: κάθε αλλαγή γίνεται override ή επιστροφή στην κληρονομιά", () => {
    const actions: EpisodeAction[] = [];
    const html = renderToStaticMarkup(
      createElement(SceneEffectsPanel, { scene: ep.scenes[0], index: 0, episode: ep, dispatch: (a) => actions.push(a) }),
    );
    expect(html).toContain("όλα από το επεισόδιο");
    expect(html).toContain("Η πρώτη σκηνή ξεκινά χωρίς μετάβαση");
    for (const axis of EFFECT_AXES) expect(html).toContain(`data-effect-axis="${axis}"`);
  });

  it("Στυλ: τα πέντε Style Packs, με σημειωμένο το ενεργό", () => {
    const html = renderToStaticMarkup(createElement(EpisodeEffectsPanel, { episode: ep, dispatch: () => undefined }));
    for (const pack of STYLE_PACKS) expect(html).toContain(`data-style-pack="${pack.id}"`);
    expect(html).toMatch(/aria-pressed="true" data-style-pack="epic-history-myth"/);
    expect(html).toContain("· Epic History &amp; Myth");
    expect(html).toContain("1 σκηνή έχει δικά της εφέ");
    expect(html).toContain("Χωρίς εφέ");

    const plain = renderToStaticMarkup(createElement(EpisodeEffectsPanel, { episode: episode(), dispatch: () => undefined }));
    expect(plain).toContain("· κανένα");
    expect(plain).not.toContain('aria-pressed="true"');
    expect(plain).toContain("Προεπιλογή: η κίνηση κάθε σκηνής");
  });

  it("Κίνηση σκηνής: δείχνει πότε την ορίζουν τα εφέ", () => {
    const render = (overriddenBy?: string) =>
      renderToStaticMarkup(
        createElement(MotionField, { sceneId: "a", value: "zoom-in", onChange: () => undefined, overriddenBy }),
      );
    expect(render()).not.toContain("data-motion-overridden");
    expect(render("Εφέ επεισοδίου (Στυλ): Pulse Zoom (ρυθμικό)")).toContain("Τώρα ισχύει: Εφέ επεισοδίου");
  });
});
