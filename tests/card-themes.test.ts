import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { POST, PUT } from "@/app/api/presets/route";
import {
  CARD_THEME_IDS,
  CARD_THEME_INFO,
  DEFAULT_CARD_THEME,
  getCardPalette,
  getDefaultCardTheme,
  getOutroConfig,
  getOutroTexts,
  outroShowsLogo,
  resolveCardTheme,
} from "@/lib/card-theme";
import { contrastRatio, mostReadable } from "@/lib/color";
import { buildEpisodePackPrompt, normalizeEpisodePack } from "@/lib/episode-pack";
import { getLogoHiddenRanges } from "@/lib/episode-look";
import { createBlankEpisode } from "@/lib/episode-library";
import { episodeReducer } from "@/lib/episode-reducer";
import { episodeSchema } from "@/lib/episode-schema";
import { splitStepBadge } from "@/lib/overlay";
import { presetInputSchema, type PresetInput } from "@/lib/preset-schema";
import { buildTimeline } from "@/lib/timing";
import { getPreset } from "@/presets";
import { OverlayCardView } from "@/remotion/SceneOverlayCard";
import type {
  CardThemeId,
  ChannelPreset,
  Scene,
  SceneOverlayCard,
} from "@/types/episode";
import { localRequest, setupTempProject } from "./helpers";

setupTempProject();
const FPS = 30;
const DURATION = 150;
const history = getPreset("history-16-9");
const gastronomy = getPreset("gastronomy-16-9");
const myths = getPreset("myths-and-truths-9-16");
const LOGO = "/assets/logo-0123456789abcdef.png";

function render(
  card: SceneOverlayCard,
  preset: ChannelPreset = history,
  cardTheme?: CardThemeId,
  frame = 90,
): string {
  return renderToStaticMarkup(
    createElement(OverlayCardView, {
      card,
      preset,
      frame,
      fps: FPS,
      durationInFrames: DURATION,
      cardTheme,
    }),
  );
}

const CARDS: SceneOverlayCard[] = [
  { type: "ingredients", heading: "Υλικά", items: ["2 ντομάτες", "1 κρεμμύδι"] },
  { type: "step-badge", heading: "Βήμα 1: Καβουρδίζουμε", subheading: "5'" },
  { type: "fact-callout", heading: "1.200 χρόνια", subheading: "Ήξερες ότι;" },
  { type: "end-screen-cta", heading: "Κάνε εγγραφή" },
  { type: "intro-bumper", heading: "Ο μύθος του Ικάρου" },
];

describe("παλέτες στυλ καρτών", () => {
  it("τέσσερα θέματα με ελληνικά ονόματα και dark-glass ως default", () => {
    expect(CARD_THEME_IDS).toEqual([
      "dark-glass",
      "paper-parchment",
      "high-contrast-alert",
      "clean-light",
    ]);
    expect(DEFAULT_CARD_THEME).toBe("dark-glass");
    for (const id of CARD_THEME_IDS) {
      expect(CARD_THEME_INFO[id].name.length).toBeGreaterThan(3);
      expect(CARD_THEME_INFO[id].description.length).toBeGreaterThan(10);
    }
  });

  it("dark-glass = οι αρχικοί τύποι με τα χρώματα του καναλιού", () => {
    const { theme } = history;
    const p = getCardPalette("dark-glass", theme);
    expect(p.panel).toBe(`${theme.backgroundColor}E6`);
    expect(p.panelSoft).toBe(`${theme.backgroundColor}CC`);
    expect(p.panelBase).toBe(theme.backgroundColor);
    expect(p.text).toBe(theme.primaryColor);
    expect(p.accent).toBe(theme.accentColor);
    expect(p.badgeText).toBe(
      mostReadable(theme.accentColor, [
        theme.backgroundColor,
        theme.primaryColor,
        "#000000",
        "#FFFFFF",
      ]),
    );
    expect(p.font).toBe("theme");
    expect(p.light).toBe(false);
    expect(p.ring).toBeUndefined();
    expect(p.shadow).toBeUndefined();
  });

  it("χαρτί, υψηλή αντίθεση και φωτεινό έχουν τα χρώματα της προδιαγραφής", () => {
    const paper = getCardPalette("paper-parchment", history.theme);
    expect(paper.panelBase).toBe("#F4EFE6");
    expect(paper.text).toBe("#1C1917");
    expect(paper.accent).toBe("#C4302B");
    expect(paper.font).toBe("serif");
    expect(paper.light).toBe(true);

    const alert = getCardPalette("high-contrast-alert", history.theme);
    expect(alert.panelBase).toBe("#111827");
    expect(alert.badgeBg).toBe("#FACC15");
    expect(alert.badgeText).toBe("#111827");
    expect(alert.font).toBe("sans");

    const light = getCardPalette("clean-light", history.theme);
    expect(light.panel).toBe("#FFFFFF");
    expect(light.backdrop).toBe("#FAF8F5");
    expect(light.text).toBe("#111827");
    expect(light.light).toBe(true);
  });

  it("κάθε θέμα, με κάθε κανάλι, κρατά αναγνώσιμο κείμενο και badge", () => {
    for (const preset of [history, gastronomy, myths, getPreset("explainer-shorts-9-16")]) {
      for (const id of CARD_THEME_IDS) {
        const p = getCardPalette(id, preset.theme);
        expect(contrastRatio(p.text, p.panelBase), `${preset.id} ${id}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(p.badgeText, p.badgeBg), `${preset.id} ${id}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("clean-light: αν το accent του καναλιού δεν φαίνεται σε λευκό, μπαίνει σκούρο πορτοκαλί", () => {
    const pale = getCardPalette("clean-light", { ...history.theme, accentColor: "#FDE68A" });
    expect(pale.accent).toBe("#C2410C");
    const strong = getCardPalette("clean-light", { ...history.theme, accentColor: "#1D4ED8" });
    expect(strong.accent).toBe("#1D4ED8");
  });
});

describe("στυλ καρτών ανά κανάλι και επεισόδιο", () => {
  it("τα παλιά κανάλια μένουν dark-glass, οι Μύθοι είναι Χαρτί", () => {
    for (const id of ["history-16-9", "gastronomy-16-9", "explainer-shorts-9-16", "kids-16-9"] as const) {
      expect(getDefaultCardTheme(getPreset(id)), id).toBe("dark-glass");
      expect(getOutroConfig(getPreset(id)), id).toBeUndefined();
    }
    expect(getDefaultCardTheme(myths)).toBe("paper-parchment");
    expect(getOutroConfig(myths)).toMatchObject({ enabledByDefault: true, showLogo: true });
  });

  it("custom κανάλι χωρίς πεδία κληρονομεί από το έτοιμο κανάλι του", () => {
    const custom: ChannelPreset = { ...myths, id: "custom-x", cardTheme: undefined, outroConfig: undefined, basedOn: myths.id };
    expect(getDefaultCardTheme(custom)).toBe("paper-parchment");
    expect(getOutroConfig(custom)?.title).toBe(myths.outroConfig?.title);
    expect(getDefaultCardTheme({ ...custom, cardTheme: "clean-light" })).toBe("clean-light");
  });

  it("η παράκαμψη του επεισοδίου υπερισχύει και περνά από το schema", () => {
    const episode = { cardThemeOverride: "high-contrast-alert" } as Parameters<typeof resolveCardTheme>[0];
    expect(resolveCardTheme(episode, myths)).toBe("high-contrast-alert");
    expect(resolveCardTheme({} as typeof episode, myths)).toBe("paper-parchment");
    expect(episodeSchema.shape.cardThemeOverride.safeParse("clean-light").success).toBe(true);
    expect(episodeSchema.shape.cardThemeOverride.safeParse("neon").success).toBe(false);
    expect(episodeSchema.shape.cardThemeOverride.safeParse(undefined).success).toBe(true);
  });

  it("set-look αποθηκεύει και καθαρίζει την παράκαμψη", () => {
    const start = createBlankEpisode("history-16-9", "Τεστ");
    const themed = episodeReducer(start, { type: "set-look", patch: { cardThemeOverride: "clean-light" } });
    expect(themed.cardThemeOverride).toBe("clean-light");
    const reset = episodeReducer(themed, { type: "set-look", patch: { cardThemeOverride: undefined } });
    expect("cardThemeOverride" in reset).toBe(false);
  });
});

describe("απόδοση των καρτών σε κάθε θέμα", () => {
  it("dark-glass ρητά = καθόλου θέμα (ίδιο HTML)", () => {
    for (const card of CARDS) {
      expect(render(card, history, "dark-glass"), card.type).toBe(render(card, history));
    }
  });

  it.each(CARDS.map((card) => [card.type, card] as const))(
    "%s: κάθε θέμα έχει τα δικά του χρώματα",
    (_type, card) => {
      const paper = render(card, history, "paper-parchment");
      const alert = render(card, history, "high-contrast-alert");
      const light = render(card, history, "clean-light");
      expect(paper).toMatch(/#F4EFE6|#1C1917/);
      expect(alert).toMatch(/#111827|#FACC15/);
      expect(light).toMatch(/#FFFFFF|#FAF8F5|#111827/);
      expect(new Set([render(card), paper, alert, light]).size).toBe(4);
    },
  );

  it("Χαρτί = serif (Noto Serif), Υψηλή αντίθεση = Noto Sans", () => {
    const step: SceneOverlayCard = { type: "step-badge", heading: "Βήμα 1: Καβουρδίζουμε" };
    expect(render(step, history, "paper-parchment")).toContain("Noto Serif");
    expect(render(step, history, "high-contrast-alert")).toContain("Noto Sans");
  });

  it("Υψηλή αντίθεση: κίτρινο badge βήματος με σκούρο κείμενο", () => {
    const html = render({ type: "step-badge", heading: "ΒΗΜΑ 2 — Ψήσιμο" }, history, "high-contrast-alert");
    expect(html).toContain("#FACC15");
    expect(html).toContain("#111827");
  });
});

describe("badge βήματος: «ΒΗΜΑ 1» + τίτλος", () => {
  it.each([
    ["Βήμα 1: Καβουρδίζουμε το κρεμμύδι", "Βήμα 1", "Καβουρδίζουμε το κρεμμύδι"],
    ["ΒΗΜΑ 1 — Προετοιμασία", "ΒΗΜΑ 1", "Προετοιμασία"],
    ["Step 2 - Bake", "Step 2", "Bake"],
    ["βημα  3 · Σερβίρισμα", "βημα 3", "Σερβίρισμα"],
    ["Βήμα 12. Γαρνίρισμα", "Βήμα 12", "Γαρνίρισμα"],
  ])("%s", (heading, label, title) => {
    expect(splitStepBadge({ type: "step-badge", heading })).toEqual({ label, title });
  });

  it.each(["Βήμα 2", "Προετοιμασία", "180°C: φούρνος", ""])(
    "χωρίς διαχωριστικό μένει όπως ήταν: «%s»",
    (heading) => {
      expect(splitStepBadge({ type: "step-badge", heading })).toEqual({ label: heading });
    },
  );

  it("στην κάρτα, χωριστό σήμα (κεφαλαία) και τίτλος, με τα extra στο accent", () => {
    const html = render(
      { type: "step-badge", heading: "Βήμα 1: Καβουρδίζουμε", subheading: "5 λεπτά" },
      history,
      "paper-parchment",
    );
    expect(html).toContain("data-step-split");
    expect(html).toMatch(/data-step-label[^>]*>[^<]*Βήμα 1/);
    expect(html).toMatch(/data-step-title[^>]*>[^<]*Καβουρδίζουμε/);
    expect(html).toMatch(/data-step-meta[^>]*>[^<]*5 λεπτά/);
  });

  it("χωρίς διαχωριστικό: το κλασικό badge, χωρίς split", () => {
    const html = render({ type: "step-badge", heading: "Βήμα 2", subheading: "180°C" });
    expect(html).not.toContain("data-step-split");
    expect(html).toContain("Βήμα 2 • 180°C");
  });
});

describe("Κάρτα Outro του καναλιού", () => {
  const withOutro = (outroConfig: ChannelPreset["outroConfig"], logoUrl?: string): ChannelPreset => ({
    ...history,
    logoUrl,
    outroConfig,
  });

  it("λογότυπο αντί για τα αρχικά όταν το κανάλι έχει λογότυπο", () => {
    const html = render({ type: "end-screen-cta" }, withOutro({ showLogo: true }, LOGO));
    expect(html).toContain("data-outro-logo");
    expect(html).toContain(LOGO);
  });

  it("showLogo: false ή χωρίς λογότυπο → τα αρχικά, όπως πριν", () => {
    for (const preset of [withOutro({ showLogo: false }, LOGO), withOutro({ showLogo: true })]) {
      const html = render({ type: "end-screen-cta" }, preset);
      expect(html).not.toContain("data-outro-logo");
    }
    expect(outroShowsLogo(withOutro(undefined, LOGO))).toBe(true);
    expect(outroShowsLogo(withOutro({ showLogo: false }, LOGO))).toBe(false);
    expect(outroShowsLogo(withOutro({ showLogo: true }))).toBe(false);
  });

  it("κενή κάρτα: τίτλος και υπότιτλος του καναλιού", () => {
    const preset = withOutro({ title: "Μύθος ή αλήθεια;", subtitle: "Νέο βίντεο κάθε Πέμπτη" });
    const html = render({ type: "end-screen-cta" }, preset);
    expect(html).toContain("Μύθος ή αλήθεια;");
    expect(html).toMatch(/data-outro-subtitle[^>]*>Νέο βίντεο κάθε Πέμπτη/);
  });

  it("ο τίτλος της σκηνής υπερισχύει του Outro", () => {
    const preset = withOutro({ title: "Μύθος ή αλήθεια;", subtitle: "Νέο βίντεο" });
    const html = render({ type: "end-screen-cta", heading: "Κάνε εγγραφή για μύθους" }, preset);
    expect(html).toContain("Κάνε εγγραφή για μύθους");
    expect(html).not.toContain("Μύθος ή αλήθεια;");
    expect(getOutroTexts({ heading: "Χ" }, preset)).toEqual({ headline: "Χ" });
    expect(getOutroTexts({ heading: "  " }, preset)).toEqual({ headline: "Μύθος ή αλήθεια;", subline: "Νέο βίντεο" });
  });

  it("το λογότυπο της γωνίας κρύβεται και στο outro με λογότυπο", () => {
    let order = 0;
    const scene = (id: string, type: SceneOverlayCard["type"]): Scene => ({
      id,
      order: order++,
      title: id,
      narrationText: "Κείμενο.",
      ttsText: "",
      imageUrl: "",
      motionType: "zoom-in",
      durationInSeconds: 4,
      overlayCard: { type },
    }) as Scene;
    const timeline = buildTimeline([scene("a", "intro-bumper"), scene("b", "none"), scene("c", "end-screen-cta")], FPS);
    expect(getLogoHiddenRanges(timeline)).toHaveLength(1);
    expect(getLogoHiddenRanges(timeline, withOutro({ showLogo: false }, LOGO))).toHaveLength(1);
    const ranges = getLogoHiddenRanges(timeline, withOutro({}, LOGO));
    expect(ranges).toHaveLength(2);
    expect(ranges[1].from).toBe(timeline[2].from);
  });
});

describe("Δημιουργία από Ιδέα με αυτόματο Outro", () => {
  const PACK = {
    title: "Ο κατάσκοπος",
    scenes: [
      { narrationText: "Πρώτη σκηνή.", overlayCard: { type: "intro-bumper", heading: "x" } },
      { narrationText: "Δεύτερη σκηνή." },
      { narrationText: "Τελευταία σκηνή.", overlayCard: { type: "fact-callout", heading: "1953" } },
    ],
  };

  it("η τελευταία σκηνή γίνεται κάρτα κλεισίματος με τον τίτλο του καναλιού", () => {
    const pack = normalizeEpisodePack(PACK, myths, []);
    const last = pack.scenes.at(-1)!;
    expect(last.overlayCard?.type).toBe("end-screen-cta");
    expect(last.overlayCard?.heading ?? "").toBe("");
    expect(pack.scenes[0].overlayCard?.type).toBe("intro-bumper");
  });

  it("κρατά το «επόμενο βίντεο» του LLM", () => {
    const pack = normalizeEpisodePack(
      {
        ...PACK,
        scenes: [
          ...PACK.scenes.slice(0, 2),
          { narrationText: "Τέλος.", overlayCard: { type: "end-screen-cta", heading: "Γράψου!", subheading: "Ο Προμηθέας" } },
        ],
      },
      myths,
      [],
    );
    expect(pack.scenes.at(-1)!.overlayCard).toMatchObject({ type: "end-screen-cta", subheading: "Ο Προμηθέας" });
    expect(pack.scenes.at(-1)!.overlayCard?.heading ?? "").toBe("");
  });

  it("outro χωρίς τίτλο: κρατά τον τίτλο της κάρτας κλεισίματος, όχι άλλης κάρτας", () => {
    const preset = { ...history, outroConfig: { enabledByDefault: true } };
    const fromFact = normalizeEpisodePack(PACK, preset, []).scenes.at(-1)!.overlayCard;
    expect(fromFact?.type).toBe("end-screen-cta");
    expect(fromFact?.heading ?? "").toBe("");
    const pack = normalizeEpisodePack(
      {
        ...PACK,
        scenes: [...PACK.scenes.slice(0, 2), { narrationText: "Τέλος.", overlayCard: { type: "end-screen-cta", heading: "Γράψου!" } }],
      },
      preset,
      [],
    );
    expect(pack.scenes.at(-1)!.overlayCard).toMatchObject({ type: "end-screen-cta", heading: "Γράψου!" });
  });

  it("κανάλια χωρίς Outro: τίποτα δεν αλλάζει, ούτε στο prompt", () => {
    const pack = normalizeEpisodePack(PACK, history, []);
    expect(pack.scenes.at(-1)!.overlayCard?.type).toBe("fact-callout");
    const request = { idea: "Ιδέα", sceneCount: 5 };
    const plain = buildEpisodePackPrompt({ ...request, preset: history }).system;
    const disabled = buildEpisodePackPrompt({
      ...request,
      preset: { ...history, outroConfig: { enabledByDefault: false, title: "Τίτλος" } },
    }).system;
    expect(disabled).toBe(plain);
    expect(plain).toContain("heading = a short invitation to subscribe");
    const mythsPrompt = buildEpisodePackPrompt({ ...request, preset: myths }).system;
    expect(mythsPrompt).toContain(`"end-screen-cta" with heading ""`);
  });
});

describe("custom presets: schema και Duplicate", () => {
  const input = (patch: Partial<PresetInput> = {}): PresetInput => ({
    name: "Μύθοι αντίγραφο",
    description: "",
    aspectRatio: "9:16",
    theme: { ...myths.theme },
    defaultMotion: "zoom-in",
    placeholderMotif: "meander",
    midjourneyStyleSuffix: "",
    scriptPersona: "",
    musicMoodTag: "",
    defaultVoiceId: undefined,
    basedOn: myths.id,
    ...patch,
  });

  it("schema: τα 4 θέματα, όρια μήκους στο outro, και τα παλιά presets περνούν", () => {
    expect(presetInputSchema.safeParse(input()).success).toBe(true);
    for (const cardTheme of CARD_THEME_IDS) {
      expect(presetInputSchema.safeParse(input({ cardTheme })).success).toBe(true);
    }
    expect(presetInputSchema.safeParse(input({ cardTheme: "neon" as CardThemeId })).success).toBe(false);
    expect(
      presetInputSchema.safeParse(input({ outroConfig: { title: "x".repeat(81) } })).success,
    ).toBe(false);
    expect(
      presetInputSchema.safeParse(input({ outroConfig: { subtitle: "x".repeat(121) } })).success,
    ).toBe(false);
  });

  it("POST/PUT κρατούν cardTheme και outroConfig", async () => {
    const outroConfig = { enabledByDefault: true, title: "Τέλος!", subtitle: "Εγγραφή", showLogo: false };
    const created = await POST(
      localRequest("/api/presets", { method: "POST", json: input({ cardTheme: "clean-light", outroConfig }) }),
    );
    expect(created.status).toBe(201);
    const { preset } = (await created.json()) as { preset: ChannelPreset };
    expect(preset.cardTheme).toBe("clean-light");
    expect(preset.outroConfig).toEqual(outroConfig);

    const updated = await PUT(
      localRequest("/api/presets", {
        method: "PUT",
        json: { ...preset, cardTheme: "high-contrast-alert", outroConfig: { ...outroConfig, title: "Νέο" } },
      }),
    );
    expect(updated.status).toBe(200);
    const after = ((await updated.json()) as { preset: ChannelPreset }).preset;
    expect(after.cardTheme).toBe("high-contrast-alert");
    expect(after.outroConfig?.title).toBe("Νέο");
  });

  it("Duplicate του καναλιού Μύθων: το αντίγραφο ξεκινά με Χαρτί και το ίδιο Outro", async () => {
    const response = await POST(
      localRequest("/api/presets", {
        method: "POST",
        json: input({ cardTheme: getDefaultCardTheme(myths), outroConfig: { ...getOutroConfig(myths) } }),
      }),
    );
    const { preset } = (await response.json()) as { preset: ChannelPreset };
    expect(preset.cardTheme).toBe("paper-parchment");
    expect(preset.outroConfig).toEqual(myths.outroConfig);
  });
});
