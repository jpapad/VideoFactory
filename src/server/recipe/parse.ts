import {
  formatRecipeDuration,
  MAX_RECIPE_ARTICLE,
  MAX_RECIPE_DESCRIPTION,
  MAX_RECIPE_INGREDIENT,
  MAX_RECIPE_INGREDIENTS,
  MAX_RECIPE_SHORT,
  MAX_RECIPE_STEP,
  MAX_RECIPE_STEPS,
  MAX_RECIPE_TITLE,
  MAX_RECIPE_URL,
  truncateText,
  type RecipeData,
} from "../../lib/recipe";
import { parsePublicHttpUrl } from "../net/public-fetch";

/**
 * Διαβάζει μια συνταγή από HTML, χωρίς DOM και χωρίς να εκτελεί τίποτα από τη σελίδα.
 *
 * 1. Schema.org Recipe σε <script type="application/ld+json"> (και μέσα σε @graph, mainEntity
 *    ή λίστες). Το έχουν σχεδόν όλα τα sites συνταγών, γιατί το χρησιμοποιεί η Google.
 * 2. Αλλιώς: <h1>, meta περιγραφή/εικόνα και οι λίστες κάτω από επικεφαλίδες όπως «Υλικά» και
 *    «Εκτέλεση», αφού αφαιρεθούν scripts, styles, μενού και footers. Αν δεν υπάρχουν λίστες,
 *    κρατά το κύριο κείμενο του άρθρου.
 */

// --- Κείμενο

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  laquo: "«",
  raquo: "»",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  bdquo: "„",
  middot: "·",
  bull: "•",
  deg: "°",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  frac13: "⅓",
  frac23: "⅔",
  times: "×",
  minus: "−",
  copy: "©",
  reg: "®",
  trade: "™",
  euro: "€",
  eacute: "é",
  egrave: "è",
  agrave: "à",
  ccedil: "ç",
  ouml: "ö",
  uuml: "ü",
  auml: "ä",
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return match;
      if (code >= 0xd800 && code <= 0xdfff) return match;
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match;
  });
}

const BLOCK_BREAK =
  /<\s*(br|\/p|\/li|\/div|\/h[1-6]|\/tr|\/section|\/article|\/blockquote)\b[^>]*>/gi;

/** HTML σε απλό κείμενο, με αλλαγές γραμμής στα όρια των blocks. */
export function htmlToText(html: string): string {
  const withBreaks = html.replace(BLOCK_BREAK, "\n").replace(/<[^>]*>/g, " ");
  return decodeEntities(withBreaks)
    .replace(/<[^>]*>/g, " ")
    .split("\n")
    .map((line) => line.replace(/[\s ]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Μία γραμμή: χωρίς tags και entities, με μονά κενά. */
export function cleanLine(value: string): string {
  return htmlToText(value).replace(/\n+/g, " ").trim();
}

const clip = (value: string, max: number) => truncateText(cleanLine(value), max);

function cleanList(values: string[], maxItems: number, maxItem: number): string[] {
  const out: string[] = [];
  for (const value of values) {
    const line = clip(value, maxItem);
    if (line && out.at(-1) !== line) out.push(line);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** «1. Ανάβουμε…», «Βήμα 2: …», «Step 3 -» -> μόνο το κείμενο του βήματος. */
function stripStepNumber(value: string): string {
  return value
    .replace(
      /^\s*(?:(?:βήμα|step)\s*\d{1,2}\s*[.):\-–]?|\d{1,2}\s*[.)](?!\d)|\d{1,2}\s*:(?!\d))\s*/i,
      "",
    )
    .trim();
}

// --- Βοηθητικά για JSON-LD

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function hasType(node: JsonObject, type: string): boolean {
  const raw = node["@type"];
  const types = Array.isArray(raw) ? raw : [raw];
  return types.some(
    (item) =>
      typeof item === "string" &&
      item.replace(/^(?:https?:\/\/schema\.org\/|schema:)/i, "").toLowerCase() ===
        type.toLowerCase(),
  );
}

function asStrings(value: Json | undefined): string[] {
  if (value === undefined || value === null) return [];
  if (typeof value === "string") return [value];
  if (typeof value === "number") return [String(value)];
  if (Array.isArray(value)) return value.flatMap((item) => asStrings(item));
  if (isObject(value)) {
    for (const key of ["name", "text", "value", "@value"]) {
      if (typeof value[key] === "string" || typeof value[key] === "number") {
        return [String(value[key])];
      }
    }
  }
  return [];
}

function firstString(value: Json | undefined): string {
  return asStrings(value)[0] ?? "";
}

/** Διαβάζει JSON από <script>, με ανοχή σε HTML σχόλια, CDATA και χαρακτήρες ελέγχου. */
function parseJsonLd(raw: string): Json | undefined {
  const trimmed = raw
    .trim()
    .replace(/^<!--/, "")
    .replace(/-->$/, "")
    .replace(/^\/\*\s*<!\[CDATA\[\s*\*\//, "")
    .replace(/\/\*\s*\]\]>\s*\*\/$/, "")
    .trim();
  for (const candidate of [trimmed, trimmed.replace(/[\u0000-\u001f]+/g, " ")]) {
    try {
      return JSON.parse(candidate) as Json;
    } catch {
      // δοκιμάζουμε την επόμενη εκδοχή
    }
  }
  return undefined;
}

const JSON_LD_SCRIPT =
  /<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script\s*>/gi;

/** Όλα τα Recipe nodes της σελίδας, σε όποιο βάθος κι αν είναι (@graph, mainEntity, λίστες). */
export function findJsonLdRecipes(html: string): JsonObject[] {
  const recipes: JsonObject[] = [];
  const visit = (node: Json | undefined, depth: number) => {
    if (depth > 8 || node === undefined || node === null) return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item, depth + 1);
      return;
    }
    if (!isObject(node)) return;
    if (hasType(node, "Recipe")) {
      recipes.push(node);
      return;
    }
    for (const value of Object.values(node)) {
      if (typeof value === "object" && value !== null) visit(value, depth + 1);
    }
  };
  for (const match of html.matchAll(JSON_LD_SCRIPT)) {
    visit(parseJsonLd(match[1]), 0);
  }
  return recipes;
}

/** recipeInstructions: string, λίστα από strings, HowToStep, HowToSection ή ItemList. */
function collectSteps(value: Json | undefined, out: string[], section: string, depth = 0): void {
  if (depth > 6 || value === undefined || value === null) return;
  if (typeof value === "string") {
    for (const line of htmlToText(value).split("\n")) {
      const step = stripStepNumber(line);
      if (step) out.push(section ? `${section}: ${step}` : step);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectSteps(item, out, section, depth + 1);
    return;
  }
  if (!isObject(value)) return;
  const items = value.itemListElement ?? value.steps;
  if (hasType(value, "HowToSection") || (items !== undefined && !value.text)) {
    const name = cleanLine(firstString(value.name));
    collectSteps(items, out, name || section, depth + 1);
    return;
  }
  const text = firstString(value.text) || firstString(value.name) || firstString(value.description);
  if (text) collectSteps(text, out, section, depth + 1);
}

/** Η εικόνα ως απόλυτο, δημόσιο http(s) URL· αλλιώς "". */
function resolveImageUrl(value: Json | undefined, pageUrl: string, depth = 0): string {
  if (depth > 4 || value === undefined || value === null) return "";
  if (Array.isArray(value)) {
    for (const item of value) {
      const url = resolveImageUrl(item, pageUrl, depth + 1);
      if (url) return url;
    }
    return "";
  }
  if (isObject(value)) {
    return resolveImageUrl(value.url ?? value.contentUrl ?? value["@id"], pageUrl, depth + 1);
  }
  if (typeof value !== "string" || value.trim() === "") return "";
  try {
    const absolute = new URL(decodeEntities(value.trim()), pageUrl);
    const href = parsePublicHttpUrl(absolute.href).href;
    return href.length <= MAX_RECIPE_URL ? href : "";
  } catch {
    return "";
  }
}

/** recipeYield: «4», ["4", "4 μερίδες"] -> η πιο περιγραφική εκδοχή. */
function pickYield(value: Json | undefined): string {
  const options = asStrings(value).map(cleanLine).filter(Boolean);
  return options.find((item) => /\D/.test(item)) ?? options[0] ?? "";
}

function recipeFromJsonLd(node: JsonObject, pageUrl: string): RecipeData {
  const steps: string[] = [];
  collectSteps(node.recipeInstructions, steps, "");
  const ingredients = asStrings(node.recipeIngredient ?? node.ingredients).flatMap(
    (item) => htmlToText(item).split("\n"),
  );
  return {
    title: clip(firstString(node.name) || firstString(node.headline), MAX_RECIPE_TITLE),
    description: clip(firstString(node.description), MAX_RECIPE_DESCRIPTION),
    ingredients: cleanList(ingredients, MAX_RECIPE_INGREDIENTS, MAX_RECIPE_INGREDIENT),
    instructions: cleanList(steps, MAX_RECIPE_STEPS, MAX_RECIPE_STEP),
    prepTime: clip(formatRecipeDuration(cleanLine(firstString(node.prepTime))), MAX_RECIPE_SHORT),
    cookTime: clip(formatRecipeDuration(cleanLine(firstString(node.cookTime))), MAX_RECIPE_SHORT),
    yield: clip(pickYield(node.recipeYield ?? node.yield), MAX_RECIPE_SHORT),
    region: clip(
      asStrings(node.recipeCuisine).map(cleanLine).filter(Boolean).join(", "),
      MAX_RECIPE_SHORT,
    ),
    imageUrl: resolveImageUrl(node.image ?? node.thumbnailUrl, pageUrl),
    sourceUrl: pageUrl,
    source: "json-ld",
  };
}

// --- Fallback από το HTML

const REMOVED_BLOCKS = [
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "iframe",
  "nav",
  "footer",
  "aside",
  "form",
  "button",
  "select",
];

function stripBlocks(html: string, tags: readonly string[]): string {
  let out = html.replace(/<!--[\s\S]*?-->/g, " ");
  for (const tag of tags) {
    const pattern = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, "gi");
    // Επαναλαμβάνεται για εμφωλευμένα blocks του ίδιου tag.
    for (let i = 0; i < 4; i += 1) {
      const next = out.replace(pattern, " ");
      if (next === out) break;
      out = next;
    }
    out = out.replace(new RegExp(`<${tag}\\b[^>]*\\/?>`, "gi"), " ");
  }
  return out;
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const match of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[match[1].toLowerCase()] = decodeEntities(match[3] ?? match[4] ?? match[5] ?? "");
  }
  return out;
}

function metaContent(html: string, names: string[]): string {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(match[0]);
    const key = (attrs.property ?? attrs.name ?? attrs.itemprop ?? "").toLowerCase();
    if (names.includes(key) && attrs.content?.trim()) return attrs.content.trim();
  }
  return "";
}

/** Το εσωτερικό του πρώτου (ή του μεγαλύτερου) <tag>…</tag>. */
function innerOf(html: string, tag: string): string | null {
  let best: string | null = null;
  for (const match of html.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}\\s*>`, "gi"))) {
    if (best === null || match[1].length > best.length) best = match[1];
  }
  return best;
}

function listItems(html: string): string[] {
  return [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li\s*>/gi)].map((match) => match[1]);
}

const INGREDIENTS_HEADING = /(υλικά|υλικα|συστατικά|τι (?:θα )?χρειαζ|ingredients)/i;
const STEPS_HEADING =
  /(εκτέλεση|εκτελεση|οδηγίες|παρασκευή|παρασκευη|διαδικασία|βήματα|τρόπος|μέθοδος|instructions|directions|method|preparation)/i;

interface Heading {
  start: number;
  end: number;
  level: number;
  text: string;
}

/** Επικεφαλίδες h1–h6, καθώς και <p>/<strong> που λειτουργούν ως επικεφαλίδα (π.χ. «<p><strong>Υλικά</strong></p>»). */
function findHeadings(html: string): Heading[] {
  const headings: Heading[] = [];
  for (const match of html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)) {
    headings.push({
      start: match.index,
      end: match.index + match[0].length,
      level: Number(match[1]),
      text: cleanLine(match[2]),
    });
  }
  for (const match of html.matchAll(
    /<p\b[^>]*>\s*<(strong|b)\b[^>]*>([\s\S]{1,80}?)<\/\1\s*>\s*:?\s*<\/p\s*>/gi,
  )) {
    headings.push({
      start: match.index,
      end: match.index + match[0].length,
      level: 7,
      text: cleanLine(match[2]),
    });
  }
  return headings.sort((a, b) => a.start - b.start);
}

/** Τα στοιχεία της ενότητας κάτω από την πρώτη επικεφαλίδα που ταιριάζει. */
function sectionItems(html: string, headings: Heading[], pattern: RegExp): string[] {
  const index = headings.findIndex(
    (heading) => heading.text.length <= 60 && pattern.test(heading.text),
  );
  if (index === -1) return [];
  const heading = headings[index];
  // Η ενότητα τελειώνει στην επόμενη επικεφαλίδα ίδιου ή ανώτερου επιπέδου, ή σε αυτήν της
  // άλλης ενότητας (π.χ. τα υλικά τελειώνουν στην «Εκτέλεση»).
  const other = pattern === INGREDIENTS_HEADING ? STEPS_HEADING : INGREDIENTS_HEADING;
  const next = headings
    .slice(index + 1)
    .find(
      (candidate) =>
        (candidate.level <= heading.level && candidate.level <= 6) ||
        (candidate.text.length <= 60 && other.test(candidate.text)),
    );
  const section = html.slice(heading.end, next ? next.start : heading.end + 30_000);
  const items = listItems(section);
  if (items.length > 0) return items;
  return [...section.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi)].map((match) => match[1]);
}

/** Λίστα με class που περιέχει τη λέξη (π.χ. «recipe-ingredients», «wprm-recipe-instruction»). */
function classItems(html: string, word: RegExp): string[] {
  for (const match of html.matchAll(/<(ul|ol)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi)) {
    const attrs = attributes(match[2]);
    if (word.test(`${attrs.class ?? ""} ${attrs.id ?? ""} ${attrs.itemprop ?? ""}`)) {
      const items = listItems(match[3]);
      if (items.length > 0) return items;
    }
  }
  const singles = [...html.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li\s*>/gi)]
    .filter((match) => {
      const attrs = attributes(match[1]);
      return word.test(`${attrs.class ?? ""} ${attrs.itemprop ?? ""}`);
    })
    .map((match) => match[2]);
  return singles;
}

function cleanTitle(value: string): string {
  // «Γεμιστά | Το Blog μου» -> «Γεμιστά»
  return value.split(/\s+[|–—]\s+|\s+-\s+(?=[^-]+$)/)[0].trim();
}

function recipeFromHtml(html: string, pageUrl: string): RecipeData | null {
  const noScripts = stripBlocks(html, ["script", "style", "noscript", "template", "svg"]);
  const scope =
    innerOf(noScripts, "article") ?? innerOf(noScripts, "main") ?? innerOf(noScripts, "body") ?? noScripts;

  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i.exec(scope) ?? /<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i.exec(noScripts);
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  const title = clip(
    (h1 ? cleanLine(h1[1]) : "") ||
      metaContent(html, ["og:title", "twitter:title"]) ||
      cleanTitle(titleTag ? cleanLine(titleTag[1]) : ""),
    MAX_RECIPE_TITLE,
  );

  const content = stripBlocks(scope, REMOVED_BLOCKS.concat("header"));
  const headings = findHeadings(content);
  let ingredients = classItems(content, /ingredient/i);
  if (ingredients.length === 0) ingredients = sectionItems(content, headings, INGREDIENTS_HEADING);
  let steps = classItems(content, /instruction|direction|recipe-?step|method/i);
  if (steps.length === 0) steps = sectionItems(content, headings, STEPS_HEADING);

  const paragraphs = [...content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi)]
    .map((match) => cleanLine(match[1]))
    .filter((text) => text.length >= 40);
  const description = clip(
    metaContent(html, ["og:description", "description", "twitter:description"]) ||
      (paragraphs[0] ?? ""),
    MAX_RECIPE_DESCRIPTION,
  );

  const recipe: RecipeData = {
    title,
    description,
    ingredients: cleanList(ingredients, MAX_RECIPE_INGREDIENTS, MAX_RECIPE_INGREDIENT),
    instructions: cleanList(steps.map((step) => stripStepNumber(cleanLine(step))), MAX_RECIPE_STEPS, MAX_RECIPE_STEP),
    prepTime: "",
    cookTime: "",
    yield: "",
    region: "",
    imageUrl: resolveImageUrl(metaContent(html, ["og:image", "og:image:url", "twitter:image"]), pageUrl),
    sourceUrl: pageUrl,
    source: "html",
  };
  if (recipe.ingredients.length === 0 || recipe.instructions.length === 0) {
    const article = truncateText(paragraphs.join("\n\n"), MAX_RECIPE_ARTICLE);
    if (article) recipe.articleText = article;
  }
  if (!recipe.title) return null;
  if (recipe.ingredients.length === 0 && recipe.instructions.length === 0 && !recipe.articleText) {
    return null;
  }
  return recipe;
}

/**
 * Η συνταγή της σελίδας. Προτιμά το JSON-LD· αν εκεί λείπουν υλικά ή βήματα, τα συμπληρώνει
 * από το HTML. null αν η σελίδα δεν έχει τίποτα που να μοιάζει με συνταγή ή άρθρο.
 */
export function parseRecipeHtml(html: string, pageUrl: string): RecipeData | null {
  const candidates = findJsonLdRecipes(html).map((node) => recipeFromJsonLd(node, pageUrl));
  const fromJsonLd =
    candidates.find((item) => item.title && item.ingredients.length > 0) ??
    candidates.find((item) => item.title);
  if (!fromJsonLd) return recipeFromHtml(html, pageUrl);

  if (fromJsonLd.ingredients.length === 0 || fromJsonLd.instructions.length === 0) {
    const fallback = recipeFromHtml(html, pageUrl);
    if (fallback) {
      if (fromJsonLd.ingredients.length === 0) fromJsonLd.ingredients = fallback.ingredients;
      if (fromJsonLd.instructions.length === 0) fromJsonLd.instructions = fallback.instructions;
      if (fromJsonLd.ingredients.length === 0 || fromJsonLd.instructions.length === 0) {
        if (fallback.articleText) fromJsonLd.articleText = fallback.articleText;
      }
    }
  }
  if (!fromJsonLd.imageUrl) {
    fromJsonLd.imageUrl = resolveImageUrl(
      metaContent(html, ["og:image", "og:image:url", "twitter:image"]),
      pageUrl,
    );
  }
  if (!fromJsonLd.description) {
    fromJsonLd.description = clip(
      metaContent(html, ["og:description", "description"]),
      MAX_RECIPE_DESCRIPTION,
    );
  }
  return fromJsonLd;
}

/** Η κωδικοποίηση της σελίδας: από το Content-Type ή από το <meta charset>. */
export function detectCharset(contentType: string, head: Buffer): string {
  const fromHeader = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType)?.[1];
  if (fromHeader) return fromHeader.toLowerCase();
  const sniff = head.subarray(0, 4096).toString("latin1");
  const fromMeta =
    /<meta\b[^>]*charset\s*=\s*["']?([\w.:-]+)/i.exec(sniff)?.[1];
  return (fromMeta ?? "utf-8").toLowerCase();
}

export function decodeHtml(body: Buffer, contentType: string): string {
  const charset = detectCharset(contentType, body);
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}
