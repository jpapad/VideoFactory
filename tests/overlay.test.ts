import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/color";
import { episodeSchema } from "@/lib/episode-schema";
import { formatStepBadge, normalizeOverlayCard } from "@/lib/overlay";
import {
  getItemStagger,
  getOverlayExit,
  OVERLAY_EXIT_FRAMES,
} from "@/lib/overlay-animation";
import { getPreset } from "@/presets";
import { OverlayCardView } from "@/remotion/SceneOverlayCard";
import type { ChannelPreset, SceneOverlayCard } from "@/types/episode";

const FPS = 30;
const DURATION = 150;
const gastronomy = getPreset("gastronomy-16-9");
const shorts = getPreset("explainer-shorts-9-16");

function render(
  card: SceneOverlayCard,
  frame: number,
  preset: ChannelPreset = gastronomy,
  durationInFrames = DURATION,
): string {
  return renderToStaticMarkup(
    createElement(OverlayCardView, {
      card,
      preset,
      frame,
      fps: FPS,
      durationInFrames,
    }),
  );
}

/** Η αδιαφάνεια του εξωτερικού στοιχείου της κάρτας. */
const opacityOf = (html: string) =>
  Number(/opacity:([\d.e-]+)/.exec(html)?.[1]);

describe("normalizeOverlayCard", () => {
  it("«none» ή κάρτα χωρίς κείμενο = καμία κάρτα", () => {
    expect(
      normalizeOverlayCard({ type: "none", heading: "x" }),
    ).toBeUndefined();
    expect(
      normalizeOverlayCard({ type: "title-card", heading: "  " }),
    ).toBeUndefined();
    expect(
      normalizeOverlayCard({
        type: "ingredients",
        heading: "Υλικά",
        items: [" ", ""],
      }),
    ).toBeUndefined();
  });

  it("καθαρίζει κενά, αφαιρεί άδεια υλικά και κρατά έως 16", () => {
    const card = normalizeOverlayCard({
      type: "ingredients",
      heading: "  Υλικά  ",
      items: [
        "  500 γρ.   αλεύρι ",
        "",
        ...Array.from({ length: 30 }, (_, i) => `υλικό ${i}`),
      ],
    });
    expect(card?.heading).toBe("Υλικά");
    expect(card?.items?.[0]).toBe("500 γρ. αλεύρι");
    expect(card?.items).toHaveLength(16);
  });

  it("το badge ενώνει βήμα και θερμοκρασία/χρόνο", () => {
    expect(
      formatStepBadge({
        type: "step-badge",
        heading: "Βήμα 2",
        subheading: "180°C • 45'",
      }),
    ).toBe("Βήμα 2 • 180°C • 45'");
    expect(formatStepBadge({ type: "step-badge", heading: "Βήμα 1" })).toBe(
      "Βήμα 1",
    );
  });
});

describe("χρονισμός", () => {
  it("σβήνει στα τελευταία frames, πριν το crossfade", () => {
    expect(getOverlayExit(DURATION - OVERLAY_EXIT_FRAMES - 1, DURATION)).toBe(
      1,
    );
    expect(getOverlayExit(DURATION, DURATION)).toBe(0);
  });

  it("σε σύντομη σκηνή τα υλικά εμφανίζονται πιο γρήγορα", () => {
    expect(getItemStagger(5, 300)).toBe(6);
    expect(getItemStagger(16, 90)).toBeLessThanOrEqual(2);
    expect(getItemStagger(16, 10)).toBe(1);
  });
});

describe("OverlayCardView", () => {
  it("title-card: τίτλος και τόπος, με είσοδο και έξοδο", () => {
    const card: SceneOverlayCard = {
      type: "title-card",
      heading: "Γεμιστά",
      subheading: "Νάξος",
    };
    const start = render(card, 0);
    expect(start).toContain('data-overlay="title-card"');
    expect(start).toContain("Γεμιστά");
    expect(start).toContain("Νάξος");
    expect(opacityOf(start)).toBe(0);
    expect(opacityOf(render(card, 30))).toBeGreaterThan(0.95);
    expect(opacityOf(render(card, DURATION - 2))).toBeLessThan(0.3);
  });

  it("ingredients: τα υλικά εμφανίζονται διαδοχικά και όλα στο τέλος", () => {
    const card: SceneOverlayCard = {
      type: "ingredients",
      items: ["500 γρ. αλεύρι", "2 κ.σ. λάδι", "1 κ.γ. αλάτι", "250 ml νερό"],
    };
    const reveals = (html: string) =>
      [...html.matchAll(/data-reveal="([\d.]+)"/g)].map((m) => Number(m[1]));

    const early = reveals(render(card, 12));
    expect(early).toHaveLength(4);
    expect(early[0]).toBeGreaterThan(early[3]);
    for (let i = 1; i < early.length; i++)
      expect(early[i]).toBeLessThanOrEqual(early[i - 1]);

    const late = render(card, 90);
    expect(reveals(late).every((value) => value > 0.99)).toBe(true);
    // Χωρίς τίτλο, η κάρτα γράφει «Υλικά».
    expect(late).toContain("Υλικά");
    expect(late).toContain("250 ml νερό");
  });

  it("step-badge: διαβάζεται πάνω στο χρώμα έμφασης", () => {
    const html = render(
      { type: "step-badge", heading: "Βήμα 2", subheading: "180°C • 45'" },
      30,
    );
    expect(html).toContain("Βήμα 2 • 180°C • 45&#x27;");
    const text = /;color:(#[0-9A-Fa-f]{6})/.exec(html)?.[1];
    expect(text).toBeDefined();
    expect(
      contrastRatio(text!, gastronomy.theme.accentColor),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("lower-third: κάτω αριστερά στα 16:9, πάνω στα 9:16 (μακριά από τα κουμπιά)", () => {
    const card: SceneOverlayCard = {
      type: "lower-third",
      heading: "Κυρία Ελένη",
      subheading: "Αμοργός",
    };
    expect(render(card, 30)).toContain("bottom:29%");
    const portrait = render(card, 30, shorts);
    expect(portrait).toContain("top:9%");
    expect(portrait).not.toContain("bottom:29%");
  });

  it("τίτλοι με τη γραμματοσειρά τίτλων του καναλιού", () => {
    const html = render({ type: "title-card", heading: "Γεμιστά" }, 30);
    expect(html).toContain("Noto Serif Display Variable");
  });
});

describe("episodeSchema: imagePrompt & overlayCard", () => {
  const scene = {
    id: "s1",
    order: 0,
    narrationText: "x",
    ttsText: "",
    imageUrl: "",
    motionType: "zoom-in",
    durationInSeconds: 3,
  };
  const episode = (patch: Record<string, unknown>) => ({
    id: "e",
    title: "t",
    presetId: "gastronomy-16-9",
    scenes: [{ ...scene, ...patch }],
  });

  it("δέχεται έγκυρα πεδία και παλιά επεισόδια χωρίς αυτά", () => {
    expect(episodeSchema.safeParse(episode({})).success).toBe(true);
    expect(
      episodeSchema.safeParse(
        episode({
          imagePrompt: "steaming pot --ar 16:9",
          overlayCard: {
            type: "ingredients",
            heading: "Υλικά",
            items: ["αλεύρι"],
          },
        }),
      ).success,
    ).toBe(true);
  });

  it.each([
    ["άγνωστο τύπο κάρτας", { overlayCard: { type: "hologram" } }],
    [
      "πάρα πολλά υλικά",
      { overlayCard: { type: "ingredients", items: Array(17).fill("x") } },
    ],
    ["τεράστιο prompt", { imagePrompt: "x".repeat(2001) }],
  ])("απορρίπτει %s", (_label, patch) => {
    expect(episodeSchema.safeParse(episode(patch)).success).toBe(false);
  });
});
