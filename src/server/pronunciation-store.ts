import { pronunciationFileSchema } from "../lib/pronunciation-schema";
import type { PronunciationRule } from "../types/pronunciation";
import { createJsonStore } from "./json-store";

const store = createJsonStore({
  relativePath: "data/pronunciations.json",
  schema: pronunciationFileSchema,
  empty: () => ({ rules: [] }),
  // Σταθερή σειρά πεδίων (id πρώτο), ώστε το αρχείο να διαβάζεται και να διορθώνεται με το χέρι.
  serialize: ({ rules }) => ({
    rules: rules.map(({ id, term, spokenForm, caseSensitive, wholeWord }) => ({
      id,
      term,
      spokenForm,
      caseSensitive,
      wholeWord,
    })),
  }),
});

/** Αρχείο που λείπει = κενό λεξικό. Χαλασμένο αρχείο = σφάλμα, ώστε να μην το σβήσουμε. */
export async function readPronunciationRules(): Promise<PronunciationRule[]> {
  return (await store.read()).rules;
}

export function updatePronunciationRules<T>(
  change: (rules: PronunciationRule[]) => {
    rules: PronunciationRule[];
    result: T;
  },
): Promise<T> {
  return store.update(({ rules }) => {
    const { rules: next, result } = change(rules);
    return { data: { rules: next }, result };
  });
}
