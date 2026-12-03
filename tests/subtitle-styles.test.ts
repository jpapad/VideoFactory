import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/color";
import {
  buildKaraokeChunks,
  chunkKaraokeWords,
  findKaraokeFrame,
  getWordWeight,
} from "@/lib/karaoke";
import { getPreset } from "@/presets";
import { KARAOKE_LAYOUTS, SubtitleView } from "@/remotion/SubtitleOverlay";
import type { ChannelPreset, SubtitleStyleId } from "@/types/episode";

const FPS = 30;
const history = getPreset("history-16-9");
const kids = getPreset("kids-16-9");
const shorts = getPreset("explainer-shorts-9-16");

const TEXT =
  "Στην Κρήτη του βασιλιά Μίνωα, ο τεχνίτης Δαίδαλος έχτισε τον Λαβύρινθο. Όταν ο βασιλιάς οργίστηκε μαζί του, τον φυλάκισε εκεί με τον γιο του, τον Ίκαρο.";
const POLYTONIC = "Ἐν ἀρχῇ ἦν ὁ λόγος, καὶ ὁ λόγος ἦν πρὸς τὸν θεόν.";

function render(
  subtitleStyle: SubtitleStyleId,
  frame: number,
  preset: ChannelPreset = history,
  text = TEXT,
): string {
  return renderToStaticMarkup(
    createElement(SubtitleView, {
      text,
      preset,
      subtitleStyle,
      frame,
      fps: FPS,
      speechFrames: 300,
      sceneFrames: 330,
    }),
  );
}

describe("pop-karaoke: ομάδες λέξεων", () => {
  it("2–4 λέξεις ανά ομάδα, όλες οι λέξεις μία φορά και με τη σειρά", () => {
    const chunks = chunkKaraokeWords(TEXT, { maxChars: 22 });
    expect(chunks.flat().join(" ")).toBe(TEXT);
    for (const chunk of chunks) {
      expect(chunk.length).toBeGreaterThanOrEqual(2);
      expect(chunk.length).toBeLessThanOrEqual(4);
    }
  });

  it("δεν περνά ποτέ σε άλλη πρόταση", () => {
    const chunks = chunkKaraokeWords(TEXT, { maxChars: 22 });
    for (const chunk of chunks) {
      for (const word of chunk.slice(0, -1)) expect(word).not.toMatch(/[.!;]$/);
    }
  });

  it("μια λέξη μόνη μόνο όταν είναι ολόκληρη πρόταση· αλλιώς δανείζεται από τη διπλανή", () => {
    expect(chunkKaraokeWords("Ναι! Ο Ίκαρος πέταξε.", { maxChars: 22 })).toEqual(
      [["Ναι!"], ["Ο", "Ίκαρος", "πέταξε."]],
    );
    expect(
      chunkKaraokeWords("Όμως, ο Ίκαρος δεν άκουσε.", { maxChars: 22 }),
    ).toEqual([
      ["Όμως,", "ο"],
      ["Ίκαρος", "δεν", "άκουσε."],
    ]);
    expect(
      chunkKaraokeWords("Τον φυλάκισε εκεί με Ίκαρο.", { maxChars: 22 }),
    ).toEqual([
      ["Τον", "φυλάκισε", "εκεί"],
      ["με", "Ίκαρο."],
    ]);
  });

  it("σέβεται το όριο χαρακτήρων, ώστε να χωρά με μεγάλα γράμματα", () => {
    for (const chunk of chunkKaraokeWords(TEXT, { maxChars: 22 })) {
      expect(chunk.join(" ").length).toBeLessThanOrEqual(22);
    }
  });

  it("κρατά το πολυτονικό ακέραιο", () => {
    const chunks = chunkKaraokeWords(POLYTONIC, { maxChars: 22 });
    expect(chunks.flat().join(" ")).toBe(POLYTONIC);
    expect(chunks.flat()).toContain("ἀρχῇ");
  });
});

describe("pop-karaoke: χρονισμός λέξεων", () => {
  const chunks = buildKaraokeChunks({
    text: TEXT,
    speechFrames: 300,
    sceneFrames: 330,
    maxChars: 22,
  });
  const words = chunks.flatMap((chunk) => chunk.words);

  it("συνεχόμενες λέξεις χωρίς κενά, από το 0 ως το τέλος της σκηνής", () => {
    expect(words[0].startFrame).toBe(0);
    for (let i = 1; i < words.length; i++) {
      expect(words[i].startFrame).toBe(words[i - 1].endFrame);
    }
    expect(words.at(-1)!.endFrame).toBe(330);
    // Ο λόγος τελειώνει μέσα στα speechFrames· μετά μένει η τελευταία λέξη.
    expect(words.at(-2)!.endFrame).toBeLessThanOrEqual(300);
    for (const chunk of chunks) {
      expect(chunk.startFrame).toBe(chunk.words[0].startFrame);
      expect(chunk.endFrame).toBe(chunk.words.at(-1)!.endFrame);
    }
  });

  it("αναλογικά με το μήκος της λέξης και τις παύσεις της στίξης", () => {
    const frames = (text: string) => {
      const word = words.find((w) => w.text === text)!;
      return word.endFrame - word.startFrame;
    };
    expect(frames("οργίστηκε")).toBeGreaterThan(frames("ο"));
    expect(getWordWeight("Λαβύρινθο.")).toBeGreaterThan(
      getWordWeight("Λαβύρινθο,"),
    );
    expect(getWordWeight("Λαβύρινθο,")).toBeGreaterThan(
      getWordWeight("Λαβύρινθο"),
    );
    // Η τελεία δίνει χρόνο για την παύση της φωνής.
    expect(frames("Λαβύρινθο.")).toBeGreaterThan(frames("οργίστηκε"));
  });

  it("ακολουθεί τη διάρκεια του ήχου: διπλάσια διάρκεια, διπλάσιοι χρόνοι", () => {
    const slow = buildKaraokeChunks({
      text: TEXT,
      speechFrames: 600,
      sceneFrames: 630,
      maxChars: 22,
    }).flatMap((chunk) => chunk.words);
    for (let i = 0; i < words.length; i++) {
      expect(Math.abs(slow[i].startFrame - 2 * words[i].startFrame)).toBeLessThanOrEqual(1);
    }
  });

  it("βρίσκει την ενεργή λέξη σε κάθε frame", () => {
    const target = words[5];
    const found = findKaraokeFrame(chunks, target.startFrame);
    expect(found?.chunk.words[found.activeIndex]).toEqual(target);
    expect(findKaraokeFrame(chunks, -1)).toBeNull();
    expect(findKaraokeFrame(chunks, 330)).toBeNull();
  });

  it("κενό κείμενο: καμία ομάδα", () => {
    expect(
      buildKaraokeChunks({
        text: "  ",
        speechFrames: 90,
        sceneFrames: 90,
        maxChars: 22,
      }),
    ).toEqual([]);
  });
});

describe("SubtitleView: τα 4 στυλ", () => {
  it("pop-karaoke: 2–4 λέξεις, η ενεργή λέξη με το χρώμα έμφασης", () => {
    const html = render("pop-karaoke", 100, shorts);
    expect(html).toContain('data-subtitle-style="pop-karaoke"');
    const chunk = /data-chunk="([^"]+)"/.exec(html)![1];
    const count = chunk.split(" ").length;
    expect(count).toBeGreaterThanOrEqual(2);
    expect(count).toBeLessThanOrEqual(4);
    expect(html.match(/data-word-active="true"/g)).toHaveLength(1);
    const active = /data-word-active="true" style="[^"]*?color:(#[0-9A-Fa-f]{6})/.exec(html);
    expect(active?.[1]).toBe(shorts.theme.accentColor);
    // Έντονο περίγραμμα και σκιά.
    expect(html).toContain("-webkit-text-stroke");
    expect(html).toContain("paint-order:stroke fill");
  });

  it("pop-karaoke στα 9:16: έξω από την κάτω και τη δεξιά dead zone", () => {
    const area = KARAOKE_LAYOUTS["9:16"].area;
    expect(parseFloat(String(area.bottom))).toBeGreaterThanOrEqual(20);
    expect(parseFloat(String(area.right))).toBeGreaterThanOrEqual(15);
    const html = render("pop-karaoke", 100, shorts);
    expect(html).toContain(`right:${area.right}`);
    expect(html).toContain(`bottom:${area.bottom}`);
  });

  it("pop-karaoke: η ομάδα «σκάει» στην είσοδο και η ενεργή λέξη μεγαλώνει", () => {
    const chunks = buildKaraokeChunks({
      text: TEXT,
      speechFrames: 300,
      sceneFrames: 330,
      maxChars: KARAOKE_LAYOUTS["9:16"].maxChars,
    });
    const second = chunks[1];
    const scaleOf = (html: string) =>
      Number(/transform:scale\(([\d.]+)\)/.exec(html)?.[1]);
    expect(scaleOf(render("pop-karaoke", second.startFrame, shorts))).toBeLessThan(0.85);
    expect(scaleOf(render("pop-karaoke", second.startFrame + 12, shorts))).toBeGreaterThan(0.97);
    const active = render("pop-karaoke", second.words[0].startFrame + 4, shorts);
    expect(active).toMatch(/data-word-active="true" style="[^"]*scale\(1\.08\)/);
  });

  it("cinematic-box: σκούρο ημιδιαφανές πλαίσιο, λεπτό περίγραμμα έμφασης, ομαλό fade-in", () => {
    const html = render("cinematic-box", 20);
    expect(html).toContain('data-subtitle-style="cinematic-box"');
    expect(html).toContain(`solid ${history.theme.accentColor}CC`);
    expect(html).toContain(`background-color:${history.theme.backgroundColor}CC`);
    const opacity = (frame: number) =>
      Number(/;opacity:([\d.e-]+)/.exec(render("cinematic-box", frame))?.[1]);
    expect(opacity(0)).toBe(0);
    expect(opacity(4)).toBeGreaterThan(0.3);
    expect(opacity(4)).toBeLessThan(1);
    expect(opacity(12)).toBe(1);
  });

  it("cinematic-box σε ανοιχτό κανάλι: το πλαίσιο μένει σκούρο και το κείμενο ευανάγνωστο", () => {
    const html = render("cinematic-box", 30, kids);
    expect(html).toContain("background-color:#0F1115CC");
    const color = /;color:(#[0-9A-Fa-f]{6})/.exec(html)![1];
    expect(contrastRatio(color, "#0F1115")).toBeGreaterThanOrEqual(7);
  });

  it("storybook-pill: στρογγυλεμένη ζεστή κάρτα με μεγάλα γράμματα", () => {
    const html = render("storybook-pill", 30, kids);
    expect(html).toContain("border-radius:0.9em");
    expect(html).toContain(`background-color:${kids.theme.backgroundColor}`);
    expect(html).toContain("box-shadow");
    expect(html).toContain("font-size:59px");
    // Σε σκούρο κανάλι η κάρτα μένει ζεστή και ανοιχτή.
    const dark = render("storybook-pill", 30, history);
    expect(dark).toContain("background-color:#FFF4E2");
    const color = /;color:(#[0-9A-Fa-f]{6})/.exec(dark)![1];
    expect(contrastRatio(color, "#FFF4E2")).toBeGreaterThanOrEqual(7);
  });

  it("minimal-editorial: λευκό κείμενο με σκιά, χωρίς πλαίσιο", () => {
    const html = render("minimal-editorial", 30);
    expect(html).toContain("color:#FFFFFF");
    expect(html).toContain("text-shadow");
    expect(html).not.toContain("background-color");
    expect(html).not.toContain("border:");
  });

  it.each(["cinematic-box", "pop-karaoke", "storybook-pill", "minimal-editorial"] as const)(
    "%s: ελληνικά και πολυτονικά αυτούσια, με lang=el",
    (style) => {
      const html = render(style, 2, shorts, POLYTONIC);
      expect(html).toContain('lang="el"');
      expect(html).toContain("Ἐν");
      expect(html).toContain("ἀρχῇ");
    },
  );

  it("χωρίς κείμενο ή μετά το τέλος της σκηνής δεν δείχνει τίποτα", () => {
    expect(render("cinematic-box", 400)).toBe("");
    expect(render("pop-karaoke", 400)).toBe("");
    expect(render("storybook-pill", 10, history, "")).toBe("");
  });
});
