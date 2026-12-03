import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  GET as listPresets,
  POST as choosePreset,
} from "@/app/api/music/presets/route";
import { DELETE, POST } from "@/app/api/music/upload/route";
import { episodeSchema } from "@/lib/episode-schema";
import type { MusicTrack } from "@/lib/music";
import { encodeWavMono16 } from "@/server/audio/wav";
import {
  FIXTURES,
  foreignRequests,
  localRequest,
  setupTempProject,
} from "./helpers";

const project = setupTempProject();
const musicDir = () => path.join(project.root(), "public", "music");
const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

function uploadRequest(
  data: Uint8Array | null,
  fileName = "track.mp3",
  type = "audio/mpeg",
) {
  const form = new FormData();
  if (data)
    form.set("file", new File([new Uint8Array(data)], fileName, { type }));
  return localRequest("/api/music/upload", { method: "POST", body: form });
}

async function upload(
  data: Uint8Array | null,
  fileName?: string,
  type?: string,
) {
  const response = await POST(uploadRequest(data, fileName, type));
  return {
    status: response.status,
    body: (await response.json()) as MusicTrack & { error?: string },
  };
}

const fixture = (name: string) => readFile(path.join(FIXTURES, name));
const silentWav = (seconds: number) =>
  encodeWavMono16(new Float32Array(Math.round(seconds * 8000)), 8000);

describe("POST /api/music/upload", () => {
  it.each([
    ["MP3", "short.mp3", "mp3", 0.57],
    ["M4A", "short.m4a", "m4a", 0.55],
  ])(
    "δέχεται %s και μετρά τη διάρκεια",
    async (_label, name, extension, seconds) => {
      const { status, body } = await upload(
        await fixture(name),
        `Η μουσική μου.${extension}`,
      );
      expect(status).toBe(201);
      expect(body.url).toMatch(
        new RegExp(`^/music/[0-9a-f-]{36}\\.${extension}\\?v=\\d+$`),
      );
      expect(body.name).toBe("Η μουσική μου");
      expect(body.durationInSeconds).toBeCloseTo(seconds, 1);
      expect(
        await exists(path.join(musicDir(), body.url.slice(7).split("?")[0])),
      ).toBe(true);
    },
  );

  it("δέχεται WAV", async () => {
    const { status, body } = await upload(
      silentWav(1.5),
      "ambient.wav",
      "audio/wav",
    );
    expect(status).toBe(201);
    expect(body.url).toMatch(/\.wav\?v=\d+$/);
    expect(body.durationInSeconds).toBeCloseTo(1.5, 2);
  });

  it("το όνομα του αρχείου δεν επηρεάζει ποτέ τη διαδρομή (path traversal)", async () => {
    const before = await readdir(project.root());
    const { status, body } = await upload(
      await fixture("short.mp3"),
      "../../../evil\u0000.mp3",
    );
    expect(status).toBe(201);
    expect(body.url.startsWith("/music/")).toBe(true);
    expect(body.name).toBe("evil");
    expect(await readdir(project.root())).toEqual(before);
  });

  it.each([
    [
      "κείμενο με κατάληξη .mp3",
      () => Buffer.from("Αυτό δεν είναι ήχος. ".repeat(50)),
      "fake.mp3",
    ],
    [
      "εικόνα PNG με κατάληξη .mp3",
      () => Buffer.from("89504e470d0a1a0a0000000d494844520000", "hex"),
      "image.mp3",
    ],
    [
      "κεφαλίδα ID3 χωρίς ήχο",
      () =>
        Buffer.concat([
          Buffer.from("ID3\u0004\u0000\u0000\u0000\u0000\u0000\u0000"),
          Buffer.alloc(500),
        ]),
      "empty.mp3",
    ],
    ["WAV με κομμένη κεφαλίδα", () => silentWav(1).subarray(0, 30), "cut.wav"],
  ])("απορρίπτει %s με 415", async (_label, make, name) => {
    const { status, body } = await upload(make(), name);
    expect(status).toBe(415);
    expect(body.error).toBeTruthy();
  });

  it("απορρίπτει MP4 βίντεο (έχει κεφαλίδα ftyp όπως το M4A) με 415", async () => {
    const { status } = await upload(
      await fixture("video-only.mp4"),
      "clip.m4a",
      "audio/mp4",
    );
    expect(status).toBe(415);
  });

  it("απορρίπτει αρχείο πάνω από 50 MB με 413", async () => {
    const big = Buffer.alloc(50 * 1024 * 1024 + 1);
    big.write("RIFF", 0, "ascii");
    expect((await upload(big, "big.wav")).status).toBe(413);
  });

  it("απορρίπτει αίτημα χωρίς αρχείο και κενό αρχείο με 400", async () => {
    expect((await upload(null)).status).toBe(400);
    expect((await upload(new Uint8Array(0))).status).toBe(400);
  });

  it.each(
    foreignRequests("/api/music/upload", {
      method: "POST",
      body: new FormData(),
    }),
  )("απορρίπτει upload από %s με 403", async (_label, request) => {
    expect((await POST(request())).status).toBe(403);
  });
});

describe("DELETE /api/music/upload", () => {
  const remove = (url: string) =>
    DELETE(
      localRequest(`/api/music/upload?url=${encodeURIComponent(url)}`, {
        method: "DELETE",
      }),
    );

  it("σβήνει ανεβασμένο κομμάτι και 404 τη δεύτερη φορά", async () => {
    const { body } = await upload(await fixture("short.mp3"));
    const file = path.join(musicDir(), body.url.slice(7).split("?")[0]);
    expect((await remove(body.url)).status).toBe(200);
    expect(await exists(file)).toBe(false);
    expect((await remove(body.url)).status).toBe(404);
  });

  it.each([
    "/music/../package.json",
    "/music/..%2f..%2fpackage.json",
    "/audio/scene.wav",
    "/music/sub/dir.mp3",
    "C:\\Windows\\win.ini",
    "",
  ])("δεν σβήνει τίποτα έξω από το public/music (%s)", async (url) => {
    expect((await remove(url)).status).toBe(400);
  });

  it.each(
    foreignRequests("/api/music/upload?url=/music/x.mp3", { method: "DELETE" }),
  )("απορρίπτει διαγραφή από %s με 403", async (_label, request) => {
    expect((await DELETE(request())).status).toBe(403);
  });
});

describe("/api/music/presets", () => {
  it("δίνει τα έτοιμα κομμάτια και φτιάχνει ένα έγκυρο WAV που κάνει loop", async () => {
    const list = await listPresets(localRequest("/api/music/presets"));
    const { presets } = (await list.json()) as { presets: { id: string }[] };
    expect(presets.map((p) => p.id)).toEqual(["ambient-pad", "soft-pulse"]);

    const response = await choosePreset(
      localRequest("/api/music/presets", {
        method: "POST",
        json: { id: "ambient-pad" },
      }),
    );
    const track = (await response.json()) as MusicTrack;
    expect(track).toMatchObject({
      url: "/music/preset-ambient-pad.wav",
      durationInSeconds: 16,
    });
    const wav = await readFile(path.join(musicDir(), "preset-ambient-pad.wav"));
    expect(wav.subarray(0, 4).toString()).toBe("RIFF");
    // Στο σημείο που ξαναρχίζει το loop, το άλμα από το τελευταίο στο πρώτο δείγμα δεν είναι
    // μεγαλύτερο από τα κανονικά άλματα μέσα στο κομμάτι: δεν ακούγεται «κλικ».
    const samples = Array.from({ length: (wav.length - 44) / 2 }, (_, i) =>
      wav.readInt16LE(44 + i * 2),
    );
    let maxStep = 0;
    for (let i = 1; i < samples.length; i++)
      maxStep = Math.max(maxStep, Math.abs(samples[i] - samples[i - 1]));
    expect(Math.abs(samples[0] - samples.at(-1)!)).toBeLessThanOrEqual(
      maxStep * 1.05,
    );
  });

  it("άγνωστο κομμάτι: 404", async () => {
    const response = await choosePreset(
      localRequest("/api/music/presets", {
        method: "POST",
        json: { id: "../x" },
      }),
    );
    expect(response.status).toBe(404);
  });

  it("η διαγραφή έτοιμου κομματιού δεν σβήνει το αρχείο (το ξαναχρησιμοποιούν άλλοι)", async () => {
    const response = await DELETE(
      localRequest("/api/music/upload?url=/music/preset-ambient-pad.wav", {
        method: "DELETE",
      }),
    );
    expect(response.status).toBe(200);
    expect(await exists(path.join(musicDir(), "preset-ambient-pad.wav"))).toBe(
      true,
    );
  });
});

describe("episodeSchema.backgroundMusic", () => {
  const base = { id: "ep", title: "t", presetId: "history-16-9", scenes: [] };
  const music = {
    url: "/music/abc.mp3?v=1",
    name: "Μουσική",
    volume: 0.25,
    duckingVolume: 0.08,
    loop: true,
  };

  it("δέχεται έγκυρη μουσική και επεισόδιο χωρίς μουσική", () => {
    expect(
      episodeSchema.safeParse({ ...base, backgroundMusic: music }).success,
    ).toBe(true);
    expect(episodeSchema.safeParse(base).success).toBe(true);
  });

  it.each([
    ["απομακρυσμένο URL", { url: "https://evil.example/a.mp3" }],
    ["άλλο φάκελο", { url: "/audio/abc.mp3" }],
    ["ένταση πάνω από 1", { volume: 1.5 }],
    ["αρνητικό ducking", { duckingVolume: -0.1 }],
  ])("απορρίπτει %s", (_label, patch) => {
    expect(
      episodeSchema.safeParse({
        ...base,
        backgroundMusic: { ...music, ...patch },
      }).success,
    ).toBe(false);
  });
});
