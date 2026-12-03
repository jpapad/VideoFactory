import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/projects/route";
import { DEMO_EPISODE } from "@/data/demo-episode";
import {
  ACTIVE_EPISODE_KEY,
  LEGACY_BACKUP_KEY,
  LEGACY_EPISODE_KEY,
  LEGACY_UNREADABLE_KEY,
  MIGRATION_DONE_KEY,
  migrateLegacyEpisode,
  type KeyValueStorage,
} from "@/lib/episode-migration";
import type { Episode } from "@/types/episode";
import { localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();

/** Ένα localStorage στη μνήμη. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: KeyValueStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, String(value)),
    removeItem: (key) => void data.delete(key),
  };
  return { storage, data };
}

/** Το επεισόδιο όπως το άφηνε το Milestone 4 στον browser. */
const legacyEpisode: Episode = {
  ...DEMO_EPISODE,
  title: "Ο Ίκαρος (δική μου εκδοχή)",
  subtitleStyleOverride: "minimal-editorial",
  transitionSfx: { enabled: true, type: "whoosh", volume: 0.15 },
};

/** Η μεταφορά μέσα από το πραγματικό API, όπως στον browser. */
async function importThroughApi(episode: Episode): Promise<Episode> {
  const response = await POST(
    localRequest("/api/projects", {
      method: "POST",
      json: { action: "import", episode },
    }),
  );
  if (!response.ok) throw new Error(`import ${response.status}`);
  return ((await response.json()) as { episode: Episode }).episode;
}

describe("localStorage -> data/episodes/ migration", () => {
  it("μεταφέρει το επεισόδιο στον δίσκο, κρατά αντίγραφο και το κάνει ενεργό", async () => {
    const raw = JSON.stringify(legacyEpisode);
    const { storage, data } = memoryStorage({ [LEGACY_EPISODE_KEY]: raw });

    const result = await migrateLegacyEpisode(storage, importThroughApi);
    expect(result).toEqual({ status: "migrated", episodeId: "demo-ikaros" });

    const stored = JSON.parse(
      await readFile(
        path.join(project.root(), "data", "episodes", "demo-ikaros.json"),
        "utf8",
      ),
    ) as Episode;
    expect(stored.title).toBe("Ο Ίκαρος (δική μου εκδοχή)");
    expect(stored.scenes).toEqual(legacyEpisode.scenes);
    expect(stored.subtitleStyleOverride).toBe("minimal-editorial");
    expect(stored.transitionSfx).toEqual(legacyEpisode.transitionSfx);
    expect(stored.updatedAt).toBeTruthy();

    expect(data.get(LEGACY_EPISODE_KEY)).toBeUndefined();
    expect(data.get(LEGACY_BACKUP_KEY)).toBe(raw);
    expect(data.get(MIGRATION_DONE_KEY)).toBeTruthy();
    expect(data.get(ACTIVE_EPISODE_KEY)).toBe("demo-ikaros");
  });

  it("γίνεται μία φορά: στο επόμενο άνοιγμα δεν ξανατρέχει", async () => {
    const { storage } = memoryStorage({
      [LEGACY_EPISODE_KEY]: JSON.stringify(legacyEpisode),
      [MIGRATION_DONE_KEY]: "2026-12-02",
    });
    const importer = vi.fn(importThroughApi);
    expect(await migrateLegacyEpisode(storage, importer)).toEqual({ status: "none" });
    expect(importer).not.toHaveBeenCalled();
  });

  it("δύο ταυτόχρονες εκκινήσεις (StrictMode) δεν φτιάχνουν δύο επεισόδια", async () => {
    const raw = JSON.stringify({ ...legacyEpisode, id: "legacy-twice" });
    const a = memoryStorage({ [LEGACY_EPISODE_KEY]: raw });
    const b = memoryStorage({ [LEGACY_EPISODE_KEY]: raw });
    const [first, second] = await Promise.all([
      migrateLegacyEpisode(a.storage, importThroughApi),
      migrateLegacyEpisode(b.storage, importThroughApi),
    ]);
    expect(first).toEqual({ status: "migrated", episodeId: "legacy-twice" });
    expect(second).toEqual(first);
  });

  it("χωρίς παλιό επεισόδιο: τίποτα δεν μεταφέρεται, και δεν ξαναελέγχεται", async () => {
    const { storage, data } = memoryStorage();
    const importer = vi.fn(importThroughApi);
    expect(await migrateLegacyEpisode(storage, importer)).toEqual({ status: "none" });
    expect(importer).not.toHaveBeenCalled();
    expect(data.get(MIGRATION_DONE_KEY)).toBeTruthy();
  });

  it.each([
    ["χαλασμένο JSON", "{ όχι json"],
    ["JSON χωρίς τη μορφή επεισοδίου", JSON.stringify({ hello: "world" })],
  ])("%s: κρατιέται ως αντίγραφο, δεν στέλνεται στον server", async (_label, raw) => {
    const { storage, data } = memoryStorage({ [LEGACY_EPISODE_KEY]: raw });
    const importer = vi.fn(importThroughApi);
    expect(await migrateLegacyEpisode(storage, importer)).toEqual({
      status: "unreadable",
    });
    expect(importer).not.toHaveBeenCalled();
    expect(data.get(LEGACY_UNREADABLE_KEY)).toBe(raw);
    expect(data.get(MIGRATION_DONE_KEY)).toBeTruthy();
  });

  it("αν ο server αποτύχει, τίποτα δεν αλλάζει και ξαναδοκιμάζει την επόμενη φορά", async () => {
    const raw = JSON.stringify({ ...legacyEpisode, id: "legacy-retry" });
    const { storage, data } = memoryStorage({ [LEGACY_EPISODE_KEY]: raw });
    await expect(
      migrateLegacyEpisode(storage, () => Promise.reject(new Error("offline"))),
    ).rejects.toThrow("offline");
    expect(data.get(LEGACY_EPISODE_KEY)).toBe(raw);
    expect(data.get(MIGRATION_DONE_KEY)).toBeUndefined();
    expect(data.get(LEGACY_BACKUP_KEY)).toBeUndefined();

    expect(await migrateLegacyEpisode(storage, importThroughApi)).toEqual({
      status: "migrated",
      episodeId: "legacy-retry",
    });
  });

  it("χωρίς πρόσβαση στο localStorage (private mode): συνεχίζει κανονικά", async () => {
    const blocked: KeyValueStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    expect(await migrateLegacyEpisode(blocked, importThroughApi)).toEqual({
      status: "none",
    });
  });
});
