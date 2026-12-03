import { z } from "zod";

/**
 * Συνταγή που εισάγεται από URL (Recipe URL Importer). Κοινό για server και browser: χωρίς `node:`
 * imports. Ο server τη διαβάζει από τη σελίδα· το LLM και το Master Prompt την παίρνουν ως
 * τη μοναδική πηγή για υλικά, ποσότητες και βήματα.
 */

export const MAX_RECIPE_URL = 2048;
export const MAX_RECIPE_TITLE = 200;
export const MAX_RECIPE_DESCRIPTION = 1500;
export const MAX_RECIPE_SHORT = 120;
export const MAX_RECIPE_INGREDIENTS = 60;
export const MAX_RECIPE_INGREDIENT = 300;
export const MAX_RECIPE_STEPS = 40;
export const MAX_RECIPE_STEP = 1200;
export const MAX_RECIPE_ARTICLE = 6000;
/** Το κείμενο της συνταγής μέσα στο prompt δεν ξεπερνά αυτό το όριο. */
export const MAX_RECIPE_PROMPT_TEXT = 14_000;

export type RecipeSource = "json-ld" | "html";

export interface RecipeData {
  title: string;
  description: string;
  /** Κάθε υλικό με την ποσότητά του, όπως γράφεται στη σελίδα. */
  ingredients: string[];
  /** Τα βήματα με τη σειρά. Βήματα από ενότητα (HowToSection) έχουν πρόθεμα «Ενότητα: ». */
  instructions: string[];
  prepTime: string;
  cookTime: string;
  yield: string;
  region: string;
  /** Φωτογραφία του άρθρου (δημόσιο http/https URL) ή "". */
  imageUrl: string;
  sourceUrl: string;
  /** Από πού βγήκε: Schema.org Recipe (JSON-LD) ή ανάγνωση του HTML. */
  source: RecipeSource;
  /** Μόνο όταν δεν βρέθηκαν λίστες υλικών/βημάτων: το κύριο κείμενο του άρθρου. */
  articleText?: string;
}

export interface FetchedRecipe extends RecipeData {
  formattedPromptText: string;
}

const text = (max: number) => z.string().trim().max(max);
const list = (maxItems: number, maxItem: number) =>
  z.array(text(maxItem).min(1)).max(maxItems);

/** Ό,τι στέλνει ο browser στο 1-click generate. Το formattedPromptText ξαναφτιάχνεται στον server. */
export const recipeSchema = z.object({
  title: text(MAX_RECIPE_TITLE).min(1, "Η συνταγή δεν έχει τίτλο"),
  description: text(MAX_RECIPE_DESCRIPTION),
  ingredients: list(MAX_RECIPE_INGREDIENTS, MAX_RECIPE_INGREDIENT),
  instructions: list(MAX_RECIPE_STEPS, MAX_RECIPE_STEP),
  prepTime: text(MAX_RECIPE_SHORT),
  cookTime: text(MAX_RECIPE_SHORT),
  yield: text(MAX_RECIPE_SHORT),
  region: text(MAX_RECIPE_SHORT),
  imageUrl: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(MAX_RECIPE_URL)]),
  sourceUrl: z.url({ protocol: /^https?$/ }).max(MAX_RECIPE_URL),
  source: z.enum(["json-ld", "html"]),
  articleText: text(MAX_RECIPE_ARTICLE).optional(),
});

/** Το κείμενο της Ιδέας είναι ένα σκέτο http(s) URL; */
export function isHttpUrl(value: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(value.trim());
}

/** Κόβει σε όριο χαρακτήρων χωρίς να σπάει λέξη, με «…» στο τέλος. */
export function truncateText(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/**
 * Διάρκεια ISO 8601 (PT1H30M, P1DT2H, PT90M) σε ελληνικά: «1 ώρα 30 λεπτά».
 * Ό,τι δεν είναι ISO μένει όπως είναι («45 λεπτά»). Μηδενική διάρκεια -> "".
 */
export function formatRecipeDuration(value: string): string {
  const trimmed = value.trim();
  const match =
    /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(
      trimmed,
    );
  if (!match || trimmed.toUpperCase() === "P" || trimmed.toUpperCase() === "PT") {
    return trimmed;
  }
  const [, d, h, m, s] = match;
  let minutes = Math.round(
    Number(d ?? 0) * 1440 + Number(h ?? 0) * 60 + Number(m ?? 0) + Number(s ?? 0) / 60,
  );
  if (minutes === 0) {
    const seconds = Math.round(Number(s ?? 0));
    return seconds > 0 ? plural(seconds, "δευτερόλεπτο", "δευτερόλεπτα") : "";
  }
  const days = Math.floor(minutes / 1440);
  minutes -= days * 1440;
  const hours = Math.floor(minutes / 60);
  minutes -= hours * 60;
  return [
    days ? plural(days, "ημέρα", "ημέρες") : "",
    hours ? plural(hours, "ώρα", "ώρες") : "",
    minutes ? plural(minutes, "λεπτό", "λεπτά") : "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Η συνταγή ως καθαρό κείμενο για το LLM και το Master Prompt: ίδιο και στους δύο δρόμους,
 * ώστε να βγαίνει το ίδιο επεισόδιο.
 */
export function formatRecipePromptText(recipe: RecipeData): string {
  const lines: string[] = [`Τίτλος: ${recipe.title}`, `Πηγή: ${recipe.sourceUrl}`];
  if (recipe.description) lines.push(`Περιγραφή: ${recipe.description}`);
  if (recipe.region) lines.push(`Κουζίνα / περιοχή: ${recipe.region}`);
  if (recipe.yield) lines.push(`Μερίδες: ${recipe.yield}`);
  if (recipe.prepTime) lines.push(`Χρόνος προετοιμασίας: ${recipe.prepTime}`);
  if (recipe.cookTime) lines.push(`Χρόνος μαγειρέματος: ${recipe.cookTime}`);
  if (recipe.ingredients.length > 0) {
    lines.push("", "Υλικά:", ...recipe.ingredients.map((item) => `- ${item}`));
  }
  if (recipe.instructions.length > 0) {
    lines.push(
      "",
      "Εκτέλεση:",
      ...recipe.instructions.map((step, index) => `${index + 1}. ${step}`),
    );
  }
  if (recipe.articleText) {
    lines.push("", "Κείμενο του άρθρου:", recipe.articleText);
  }
  return truncateText(lines.join("\n"), MAX_RECIPE_PROMPT_TEXT);
}

export function withPromptText(recipe: RecipeData): FetchedRecipe {
  return { ...recipe, formattedPromptText: formatRecipePromptText(recipe) };
}

/** Μια γραμμή σύνοψης: «12 υλικά · 6 βήματα · 1 ώρα 30 λεπτά». */
export function summarizeRecipe(recipe: RecipeData): string {
  return [
    plural(recipe.ingredients.length, "υλικό", "υλικά"),
    plural(recipe.instructions.length, "βήμα", "βήματα"),
    recipe.prepTime ? `προετοιμασία ${recipe.prepTime}` : "",
    recipe.cookTime ? `μαγείρεμα ${recipe.cookTime}` : "",
    recipe.yield ? `μερίδες: ${recipe.yield}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
