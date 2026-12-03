import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/presets/route";
import { DEMO_EPISODE } from "@/data/demo-episode";
import {
  getDefaultSubtitleStyle,
  getDefaultVisualEffect,
  resolveEpisodeLook,
} from "@/lib/episode-look";
import { episodeReducer } from "@/lib/episode-reducer";
import { episodeSchema } from "@/lib/episode-schema";
import { channelPresetSchema, type PresetInput } from "@/lib/preset-schema";
import { BUILT_IN_PRESETS, getPreset } from "@/presets";
import type { ChannelPreset, Episode } from "@/types/episode";
import { localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();

describe("defaults ανά κανάλι", () => {
  it("στυλ υποτίτλων, εφέ και μπάρα προόδου όπως ορίζει το Milestone 4", () => {
    const expected = {
      "history-16-9": ["cinematic-box", "gold-dust", false],
      "explainer-shorts-9-16": ["pop-karaoke", "none", true],
      "kids-16-9": ["storybook-pill", "storybook-sparkles", false],
      "gastronomy-16-9": ["cinematic-box", "none", false],
    } as const;
    for (const preset of BUILT_IN_PRESETS) {
      const [subtitles, effect, progress] =
        expected[preset.id as keyof typeof expected];
      expect(preset.defaultSubtitleStyle, preset.id).toBe(subtitles);
      expect(preset.defaultVisualEffect, preset.id).toBe(effect);
      const look = resolveEpisodeLook(
        { ...DEMO_EPISODE, presetId: preset.id },
        preset,
      );
      expect(look, preset.id).toEqual({
        subtitleStyle: subtitles,
        visualEffect: effect,
        showProgressBar: progress,
        watermarkText: "",
        sfx: null,
      });
      expect(preset.channelName, preset.id).toBeTruthy();
      expect(channelPresetSchema.safeParse(preset).success, preset.id).toBe(true);
    }
  });

  it("οι ρυθμίσεις του επεισοδίου κερδίζουν τα defaults", () => {
    const preset = getPreset("history-16-9");
    const look = resolveEpisodeLook(
      {
        ...DEMO_EPISODE,
        subtitleStyleOverride: "pop-karaoke",
        visualEffect: "film-grain",
        showProgressBar: true,
        watermarkText: "  Ιστορία   & Μυθολογία ",
      },
      preset,
    );
    expect(look).toMatchObject({
      subtitleStyle: "pop-karaoke",
      visualEffect: "film-grain",
      showProgressBar: true,
      watermarkText: "Ιστορία & Μυθολογία",
    });
  });

  it("custom preset του Milestone 3 (χωρίς τα νέα πεδία): από το κανάλι βάσης ή τις αναλογίες", () => {
    const kids = getPreset("kids-16-9");
    const legacy: ChannelPreset = {
      ...kids,
      id: "custom-1234abcd",
      basedOn: "kids-16-9",
      defaultSubtitleStyle: undefined,
      defaultVisualEffect: undefined,
      defaultTransitionSfx: undefined,
      channelName: undefined,
    };
    expect(getDefaultSubtitleStyle(legacy)).toBe("storybook-pill");
    expect(getDefaultVisualEffect(legacy)).toBe("storybook-sparkles");
    const orphan9x16 = { ...legacy, basedOn: undefined, aspectRatio: "9:16" as const };
    expect(getDefaultSubtitleStyle(orphan9x16)).toBe("pop-karaoke");
    expect(getDefaultVisualEffect(orphan9x16)).toBe("none");
  });
});

describe("episodeSchema: πεδία εμφάνισης", () => {
  const full: Episode = {
    ...DEMO_EPISODE,
    subtitleStyleOverride: "minimal-editorial",
    visualEffect: "film-grain",
    showProgressBar: false,
    watermarkText: "Ιστορία & Μυθολογία",
    transitionSfx: { enabled: true, type: "whoosh", volume: 0.15 },
  };

  it("δέχεται τα νέα πεδία και τα παλιά επεισόδια χωρίς αυτά", () => {
    expect(episodeSchema.parse(DEMO_EPISODE)).toEqual(DEMO_EPISODE);
    expect(episodeSchema.parse(full)).toEqual(full);
  });

  it.each([
    ["άγνωστο στυλ υποτίτλων", { subtitleStyleOverride: "comic-sans" }],
    ["άγνωστο εφέ", { visualEffect: "snow" }],
    ["μπάρα που δεν είναι boolean", { showProgressBar: "yes" }],
    ["υδατογράφημα πάνω από 40 χαρακτήρες", { watermarkText: "x".repeat(41) }],
    ["άγνωστο SFX", { transitionSfx: { enabled: true, type: "boom", volume: 0.1 } }],
    ["ένταση SFX πάνω από 1", { transitionSfx: { enabled: true, type: "whoosh", volume: 1.5 } }],
    ["αρνητική ένταση SFX", { transitionSfx: { enabled: true, type: "whoosh", volume: -0.1 } }],
    ["SFX χωρίς enabled", { transitionSfx: { type: "whoosh", volume: 0.1 } }],
  ])("απορρίπτει %s", (_label, patch) => {
    expect(episodeSchema.safeParse({ ...full, ...patch }).success).toBe(false);
  });
});

describe("reducer: set-look", () => {
  it("αλλάζει μόνο ό,τι ζητήθηκε και αφήνει σκηνές και μουσική ίδιες", () => {
    const next = episodeReducer(DEMO_EPISODE, {
      type: "set-look",
      patch: {
        subtitleStyleOverride: "pop-karaoke",
        transitionSfx: { enabled: true, type: "page-turn", volume: 0.2 },
      },
    });
    expect(next.subtitleStyleOverride).toBe("pop-karaoke");
    expect(next.transitionSfx?.type).toBe("page-turn");
    expect(next.scenes).toBe(DEMO_EPISODE.scenes);
    expect(next.title).toBe(DEMO_EPISODE.title);
  });

  it("undefined = «όπως το κανάλι»: το πεδίο φεύγει από το αποθηκευμένο JSON", () => {
    const custom = episodeReducer(DEMO_EPISODE, {
      type: "set-look",
      patch: { visualEffect: "film-grain", watermarkText: "Κανάλι" },
    });
    const reset = episodeReducer(custom, {
      type: "set-look",
      patch: { visualEffect: undefined },
    });
    expect("visualEffect" in reset).toBe(false);
    expect(JSON.parse(JSON.stringify(reset))).not.toHaveProperty("visualEffect");
    expect(reset.watermarkText).toBe("Κανάλι");
  });
});

describe("/api/presets: τα νέα πεδία των custom presets", () => {
  const base = getPreset("explainer-shorts-9-16");
  const input: PresetInput = {
    name: "Μύθοι σε 60''",
    description: "Shorts μυθολογίας",
    aspectRatio: "9:16",
    theme: { ...base.theme },
    defaultMotion: "zoom-out",
    placeholderMotif: "meander",
    midjourneyStyleSuffix: "",
    scriptPersona: "",
    musicMoodTag: "",
    defaultVoiceId: undefined,
    basedOn: "explainer-shorts-9-16",
    channelName: "Mythokles",
    defaultSubtitleStyle: "pop-karaoke",
    defaultVisualEffect: "gold-dust",
    defaultTransitionSfx: "whoosh",
  };

  it("αποθηκεύει όνομα καναλιού, στυλ υποτίτλων, εφέ και ήχο μετάβασης", async () => {
    const response = await POST(
      localRequest("/api/presets", { method: "POST", json: input }),
    );
    expect(response.status).toBe(201);
    const { preset } = (await response.json()) as { preset: ChannelPreset };
    expect(preset).toMatchObject({
      channelName: "Mythokles",
      defaultSubtitleStyle: "pop-karaoke",
      defaultVisualEffect: "gold-dust",
      defaultTransitionSfx: "whoosh",
    });
  });

  it.each([
    ["άγνωστο στυλ υποτίτλων", { defaultSubtitleStyle: "neon" }],
    ["άγνωστο εφέ", { defaultVisualEffect: "rain" }],
    ["άγνωστο SFX", { defaultTransitionSfx: "boom" }],
    ["πολύ μεγάλο όνομα καναλιού", { channelName: "x".repeat(61) }],
  ])("απορρίπτει %s με 400", async (_label, patch) => {
    const response = await POST(
      localRequest("/api/presets", {
        method: "POST",
        json: { ...input, ...patch },
      }),
    );
    expect(response.status).toBe(400);
  });

  it("διαβάζει presets που αποθηκεύτηκαν πριν το Milestone 4", async () => {
    const legacy = {
      id: "custom-0ld0ld00",
      name: "Παλιό preset",
      description: "",
      aspectRatio: "16:9",
      width: 1920,
      height: 1080,
      fps: 30,
      theme: { ...getPreset("kids-16-9").theme },
      defaultMotion: "pan-right",
      placeholderMotif: "storybook",
      midjourneyStyleSuffix: "",
      scriptPersona: "",
      musicMoodTag: "",
      basedOn: "kids-16-9",
    };
    await mkdir(path.join(project.root(), "data"), { recursive: true });
    await writeFile(
      path.join(project.root(), "data", "presets.json"),
      JSON.stringify({ presets: [legacy] }),
    );
    const response = await GET(localRequest("/api/presets"));
    expect(response.status).toBe(200);
    const { presets } = (await response.json()) as { presets: ChannelPreset[] };
    const loaded = presets.find((preset) => preset.id === legacy.id)!;
    expect(loaded.name).toBe("Παλιό preset");
    expect(getDefaultSubtitleStyle(loaded)).toBe("storybook-pill");
  });
});
