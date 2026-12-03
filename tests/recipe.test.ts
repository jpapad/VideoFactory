import { readFile, readdir } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as GENERATE } from "@/app/api/episode/generate/route";
import { POST as FETCH_URL } from "@/app/api/recipe/fetch-url/route";
import { POST as IMAGE } from "@/app/api/recipe/image/route";
import { buildEpisodePackPrompt, buildMasterPrompt } from "@/lib/episode-pack";
import { episodeSchema } from "@/lib/episode-schema";
import {
  formatRecipeDuration,
  formatRecipePromptText,
  isHttpUrl,
  recipeSchema,
  summarizeRecipe,
  type RecipeData,
} from "@/lib/recipe";
import { getPreset } from "@/presets";
import { UserFacingError } from "@/server/http";
import {
  isBlockedAddress,
  parsePublicHttpUrl,
} from "@/server/net/public-fetch";
import {
  downloadRecipeImage,
  fetchRecipeFromUrl,
  type NetworkOverrides,
} from "@/server/recipe/fetch";
import { decodeHtml, parseRecipeHtml } from "@/server/recipe/parse";
import {
  claudeStream,
  FIXTURES,
  foreignRequests,
  localRequest,
  setupTempProject,
  stubFetch,
} from "./helpers";

const project = setupTempProject();
const gastronomy = getPreset("gastronomy-16-9");
const history = getPreset("history-16-9");
const PAGE = "https://syntages.example.gr/gemista";

// --- Σελίδες συνταγών

const JSON_LD_PAGE = `<!doctype html><html><head>
<title>Γεμιστά | Η κουζίνα μας</title>
<meta property="og:image" content="https://cdn.example.gr/og.jpg">
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "name": "Η κουζίνα μας" },
    { "@type": "BreadcrumbList", "itemListElement": [] },
    {
      "@type": ["Recipe"],
      "name": "Γεμιστά της Νάξου &amp; μυρωδικά",
      "description": "<p>Τα γεμιστά της γιαγιάς, με ρύζι και φρέσκα μυρωδικά.</p>",
      "image": [{ "@type": "ImageObject", "url": "/uploads/gemista.jpg" }],
      "prepTime": "PT30M",
      "cookTime": "PT1H15M",
      "recipeYield": ["6", "6 μερίδες"],
      "recipeCuisine": ["Ελληνική", "Κυκλαδίτικη"],
      "recipeIngredient": ["8 ντομάτες", "500 γρ. ρύζι", "1/2 φλ. ελαιόλαδο", "1 κ.γ. ζάχαρη"],
      "recipeInstructions": [
        {
          "@type": "HowToSection",
          "name": "Γέμιση",
          "itemListElement": [
            { "@type": "HowToStep", "text": "Αδειάζουμε τις ντομάτες και κρατάμε την ψίχα." },
            { "@type": "HowToStep", "text": "Ανακατεύουμε το ρύζι με την ψίχα και τα μυρωδικά." }
          ]
        },
        { "@type": "HowToStep", "name": "Ψήσιμο", "text": "Ψήνουμε στους 180°C για 75 λεπτά." },
        "Σερβίρουμε χλιαρά με φέτα."
      ]
    }
  ]
}
</script></head><body><h1>Άλλος τίτλος</h1></body></html>`;

const HTML_PAGE = `<!doctype html><html><head>
<title>Φασολάδα - Blog Μαγειρικής</title>
<meta name="description" content="Η κλασική φασολάδα, το εθνικό μας φαγητό.">
<meta content="https://img.example.gr/fasolada.webp" property="og:image">
<style>.x{color:red}</style>
<script>window.ads = ["<li>διαφήμιση</li>"];</script>
</head><body>
<nav><ul><li>Αρχική</li><li>Συνταγές</li></ul></nav>
<header><div>Blog Μαγειρικής</div></header>
<main><article>
  <h1>Φασολάδα της &laquo;γιαγιάς&raquo;</h1>
  <p>Η φασολάδα είναι το πιο ζεστό φαγητό του χειμώνα, με λίγα και φτηνά υλικά.</p>
  <h2>Υλικά</h2>
  <ul>
    <li>500 γρ. φασόλια μέτρια</li>
    <li>2 καρότα σε ροδέλες</li>
    <li>1/2 φλ. ελαιόλαδο</li>
  </ul>
  <h2>Εκτέλεση</h2>
  <ol>
    <li>1. Μουλιάζουμε τα φασόλια από το βράδυ.</li>
    <li>Βράζουμε 2-3 λεπτά και πετάμε το νερό.</li>
    <li>Σιγοβράζουμε για 1 ώρα με τα λαχανικά.</li>
  </ol>
  <aside><ul><li>Δείτε επίσης: Γίγαντες</li></ul></aside>
</article></main>
<footer><ul><li>Επικοινωνία</li></ul></footer>
</body></html>`;

/** Χωρίς λίστες: επικεφαλίδες ως <p><strong> και βήματα σε παραγράφους. */
const PARAGRAPH_PAGE = `<html><body><article>
<h1>Τηγανίτες</h1>
<p><strong>Υλικά:</strong></p>
<ul><li>1 φλ. αλεύρι</li><li>1 αυγό</li></ul>
<p><strong>Εκτέλεση</strong></p>
<p>Χτυπάμε όλα τα υλικά μαζί μέχρι να γίνουν λείος χυλός.</p>
<p>Ψήνουμε σε αντικολλητικό τηγάνι για 2 λεπτά από κάθε πλευρά.</p>
</article></body></html>`;

const ARTICLE_ONLY_PAGE = `<html><head><title>Η ιστορία του μουσακά</title></head><body><article>
<h1>Η ιστορία του μουσακά</h1>
<p>Ο μουσακάς όπως τον ξέρουμε σήμερα διαμορφώθηκε από τον Νικόλαο Τσελεμεντέ τη δεκαετία του 1920.</p>
<p>Η μπεσαμέλ ήρθε από τη γαλλική κουζίνα και έγινε το σήμα κατατεθέν του φαγητού.</p>
</article></body></html>`;

describe("JSON-LD Recipe", () => {
  it("βρίσκει το Recipe μέσα σε @graph και διαβάζει όλα τα πεδία", () => {
    const recipe = parseRecipeHtml(JSON_LD_PAGE, PAGE)!;
    expect(recipe).toMatchObject({
      source: "json-ld",
      title: "Γεμιστά της Νάξου & μυρωδικά",
      description: "Τα γεμιστά της γιαγιάς, με ρύζι και φρέσκα μυρωδικά.",
      ingredients: ["8 ντομάτες", "500 γρ. ρύζι", "1/2 φλ. ελαιόλαδο", "1 κ.γ. ζάχαρη"],
      prepTime: "30 λεπτά",
      cookTime: "1 ώρα 15 λεπτά",
      yield: "6 μερίδες",
      region: "Ελληνική, Κυκλαδίτικη",
      // Σχετικό URL εικόνας -> απόλυτο, ως προς τη σελίδα.
      imageUrl: "https://syntages.example.gr/uploads/gemista.jpg",
      sourceUrl: PAGE,
    });
    // HowToSection: τα βήματα με πρόθεμα την ενότητα· HowToStep με text· σκέτο string.
    expect(recipe.instructions).toEqual([
      "Γέμιση: Αδειάζουμε τις ντομάτες και κρατάμε την ψίχα.",
      "Γέμιση: Ανακατεύουμε το ρύζι με την ψίχα και τα μυρωδικά.",
      "Ψήνουμε στους 180°C για 75 λεπτά.",
      "Σερβίρουμε χλιαρά με φέτα.",
    ]);
    expect(recipe.articleText).toBeUndefined();
    expect(recipeSchema.safeParse(recipe).success).toBe(true);
  });

  it("οδηγίες ως ένα κείμενο με HTML: ένα βήμα ανά γραμμή, χωρίς αρίθμηση", () => {
    const page = `<script type='application/ld+json'>[{"@type":"Recipe","name":"Τζατζίκι",
      "recipeIngredient":"1 γιαούρτι\\n1 αγγούρι",
      "recipeInstructions":"<ol><li>1. Τρίβουμε το αγγούρι.</li><li>2) Ανακατεύουμε.</li></ol>",
      "image":"https://img.example.com/t.jpg"}]</script>`;
    const recipe = parseRecipeHtml(page, PAGE)!;
    expect(recipe.ingredients).toEqual(["1 γιαούρτι", "1 αγγούρι"]);
    expect(recipe.instructions).toEqual(["Τρίβουμε το αγγούρι.", "Ανακατεύουμε."]);
  });

  it("η εικόνα πρέπει να είναι δημόσιο http(s) URL", () => {
    const page = (image: string) =>
      `<script type="application/ld+json">{"@type":"Recipe","name":"Χ","recipeIngredient":["α"],"recipeInstructions":["β"],"image":"${image}"}</script>`;
    expect(parseRecipeHtml(page("http://127.0.0.1/x.jpg"), PAGE)!.imageUrl).toBe("");
    expect(parseRecipeHtml(page("http://192.168.1.4/x.jpg"), PAGE)!.imageUrl).toBe("");
    expect(parseRecipeHtml(page("file:///etc/passwd"), PAGE)!.imageUrl).toBe("");
    expect(parseRecipeHtml(page("javascript:alert(1)"), PAGE)!.imageUrl).toBe("");
    expect(parseRecipeHtml(page("//cdn.example.com/x.jpg"), PAGE)!.imageUrl).toBe(
      "https://cdn.example.com/x.jpg",
    );
  });

  it("χαλασμένο JSON-LD: συνεχίζει με το HTML", () => {
    const page = `<script type="application/ld+json">{ broken</script>${HTML_PAGE}`;
    const recipe = parseRecipeHtml(page, PAGE)!;
    expect(recipe.source).toBe("html");
    expect(recipe.ingredients).toHaveLength(3);
  });

  it("Recipe χωρίς βήματα: τα συμπληρώνει από το HTML", () => {
    const page = HTML_PAGE.replace(
      "</head>",
      `<script type="application/ld+json">{"@type":"Recipe","name":"Φασολάδα","recipeIngredient":["500 γρ. φασόλια"]}</script></head>`,
    );
    const recipe = parseRecipeHtml(page, PAGE)!;
    expect(recipe.source).toBe("json-ld");
    expect(recipe.ingredients).toEqual(["500 γρ. φασόλια"]);
    expect(recipe.instructions).toHaveLength(3);
    expect(recipe.imageUrl).toBe("https://img.example.gr/fasolada.webp");
  });
});

describe("HTML fallback", () => {
  it("<h1>, λίστες κάτω από «Υλικά»/«Εκτέλεση», χωρίς nav, footer, aside και scripts", () => {
    const recipe = parseRecipeHtml(HTML_PAGE, PAGE)!;
    expect(recipe).toMatchObject({
      source: "html",
      title: "Φασολάδα της «γιαγιάς»",
      description: "Η κλασική φασολάδα, το εθνικό μας φαγητό.",
      ingredients: ["500 γρ. φασόλια μέτρια", "2 καρότα σε ροδέλες", "1/2 φλ. ελαιόλαδο"],
      imageUrl: "https://img.example.gr/fasolada.webp",
    });
    expect(recipe.instructions).toEqual([
      "Μουλιάζουμε τα φασόλια από το βράδυ.",
      // Το «2-3» δεν είναι αρίθμηση βήματος.
      "Βράζουμε 2-3 λεπτά και πετάμε το νερό.",
      "Σιγοβράζουμε για 1 ώρα με τα λαχανικά.",
    ]);
    const all = JSON.stringify(recipe);
    for (const noise of ["Αρχική", "διαφήμιση", "Γίγαντες", "Επικοινωνία", "color:red"]) {
      expect(all).not.toContain(noise);
    }
  });

  it("επικεφαλίδες σε <p><strong> και βήματα σε παραγράφους", () => {
    const recipe = parseRecipeHtml(PARAGRAPH_PAGE, PAGE)!;
    expect(recipe.title).toBe("Τηγανίτες");
    expect(recipe.ingredients).toEqual(["1 φλ. αλεύρι", "1 αυγό"]);
    expect(recipe.instructions).toEqual([
      "Χτυπάμε όλα τα υλικά μαζί μέχρι να γίνουν λείος χυλός.",
      "Ψήνουμε σε αντικολλητικό τηγάνι για 2 λεπτά από κάθε πλευρά.",
    ]);
  });

  it("άρθρο χωρίς λίστες: κρατά το κύριο κείμενο", () => {
    const recipe = parseRecipeHtml(ARTICLE_ONLY_PAGE, PAGE)!;
    expect(recipe.ingredients).toEqual([]);
    expect(recipe.articleText).toContain("Τσελεμεντέ");
    expect(recipe.articleText).toContain("μπεσαμέλ");
    expect(formatRecipePromptText(recipe)).toContain("Κείμενο του άρθρου:");
  });

  it("σελίδα χωρίς τίποτα χρήσιμο: null", () => {
    expect(parseRecipeHtml("<html><body><nav>μενού</nav></body></html>", PAGE)).toBeNull();
  });

  it("κωδικοποίηση windows-1253 από το Content-Type ή το <meta charset>", () => {
    const bytes = Buffer.from([0xf3, 0xe1, 0xeb, 0xdc, 0xf4, 0xe1]); // «σαλάτα»
    expect(decodeHtml(bytes, "text/html; charset=windows-1253")).toBe("σαλάτα");
    const withMeta = Buffer.concat([Buffer.from('<meta charset="iso-8859-7">'), bytes]);
    expect(decodeHtml(withMeta, "text/html")).toContain("σαλάτα");
  });
});

describe("βοηθητικά συνταγής", () => {
  it("διάρκειες ISO 8601 στα ελληνικά", () => {
    expect(formatRecipeDuration("PT45M")).toBe("45 λεπτά");
    expect(formatRecipeDuration("PT1H")).toBe("1 ώρα");
    expect(formatRecipeDuration("PT90M")).toBe("1 ώρα 30 λεπτά");
    expect(formatRecipeDuration("P1DT2H")).toBe("1 ημέρα 2 ώρες");
    expect(formatRecipeDuration("PT0M")).toBe("");
    expect(formatRecipeDuration("περίπου 20'")).toBe("περίπου 20'");
  });

  it("isHttpUrl και σύνοψη", () => {
    expect(isHttpUrl(" https://site.gr/a ")).toBe(true);
    expect(isHttpUrl("Γεμιστά https://site.gr")).toBe(false);
    expect(isHttpUrl("ftp://site.gr")).toBe(false);
    const recipe = parseRecipeHtml(JSON_LD_PAGE, PAGE)!;
    expect(summarizeRecipe(recipe)).toBe(
      "4 υλικά · 4 βήματα · προετοιμασία 30 λεπτά · μαγείρεμα 1 ώρα 15 λεπτά · μερίδες: 6 μερίδες",
    );
  });
});

// --- SSRF

describe("SSRF: μόνο δημόσιες διευθύνσεις", () => {
  it.each([
    "127.0.0.1",
    "127.10.0.1",
    "10.0.0.5",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "not-an-ip",
  ])("απορρίπτει %s", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(["8.8.8.8", "172.32.0.1", "172.15.0.1", "193.92.150.3", "2a00:1450:4001:80b::200e"])(
    "δέχεται τη δημόσια %s",
    (address) => {
      expect(isBlockedAddress(address)).toBe(false);
    },
  );

  const fetchUrl = async (url: string) => {
    const response = await FETCH_URL(
      localRequest("/api/recipe/fetch-url", { method: "POST", json: { url } }),
    );
    return { status: response.status, body: (await response.json()) as { error?: string } };
  };

  it.each([
    ["localhost", "http://localhost/recipe"],
    ["localhost με θύρα", "http://localhost:3000/api/projects"],
    ["υποτομέας του localhost", "http://app.localhost/"],
    ["127.0.0.1", "http://127.0.0.1:8080/"],
    ["IPv6 loopback", "http://[::1]/"],
    ["IPv4-mapped IPv6", "http://[::ffff:127.0.0.1]/"],
    ["10.*", "http://10.1.2.3/"],
    ["172.16.*", "https://172.16.5.4/"],
    ["192.168.*", "http://192.168.0.10/admin"],
    ["metadata 169.254.169.254", "http://169.254.169.254/latest/meta-data/"],
    ["δεκαδική μορφή του 127.0.0.1", "http://2130706433/"],
    ["δεκαεξαδική μορφή", "http://0x7f.0.0.1/"],
    ["όνομα χωρίς τελεία (intranet)", "http://router/"],
    [".local", "http://nas.local/"],
    ["file:", "file:///C:/Windows/win.ini"],
    ["ftp:", "ftp://example.com/recipe"],
    ["javascript:", "javascript:alert(1)"],
    ["data:", "data:text/html,<h1>x</h1>"],
    ["credentials", "https://user:pass@example.com/"],
    ["άκυρο URL", "not a url"],
  ])("%s: 400 χωρίς σύνδεση", async (_label, url) => {
    const { status, body } = await fetchUrl(url);
    expect(status).toBe(400);
    expect(body.error).toBeTruthy();
  });

  it("κενό URL: 400", async () => {
    expect((await fetchUrl("  ")).status).toBe(400);
  });

  it.each(foreignRequests("/api/recipe/fetch-url", { method: "POST", json: { url: PAGE } }))(
    "%s: 403",
    async (_label, make) => {
      expect((await FETCH_URL(make())).status).toBe(403);
    },
  );

  it.each(foreignRequests("/api/recipe/image", { method: "POST", json: { url: PAGE } }))(
    "εικόνα, %s: 403",
    async (_label, make) => {
      expect((await IMAGE(make())).status).toBe(403);
    },
  );

  it("η εικόνα από ιδιωτική διεύθυνση: 400", async () => {
    const response = await IMAGE(
      localRequest("/api/recipe/image", {
        method: "POST",
        json: { url: "http://192.168.1.20/photo.jpg" },
      }),
    );
    expect(response.status).toBe(400);
  });

  it("parsePublicHttpUrl κρατά τα δημόσια URL", () => {
    expect(parsePublicHttpUrl(" https://www.example.gr/a?b=1 ").href).toBe(
      "https://www.example.gr/a?b=1",
    );
  });
});

// --- Κατέβασμα από τοπικό «internet»

describe("κατέβασμα σελίδας και φωτογραφίας", () => {
  let server: http.Server;
  let base = "";
  const routes = new Map<string, http.RequestListener>();
  const seenHeaders: http.IncomingHttpHeaders[] = [];

  beforeAll(async () => {
    server = http.createServer((request, response) => {
      seenHeaders.push(request.headers);
      const handler = routes.get(request.url ?? "");
      if (handler) handler(request, response);
      else response.writeHead(404).end("not found");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const html = (body: string | Buffer, headers: http.OutgoingHttpHeaders = {}) =>
      ((_req, res) => {
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", ...headers });
        res.end(body);
      }) as http.RequestListener;
    routes.set("/gemista", html(gzipSync(JSON_LD_PAGE), { "content-encoding": "gzip" }));
    routes.set("/fasolada", html(HTML_PAGE));
    routes.set("/empty", html("<html><body></body></html>"));
    routes.set("/redirect", (_req, res) => res.writeHead(302, { location: "/gemista" }).end());
    routes.set("/to-ftp", (_req, res) => res.writeHead(301, { location: "ftp://example.com/x" }).end());
    routes.set("/to-private", (_req, res) =>
      res.writeHead(302, { location: "http://10.0.0.7/admin" }).end(),
    );
    routes.set("/to-localhost", (_req, res) =>
      res.writeHead(302, { location: `http://localhost:${(server.address() as AddressInfo).port}/gemista` }).end(),
    );
    routes.set("/loop", (_req, res) => res.writeHead(302, { location: "/loop" }).end());
    routes.set("/huge", (_req, res) => {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<p>" + "α".repeat(1_100_000) + "</p>"); // > 2 MB σε UTF-8
    });
    routes.set("/huge-gzip", (_req, res) => {
      res.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
      res.end(gzipSync(Buffer.alloc(3 * 1024 * 1024, 0x61))); // μικρό συμπιεσμένο, 3 MB αποσυμπιεσμένο
    });
    routes.set("/slow", () => undefined); // δεν απαντά ποτέ
    routes.set("/pdf", (_req, res) => res.writeHead(200, { "content-type": "application/pdf" }).end("%PDF"));
    routes.set("/photo.jpg", async (_req, res) => {
      res.writeHead(200, { "content-type": "image/jpeg" });
      res.end(await readFile(path.join(FIXTURES, "thumb-640x360.jpg")));
    });
    routes.set("/fake.png", (_req, res) => {
      res.writeHead(200, { "content-type": "image/png" });
      res.end("<html>not an image</html>");
    });
    routes.set("/page-as-image", html("<html></html>"));
    routes.set("/big.jpg", (_req, res) => {
      res.writeHead(200, { "content-type": "image/jpeg" });
      res.end(Buffer.alloc(11 * 1024 * 1024, 0xff));
    });
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  });

  /** Ο τοπικός server επιτρέπεται μόνο εδώ· οι υπόλοιποι έλεγχοι μένουν ίδιοι (10.* κ.λπ.). */
  const LOCAL_ONLY: NetworkOverrides = {
    isBlockedAddress: (address) => address !== "127.0.0.1" && isBlockedAddress(address),
  };
  const signal = () => new AbortController().signal;
  const statusOf = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return 0;
    } catch (error) {
      expect(error).toBeInstanceOf(UserFacingError);
      return (error as UserFacingError).status;
    }
  };

  it("JSON-LD σελίδα με gzip: συνταγή, formattedPromptText και κανονικό User-Agent", async () => {
    const recipe = await fetchRecipeFromUrl(`${base}/gemista`, signal(), LOCAL_ONLY);
    expect(recipe.title).toBe("Γεμιστά της Νάξου & μυρωδικά");
    expect(recipe.sourceUrl).toBe(`${base}/gemista`);
    expect(recipe.formattedPromptText).toContain("- 500 γρ. ρύζι");
    expect(recipe.formattedPromptText).toContain("3. Ψήνουμε στους 180°C για 75 λεπτά.");
    const headers = seenHeaders.at(-1)!;
    expect(headers["user-agent"]).toMatch(/^Mozilla\/5\.0 .*Chrome\//);
    expect(headers.accept).toContain("text/html");
  });

  it("HTML σελίδα χωρίς JSON-LD", async () => {
    const recipe = await fetchRecipeFromUrl(`${base}/fasolada`, signal(), LOCAL_ONLY);
    expect(recipe.source).toBe("html");
    expect(recipe.ingredients).toHaveLength(3);
  });

  it("ακολουθεί redirect μέσα σε http(s) και γράφει την τελική διεύθυνση", async () => {
    const recipe = await fetchRecipeFromUrl(`${base}/redirect`, signal(), LOCAL_ONLY);
    expect(recipe.sourceUrl).toBe(`${base}/gemista`);
  });

  it("χωρίς εξαίρεση για τον τοπικό server, ο ίδιος ο server απορρίπτεται (400)", async () => {
    expect(await statusOf(fetchRecipeFromUrl(`${base}/gemista`, signal()))).toBe(400);
  });

  it.each([
    ["redirect σε ftp:", "/to-ftp", 400],
    ["redirect σε 10.*", "/to-private", 400],
    ["redirect σε localhost", "/to-localhost", 400],
    ["ατέρμονα redirects", "/loop", 502],
    ["HTML πάνω από 2 MB", "/huge", 413],
    ["gzip που αποσυμπιέζεται σε πάνω από 2 MB", "/huge-gzip", 413],
    ["όχι HTML", "/pdf", 415],
    ["404", "/missing", 502],
    ["σελίδα χωρίς συνταγή ή κείμενο", "/empty", 422],
  ])("%s: %i", async (_label, route, status) => {
    expect(await statusOf(fetchRecipeFromUrl(`${base}${route}`, signal(), LOCAL_ONLY))).toBe(status);
  });

  it("timeout: 504", async () => {
    expect(
      await statusOf(
        fetchRecipeFromUrl(`${base}/slow`, signal(), { ...LOCAL_ONLY, timeoutMs: 300 }),
      ),
    ).toBe(504);
  });

  it("όνομα που επιλύεται σε ιδιωτική IP (ή σε έστω μία από πολλές): 400, χωρίς σύνδεση", async () => {
    const before = seenHeaders.length;
    for (const addresses of [
      [{ address: "192.168.1.10", family: 4 }],
      [
        { address: "93.184.216.34", family: 4 },
        { address: "127.0.0.1", family: 4 },
      ],
      [{ address: "::1", family: 6 }],
    ]) {
      expect(
        await statusOf(
          fetchRecipeFromUrl("http://recipes.example.com/x", signal(), {
            resolve: async () => addresses,
          }),
        ),
      ).toBe(400);
    }
    expect(seenHeaders.length).toBe(before);
  });

  it("όνομα που επιλύεται στον server: συνδέεται μόνο στην IP που ελέγχθηκε", async () => {
    const port = (server.address() as AddressInfo).port;
    const recipe = await fetchRecipeFromUrl(`http://recipes.example.com:${port}/gemista`, signal(), {
      ...LOCAL_ONLY,
      resolve: async () => [{ address: "127.0.0.1", family: 4 }],
    });
    expect(recipe.ingredients).toHaveLength(4);
    expect(seenHeaders.at(-1)!.host).toBe(`recipes.example.com:${port}`);
  });

  it("φωτογραφία: τυχαίο όνομα στο public/assets/, έγκυρη για το επεισόδιο", async () => {
    const first = await downloadRecipeImage(`${base}/photo.jpg`, signal(), LOCAL_ONLY);
    const second = await downloadRecipeImage(`${base}/photo.jpg`, signal(), LOCAL_ONLY);
    expect(first).toMatch(/^\/assets\/recipe-[0-9a-f]{16}\.jpg\?v=\d+$/);
    expect(second).not.toBe(first);
    const files = await readdir(path.join(project.root(), "public", "assets"));
    expect(files.filter((name) => name.startsWith("recipe-"))).toHaveLength(2);
    const saved = await readFile(
      path.join(project.root(), "public", "assets", first.split("?")[0].slice("/assets/".length)),
    );
    expect(saved.equals(await readFile(path.join(FIXTURES, "thumb-640x360.jpg")))).toBe(true);
    // Το URL περνά από το schema του επεισοδίου.
    const parsed = episodeSchema.safeParse({
      id: "ep-recipe",
      title: "Γεμιστά",
      presetId: "gastronomy-16-9",
      scenes: [
        {
          id: "s1",
          order: 0,
          title: "Α",
          narrationText: "",
          ttsText: "",
          imageUrl: first,
          motionType: "zoom-in",
          durationInSeconds: 4,
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it.each([
    ["τα bytes δεν είναι εικόνα (MIME image/png)", "/fake.png", 415],
    ["σελίδα HTML αντί για εικόνα", "/page-as-image", 415],
    ["πάνω από 10 MB", "/big.jpg", 413],
  ])("φωτογραφία, %s: %i", async (_label, route, status) => {
    expect(await statusOf(downloadRecipeImage(`${base}${route}`, signal(), LOCAL_ONLY))).toBe(status);
  });
});

// --- Master Prompt και 1-Click

const RECIPE: RecipeData = {
  title: "Γεμιστά της Νάξου",
  description: "Τα γεμιστά της γιαγιάς.",
  ingredients: ["8 ντομάτες", "500 γρ. ρύζι", "1/2 φλ. ελαιόλαδο"],
  instructions: ["Αδειάζουμε τις ντομάτες.", "Ψήνουμε στους 180°C για 75 λεπτά."],
  prepTime: "30 λεπτά",
  cookTime: "1 ώρα 15 λεπτά",
  yield: "6 μερίδες",
  region: "Κυκλαδίτικη",
  imageUrl: "https://syntages.example.gr/gemista.jpg",
  sourceUrl: PAGE,
  source: "json-ld",
};

describe("συνταγή στο Master Prompt", () => {
  it("περιέχει ακριβώς τα υλικά, τις ποσότητες, τα βήματα και τους χρόνους", () => {
    const prompt = buildMasterPrompt({ idea: "Γεμιστά", preset: gastronomy, sceneCount: 6, recipe: RECIPE });
    expect(prompt).toContain(`Source recipe (imported from ${PAGE})`);
    for (const item of RECIPE.ingredients) expect(prompt).toContain(`- ${item}`);
    expect(prompt).toContain("1. Αδειάζουμε τις ντομάτες.");
    expect(prompt).toContain("2. Ψήνουμε στους 180°C για 75 λεπτά.");
    expect(prompt).toContain("Χρόνος μαγειρέματος: 1 ώρα 15 λεπτά");
    expect(prompt).toContain("Μερίδες: 6 μερίδες");
    expect(prompt).toContain("single source of truth");
    expect(prompt).toContain('"step-badge" subheading uses the real temperature');
    expect(prompt).toContain("ttsText, say every quantity");
    // Το JSON Schema μένει στο τέλος, όπως πριν.
    expect(prompt).toContain('"additionalProperties": false');
  });

  it("χωρίς συνταγή, το prompt είναι ακριβώς όπως πριν", () => {
    const request = { idea: "Γεμιστά", preset: gastronomy, sceneCount: 6 };
    expect(buildMasterPrompt({ ...request, recipe: null })).toBe(buildMasterPrompt(request));
    expect(buildMasterPrompt(request)).not.toContain("Source recipe");
  });

  it("συνταγή σε κανάλι που δεν είναι Γαστρονομία: ζητά και κάρτες υλικών/βημάτων", () => {
    const without = buildEpisodePackPrompt({ idea: "Γεμιστά", preset: history, sceneCount: 5 });
    const withRecipe = buildEpisodePackPrompt({ idea: "Γεμιστά", preset: history, sceneCount: 5, recipe: RECIPE });
    expect(without.system).not.toContain('uses "ingredients"');
    expect(withRecipe.system).toContain('uses "ingredients"');
    expect(withRecipe.system).toContain("Βήμα N");
  });

  it("πολύ μεγάλη συνταγή: το κείμενο κόβεται σε όριο", () => {
    const long = { ...RECIPE, instructions: Array.from({ length: 40 }, (_, i) => `Βήμα ${i} ${"λέξη ".repeat(200)}`) };
    expect(formatRecipePromptText(long).length).toBeLessThanOrEqual(14_000);
  });
});

describe("/api/episode/generate με συνταγή", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const PACK = {
    title: "Γεμιστά της Νάξου",
    scenes: [1, 2, 3].map((n) => ({
      title: `Σκηνή ${n}`,
      narrationText: "Ψήνουμε στους 180°C.",
      ttsText: "",
      imagePrompt: "stuffed tomatoes",
      motionType: "zoom-in",
      overlayCard: { type: "none", heading: "", subheading: "", items: [] },
    })),
    seo: {
      youtubeTitles: ["Γεμιστά"],
      description: "Συνταγή.",
      tags: ["γεμιστά"],
      thumbnailPrompt: "tomato",
      blogArticleMarkdown: "# Γεμιστά",
    },
  };

  it("η συνταγή φτάνει αυτούσια στο Claude", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const calls = stubFetch(() => claudeStream(JSON.stringify(PACK)));
    const response = await GENERATE(
      localRequest("/api/episode/generate", {
        method: "POST",
        json: {
          idea: "Γεμιστά",
          presetId: "gastronomy-16-9",
          sceneCount: 3,
          recipe: { ...RECIPE, formattedPromptText: "αγνοείται" },
        },
      }),
    );
    expect(response.status).toBe(200);
    const sent = JSON.stringify(calls[0].body.messages);
    for (const item of RECIPE.ingredients) expect(sent).toContain(item);
    expect(sent).toContain("Ψήνουμε στους 180°C για 75 λεπτά.");
    expect(sent).not.toContain("αγνοείται");
    expect(JSON.stringify(calls[0].body.system)).toContain("single source of truth");
  });

  it("συνταγή με μη έγκυρο sourceUrl: 400", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "sk-ant-test");
    const response = await GENERATE(
      localRequest("/api/episode/generate", {
        method: "POST",
        json: {
          idea: "Γεμιστά",
          presetId: "gastronomy-16-9",
          recipe: { ...RECIPE, sourceUrl: "javascript:alert(1)" },
        },
      }),
    );
    expect(response.status).toBe(400);
  });
});
