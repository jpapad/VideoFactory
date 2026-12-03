import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, PUT } from "@/app/api/presets/route";
import { buildEpisodePackPrompt, buildMasterPrompt } from "@/lib/episode-pack";
import {
  getDefaultTransitionSfx,
  resolveEpisodeLook,
  SUBTITLE_STYLE_IDS,
  SUBTITLE_STYLE_INFO,
} from "@/lib/episode-look";
import { episodeSchema } from "@/lib/episode-schema";
import { getHelpTopic } from "@/lib/help-content";
import {
  getOverlayOffset,
  hashText,
  PAPER_NOTE_COLORS,
  PAPER_NOTE_LAYOUTS,
  PAPER_TEAR_DEPTH,
  paperTearClipPath,
  paperTilt,
} from "@/lib/paper-note";
import { channelPresetSchema, contrastRatio, presetInputSchema } from "@/lib/preset-schema";
import { buildSubtitleCues } from "@/lib/subtitles";
import {
  ALL_BUILT_IN_PRESETS,
  BUILT_IN_PRESETS,
  getBuiltInPreset,
  getPreset,
  isBuiltInPresetId,
  MUSIC_LIBRARY_BY_PRESET,
} from "@/presets";
import { OverlayCardView } from "@/remotion/SceneOverlayCard";
import { SubtitleView } from "@/remotion/SubtitleOverlay";
import type { ChannelPreset, Episode, SceneOverlayCard } from "@/types/episode";
import { foreignRequests, localRequest, setupTempProject } from "./helpers";

setupTempProject();
afterEach(() => vi.restoreAllMocks());

const FPS = 30;
const myths = getPreset("myths-and-truths-9-16");
const gastronomy = getPreset("gastronomy-16-9");
const HOOK = "Ο πιο διάσημος κατάσκοπος του κόσμου πήρε το όνομα ενός ορνιθολόγου.";
const LONG =
  "Ο Ίαν Φλέμινγκ είχε στο γραφείο του ένα βιβλίο για τα πουλιά της Καραϊβικής. Ο συγγραφέας του λεγόταν Τζέιμς Μποντ, και το όνομα του φάνηκε τέλεια βαρετό.";

const paper = (
  text: string,
  frame: number,
  preset: ChannelPreset = myths,
  sceneFrames = 240,
) =>
  renderToStaticMarkup(
    createElement(SubtitleView, {
      text,
      preset,
      subtitleStyle: "paper-note-top",
      frame,
      fps: FPS,
      speechFrames: sceneFrames,
      sceneFrames,
    }),
  );

/** Οι γραμμές κειμένου της κάρτας (τα <div> μέσα στο μπλοκ κειμένου). */
const textLines = (html: string) =>
  // Στην κάρτα, μόνο οι γραμμές κειμένου είναι σκέτα <div> χωρίς attributes.
  [...html.matchAll(/<div>([^<]*)<\/div>/g)].map((match) => match[1]);

describe("στυλ υποτίτλων paper-note-top", () => {
  it("νέα επιλογή, μετά τα 4 υπάρχοντα, με ελληνικό όνομα", () => {
    expect(SUBTITLE_STYLE_IDS).toEqual([
      "cinematic-box",
      "pop-karaoke",
      "storybook-pill",
      "minimal-editorial",
      "paper-note-top",
    ]);
    expect(SUBTITLE_STYLE_INFO["paper-note-top"].name).toBe("Χάρτινη σημείωση");
  });

  it("περνά στο schema του επεισοδίου και του custom preset", () => {
    const episode = { id: "ep", title: "x", presetId: "history-16-9", scenes: [], subtitleStyleOverride: "paper-note-top" };
    expect(episodeSchema.safeParse(episode).success).toBe(true);
    expect(
      presetInputSchema.safeParse({ ...gastronomy, defaultSubtitleStyle: "paper-note-top" }).success,
    ).toBe(true);
  });

  it("στην κορυφή, με ασφαλές περιθώριο: 11% στα 9:16, 5% στα 16:9", () => {
    expect(paper(HOOK, 30)).toMatch(/data-subtitle-style="paper-note-top"><div style="position:absolute;top:11\.0%;left:7\.0%;width:86\.0%/);
    expect(paper(HOOK, 30, gastronomy)).toMatch(/top:5\.0%;left:20\.0%;width:60\.0%/);
    // Πάνω από τη ζώνη του UI των πλατφορμών (~9%) και πολύ πάνω από το κέντρο.
    expect(PAPER_NOTE_LAYOUTS["9:16"].topRatio).toBeGreaterThan(0.09);
  });

  it("χαρτί #F4EFE6 με γραμμές τετραδίου, κόκκινη γραμμή περιθωρίου, σκισμένες άκρες και σκιά", () => {
    const html = paper(HOOK, 30);
    expect(html).toContain(`background-color:${PAPER_NOTE_COLORS.paper}`);
    expect(PAPER_NOTE_COLORS.paper.toLowerCase()).toBe("#f4efe6");
    expect(html).toContain("repeating-linear-gradient(to bottom");
    expect(html).toContain("data-paper-margin");
    expect(html).toContain(`background-color:${PAPER_NOTE_COLORS.margin}`);
    expect(html).toContain("clip-path:polygon(");
    expect(html).toContain("filter:drop-shadow(");
  });

  it("serif γραμματοσειρά (Noto Serif / Merriweather / Georgia) σε σκούρο μελάνι #1C1917", () => {
    const html = paper(HOOK, 30);
    expect(html).toContain("font-family:&quot;Noto Serif Variable&quot;, &quot;Merriweather&quot;, Georgia, serif");
    expect(html).toContain(`color:${PAPER_NOTE_COLORS.ink}`);
    expect(PAPER_NOTE_COLORS.ink.toLowerCase()).toBe("#1c1917");
    // Ευανάγνωστο: πολύ υψηλή αντίθεση μελανιού και χαρτιού.
    expect(contrastRatio(PAPER_NOTE_COLORS.ink, PAPER_NOTE_COLORS.paper)).toBeGreaterThan(14);
  });

  it("το hook σε 2–3 καθαρές γραμμές", () => {
    const lines = textLines(paper(HOOK, 30));
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.length).toBeLessThanOrEqual(3);
    expect(lines.join(" ")).toBe(HOOK);
  });

  it("μακρύ κείμενο: σε διαδοχικές φράσεις, καθεμία έως 3 γραμμές, χωρίς να χαθεί λέξη", () => {
    const layout = PAPER_NOTE_LAYOUTS["9:16"];
    const cues = buildSubtitleCues({ text: LONG, maxChars: layout.maxChars, speechFrames: 300, sceneFrames: 300 });
    expect(cues.length).toBeGreaterThan(1);
    const shown: string[] = [];
    for (const cue of cues) {
      const lines = textLines(paper(LONG, cue.startFrame + 1, myths, 300));
      expect(lines.length, cue.text).toBeLessThanOrEqual(3);
      shown.push(lines.join(" "));
    }
    expect(shown.join(" ")).toBe(LONG);
  });

  it("ντετερμινιστικό: χωρίς Math.random(), ίδιο frame = ίδια εικόνα", () => {
    const random = vi.spyOn(Math, "random").mockImplementation(() => {
      throw new Error("Math.random() στο render");
    });
    const html = paper(LONG, 50);
    expect(paper(LONG, 50)).toBe(html);
    expect(random).not.toHaveBeenCalled();
  });

  it("πέφτει στη θέση του στην αρχή της σκηνής και μετά μένει σταθερό", () => {
    expect(paper(HOOK, 1)).not.toBe(paper(HOOK, 40));
    expect(paper(HOOK, 60)).toBe(paper(HOOK, 90));
  });

  it("σκισμένες άκρες: σταθερές ανά κείμενο, διαφορετικές ανά σκηνή, πάντα μέσα στην κάρτα", () => {
    const seed = hashText(HOOK);
    expect(paperTearClipPath(seed)).toBe(paperTearClipPath(seed));
    expect(paperTearClipPath(seed)).not.toBe(paperTearClipPath(hashText(LONG)));
    const points = [...paperTearClipPath(seed).matchAll(/([\d.]+)% ([\d.]+)%/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(points.length).toBe(70);
    const top = points.slice(0, 35);
    const bottom = points.slice(35);
    for (const [x, y] of top) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThanOrEqual(PAPER_TEAR_DEPTH);
    }
    for (const [, y] of bottom) {
      expect(y).toBeGreaterThanOrEqual(100 - PAPER_TEAR_DEPTH);
      expect(y).toBeLessThan(100);
    }
    // Ακανόνιστες: όχι όλα τα δόντια στο ίδιο βάθος.
    expect(new Set(top.map(([, y]) => y)).size).toBeGreaterThan(10);
    expect(Math.abs(paperTilt(seed))).toBeLessThanOrEqual(0.8);
  });

  it("τα άλλα στυλ βγαίνουν ακριβώς όπως πριν (στο κάτω μέρος)", () => {
    const html = renderToStaticMarkup(
      createElement(SubtitleView, {
        text: HOOK,
        preset: myths,
        subtitleStyle: "cinematic-box",
        frame: 30,
        fps: FPS,
        speechFrames: 240,
        sceneFrames: 240,
      }),
    );
    expect(html).toContain('data-subtitle-style="cinematic-box"');
    expect(html).not.toContain("data-paper-note");
  });
});

describe("κάρτες σκηνής με τη χάρτινη κάρτα στην κορυφή", () => {
  const card: SceneOverlayCard = { type: "lower-third", heading: "Ίαν Φλέμινγκ", subheading: "1952" };
  const view = (offsetTop?: number) =>
    renderToStaticMarkup(
      createElement(OverlayCardView, { card, preset: myths, frame: 30, fps: FPS, durationInFrames: 150, offsetTop }),
    );

  it("κατεβαίνουν κάτω από το χαρτί, ώστε να μην πέφτουν η μία πάνω στην άλλη", () => {
    expect(getOverlayOffset("paper-note-top", "9:16")).toBe(0.22);
    expect(getOverlayOffset("paper-note-top", "16:9")).toBe(0.24);
    expect(view(0.22)).toMatch(/^<div style="[^"]*transform:translateY\(422px\)" data-overlay-offset="0\.22">/);
  });

  it("με τα άλλα στυλ (offset 0) η κάρτα είναι ακριβώς όπως πριν", () => {
    for (const style of ["cinematic-box", "pop-karaoke", "storybook-pill", "minimal-editorial"] as const) {
      expect(getOverlayOffset(style, "9:16")).toBe(0);
    }
    expect(view(0)).toBe(view(undefined));
    expect(view(0)).not.toContain("data-overlay-offset");
  });

  it("η κάρτα αρχίζει κάτω από το ψηλότερο χαρτί (3 γραμμές)", () => {
    for (const ratio of ["9:16", "16:9"] as const) {
      const layout = PAPER_NOTE_LAYOUTS[ratio];
      const height = ratio === "9:16" ? 1920 : 1080;
      // 3 γραμμές + τα περιθώρια της κάρτας.
      const paperBottom =
        layout.topRatio + (3 * layout.fontSize * layout.lineHeight + layout.fontSize * 1.5) / height;
      // Η ψηλότερη κάρτα (lower-third στα 9:16 στο 9%, step-badge στα 16:9 στο 7%).
      const highestCard = ratio === "9:16" ? 0.07 : 0.07;
      expect(highestCard + getOverlayOffset("paper-note-top", ratio), ratio).toBeGreaterThan(paperBottom);
    }
  });
});

describe("έτοιμο κανάλι «Μύθοι & Αλήθειες (9:16)»", () => {
  it("νέο έτοιμο κανάλι μετά τα 4 αρχικά, που μένουν ίδια", () => {
    expect(BUILT_IN_PRESETS.map((preset) => preset.id)).toEqual([
      "history-16-9",
      "kids-16-9",
      "explainer-shorts-9-16",
      "gastronomy-16-9",
    ]);
    expect(ALL_BUILT_IN_PRESETS.map((preset) => preset.id)).toEqual([
      ...BUILT_IN_PRESETS.map((preset) => preset.id),
      "myths-and-truths-9-16",
    ]);
    expect(isBuiltInPresetId("myths-and-truths-9-16")).toBe(true);
    expect(getBuiltInPreset("myths-and-truths-9-16")).toBe(myths);
    expect(channelPresetSchema.safeParse(myths).success).toBe(true);
  });

  it("9:16, Χάρτινη σημείωση, κινηματογραφική βινιέτα", () => {
    expect(myths).toMatchObject({
      name: "Μύθοι & Αλήθειες (9:16)",
      aspectRatio: "9:16",
      width: 1080,
      height: 1920,
      defaultSubtitleStyle: "paper-note-top",
      defaultVisualEffect: "vignette-cinema",
      defaultSceneCount: 6,
    });
    const episode: Episode = { id: "ep", title: "x", presetId: myths.id, scenes: [] };
    expect(resolveEpisodeLook(episode, myths)).toMatchObject({
      subtitleStyle: "paper-note-top",
      visualEffect: "vignette-cinema",
      showProgressBar: true,
    });
    expect(getDefaultTransitionSfx(myths).type).toBe("page-turn");
    expect(MUSIC_LIBRARY_BY_PRESET["myths-and-truths-9-16"]).toBe("history");
  });

  it("Midjourney style suffix ακριβώς όπως ορίστηκε, με --ar 9:16", () => {
    expect(myths.midjourneyStyleSuffix).toBe(
      "layered paper-cutout diorama illustration, characters and objects with subtle white die-cut sticker borders and soft drop shadows, 2D editorial vector art, clean thin ink outlines, warm muted retro palette of ochre, beige and charcoal, dramatic directional spotlight casting shadows on a paper stage, minimalist background, no text --ar 9:16",
    );
  });

  it("persona: hook, οπτική αφήγηση, ανατροπή και κλείσιμο, 5–7 σκηνές, 30–45 δευτ.", () => {
    const persona = myths.scriptPersona!;
    for (const phrase of [
      "Μύθοι που ακούγονται αληθινοί. Αλήθειες που μοιάζουν με μύθο.",
      "5–7 σκηνές",
      "30–45 δευτερόλεπτα",
      "10–15 λέξεων",
      "Ο πιο διάσημος κατάσκοπος του κόσμου πήρε το όνομα ενός ορνιθολόγου.",
      "narrationText 1–2 σύντομες προτάσεις",
      "ttsText με αριθμούς και ημερομηνίες ολογράφως",
      "Ανατροπή",
      "χωρίς φθηνό clickbait",
    ]) {
      expect(persona, phrase).toContain(phrase);
    }
  });

  it("thumbnail: κεντρικό αντικείμενο σε paper-cutout diorama, χώρος για τίτλο 1–3 λέξεων", () => {
    expect(myths.thumbnailPromptStyle).toMatch(/central iconic object or silhouette/);
    expect(myths.thumbnailPromptStyle).toMatch(/paper-cutout diorama/);
    expect(myths.thumbnailPromptStyle).toMatch(/1-3 word title/);
  });

  it("ευανάγνωστα χρώματα", () => {
    expect(contrastRatio(myths.theme.primaryColor, myths.theme.backgroundColor)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(myths.theme.accentColor, myths.theme.backgroundColor)).toBeGreaterThanOrEqual(4.5);
  });

  it("στο Master Prompt: persona, ύφος εικόνων και ύφος thumbnail", () => {
    const prompt = buildMasterPrompt({ idea: "Το όνομα του Τζέιμς Μποντ", preset: myths, sceneCount: 6 });
    expect(prompt).toContain("Exactly 6 scenes");
    expect(prompt).toContain("Ακαριαίο hook");
    expect(prompt).toContain("layered paper-cutout diorama illustration");
    expect(prompt).toContain(`Channel thumbnail style: ${myths.thumbnailPromptStyle}`);
  });

  it("τα άλλα κανάλια (χωρίς thumbnail style) έχουν το ίδιο prompt με πριν", () => {
    for (const preset of BUILT_IN_PRESETS) {
      const { system } = buildEpisodePackPrompt({ idea: "x", preset, sceneCount: 5 });
      expect(system, preset.id).not.toContain("Channel thumbnail style");
      expect(system, preset.id).toContain(
        "- seo.thumbnailPrompt: an English Midjourney prompt for the thumbnail: one bold, readable subject with empty space for a title.\n",
      );
    }
  });

  it("στο /api/presets μετά τα 4 αρχικά, και δεν αλλάζει ούτε σβήνεται (403)", async () => {
    const { presets } = (await (await GET(localRequest("/api/presets"))).json()) as { presets: ChannelPreset[] };
    expect(presets.slice(0, 5).map((preset) => preset.id)).toEqual(ALL_BUILT_IN_PRESETS.map((preset) => preset.id));
    const put = await PUT(localRequest("/api/presets", { method: "PUT", json: { ...myths, name: "Άλλο" } }));
    expect(put.status).toBe(403);
    const del = await DELETE(localRequest(`/api/presets?id=${myths.id}`, { method: "DELETE" }));
    expect(del.status).toBe(403);
  });

  it.each(foreignRequests("/api/presets"))("GET, %s: 403", async (_label, make) => {
    expect((await GET(make())).status).toBe(403);
  });
});

describe("βοήθεια", () => {
  it("το «Στυλ Βίντεο» αναφέρει τη Χάρτινη σημείωση (paper-note-top) για Shorts/Reels", () => {
    const topic = getHelpTopic("video-style");
    const text = [topic.summary, ...topic.steps, topic.tip].join(" ");
    expect(text).toContain("paper-note-top");
    expect(text).toContain("Χάρτινη σημείωση");
    expect(text).toContain("Shorts/Reels");
  });
});
