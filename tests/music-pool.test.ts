import {
  access,
  cp,
  mkdir,
  readdir,
  readFile,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as fileGET } from "@/app/api/music/pool/file/route";
import { GET, POST } from "@/app/api/music/pool/route";
import type { MusicTrack, OnlineTrack } from "@/lib/music";
import {
  FIXTURES,
  foreignRequests,
  localRequest,
  setupTempProject,
  stubFetch,
} from "./helpers";

const project = setupTempProject();
const musicDir = () => path.join(project.root(), "public", "music");
const libraryDir = (category: string) =>
  path.join(musicDir(), "presets", category);
const exists = (file: string) =>
  access(file).then(
    () => true,
    () => false,
  );

beforeAll(async () => {
  await mkdir(libraryDir("history"), { recursive: true });
  await mkdir(path.join(libraryDir("gastronomy"), "sub"), { recursive: true });
  await cp(
    path.join(FIXTURES, "short.mp3"),
    path.join(libraryDir("history"), "Epic Strings.mp3"),
  );
  await cp(
    path.join(FIXTURES, "short.mp3"),
    path.join(libraryDir("history"), ".hidden.mp3"),
  );
  await writeFile(
    path.join(libraryDir("history"), "fake.mp3"),
    "δεν είναι ήχος",
  );
  await writeFile(path.join(libraryDir("history"), "notes.txt"), "σημειώσεις");
  await cp(
    path.join(FIXTURES, "short.m4a"),
    path.join(libraryDir("gastronomy"), "kitchen.m4a"),
  );
  // Κάτι «μυστικό» έξω από τη βιβλιοθήκη, για τα path traversal tests.
  await writeFile(path.join(project.root(), "secret.mp3"), "μυστικό");
});

afterEach(() => vi.unstubAllGlobals());

describe("τοπική βιβλιοθήκη (public/music/presets)", () => {
  it("λίστα ανά κατηγορία: μόνο αρχεία ήχου, όχι κρυφά, φακέλους ή άλλα αρχεία", async () => {
    const response = await GET(localRequest("/api/music/pool?source=local"));
    const { categories } = (await response.json()) as {
      categories: Record<string, { file: string; name: string }[]>;
    };
    expect(Object.keys(categories)).toEqual([
      "history",
      "kids",
      "explainers",
      "gastronomy",
    ]);
    expect(categories.history.map((t) => t.file)).toEqual([
      "Epic Strings.mp3",
      "fake.mp3",
    ]);
    expect(categories.history[0].name).toBe("Epic Strings");
    expect(categories.gastronomy.map((t) => t.file)).toEqual(["kitchen.m4a"]);
    expect(categories.kids).toEqual([]);
  });

  it("προακρόαση: σερβίρει το αρχείο, με Range", async () => {
    const url = "/api/music/pool/file?category=history&file=Epic%20Strings.mp3";
    const full = await fileGET(localRequest(url));
    expect(full.status).toBe(200);
    expect(full.headers.get("content-type")).toBe("audio/mpeg");
    const partial = await fileGET(
      localRequest(url, { headers: { range: "bytes=0-9" } }),
    );
    expect(partial.status).toBe(206);
    expect((await partial.arrayBuffer()).byteLength).toBe(10);
  });

  it.each([
    ["category=history&file=..%2F..%2F..%2Fsecret.mp3"],
    ["category=history&file=..%5C..%5C..%5Csecret.mp3"],
    ["category=..%2F..&file=secret.mp3"],
    ["category=history&file=.hidden.mp3"],
    ["category=history&file=notes.txt"],
    ["category=gastronomy&file=sub"],
    ["category=unknown&file=Epic%20Strings.mp3"],
    ["category=history&file=missing.mp3"],
  ])("προακρόαση: 404 για %s", async (query) => {
    expect(
      (await fileGET(localRequest(`/api/music/pool/file?${query}`))).status,
    ).toBe(404);
  });

  const select = (json: unknown) =>
    POST(localRequest("/api/music/pool", { method: "POST", json }));

  it("επιλογή: αντίγραφο με τυχαίο όνομα στο public/music/, μέσα από τον έλεγχο ήχου", async () => {
    const response = await select({
      source: "local",
      category: "history",
      file: "Epic Strings.mp3",
    });
    expect(response.status).toBe(201);
    const track = (await response.json()) as MusicTrack;
    expect(track.url).toMatch(/^\/music\/[0-9a-f-]{36}\.mp3\?v=\d+$/);
    expect(track.name).toBe("Epic Strings");
    expect(track.attribution).toBeUndefined();
    expect(
      await exists(path.join(musicDir(), track.url.slice(7).split("?")[0])),
    ).toBe(true);
    // Το αρχικό αρχείο της βιβλιοθήκης μένει.
    expect(
      await exists(path.join(libraryDir("history"), "Epic Strings.mp3")),
    ).toBe(true);
  });

  it.each([
    [
      "αρχείο που δεν είναι ήχος",
      { source: "local", category: "history", file: "fake.mp3" },
      415,
    ],
    [
      "path traversal",
      { source: "local", category: "history", file: "../../../secret.mp3" },
      400,
    ],
    [
      "άγνωστη κατηγορία",
      { source: "local", category: "../..", file: "secret.mp3" },
      400,
    ],
    [
      "αρχείο που λείπει",
      { source: "local", category: "kids", file: "nothing.mp3" },
      404,
    ],
    ["άγνωστη πηγή", { source: "ftp", file: "x" }, 400],
  ])("επιλογή: απορρίπτει %s", async (_label, json, status) => {
    expect((await select(json)).status).toBe(status);
  });
});

// --- Free To Use

const TRACK_ID = "a8b1287b-292b-48ea-ab9c-6a4c750ab749";
const OTHER_ID = "570b96f8-135c-4a22-bce1-2f2f9345dff5";
const fileUrl = (id = TRACK_ID) =>
  `https://eu.data.freetouse.com/music/tracks/${id}/file/mp3/file.mp3`;

/** Ένα track όπως το επιστρέφει το https://api.freetouse.com/v3 (με τα πεδία που χρησιμοποιούμε). */
const apiTrack = (patch: Record<string, unknown> = {}) => ({
  id: TRACK_ID,
  title: "Era of Greatness",
  status: 1,
  is_premium: false,
  duration: 92.3,
  genre: "Soundtrack",
  waveform: [1, 2, 3],
  artists: [[0, { id: "x", name: "Aylex" }]],
  thumbnails: {
    sm: `https://eu.data.freetouse.com/music/tracks/${TRACK_ID}/cover/webp/sm/cover-sm.webp`,
  },
  files: { mp3: fileUrl() },
  ...patch,
});

describe("Free To Use: αναζήτηση", () => {
  const search = (query: string) =>
    GET(
      localRequest(
        `/api/music/pool?source=freetouse&query=${encodeURIComponent(query)}`,
      ),
    );

  it("δείχνει μόνο δωρεάν κομμάτια από το CDN του Free To Use", async () => {
    const calls = stubFetch(() =>
      Response.json({
        ok: true,
        data: [
          apiTrack(),
          apiTrack({
            id: OTHER_ID,
            title: "Premium",
            is_premium: true,
            files: { mp3: fileUrl(OTHER_ID) },
          }),
          apiTrack({
            id: "11111111-1111-4111-8111-111111111111",
            title: "Evil",
            files: { mp3: "https://evil.example/x.mp3" },
          }),
          { broken: true },
        ],
      }),
    );
    const response = await search("epic cinematic");
    const { tracks } = (await response.json()) as { tracks: OnlineTrack[] };
    expect(calls[0].url).toBe(
      "https://api.freetouse.com/v3/music/tracks/search?query=epic%20cinematic&limit=24",
    );
    expect(tracks).toEqual([
      {
        id: TRACK_ID,
        title: "Era of Greatness",
        artist: "Aylex",
        durationInSeconds: 92.3,
        genre: "Soundtrack",
        previewUrl: fileUrl(),
        coverUrl: apiTrack().thumbnails.sm,
      },
    ]);
  });

  it("χωρίς δίκτυο: 502 με μήνυμα που προτείνει την τοπική βιβλιοθήκη", async () => {
    stubFetch(() => {
      throw new TypeError("fetch failed");
    });
    const response = await search("epic");
    expect(response.status).toBe(502);
    expect(((await response.json()) as { error: string }).error).toContain(
      "τοπική βιβλιοθήκη",
    );
  });

  it("κενή αναζήτηση: 400", async () => {
    expect((await search("  ")).status).toBe(400);
  });
});

describe("Free To Use: Use Track (download)", () => {
  const use = (trackId: string) =>
    POST(
      localRequest("/api/music/pool", {
        method: "POST",
        json: { source: "freetouse", trackId },
      }),
    );

  it("κατεβάζει από το CDN χωρίς redirects, ελέγχει τον ήχο και κρατά το attribution", async () => {
    const mp3 = await readFile(path.join(FIXTURES, "short.mp3"));
    const calls = stubFetch(({ url }) =>
      url === fileUrl()
        ? new Response(mp3, {
            headers: {
              "content-type": "audio/mpeg",
              "content-length": String(mp3.length),
            },
          })
        : Response.json({ ok: true, data: apiTrack() }),
    );
    const response = await use(TRACK_ID);
    expect(response.status).toBe(201);
    const track = (await response.json()) as MusicTrack;
    expect(calls.map((c) => c.url)).toEqual([
      `https://api.freetouse.com/v3/music/tracks/${TRACK_ID}`,
      fileUrl(),
    ]);
    expect(calls.every((c) => c.redirect === "error")).toBe(true);
    expect(track.url).toMatch(/^\/music\/[0-9a-f-]{36}\.mp3\?v=\d+$/);
    expect(track.name).toBe("Era of Greatness – Aylex");
    expect(track.attribution).toBe(
      "Music from Free To Use\nSource: https://freetouse.com/music\nEra of Greatness by Aylex",
    );
    expect(track.sourceUrl).toBe("https://freetouse.com/music");
  });

  it.each([
    ["premium κομμάτι", { is_premium: true }, 403],
    [
      "αρχείο σε άλλο host",
      { files: { mp3: "https://evil.example/music/tracks/x/file.mp3" } },
      502,
    ],
    ["αρχείο άλλου κομματιού", { files: { mp3: fileUrl(OTHER_ID) } }, 502],
    [
      "http αντί για https",
      { files: { mp3: fileUrl().replace("https:", "http:") } },
      502,
    ],
    [
      "host που μοιάζει με του Free To Use",
      {
        files: {
          mp3: `https://eu.data.freetouse.com.evil.example/music/tracks/${TRACK_ID}/f.mp3`,
        },
      },
      502,
    ],
    ["διαφορετικό id στην απάντηση", { id: OTHER_ID }, 502],
  ])(
    "απορρίπτει %s χωρίς να κατεβάσει τίποτα",
    async (_label, patch, status) => {
      const calls = stubFetch(() =>
        Response.json({ ok: true, data: apiTrack(patch) }),
      );
      expect((await use(TRACK_ID)).status).toBe(status);
      expect(calls).toHaveLength(1);
    },
  );

  it("απορρίπτει αρχείο που δηλώνει πάνω από 50 MB (413)", async () => {
    stubFetch(({ url }) =>
      url === fileUrl()
        ? new Response("x", {
            headers: { "content-length": String(51 * 1024 * 1024) },
          })
        : Response.json({ ok: true, data: apiTrack() }),
    );
    expect((await use(TRACK_ID)).status).toBe(413);
  });

  it("σταματά το download μόλις περάσει τα 50 MB, ακόμη κι αν δεν δηλώνει μέγεθος", async () => {
    let sent = 0;
    const chunk = new Uint8Array(1024 * 1024);
    stubFetch(({ url }) =>
      url === fileUrl()
        ? new Response(
            new ReadableStream({
              pull(controller) {
                sent += 1;
                controller.enqueue(chunk);
                if (sent > 200) controller.close();
              },
            }),
          )
        : Response.json({ ok: true, data: apiTrack() }),
    );
    expect((await use(TRACK_ID)).status).toBe(413);
    expect(sent).toBeLessThan(60);
  });

  it("απορρίπτει αρχείο που δεν είναι ήχος (415) και δεν το αφήνει στον δίσκο", async () => {
    const before = await readdir(musicDir());
    stubFetch(({ url }) =>
      url === fileUrl()
        ? new Response("<html>not audio</html>", {
            headers: { "content-type": "audio/mpeg" },
          })
        : Response.json({ ok: true, data: apiTrack() }),
    );
    expect((await use(TRACK_ID)).status).toBe(415);
    expect(await readdir(musicDir())).toEqual(before);
  });

  it("κομμάτι που δεν υπάρχει: 404 · id που δεν είναι uuid: 400", async () => {
    stubFetch(() =>
      Response.json(
        { ok: false, data: null, error: "Not found." },
        { status: 404 },
      ),
    );
    expect((await use(TRACK_ID)).status).toBe(404);
    expect((await use("../../etc/passwd")).status).toBe(400);
  });

  it.each(
    foreignRequests("/api/music/pool", {
      method: "POST",
      json: { source: "freetouse", trackId: TRACK_ID },
    }),
  )("απορρίπτει αίτημα από %s με 403", async (_label, request) => {
    const calls = stubFetch(() => Response.json({}));
    expect((await POST(request())).status).toBe(403);
    expect(calls).toHaveLength(0);
  });
});
