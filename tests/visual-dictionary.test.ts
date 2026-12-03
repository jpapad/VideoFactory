import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as GENERATE } from "@/app/api/episode/generate/route";
import { DELETE, GET, POST } from "@/app/api/visual-dictionary/route";
import {
  buildEpisodePackPrompt,
  buildMasterPrompt,
  getPromptVisualTerms,
} from "@/lib/episode-pack";
import type { RecipeData } from "@/lib/recipe";
import {
  findDuplicateVisualTerm,
  findVisualTerms,
  stemOf,
  normalizeForMatch,
} from "@/lib/visual-dictionary";
import { getPreset } from "@/presets";
import type { VisualTerm } from "@/types/visual-dictionary";
import {
  claudeStream,
  foreignRequests,
  localRequest,
  setupTempProject,
  stubFetch,
} from "./helpers";

const project = setupTempProject();
const SEED_FILE = path.join(import.meta.dirname, "..", "data", "visual-dictionary.json");
const gastronomy = getPreset("gastronomy-16-9");

beforeAll(async () => {
  await mkdir(path.join(project.root(), "data"), { recursive: true });
  await copyFile(SEED_FILE, path.join(project.root(), "data", "visual-dictionary.json"));
});

/** Τα αρχικά όροι του λεξικού, όπως έρχονται με την εφαρμογή. */
const SEEDS = async () =>
  (JSON.parse(await readFile(SEED_FILE, "utf8")) as { terms: VisualTerm[] }).terms;

const SPEC: [string, string][] = [
  ["ξινομυζήθρα", "creamy, slightly crumbly snow-white fresh Greek sheep's milk cheese"],
  ["ντάκος", "round rustic Cretan dark barley rusk bread"],
  ["καβουρμάς", "traditional Greek slow-cooked spiced cured beef chunks with rendered fat"],
  ["τραχανάς", "traditional Greek sun-dried fermented wheat and sour milk pasta pebbles"],
  ["φύλλο κρούστας", "paper-thin golden crispy Greek phyllo pastry layers"],
  ["τσιγαρίζω", "sautéing finely chopped aromatics in shimmering olive oil inside a heavy pan"],
];

describe("αρχικό λεξικό (data/visual-dictionary.json)", () => {
  it("έχει τους όρους του spec με τις ακριβείς περιγραφές· ο ντάκος και ως «παξιμάδι»", async () => {
    const terms = await SEEDS();
    for (const [term, description] of SPEC) {
      expect(terms.find((item) => item.term === term)?.description, term).toBe(description);
    }
    expect(terms.find((item) => item.term === "ντάκος")?.aliases).toEqual(["παξιμάδι"]);
  });
});

describe("αναγνώριση όρων σε κάθε κλίση", () => {
  it("θέμα λέξης χωρίς τόνους και καταλήξεις", () => {
    expect(normalizeForMatch("Ντάκος")).toBe("ντακοσ");
    expect(stemOf("τσιγαριζω")).toBe("τσιγαριζ");
    expect(stemOf("κρουστασ")).toBe("κρουστ");
    expect(stemOf("φυλλο")).toBe("φυλλ");
  });

  it.each([
    ["Ντάκοι με ντομάτα", "ντάκος"],
    ["δύο ΝΤΑΚΟΥΣ", "ντάκος"],
    ["κρίθινα παξιμάδια", "ντάκος"],
    ["με λίγη ξινομυζήθρα Κρήτης", "ξινομυζήθρα"],
    ["σοσ ξινομυζήθρας", "ξινομυζήθρα"],
    ["σούπα με τραχανά", "τραχανάς"],
    ["αυγά με καβουρμά", "καβουρμάς"],
    ["στρώνουμε 4 φύλλα κρούστας", "φύλλο κρούστας"],
    ["τσιγαρίζουμε το κρεμμύδι", "τσιγαρίζω"],
    ["Τσιγαρίζεις τα μυρωδικά", "τσιγαρίζω"],
  ])("«%s» -> %s", async (text, term) => {
    expect(findVisualTerms(text, await SEEDS()).map((item) => item.term)).toContain(term);
  });

  it.each([
    "φύλλα αμπελιού χωρίς κρούστα... όχι, φύλλα μόνο",
    "μια κρουστάδα με λαχανικά",
    "Ντακότα, ΗΠΑ",
    "τραπέζι με ψωμί και τυρί",
  ])("χωρίς ψεύτικο ταίριασμα: «%s»", async (text) => {
    expect(findVisualTerms(text, await SEEDS())).toEqual([]);
  });

  it("με τη σειρά που εμφανίζονται στο κείμενο, χωρίς διπλούς", async () => {
    const found = findVisualTerms(
      "Τσιγαρίζουμε, μετά ντάκος με ξινομυζήθρα και πάλι παξιμάδι",
      await SEEDS(),
    );
    expect(found.map((item) => item.term)).toEqual(["τσιγαρίζω", "ντάκος", "ξινομυζήθρα"]);
  });

  it("διπλοί όροι: χωρίς διάκριση τόνων και πεζών-κεφαλαίων, και στις άλλες ονομασίες", async () => {
    const terms = await SEEDS();
    expect(findDuplicateVisualTerm(terms, { term: "ΝΤΑΚΟΣ", aliases: [] })?.existing.term).toBe("ντάκος");
    expect(findDuplicateVisualTerm(terms, { term: "κουκουβάγια", aliases: ["Παξιμάδι"] })?.name).toBe("Παξιμάδι");
    expect(findDuplicateVisualTerm(terms, { term: "κουκουβάγια", aliases: [] })).toBeUndefined();
  });
});

describe("/api/visual-dictionary", () => {
  const list = async () =>
    ((await (await GET(localRequest("/api/visual-dictionary"))).json()) as { terms: VisualTerm[] }).terms;
  const create = (json: unknown) =>
    POST(localRequest("/api/visual-dictionary", { method: "POST", json }));

  it("GET: οι αρχικοί όροι", async () => {
    const terms = await list();
    expect(terms.map((item) => item.term)).toEqual(expect.arrayContaining(SPEC.map(([term]) => term)));
  });

  it("POST: νέος όρος (201), καθαρά κενά και εισαγωγικά, και αποθήκευση στο αρχείο", async () => {
    const response = await create({
      term: "  κουκουβάγια ",
      aliases: ["κούκος"],
      description: 'Cretan dakos salad:\n "barley rusk" topped with tomato',
    });
    expect(response.status).toBe(201);
    const { term } = (await response.json()) as { term: VisualTerm };
    expect(term).toMatchObject({
      term: "κουκουβάγια",
      aliases: ["κούκος"],
      description: "Cretan dakos salad: 'barley rusk' topped with tomato",
    });
    const file = JSON.parse(
      await readFile(path.join(project.root(), "data", "visual-dictionary.json"), "utf8"),
    ) as { terms: VisualTerm[] };
    expect(file.terms.at(-1)).toEqual(term);
  });

  it("POST: διπλός όρος ή ονομασία -> 409", async () => {
    expect((await create({ term: "Ντάκος", description: "x" })).status).toBe(409);
    expect((await create({ term: "νέο", aliases: ["ΚΟΥΚΟΣ"], description: "x" })).status).toBe(409);
  });

  it.each([
    ["κενός όρος", { term: " ", description: "x" }],
    ["χωρίς περιγραφή", { term: "μαλοτήρα" }],
    ["πολύ μεγάλη περιγραφή", { term: "μαλοτήρα", description: "x".repeat(301) }],
    ["πάρα πολλές ονομασίες", { term: "μαλοτήρα", aliases: Array.from({ length: 11 }, (_, i) => `ό${i}`), description: "x" }],
  ])("POST: %s -> 400", async (_label, json) => {
    expect((await create(json)).status).toBe(400);
  });

  it("DELETE: σβήνει (200), δεύτερη φορά 404, άκυρο id 400", async () => {
    const id = (await list()).find((item) => item.term === "κουκουβάγια")!.id;
    const remove = (query: string) =>
      DELETE(localRequest(`/api/visual-dictionary?${query}`, { method: "DELETE" }));
    expect((await remove(`id=${id}`)).status).toBe(200);
    expect((await list()).some((item) => item.id === id)).toBe(false);
    expect((await remove(`id=${id}`)).status).toBe(404);
    expect((await remove("id=../data")).status).toBe(400);
    expect((await remove("")).status).toBe(400);
  });

  it.each(foreignRequests("/api/visual-dictionary"))("GET, %s: 403", async (_label, make) => {
    expect((await GET(make())).status).toBe(403);
  });
  it.each(foreignRequests("/api/visual-dictionary", { method: "POST", json: { term: "α", description: "β" } }))(
    "POST, %s: 403",
    async (_label, make) => {
      expect((await POST(make())).status).toBe(403);
    },
  );
});

describe("Εικαστικό Λεξικό στο prompt", () => {
  const RECIPE: RecipeData = {
    title: "Κρητικός ντάκος",
    description: "",
    ingredients: ["2 κρίθινα παξιμάδια", "200 γρ. ξινομυζήθρα", "2 ντομάτες"],
    instructions: ["Βρέχουμε ελαφρά τα παξιμάδια.", "Τσιγαρίζουμε τα κρεμμύδια."],
    prepTime: "",
    cookTime: "",
    yield: "",
    region: "",
    imageUrl: "",
    sourceUrl: "https://syntages.example.gr/dakos",
    source: "json-ld",
  };

  it("οι όροι της ιδέας μπαίνουν στο Master Prompt με την ακριβή αγγλική περιγραφή", async () => {
    const prompt = buildMasterPrompt({
      idea: "Ντάκος με ξινομυζήθρα",
      preset: gastronomy,
      sceneCount: 5,
      visualDictionary: await SEEDS(),
    });
    expect(prompt).toContain("Visual dictionary");
    expect(prompt).toContain('- ντάκος / παξιμάδι: "round rustic Cretan dark barley rusk bread"');
    expect(prompt).toContain(
      '- ξινομυζήθρα: "creamy, slightly crumbly snow-white fresh Greek sheep\'s milk cheese"',
    );
    expect(prompt).not.toContain("τραχανάς");
    // Η ενότητα είναι στις οδηγίες, πριν από το JSON Schema.
    expect(prompt.indexOf("Visual dictionary")).toBeLessThan(prompt.indexOf("JSON Schema"));
  });

  it("και οι όροι που υπάρχουν μόνο στη συνταγή από URL (υλικά και βήματα)", async () => {
    const terms = getPromptVisualTerms({
      idea: "Βίντεο συνταγής",
      preset: gastronomy,
      sceneCount: 5,
      recipe: RECIPE,
      visualDictionary: await SEEDS(),
    });
    expect(terms.map((item) => item.term)).toEqual(["ντάκος", "ξινομυζήθρα", "τσιγαρίζω"]);
    const { system } = buildEpisodePackPrompt({
      idea: "Βίντεο συνταγής",
      preset: gastronomy,
      sceneCount: 5,
      recipe: RECIPE,
      visualDictionary: await SEEDS(),
    });
    expect(system).toContain("sautéing finely chopped aromatics");
  });

  it("χωρίς όρους που ταιριάζουν, ή χωρίς λεξικό, το prompt μένει ακριβώς όπως πριν", async () => {
    const request = { idea: "Ο μύθος του Ικάρου", preset: gastronomy, sceneCount: 5 };
    const before = buildMasterPrompt(request);
    expect(buildMasterPrompt({ ...request, visualDictionary: await SEEDS() })).toBe(before);
    expect(buildMasterPrompt({ ...request, visualDictionary: [] })).toBe(before);
    expect(before).not.toContain("Visual dictionary");
  });

  describe("1-Click (/api/episode/generate)", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    });

    it("ο server διαβάζει το λεξικό και στέλνει τις περιγραφές στο Claude", async () => {
      vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
      const pack = {
        title: "Ντάκος",
        scenes: [1, 2, 3].map((n) => ({
          title: `Σκηνή ${n}`,
          narrationText: "Ντάκος με ξινομυζήθρα.",
          ttsText: "",
          imagePrompt: "round rustic Cretan dark barley rusk bread with tomato",
          motionType: "zoom-in",
          overlayCard: { type: "none", heading: "", subheading: "", items: [] },
        })),
        seo: { youtubeTitles: ["Ντάκος"], description: "x", tags: ["ντάκος"], thumbnailPrompt: "x", blogArticleMarkdown: "" },
      };
      const calls = stubFetch(() => claudeStream(JSON.stringify(pack)));
      const response = await GENERATE(
        localRequest("/api/episode/generate", {
          method: "POST",
          json: { idea: "Κρητικός ντάκος με ξινομυζήθρα", presetId: "gastronomy-16-9", sceneCount: 3 },
        }),
      );
      expect(response.status).toBe(200);
      const system = JSON.stringify(calls[0].body.system);
      expect(system).toContain("round rustic Cretan dark barley rusk bread");
      expect(system).toContain("snow-white fresh Greek sheep");
      expect(system).not.toContain("phyllo");
    });
  });
});
