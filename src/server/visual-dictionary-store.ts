import { visualDictionaryFileSchema } from "../lib/visual-dictionary";
import type { VisualTerm } from "../types/visual-dictionary";
import { createJsonStore } from "./json-store";

const store = createJsonStore({
  relativePath: "data/visual-dictionary.json",
  schema: visualDictionaryFileSchema,
  empty: () => ({ terms: [] }),
  // Σταθερή σειρά πεδίων, ώστε το αρχείο να διορθώνεται εύκολα και με το χέρι.
  serialize: ({ terms }) => ({
    terms: terms.map(({ id, term, aliases, description }) => ({
      id,
      term,
      aliases,
      description,
    })),
  }),
});

/** Αρχείο που λείπει = κενό λεξικό. Χαλασμένο αρχείο = σφάλμα, ώστε να μην το σβήσουμε. */
export async function readVisualDictionary(): Promise<VisualTerm[]> {
  return (await store.read()).terms;
}

export function updateVisualDictionary<T>(
  change: (terms: VisualTerm[]) => { terms: VisualTerm[]; result: T },
): Promise<T> {
  return store.update(({ terms }) => {
    const { terms: next, result } = change(terms);
    return { data: { terms: next }, result };
  });
}
