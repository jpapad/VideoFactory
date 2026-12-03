import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GET as LIST } from "@/app/api/projects/route";
import { POST } from "@/app/api/thumbnail/route";
import type { EpisodeSummary } from "@/lib/episode-library";
import {
  coverRect,
  getThumbnailColors,
  layoutThumbnail,
  THUMBNAIL_HEIGHT,
  THUMBNAIL_WIDTH,
  toThumbnailCase,
} from "@/lib/thumbnail";
import { getPreset } from "@/presets";
import { createEpisode, readEpisode, saveEpisode } from "@/server/episodes-store";
import { readJpegSize } from "@/server/thumbnail";
import { contrastRatio } from "@/lib/color";
import { FIXTURES, foreignRequests, localRequest, setupTempProject } from "./helpers";

const project = setupTempProject();
const fixture = (name: string) => readFile(path.join(FIXTURES, name));

async function upload(
  episodeId: string | null,
  data: Uint8Array | null,
  type = "image/jpeg",
) {
  const form = new FormData();
  if (episodeId !== null) form.set("episodeId", episodeId);
  if (data !== null) form.set("file", new Blob([new Uint8Array(data)], { type }), "thumbnail.jpg");
  const response = await POST(
    localRequest("/api/thumbnail", { method: "POST", body: form }),
  );
  return {
    status: response.status,
    body: (await response.json()) as { thumbnailUrl?: string; error?: string },
  };
}

async function newEpisode(id: string) {
  return createEpisode({ id, title: "Γεμιστά", presetId: "gastronomy-16-9", scenes: [] });
}

describe("readJpegSize", () => {
  it("διαβάζει τις διαστάσεις από το SOF, χωρίς αποκωδικοποίηση", async () => {
    expect(readJpegSize(await fixture("thumb-1280x720.jpg"))).toEqual({ width: 1280, height: 720 });
    expect(readJpegSize(await fixture("thumb-640x360.jpg"))).toEqual({ width: 640, height: 360 });
  });

  it("άλλο format, κομμένο ή σκουπίδια: null", async () => {
    const jpeg = await fixture("thumb-1280x720.jpg");
    expect(readJpegSize(jpeg.subarray(0, 20))).toBeNull();
    expect(readJpegSize(Buffer.from("89504e470d0a1a0a0000", "hex"))).toBeNull();
    expect(readJpegSize(Buffer.from("not an image at all"))).toBeNull();
    expect(readJpegSize(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
  });
});

describe("POST /api/thumbnail", () => {
  it("αποθηκεύει JPEG 1280×720 στο public/assets/ και το γράφει στο επεισόδιο", async () => {
    await newEpisode("ep-thumb");
    const jpeg = await fixture("thumb-1280x720.jpg");
    const { status, body } = await upload("ep-thumb", jpeg);
    expect(status).toBe(201);
    expect(body.thumbnailUrl).toMatch(/^\/assets\/thumbnail-ep-thumb\.jpg\?v=\d+$/);
    const saved = await readFile(
      path.join(project.root(), "public", "assets", "thumbnail-ep-thumb.jpg"),
    );
    expect(saved.equals(jpeg)).toBe(true);
    expect((await readEpisode("ep-thumb"))?.thumbnailUrl).toBe(body.thumbnailUrl);

    // Η λίστα της βιβλιοθήκης το δείχνει ως εικόνα προεπισκόπησης.
    const { episodes } = (await (await LIST(localRequest("/api/projects"))).json()) as {
      episodes: EpisodeSummary[];
    };
    expect(episodes.find((item) => item.id === "ep-thumb")?.previewImageUrl).toBe(
      body.thumbnailUrl,
    );
  });

  it("το auto-save δεν σβήνει το thumbnail (πεδίο του server)", async () => {
    const before = (await readEpisode("ep-thumb"))!;
    const fromBrowser = { ...before, title: "Νέος τίτλος" };
    delete fromBrowser.thumbnailUrl;
    const saved = await saveEpisode(fromBrowser);
    expect(saved.thumbnailUrl).toBe(before.thumbnailUrl);
  });

  it("λάθος διαστάσεις: 422", async () => {
    await newEpisode("ep-thumb-size");
    const { status, body } = await upload("ep-thumb-size", await fixture("thumb-640x360.jpg"));
    expect(status).toBe(422);
    expect(body.error).toContain("640×360");
  });

  it("ο τύπος κρίνεται από τα bytes: PNG με όνομα .jpg και MIME image/jpeg απορρίπτεται (415)", async () => {
    await newEpisode("ep-thumb-png");
    const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(64)]);
    expect((await upload("ep-thumb-png", png)).status).toBe(415);
  });

  it("κενό αρχείο 400, πάνω από 4 MB 413", async () => {
    await newEpisode("ep-thumb-limits");
    expect((await upload("ep-thumb-limits", new Uint8Array())).status).toBe(400);
    const huge = Buffer.concat([await fixture("thumb-1280x720.jpg"), Buffer.alloc(4 * 1024 * 1024)]);
    expect((await upload("ep-thumb-limits", huge)).status).toBe(413);
  });

  it("επεισόδιο που δεν υπάρχει: 404, και δεν γράφεται αρχείο", async () => {
    const { status } = await upload("ep-ghost", await fixture("thumb-1280x720.jpg"));
    expect(status).toBe(404);
    await expect(
      readFile(path.join(project.root(), "public", "assets", "thumbnail-ep-ghost.jpg")),
    ).rejects.toThrow();
  });

  it.each([
    ["χωρίς episodeId", null],
    ["id με διαδρομή", "../data"],
    ["id με τελεία", "ep.thumb"],
  ])("%s: 400", async (_label, id) => {
    expect((await upload(id, await fixture("thumb-1280x720.jpg"))).status).toBe(400);
  });

  it("χωρίς αρχείο: 400", async () => {
    expect((await upload("ep-thumb", null)).status).toBe(400);
  });

  it.each(foreignRequests("/api/thumbnail", { method: "POST" }))("%s: 403", async (_label, make) => {
    expect((await POST(make())).status).toBe(403);
  });
});

describe("διάταξη thumbnail", () => {
  /** Περίπου όπως ένα έντονο font: 0,58 του μεγέθους ανά χαρακτήρα. */
  const measure = (text: string, size: number) => text.length * size * 0.58;

  it("κεφαλαία χωρίς τόνους και πνεύματα, με διαλυτικά· τα λατινικά κρατούν τους τόνους", () => {
    expect(toThumbnailCase("  Ο μύθος   του Ικάρου ", true)).toBe("Ο ΜΥΘΟΣ ΤΟΥ ΙΚΑΡΟΥ");
    expect(toThumbnailCase("πρωτεΐνη", true)).toBe("ΠΡΩΤΕΪΝΗ");
    expect(toThumbnailCase("Ἐν ἀρχῇ ἦν ὁ λόγος", true)).toBe("ΕΝ ΑΡΧΗ ΗΝ Ο ΛΟΓΟΣ");
    expect(toThumbnailCase("Café", true)).toBe("CAFÉ");
    expect(toThumbnailCase("Ο μύθος", false)).toBe("Ο μύθος");
  });

  it("σύντομος τίτλος: μεγάλα γράμματα· μακρύς: μικρότερα, έως 3 γραμμές", () => {
    const short = layoutThumbnail({ title: "ΓΕΜΙΣΤΑ", badge: "", position: "left", measureTitle: measure, measureBadge: measure });
    expect(short.fontSize).toBe(132);
    expect(short.lines).toHaveLength(1);
    const long = layoutThumbnail({
      title: "ΤΑ ΓΕΜΙΣΤΑ ΤΗΣ ΓΙΑΓΙΑΣ ΑΠΟ ΤΗ ΝΑΞΟ ΜΕ ΡΥΖΙ ΚΑΙ ΜΥΡΩΔΙΚΑ",
      badge: "",
      position: "left",
      measureTitle: measure,
      measureBadge: measure,
    });
    expect(long.fontSize).toBeLessThan(132);
    expect(long.lines.length).toBeLessThanOrEqual(3);
    expect(long.overflows).toBe(false);
    for (const line of long.lines) {
      expect(measure(line.text, long.fontSize)).toBeLessThanOrEqual(THUMBNAIL_WIDTH * 0.56);
    }
  });

  it("αριστερά: στοίχιση αριστερά· κάτω: το κείμενο πάνω από το κάτω περιθώριο", () => {
    const left = layoutThumbnail({ title: "Ο ΙΚΑΡΟΣ", badge: "ΜΥΘΟΛΟΓΙΑ", position: "left", measureTitle: measure, measureBadge: measure });
    expect(left.align).toBe("left");
    expect(left.badge?.x).toBe(72);
    expect(left.lines[0].y).toBeGreaterThan(left.badge!.y + left.badge!.height);

    const bottom = layoutThumbnail({ title: "Ο ΙΚΑΡΟΣ", badge: "", position: "bottom", measureTitle: measure, measureBadge: measure });
    expect(bottom.align).toBe("center");
    expect(bottom.lines[0].x).toBe(THUMBNAIL_WIDTH / 2);
    expect(bottom.lines.at(-1)!.y).toBeLessThan(THUMBNAIL_HEIGHT - 64);
    expect(bottom.lines.at(-1)!.y).toBeGreaterThan(THUMBNAIL_HEIGHT * 0.6);
  });

  it("μία λέξη που δεν χωρά ούτε με τα μικρότερα γράμματα: σημαίνεται ως overflow", () => {
    const layout = layoutThumbnail({ title: "Α".repeat(40), badge: "", position: "left", measureTitle: measure, measureBadge: measure });
    expect(layout.overflows).toBe(true);
  });

  it("cover: γεμίζει το καρέ χωρίς παραμόρφωση", () => {
    expect(coverRect(1920, 1080)).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080 });
    const portrait = coverRect(1080, 1920);
    expect(portrait.sw / portrait.sh).toBeCloseTo(16 / 9, 5);
    expect(portrait.sx).toBe(0);
  });

  it("χρώματα από το preset, ευανάγνωστα σε κάθε κανάλι", () => {
    for (const id of ["history-16-9", "kids-16-9", "explainer-shorts-9-16", "gastronomy-16-9"] as const) {
      const { theme } = getPreset(id);
      const colors = getThumbnailColors(theme);
      expect(contrastRatio(colors.title, colors.overlay), id).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(colors.badgeText, colors.badgeBackground), id).toBeGreaterThanOrEqual(3);
    }
  });
});
