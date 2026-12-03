import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HelpGuideContext, HelpPopover } from "@/components/studio/HelpPopover";
import { UserGuideContent } from "@/components/studio/UserGuideDrawer";
import {
  getHelpTopic,
  groupHelpTopics,
  HELP_CATEGORIES,
  HELP_TOPIC_IDS,
  HELP_TOPICS,
  normalizeHelpText,
  placePopover,
  POPOVER_MARGIN,
  searchHelpTopics,
  type HelpTopicId,
} from "@/lib/help-content";

const SPEC_IDS = [
  "presets-logo",
  "idea-recipe-url",
  "visual-dictionary",
  "pronunciation-dictionary",
  "scene-cards",
  "batch-audio",
  "music-sfx",
  "video-style",
  "thumbnail-studio",
  "preflight-export",
  "episode-library",
];

describe("περιεχόμενο βοήθειας", () => {
  it("όλα τα θέματα του spec, μία φορά το καθένα", () => {
    expect([...HELP_TOPIC_IDS].sort()).toEqual([...SPEC_IDS].sort());
    expect(HELP_TOPICS.map((topic) => topic.id).sort()).toEqual([...SPEC_IDS].sort());
  });

  it.each(HELP_TOPICS.map((topic) => [topic.id, topic] as const))(
    "%s: χωρίς κενά πεδία, με βήματα και έγκυρο στάδιο",
    (_id, topic) => {
      expect(topic.title.trim()).not.toBe("");
      expect(topic.summary.trim().length).toBeGreaterThan(20);
      expect(topic.steps.length).toBeGreaterThanOrEqual(3);
      for (const step of topic.steps) expect(step.trim().length).toBeGreaterThan(10);
      if (topic.tip !== undefined) expect(topic.tip.trim().length).toBeGreaterThan(10);
      expect(HELP_CATEGORIES.map((category) => category.id)).toContain(topic.category);
      // Ελληνικό κείμενο, όχι placeholder.
      expect(topic.summary).toMatch(/[α-ω]/u);
      expect(`${topic.title} ${topic.summary}`).not.toMatch(/TODO|lorem/i);
    },
  );

  it("κάθε στάδιο παραγωγής έχει τουλάχιστον ένα θέμα", () => {
    expect(HELP_CATEGORIES.map((category) => category.title)).toEqual([
      "1. Ρύθμιση & Presets",
      "2. Δημιουργία & Σενάριο",
      "3. Ήχος & Στυλ",
      "4. Έλεγχος, Thumbnail & Export",
    ]);
    for (const category of HELP_CATEGORIES) {
      expect(HELP_TOPICS.some((topic) => topic.category === category.id), category.id).toBe(true);
    }
  });

  it.each([
    ["presets-logo", ["PNG", "WebP", "SVG", "αδιαφάνεια", "Duplicate"]],
    ["idea-recipe-url", ["JSON-LD", "HTML", "Master Prompt", "1-Click"]],
    ["visual-dictionary", ["Midjourney", "κλίση"]],
    ["pronunciation-dictionary", ["γρ.", "°C", "παύση"]],
    ["scene-cards", ["Intro bumper", "Υλικά", "Badge βήματος", "Fact callout", "Κάρτα κλεισίματος", "Zoom In"]],
    ["batch-audio", ["Generate All Audio", "παλιό ήχο"]],
    ["music-sfx", ["Music Pool", "ducking", "Ήχο μετάβασης"]],
    ["video-style", ["Pop Karaoke", "ντετερμινιστικά", "μπάρα προόδου", "υδατογράφημα"]],
    ["thumbnail-studio", ["1280×720", "JPG", "SEO"]],
    ["preflight-export", ["Export MP4", "Export Anyway"]],
    ["episode-library", ["Auto-save", "Duplicate", "Διαγραφή"]],
  ] as [HelpTopicId, string[]][])("%s καλύπτει τα βασικά του", (id, phrases) => {
    const topic = getHelpTopic(id);
    const text = normalizeHelpText([topic.title, topic.summary, ...topic.steps, topic.tip ?? ""].join(" "));
    for (const phrase of phrases) expect(text, phrase).toContain(normalizeHelpText(phrase));
  });

  it("άγνωστο θέμα: σφάλμα", () => {
    expect(() => getHelpTopic("nope" as HelpTopicId)).toThrow();
  });
});

describe("αναζήτηση στον οδηγό", () => {
  const ids = (query: string) => searchHelpTopics(query).map((topic) => topic.id);

  it("κενή αναζήτηση: όλα τα θέματα", () => {
    expect(ids("")).toHaveLength(HELP_TOPICS.length);
    expect(ids("   ")).toHaveLength(HELP_TOPICS.length);
  });

  it("χωρίς τόνους και κεφαλαία", () => {
    expect(ids("λογοτυπο")).toContain("presets-logo");
    expect(ids("ΛΟΓΌΤΥΠΟ")).toContain("presets-logo");
    expect(ids("ΣΥΝΤΑΓΗΣ")).toContain("idea-recipe-url");
    expect(ids("ξινομυζηθρα")).toEqual(["visual-dictionary"]);
  });

  it("ψάχνει σε βήματα και tips, όχι μόνο στους τίτλους", () => {
    // «headless Chrome» υπάρχει μόνο στο tip της εξαγωγής.
    expect(ids("headless chrome")).toEqual(["preflight-export"]);
    // «ακρόαση» υπάρχει μόνο σε βήμα της μουσικής.
    expect(ids("ακρόαση")).toEqual(["music-sfx"]);
  });

  it("πολλές λέξεις: πρέπει να υπάρχουν όλες", () => {
    expect(ids("ducking μουσική")).toEqual(["music-sfx"]);
    expect(ids("ducking λογότυπο")).toEqual([]);
  });

  it("χωρίς αποτέλεσμα: κενή λίστα", () => {
    expect(ids("κβαντική φυσική")).toEqual([]);
  });

  it("ομαδοποίηση με τη σειρά των σταδίων, χωρίς άδεια στάδια", () => {
    const all = groupHelpTopics(HELP_TOPICS);
    expect(all.map((group) => group.category.id)).toEqual(["setup", "create", "sound-style", "finish"]);
    expect(all.flatMap((group) => group.topics)).toHaveLength(HELP_TOPICS.length);
    const filtered = groupHelpTopics(searchHelpTopics("thumbnail"));
    expect(filtered.map((group) => group.category.id)).not.toContain("setup");
  });
});

describe("θέση του popover (μέσα στην οθόνη)", () => {
  const viewport = { width: 1280, height: 800 };
  const size = { width: 352, height: 300 };
  const anchor = (left: number, top: number) => ({ left, top, width: 28, height: 28 });

  it("κάτω από το κουμπί, στοιχισμένο αριστερά του", () => {
    expect(placePopover(anchor(100, 100), size, viewport)).toMatchObject({ top: 134, left: 100, side: "below" });
  });

  it("κοντά στο κάτω άκρο: από πάνω", () => {
    const place = placePopover(anchor(100, 700), size, viewport);
    expect(place.side).toBe("above");
    expect(place.top).toBe(700 - 6 - 300);
  });

  it("κοντά στο δεξί άκρο: μετακινείται αριστερά ώστε να χωρά", () => {
    const place = placePopover(anchor(1250, 100), size, viewport);
    expect(place.left + size.width).toBeLessThanOrEqual(viewport.width - POPOVER_MARGIN);
  });

  it("σε κινητό (390 px) δεν ξεπερνά ποτέ τις άκρες", () => {
    const phone = { width: 390, height: 844 };
    for (const left of [0, 50, 200, 360]) {
      const place = placePopover(anchor(left, 300), { width: 374, height: 400 }, phone);
      expect(place.left).toBeGreaterThanOrEqual(POPOVER_MARGIN);
      expect(place.left + Math.min(374, phone.width - 2 * POPOVER_MARGIN)).toBeLessThanOrEqual(
        phone.width - POPOVER_MARGIN,
      );
    }
  });

  it("δεν χωρά ούτε πάνω ούτε κάτω: εκεί που υπάρχει περισσότερος χώρος, με όριο ύψους", () => {
    const short = { width: 1280, height: 400 };
    const place = placePopover(anchor(100, 150), { width: 352, height: 900 }, short);
    expect(place.side).toBe("below");
    expect(place.top + place.maxHeight).toBeLessThanOrEqual(short.height - POPOVER_MARGIN);
  });
});

describe("<HelpPopover />", () => {
  const render = (topic: HelpTopicId, openGuide: ((id?: HelpTopicId) => void) | null = null) =>
    renderToStaticMarkup(
      createElement(
        HelpGuideContext.Provider,
        { value: openGuide },
        createElement(HelpPopover, { topic }),
      ),
    );

  it("κουμπί «?» με προσβάσιμο όνομα, που ανοίγει native popover", () => {
    const html = render("presets-logo");
    const topic = getHelpTopic("presets-logo");
    expect(html).toContain(`aria-label="Βοήθεια: ${topic.title.replaceAll("&", "&amp;")}"`);
    const target = /popovertarget="([^"]+)"/i.exec(html)?.[1];
    expect(target).toBeTruthy();
    expect(html).toContain(`id="${target}" popover="auto" role="dialog"`);
    expect(html).toContain('aria-expanded="false"');
  });

  it("Τι κάνει, αριθμημένα βήματα και Tip", () => {
    const topic = getHelpTopic("batch-audio");
    const html = render("batch-audio");
    expect(html).toContain("Τι κάνει");
    expect(html).toContain("Πώς χρησιμοποιείται");
    expect(html.match(/<li>/g)).toHaveLength(topic.steps.length);
    expect(html).toContain("<ol");
    expect(html).toContain("data-help-tip");
  });

  it("«Άνοιγμα πλήρους οδηγού» μόνο όταν υπάρχει ο οδηγός", () => {
    expect(render("music-sfx")).not.toContain("Άνοιγμα πλήρους οδηγού");
    expect(render("music-sfx", () => undefined)).toContain("Άνοιγμα πλήρους οδηγού");
  });

  it("δύο «?» για το ίδιο θέμα έχουν διαφορετικά ids", () => {
    const html = renderToStaticMarkup(
      createElement("div", null, createElement(HelpPopover, { topic: "scene-cards" }), createElement(HelpPopover, { topic: "scene-cards" })),
    );
    const targets = [...html.matchAll(/popovertarget="([^"]+)"/gi)].map((match) => match[1]);
    expect(new Set(targets).size).toBe(2);
  });
});

describe("Οδηγός Χρήσης", () => {
  const render = (query: string, focusTopic?: HelpTopicId) =>
    renderToStaticMarkup(createElement(UserGuideContent, { query, focusTopic }));

  it("όλα τα θέματα, ομαδοποιημένα στα 4 στάδια με τη σειρά τους", () => {
    const html = render("");
    const stages = [...html.matchAll(/data-guide-stage="([^"]+)"/g)].map((match) => match[1]);
    expect(stages).toEqual(["setup", "create", "sound-style", "finish"]);
    expect([...html.matchAll(/data-guide-topic="/g)]).toHaveLength(HELP_TOPICS.length);
    for (const category of HELP_CATEGORIES) {
      expect(html).toContain(category.title.replaceAll("&", "&amp;"));
    }
  });

  it("η αναζήτηση φιλτράρει τα θέματα και κρύβει τα άδεια στάδια", () => {
    const html = render("συνταγή");
    const topics = [...html.matchAll(/data-guide-topic="([^"]+)"/g)].map((match) => match[1]);
    expect(topics).toEqual(searchHelpTopics("συνταγή").map((topic) => topic.id));
    expect(topics).toContain("idea-recipe-url");
    expect(html).not.toContain('data-guide-stage="finish"');
  });

  it("χωρίς αποτελέσματα: μήνυμα", () => {
    expect(render("κβαντική φυσική")).toContain("data-guide-empty");
  });

  it("το θέμα από το «?» είναι εστιασμένο (anchor id και επισήμανση)", () => {
    const html = render("", "thumbnail-studio");
    expect(html).toMatch(/id="guide-topic-thumbnail-studio" tabindex="-1"[^>]*border-accent/);
    expect(html).not.toMatch(/id="guide-topic-batch-audio"[^>]*border-accent/);
  });
});

describe("το «?» υπάρχει δίπλα σε κάθε λειτουργία", () => {
  it("κάθε θέμα χρησιμοποιείται τουλάχιστον μία φορά στο UI του Studio", async () => {
    const dir = path.join(import.meta.dirname, "..", "src", "components", "studio");
    const sources = await Promise.all(
      (await readdir(dir)).filter((file) => file.endsWith(".tsx")).map((file) => readFile(path.join(dir, file), "utf8")),
    );
    const code = sources.join("\n");
    for (const id of HELP_TOPIC_IDS) {
      expect(code, id).toMatch(new RegExp(`(?:topic|help)="${id}"`));
    }
    // Και το κουμπί του οδηγού στο header.
    expect(code).toContain("<UserGuideDrawer");
  });
});
