import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  episodePackLlmSchema,
  getEpisodePackJsonSchema,
  buildEpisodePackPrompt,
  normalizeEpisodePack,
} from "@/lib/episode-pack";
import {
  formatCountUp,
  getChannelInitials,
  normalizeOverlayCard,
  OVERLAY_LABELS,
  OVERLAY_TYPES,
  parseLeadingNumber,
  showsPlaceholderTitle,
} from "@/lib/overlay";
import {
  getCountUpProgress,
  getSubscribeClickFrame,
} from "@/lib/overlay-animation";
import { getPreset } from "@/presets";
import { OverlayCardView } from "@/remotion/SceneOverlayCard";
import type { ChannelPreset, SceneOverlayCard } from "@/types/episode";

const FPS = 30;
const DURATION = 150;
const history = getPreset("history-16-9");
const gastronomy = getPreset("gastronomy-16-9");
const shorts = getPreset("explainer-shorts-9-16");

function render(
  card: SceneOverlayCard,
  frame: number,
  preset: ChannelPreset = history,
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

describe("νέοι τύποι καρτών", () => {
  it("οι 4 κάρτες του Milestone 3 μένουν, μαζί με fact-callout και end-screen-cta", () => {
    expect(OVERLAY_TYPES).toEqual([
      "none",
      "title-card",
      "lower-third",
      "ingredients",
      "step-badge",
      "fact-callout",
      "end-screen-cta",
    ]);
    expect(Object.keys(OVERLAY_LABELS).sort()).toEqual([...OVERLAY_TYPES].sort());
  });

  it("fact-callout χρειάζεται το ίδιο το στοιχείο· το badge είναι προαιρετικό", () => {
    expect(
      normalizeOverlayCard({ type: "fact-callout", subheading: "Ήξερες ότι;" }),
    ).toBeUndefined();
    expect(
      normalizeOverlayCard({ type: "fact-callout", heading: "  1.200   χρόνια " }),
    ).toEqual({ type: "fact-callout", heading: "1.200 χρόνια", subheading: undefined });
  });

  it("end-screen-cta ισχύει και χωρίς κείμενα: το όνομα έρχεται από το κανάλι", () => {
    expect(normalizeOverlayCard({ type: "end-screen-cta" })).toEqual({
      type: "end-screen-cta",
      heading: undefined,
      subheading: undefined,
    });
  });

  it("ο τίτλος του placeholder κρύβεται κάτω από κάθε κάρτα εκτός από το badge", () => {
    expect(showsPlaceholderTitle(undefined)).toBe(true);
    expect(showsPlaceholderTitle({ type: "step-badge", heading: "Βήμα 1" })).toBe(true);
    for (const type of [
      "title-card",
      "lower-third",
      "ingredients",
      "fact-callout",
      "end-screen-cta",
    ] as const) {
      expect(showsPlaceholderTitle({ type, heading: "x" }), type).toBe(false);
    }
  });
});

describe("count-up αριθμών", () => {
  it.each([
    ["1.200 χρόνια ιστορίας", 1200, 0, true, " χρόνια ιστορίας"],
    ["2,5 εκατομμύρια επισκέπτες", 2.5, 1, false, " εκατομμύρια επισκέπτες"],
    ["180°C για 45 λεπτά", 180, 0, false, "°C για 45 λεπτά"],
    ["50% λιγότερη ζάχαρη", 50, 0, false, "% λιγότερη ζάχαρη"],
    ["1453", 1453, 0, false, ""],
  ])("«%s»", (text, value, decimals, grouped, rest) => {
    const number = parseLeadingNumber(text)!;
    expect(number).toEqual({ value, decimals, grouped, rest });
    // Στο τέλος του count-up το κείμενο είναι ακριβώς όπως γράφτηκε.
    expect(formatCountUp(number, 1)).toBe(text);
  });

  it("ελληνική μορφή σε κάθε ενδιάμεσο σημείο", () => {
    const thousands = parseLeadingNumber("1.200 χρόνια")!;
    expect(formatCountUp(thousands, 0)).toBe("0 χρόνια");
    expect(formatCountUp(thousands, 0.5)).toBe("600 χρόνια");
    expect(formatCountUp(parseLeadingNumber("12.500 λέξεις")!, 0.5)).toBe(
      "6.250 λέξεις",
    );
    expect(formatCountUp(parseLeadingNumber("2,5 εκατ.")!, 0)).toBe("0,0 εκατ.");
  });

  it("μόνο αριθμός στην αρχή που στέκεται μόνος του", () => {
    expect(parseLeadingNumber("1/3 του πληθυσμού")).toBeNull();
    expect(parseLeadingNumber("3D εκτύπωση")).toBeNull();
    expect(parseLeadingNumber("Το 1821")).toBeNull();
    expect(parseLeadingNumber("«Μολὼν λαβέ»")).toBeNull();
  });

  it("μετρά γρήγορα και φρενάρει ομαλά στο τέλος", () => {
    // Ξεκινά αφού φανεί το κείμενο (frame 10) και κρατά 1,2 δευτ.
    expect(getCountUpProgress(12)).toBe(0);
    expect(getCountUpProgress(30)).toBeGreaterThan(0.85);
    expect(getCountUpProgress(47)).toBeLessThan(1);
    expect(getCountUpProgress(48)).toBe(1);
  });
});

describe("fact-callout", () => {
  const card: SceneOverlayCard = {
    type: "fact-callout",
    heading: "1.200 χρόνια ιστορίας",
    subheading: "Ήξερες ότι;",
  };

  it("wipe αποκάλυψη, μπάρα έμφασης που μεγαλώνει, badge και count-up", () => {
    const start = render(card, 0);
    expect(start).toContain('data-overlay="fact-callout"');
    expect(start).toContain("clip-path:inset(0 100% 0 0");
    expect(start).toContain('data-accent-bar="0.000"');
    expect(start).toContain('data-count-up="0.000"');
    expect(start).toContain("Ήξερες ότι;");

    const settled = render(card, 60);
    const hidden = Number(/clip-path:inset\(0 ([\d.e-]+)% 0 0/.exec(settled)![1]);
    expect(hidden).toBeLessThan(0.1);
    expect(Number(/data-accent-bar="([\d.]+)"/.exec(settled)![1])).toBeGreaterThan(0.99);
    expect(settled).toContain('data-count-up="1.000"');
    expect(settled).toContain(">1.200<");
    expect(settled).toContain(" χρόνια ιστορίας");
  });

  it("φράση χωρίς αριθμό: χωρίς count-up, με τη γραμματοσειρά τίτλων", () => {
    const html = render(
      { type: "fact-callout", heading: "«Μολὼν λαβέ»", subheading: "Λεωνίδας" },
      40,
    );
    expect(html).not.toContain("data-count-up");
    expect(html).toContain("«Μολὼν λαβέ»");
    expect(html).toContain("Noto Serif Display Variable");
  });

  it("σβήνει πριν το crossfade, όπως όλες οι κάρτες", () => {
    const opacity = (frame: number) =>
      Number(/opacity:([\d.e-]+)/.exec(render(card, frame))?.[1]);
    expect(opacity(60)).toBe(1);
    expect(opacity(DURATION)).toBe(0);
  });

  it("στα 9:16 μένει πάνω, μακριά από υπότιτλους και κουμπιά", () => {
    const html = render(card, 30, shorts);
    expect(html).toContain("top:12%");
    expect(html).toContain("right:9%");
  });
});

describe("end-screen-cta", () => {
  const card: SceneOverlayCard = {
    type: "end-screen-cta",
    heading: "Κάνε εγγραφή για περισσότερους μύθους",
    subheading: "Ο μύθος του Προμηθέα",
  };

  it("όνομα και αρχικά του καναλιού από το preset", () => {
    expect(history.channelName).toBe("Ιστορία & Μυθολογία");
    const html = render(card, 60);
    expect(html).toContain('data-overlay="end-screen-cta"');
    expect(html).toContain("Ιστορία &amp; Μυθολογία");
    expect(html).toContain(">ΙΜ<");
    expect(html).toContain("Κάνε εγγραφή για περισσότερους μύθους");
  });

  it("το κουμπί «πατιέται» και γίνεται «Εγγράφηκες», μετά φαίνεται το επόμενο βίντεο", () => {
    const click = getSubscribeClickFrame(DURATION, FPS);
    const before = render(card, click - 1);
    expect(before).toContain('data-subscribed="false"');
    expect(before).toContain("Εγγραφή");
    const after = render(card, click + 1);
    expect(after).toContain('data-subscribed="true"');
    expect(after).toContain("Εγγράφηκες");
    expect(after).toContain("Επόμενο: </span>Ο μύθος του Προμηθέα");
  });

  it("το δαχτυλίδι γύρω από το avatar σχεδιάζεται σταδιακά", () => {
    const ring = (frame: number) =>
      Number(/data-ring="([\d.]+)"/.exec(render(card, frame))![1]);
    expect(ring(0)).toBe(0);
    expect(ring(10)).toBeGreaterThan(0.3);
    expect(ring(40)).toBeGreaterThan(0.99);
  });

  it("χωρίς κείμενα: προεπιλεγμένη προτροπή και κανένα «Επόμενο»", () => {
    const html = render({ type: "end-screen-cta" }, 60, gastronomy);
    expect(html).toContain("Ελληνική Γαστρονομία");
    expect(html).toContain("Κάνε εγγραφή για περισσότερα βίντεο");
    expect(html).not.toContain("Επόμενο");
  });

  it("custom preset χωρίς όνομα καναλιού: το όνομα του preset", () => {
    const custom = { ...history, id: "custom-x", name: "Άγιον Όρος", channelName: "" };
    const html = render({ type: "end-screen-cta" }, 60, custom);
    expect(html).toContain("Άγιον Όρος");
    expect(html).toContain(">ΑΟ<");
  });

  it("το «κλικ» πέφτει πάντα μέσα στη σκηνή, μεταξύ 0,8 και 1,6 δευτ.", () => {
    expect(getSubscribeClickFrame(30, FPS)).toBe(24);
    expect(getSubscribeClickFrame(90, FPS)).toBe(31);
    expect(getSubscribeClickFrame(600, FPS)).toBe(48);
  });

  it("αρχικά χωρίς τόνους και χωρίς σύμβολα", () => {
    expect(getChannelInitials("Ελληνική Γαστρονομία")).toBe("ΕΓ");
    expect(getChannelInitials("Explainers & Trivia")).toBe("ET");
    expect(getChannelInitials("Ώρα για παραμύθι")).toBe("ΩΓ");
    expect(getChannelInitials("Ἱστορίαι")).toBe("Ι");
  });
});

describe("Idea-to-Production: οι νέες κάρτες στο EpisodePack", () => {
  it("το LLM schema και το JSON Schema δέχονται fact-callout και end-screen-cta", () => {
    const schema = JSON.stringify(getEpisodePackJsonSchema());
    expect(schema).toContain("fact-callout");
    expect(schema).toContain("end-screen-cta");
    const overlay = { heading: "", subheading: "", items: [] };
    expect(
      episodePackLlmSchema.safeParse({
        title: "t",
        scenes: [
          {
            title: "",
            narrationText: "x",
            ttsText: "",
            imagePrompt: "",
            motionType: "zoom-in",
            overlayCard: { type: "end-screen-cta", ...overlay },
          },
        ],
        seo: {
          youtubeTitles: [],
          description: "",
          tags: [],
          thumbnailPrompt: "",
          blogArticleMarkdown: "",
        },
      }).success,
    ).toBe(true);
  });

  it("οι οδηγίες ζητούν fact-callout και κάρτα κλεισίματος στην τελευταία σκηνή", () => {
    const { system } = buildEpisodePackPrompt({
      idea: "Ο Ίκαρος",
      preset: history,
      sceneCount: 6,
    });
    expect(system).toContain('"fact-callout"');
    expect(system).toContain('The last scene uses "end-screen-cta"');
    const recipe = buildEpisodePackPrompt({
      idea: "Γεμιστά",
      preset: gastronomy,
      sceneCount: 6,
    }).system;
    expect(recipe).toContain("secret of success");
    // Οι οδηγίες του Milestone 3 μένουν.
    expect(recipe).toContain('"ingredients"');
    expect(recipe).toContain('"step-badge"');
  });

  it("κανονικοποιεί τις νέες κάρτες από επικολλημένο JSON", () => {
    const pack = normalizeEpisodePack(
      {
        title: "Ίκαρος",
        scenes: [
          {
            narrationText: "Πέταξε ψηλά.",
            overlayCard: { type: "fact-callout", heading: " 1.200  χρόνια ", subheading: "Ήξερες ότι;" },
          },
          {
            narrationText: "Κάνε εγγραφή.",
            overlayCard: { type: "end-screen-cta", heading: "", subheading: "" },
          },
        ],
      },
      history,
      [],
    );
    expect(pack.scenes[0].overlayCard).toEqual({
      type: "fact-callout",
      heading: "1.200 χρόνια",
      subheading: "Ήξερες ότι;",
    });
    expect(pack.scenes[1].overlayCard?.type).toBe("end-screen-cta");
  });
});
