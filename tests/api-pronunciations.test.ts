import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DELETE, GET, POST, PUT } from "@/app/api/pronunciations/route";
import type { PronunciationRule } from "@/types/pronunciation";
import { foreignRequests, localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();
const storeFile = () =>
  path.join(project.root(), "data", "pronunciations.json");

async function listRules(): Promise<PronunciationRule[]> {
  const response = await GET(localRequest("/api/pronunciations"));
  expect(response.status).toBe(200);
  return ((await response.json()) as { rules: PronunciationRule[] }).rules;
}

const create = (json: unknown) =>
  POST(localRequest("/api/pronunciations", { method: "POST", json }));

describe("/api/pronunciations", () => {
  it("GET επιστρέφει τα έτοιμα παραδείγματα", async () => {
    const rules = await listRules();
    const byTerm = Object.fromEntries(rules.map((r) => [r.term, r.spokenForm]));
    expect(byTerm).toMatchObject({
      ChatGPT: "Τσατ Τζι Πι Τι",
      AI: "Έι Άι",
      YouTube: "ΓιουΤιούμπ",
      "1453": "χίλια τετρακόσια πενήντα τρία",
    });
  });

  it("POST προσθέτει κανόνα, με προεπιλογές και καθαρισμένα κενά", async () => {
    const response = await create({
      term: "  Netflix ",
      spokenForm: "Νέτφλιξ",
    });
    expect(response.status).toBe(201);
    const { rule } = (await response.json()) as { rule: PronunciationRule };
    expect(rule).toMatchObject({
      term: "Netflix",
      spokenForm: "Νέτφλιξ",
      caseSensitive: false,
      wholeWord: true,
    });
    expect(rule.id).toMatch(/^[A-Za-z0-9_-]+$/);
    expect((await listRules()).some((r) => r.id === rule.id)).toBe(true);
    // Και γράφτηκε στον δίσκο.
    expect(await readFile(storeFile(), "utf8")).toContain("Νέτφλιξ");
  });

  it("το αρχείο γράφεται με σταθερή σειρά πεδίων, id πρώτο", async () => {
    await create({ term: "Spotify", spokenForm: "Σποτιφάι" });
    const { rules } = JSON.parse(await readFile(storeFile(), "utf8")) as {
      rules: Record<string, unknown>[];
    };
    for (const rule of rules) {
      expect(Object.keys(rule)).toEqual([
        "id",
        "term",
        "spokenForm",
        "caseSensitive",
        "wholeWord",
      ]);
    }
  });

  it.each([
    ["κενός όρος", { term: "   ", spokenForm: "κάτι" }],
    ["κενή προφορά", { term: "Χ", spokenForm: "" }],
    ["πολύ μεγάλος όρος", { term: "α".repeat(101), spokenForm: "β" }],
    ["πολύ μεγάλη προφορά", { term: "α", spokenForm: "β".repeat(301) }],
    ["λάθος τύπος", { term: 42, spokenForm: "β" }],
    ["λάθος boolean", { term: "α", spokenForm: "β", wholeWord: "ναι" }],
  ])("POST απορρίπτει %s με 400", async (_label, json) => {
    const response = await create(json);
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: string }).error).toBeTruthy();
  });

  it("POST απορρίπτει μη έγκυρο JSON με 400", async () => {
    const response = await POST(
      localRequest("/api/pronunciations", {
        method: "POST",
        body: "{oops",
        headers: { "content-type": "application/json" },
      }),
    );
    expect(response.status).toBe(400);
  });

  it("POST απορρίπτει διπλό όρο με 409", async () => {
    const response = await create({ term: "chatgpt", spokenForm: "άλλο" });
    expect(response.status).toBe(409);
  });

  it("PUT αλλάζει κανόνα και 404 για άγνωστο id", async () => {
    const youtube = (await listRules()).find((r) => r.term === "YouTube")!;
    const response = await PUT(
      localRequest("/api/pronunciations", {
        method: "PUT",
        json: { ...youtube, spokenForm: "Γιου Τιουμπ" },
      }),
    );
    expect(response.status).toBe(200);
    expect(
      (await listRules()).find((r) => r.id === youtube.id)?.spokenForm,
    ).toBe("Γιου Τιουμπ");

    const missing = await PUT(
      localRequest("/api/pronunciations", {
        method: "PUT",
        json: { ...youtube, id: "does-not-exist" },
      }),
    );
    expect(missing.status).toBe(404);
  });

  it("PUT δεν επιτρέπει να γίνει διπλότυπο άλλου κανόνα", async () => {
    const rules = await listRules();
    const tiktok = rules.find((r) => r.term === "TikTok")!;
    const response = await PUT(
      localRequest("/api/pronunciations", {
        method: "PUT",
        json: { ...tiktok, term: "ChatGPT" },
      }),
    );
    expect(response.status).toBe(409);
  });

  it("DELETE σβήνει κανόνα, 404 αν δεν υπάρχει, 400 για μη έγκυρο id", async () => {
    const tiktok = (await listRules()).find((r) => r.term === "TikTok")!;
    const response = await DELETE(
      localRequest(`/api/pronunciations?id=${tiktok.id}`, { method: "DELETE" }),
    );
    expect(response.status).toBe(200);
    expect((await listRules()).some((r) => r.id === tiktok.id)).toBe(false);

    const again = await DELETE(
      localRequest(`/api/pronunciations?id=${tiktok.id}`, { method: "DELETE" }),
    );
    expect(again.status).toBe(404);

    const invalid = await DELETE(
      localRequest("/api/pronunciations?id=../../etc", { method: "DELETE" }),
    );
    expect(invalid.status).toBe(400);
  });

  it("ταυτόχρονες προσθήκες δεν χάνουν η μία την άλλη", async () => {
    const before = (await listRules()).length;
    const responses = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        create({ term: `Όρος${i}`, spokenForm: `όρος ${i}` }),
      ),
    );
    expect(responses.every((r) => r.status === 201)).toBe(true);
    expect((await listRules()).length).toBe(before + 12);
  });

  describe.each([
    ["GET", () => GET],
    ["POST", () => POST],
  ] as const)("%s από ξένη σελίδα", (method, handler) => {
    it.each(
      foreignRequests("/api/pronunciations", {
        method,
        json: method === "POST" ? { term: "x", spokenForm: "y" } : undefined,
      }),
    )("απορρίπτεται με 403 (%s)", async (_label, request) => {
      expect((await handler()(request())).status).toBe(403);
    });
  });

  it("χαλασμένο αρχείο: 500 με καθαρό μήνυμα, και δεν σβήνεται από νέα εγγραφή", async () => {
    await writeFile(storeFile(), "{ αυτό δεν είναι JSON", "utf8");
    const response = await GET(localRequest("/api/pronunciations"));
    expect(response.status).toBe(500);
    expect(((await response.json()) as { error: string }).error).toContain(
      "data/pronunciations.json",
    );
    expect((await create({ term: "νέο", spokenForm: "νέο" })).status).toBe(500);
    expect(await readFile(storeFile(), "utf8")).toBe("{ αυτό δεν είναι JSON");
  });
});
