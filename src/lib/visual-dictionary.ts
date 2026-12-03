import { z } from "zod";
import type { VisualTerm, VisualTermInput } from "../types/visual-dictionary";
import { idSchema } from "./episode-schema";

/**
 * Εικαστικό Λεξικό (Milestone 6): ελληνικά υλικά και τεχνικές -> ακριβής οπτική περιγραφή στα
 * αγγλικά για το Midjourney. Κοινό για server και browser, χωρίς `node:` imports.
 */

export const MAX_VISUAL_TERM = 60;
export const MAX_VISUAL_ALIASES = 10;
export const MAX_VISUAL_DESCRIPTION = 300;
export const MAX_VISUAL_TERMS = 1000;

const termText = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label}: δεν μπορεί να είναι κενό`)
    .max(MAX_VISUAL_TERM, `${label}: έως ${MAX_VISUAL_TERM} χαρακτήρες`)
    .transform((value) => value.normalize("NFC").replace(/\s+/gu, " "));

export const visualTermInputSchema = z.object({
  term: termText("Όρος"),
  aliases: z
    .array(termText("Άλλη ονομασία"))
    .max(MAX_VISUAL_ALIASES, `Έως ${MAX_VISUAL_ALIASES} άλλες ονομασίες`)
    .default([]),
  description: z
    .string()
    .trim()
    .min(1, "Περιγραφή: δεν μπορεί να είναι κενή")
    .max(MAX_VISUAL_DESCRIPTION, `Περιγραφή: έως ${MAX_VISUAL_DESCRIPTION} χαρακτήρες`)
    // Μπαίνει μέσα σε prompt και σε εισαγωγικά: χωρίς αλλαγές γραμμής και διπλά εισαγωγικά.
    .transform((value) => value.replace(/\s+/gu, " ").replaceAll('"', "'")),
}) satisfies z.ZodType<VisualTermInput, unknown>;

export const visualTermSchema = visualTermInputSchema.extend({
  id: idSchema,
}) satisfies z.ZodType<VisualTerm, unknown>;

export const visualDictionaryFileSchema = z.object({
  terms: z.array(visualTermSchema).max(MAX_VISUAL_TERMS),
});

// --- Αναγνώριση μέσα σε κείμενο

/** Πεζά, χωρίς τόνους και διαλυτικά, τελικό σίγμα ως σ. */
export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("el")
    .replaceAll("ς", "σ");
}

const words = (text: string) =>
  normalizeForMatch(text).match(/[\p{L}\p{N}]+/gu) ?? [];

/** Ελληνικές (και απλές λατινικές) καταλήξεις: το θέμα της λέξης ταιριάζει σε όλες τις κλίσεις. */
const ENDING = /(?:ουσ|ων|οσ|ου|εσ|ασ|ησ|ισ|υσ|α|ε|η|ι|ο|υ|ω|σ)$/u;

/** «τσιγαρίζω» -> «τσιγαριζ», «φύλλο» -> «φυλλ», «ντάκος» -> «ντακ». Τουλάχιστον 3 γράμματα. */
export function stemOf(word: string): string {
  const stem = word.replace(ENDING, "");
  return stem.length >= 3 ? stem : word;
}

/**
 * Τι μπορεί να ακολουθεί το θέμα: μόνο κάτι που μοιάζει με κατάληξη (φωνήεντα και προαιρετικά
 * -σ, -ν, -με, -τε). Έτσι το «ντακ-» πιάνει «ντάκοι», «ντάκους», το «τσιγαριζ-» το
 * «τσιγαρίζουμε», αλλά όχι το «Ντακότα» ή την «κρουστάδα».
 */
const INFLECTION = /^(?:[αεηιουω]{0,3}(?:σ|ν|με|τε)?|[aeiou]{0,2}s?)$/u;

const matchesWord = (token: string, stem: string) =>
  token.startsWith(stem) && INFLECTION.test(token.slice(stem.length));

/** Η θέση της πρώτης εμφάνισης μιας φράσης (μία ή περισσότερες λέξεις) στις λέξεις του κειμένου. */
function findPhrase(tokens: string[], phrase: string): number {
  const stems = words(phrase).map(stemOf);
  if (stems.length === 0) return -1;
  for (let i = 0; i + stems.length <= tokens.length; i += 1) {
    if (stems.every((stem, j) => matchesWord(tokens[i + j], stem))) return i;
  }
  return -1;
}

/**
 * Οι όροι του λεξικού που εμφανίζονται στο κείμενο (με τον όρο ή μια άλλη ονομασία, σε
 * οποιαδήποτε κλίση), με τη σειρά που εμφανίζονται.
 */
export function findVisualTerms(
  text: string,
  terms: readonly VisualTerm[],
): VisualTerm[] {
  const tokens = words(text);
  if (tokens.length === 0) return [];
  return terms
    .map((term) => {
      const positions = [term.term, ...term.aliases]
        .map((phrase) => findPhrase(tokens, phrase))
        .filter((position) => position >= 0);
      return { term, position: positions.length ? Math.min(...positions) : -1 };
    })
    .filter((item) => item.position >= 0)
    .sort((a, b) => a.position - b.position)
    .map((item) => item.term);
}

/** Ένας όρος ή μια ονομασία που υπάρχει ήδη στο λεξικό (χωρίς διάκριση τόνων και πεζών-κεφαλαίων). */
export function findDuplicateVisualTerm(
  terms: readonly VisualTerm[],
  candidate: Pick<VisualTermInput, "term" | "aliases">,
  ignoreId?: string,
): { existing: VisualTerm; name: string } | undefined {
  const key = (value: string) => words(value).join(" ");
  const wanted = new Map(
    [candidate.term, ...candidate.aliases].map((name) => [key(name), name]),
  );
  for (const existing of terms) {
    if (existing.id === ignoreId) continue;
    for (const name of [existing.term, ...existing.aliases]) {
      const found = wanted.get(key(name));
      if (found !== undefined) return { existing, name: found };
    }
  }
  return undefined;
}

/** Η ενότητα του prompt για τους όρους που βρέθηκαν· "" αν δεν βρέθηκε κανένας. */
export function formatVisualDictionaryPrompt(matches: readonly VisualTerm[]): string {
  if (matches.length === 0) return "";
  const lines = matches.map((item) => {
    const names = [item.term, ...item.aliases].join(" / ");
    return `- ${names}: "${item.description}"`;
  });
  return `Visual dictionary: this episode mentions traditional Greek ingredients or techniques that image models do not know by name. Whenever a scene shows one of them, its imagePrompt must describe it with this exact English wording (never the Greek word alone, never a generic substitute):
${lines.join("\n")}`;
}
