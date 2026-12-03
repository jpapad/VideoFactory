import { describe, expect, it } from "vitest";
import {
  applyPronunciationDictionary,
  findDuplicateRule,
  segmentByPronunciation,
} from "@/lib/pronunciation";
import type { PronunciationRule } from "@/types/pronunciation";

let nextId = 0;
const rule = (
  term: string,
  spokenForm: string,
  options: Partial<Pick<PronunciationRule, "caseSensitive" | "wholeWord">> = {},
): PronunciationRule => ({
  id: `r${nextId++}`,
  term,
  spokenForm,
  caseSensitive: false,
  wholeWord: true,
  ...options,
});

describe("applyPronunciationDictionary", () => {
  it("αντικαθιστά όρους χωρίς να αγγίζει το υπόλοιπο κείμενο", () => {
    const rules = [
      rule("ChatGPT", "Τσατ Τζι Πι Τι"),
      rule("1453", "χίλια τετρακόσια πενήντα τρία"),
    ];
    expect(
      applyPronunciationDictionary("Το ChatGPT ξέρει τι έγινε το 1453.", rules),
    ).toBe(
      "Το Τσατ Τζι Πι Τι ξέρει τι έγινε το χίλια τετρακόσια πενήντα τρία.",
    );
  });

  it("χωρίς κανόνες επιστρέφει το κείμενο ίδιο", () => {
    expect(applyPronunciationDictionary("Καλημέρα!", [])).toBe("Καλημέρα!");
  });

  it("σέβεται τη διάκριση πεζών-κεφαλαίων", () => {
    const sensitive = [rule("AI", "Έι Άι", { caseSensitive: true })];
    expect(applyPronunciationDictionary("AI και ai", sensitive)).toBe(
      "Έι Άι και ai",
    );
    const insensitive = [rule("youtube", "ΓιουΤιούμπ")];
    expect(applyPronunciationDictionary("YouTube, YOUTUBE", insensitive)).toBe(
      "ΓιουΤιούμπ, ΓιουΤιούμπ",
    );
  });

  it("τα όρια λέξης δουλεύουν και με ελληνικά γράμματα", () => {
    // Το \b της JavaScript θα θεωρούσε το «ΑΙ» μέσα σε ελληνική λέξη ως ξεχωριστή λέξη.
    const rules = [rule("ΑΙ", "άλφα γιώτα", { caseSensitive: true })];
    expect(applyPronunciationDictionary("ΚΑΙ ΑΙ ΚΑΙΡΟΣ", rules)).toBe(
      "ΚΑΙ άλφα γιώτα ΚΑΙΡΟΣ",
    );
    expect(applyPronunciationDictionary("ΑΙ1", rules)).toBe("ΑΙ1");
  });

  it("χωρίς wholeWord ταιριάζει και μέσα σε λέξη", () => {
    const rules = [rule("GPT", "Τζι Πι Τι", { wholeWord: false })];
    expect(applyPronunciationDictionary("ChatGPT", rules)).toBe(
      "ChatΤζι Πι Τι",
    );
  });

  it("δεν μπερδεύεται με ειδικούς χαρακτήρες regex όπως η τελεία", () => {
    const rules = [rule("π.Χ.", "προ Χριστού", { caseSensitive: true })];
    expect(applyPronunciationDictionary("Το 490 π.Χ. οι Αθηναίοι", rules)).toBe(
      "Το 490 προ Χριστού οι Αθηναίοι",
    );
    // Η τελεία δεν είναι «οποιοσδήποτε χαρακτήρας».
    expect(applyPronunciationDictionary("πXΧX", rules)).toBe("πXΧX");
  });

  it("κάνει σωστό case folding στα ελληνικά (Σ/σ/ς, τόνοι)", () => {
    const rules = [rule("Άρης", "Ά-ρης")];
    expect(applyPronunciationDictionary("ΆΡΗΣ και άρης", rules)).toBe(
      "Ά-ρης και Ά-ρης",
    );
  });

  it("ο μακρύτερος όρος κερδίζει και το αποτέλεσμα δεν ξαναπερνά από άλλους κανόνες", () => {
    const rules = [
      rule("ChatGPT", "Τσατ Τζι Πι Τι"),
      rule("ChatGPT-4", "Τσατ Τζι Πι Τι τέσσερα"),
      // Αν οι κανόνες εφαρμόζονταν διαδοχικά, το «Τι» θα γινόταν «Ταυ Γιώτα».
      rule("Τι", "Ταυ Γιώτα"),
    ];
    expect(applyPronunciationDictionary("ChatGPT-4 vs ChatGPT", rules)).toBe(
      "Τσατ Τζι Πι Τι τέσσερα vs Τσατ Τζι Πι Τι",
    );
  });

  it("ενοποιεί τους τόνους (NFC) ώστε να ταιριάζουν και αποσυντεθειμένοι χαρακτήρες", () => {
    const decomposed = "Αθηνά"; // «Αθηνά» με ξεχωριστό τόνο
    expect(
      applyPronunciationDictionary(decomposed, [rule("Αθηνά", "Α-θη-νά")]),
    ).toBe("Α-θη-νά");
  });

  it("τα segments κρατούν το αρχικό κείμενο για το preview", () => {
    const segments = segmentByPronunciation("Δες το YouTube!", [
      rule("YouTube", "ΓιουΤιούμπ"),
    ]);
    expect(segments).toEqual([
      { text: "Δες το " },
      expect.objectContaining({ text: "ΓιουΤιούμπ", original: "YouTube" }),
      { text: "!" },
    ]);
  });
});

describe("findDuplicateRule", () => {
  const existing = [rule("AI", "Έι Άι", { caseSensitive: true })];

  it("εντοπίζει τον ίδιο όρο", () => {
    expect(
      findDuplicateRule(existing, { term: "AI", caseSensitive: true }),
    ).toBeDefined();
  });

  it("δύο case-sensitive κανόνες με διαφορετικά κεφαλαία δεν συγκρούονται", () => {
    expect(
      findDuplicateRule(existing, { term: "Ai", caseSensitive: true }),
    ).toBeUndefined();
  });

  it("ένας case-insensitive κανόνας συγκρούεται με όλες τις μορφές", () => {
    expect(
      findDuplicateRule(existing, { term: "ai", caseSensitive: false }),
    ).toBeDefined();
  });

  it("αγνοεί τον εαυτό του στην επεξεργασία", () => {
    expect(
      findDuplicateRule(
        existing,
        { term: "AI", caseSensitive: true },
        existing[0].id,
      ),
    ).toBeUndefined();
  });
});
