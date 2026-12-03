import { Plus, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  createVisualTerm,
  deleteVisualTerm,
  fetchVisualDictionary,
} from "@/lib/api-client";
import {
  findDuplicateVisualTerm,
  findVisualTerms,
  MAX_VISUAL_DESCRIPTION,
  MAX_VISUAL_TERM,
} from "@/lib/visual-dictionary";
import type { VisualTerm } from "@/types/visual-dictionary";
import { Modal } from "./Modal";
import { Button, FieldLabel, IconButton, Note } from "./ui";

const SAMPLE =
  "Ντάκος με ξινομυζήθρα· τσιγαρίζουμε το κρεμμύδι και στρώνουμε τα φύλλα κρούστας.";

interface Draft {
  term: string;
  aliases: string;
  description: string;
}

const EMPTY_DRAFT: Draft = { term: "", aliases: "", description: "" };

const splitAliases = (value: string) =>
  value
    .split(",")
    .map((alias) => alias.trim())
    .filter(Boolean);

/**
 * Εικαστικό Λεξικό: ελληνικά υλικά και τεχνικές με την ακριβή οπτική τους περιγραφή στα
 * αγγλικά. Οι όροι που εμφανίζονται στην ιδέα ή στη συνταγή περνούν στο prompt της «Δημιουργίας
 * από Ιδέα», ώστε τα Midjourney prompts να δείχνουν το σωστό υλικό.
 */
export const VisualDictionaryDialog = ({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) => {
  const [terms, setTerms] = useState<VisualTerm[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [sample, setSample] = useState(SAMPLE);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetchVisualDictionary().then(
      (loaded) => {
        if (!active) return;
        setTerms(loaded);
        setLoadError(null);
      },
      (cause: unknown) => {
        if (active) setLoadError(cause instanceof Error ? cause.message : String(cause));
      },
    );
    return () => {
      active = false;
    };
  }, [open]);

  const aliases = splitAliases(draft.aliases);
  const duplicate =
    terms && draft.term.trim()
      ? findDuplicateVisualTerm(terms, { term: draft.term.trim(), aliases })
      : undefined;
  const matches = terms ? findVisualTerms(sample, terms) : [];

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await createVisualTerm({
        term: draft.term,
        aliases,
        description: draft.description,
      });
      setTerms((current) => [...(current ?? []), created]);
      setDraft(EMPTY_DRAFT);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (term: VisualTerm) => {
    if (!window.confirm(`Διαγραφή του όρου «${term.term}» από το Εικαστικό Λεξικό;`)) return;
    setError(null);
    try {
      await deleteVisualTerm(term.id);
      setTerms((current) => current?.filter((item) => item.id !== term.id) ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Εικαστικό Λεξικό"
      help="visual-dictionary"
      description="Ελληνικά υλικά και τεχνικές με ακριβή περιγραφή για το Midjourney. Όσοι όροι υπάρχουν στην ιδέα ή στη συνταγή περνούν αυτόματα στη Δημιουργία από Ιδέα."
    >
      <div className="space-y-6">
        <section aria-labelledby="visual-test" className="space-y-2">
          <FieldLabel htmlFor="visual-sample" hint="σε κάθε κλίση: ντάκους, φύλλα κρούστας…">
            Δοκιμή
          </FieldLabel>
          <textarea
            id="visual-sample"
            className="field min-h-16 resize-y"
            rows={2}
            value={sample}
            onChange={(event) => setSample(event.target.value)}
          />
          <h3 id="visual-test" className="sr-only">
            Όροι που βρέθηκαν
          </h3>
          {matches.length > 0 ? (
            <ul className="space-y-1 text-sm" data-visual-test>
              {matches.map((item) => (
                <li key={item.id}>
                  <span className="font-bold">{item.term}</span>
                  <span className="mx-2 text-muted" aria-hidden>
                    →
                  </span>
                  <span className="font-mono text-xs">{item.description}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">Δεν βρέθηκε κανένας όρος του λεξικού.</p>
          )}
        </section>

        <form onSubmit={submit} className="space-y-3 rounded-xl border border-line p-4">
          <h3 className="text-sm font-bold">Νέος όρος</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="visual-term">Όρος</FieldLabel>
              <input
                id="visual-term"
                className="field"
                maxLength={MAX_VISUAL_TERM}
                placeholder="π.χ. ντάκος"
                autoComplete="off"
                value={draft.term}
                onChange={(event) => setDraft((current) => ({ ...current, term: event.target.value }))}
              />
            </div>
            <div>
              <FieldLabel htmlFor="visual-aliases" hint="με κόμμα">
                Άλλες ονομασίες
              </FieldLabel>
              <input
                id="visual-aliases"
                className="field"
                placeholder="π.χ. παξιμάδι, κουκουβάγια"
                autoComplete="off"
                value={draft.aliases}
                onChange={(event) => setDraft((current) => ({ ...current, aliases: event.target.value }))}
              />
            </div>
          </div>
          <div>
            <FieldLabel
              htmlFor="visual-description"
              hint={`στα αγγλικά, έως ${MAX_VISUAL_DESCRIPTION}`}
            >
              Οπτική περιγραφή
            </FieldLabel>
            <textarea
              id="visual-description"
              className="field min-h-16 resize-y"
              rows={2}
              maxLength={MAX_VISUAL_DESCRIPTION}
              placeholder="π.χ. round rustic Cretan dark barley rusk bread"
              value={draft.description}
              onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
            />
          </div>
          {duplicate ? (
            <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
              Ο όρος «{duplicate.name}» υπάρχει ήδη (στο «{duplicate.existing.term}»).
            </Note>
          ) : null}
          {error ? (
            <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
              {error}
            </Note>
          ) : null}
          <Button
            type="submit"
            variant="primary"
            disabled={
              saving || !draft.term.trim() || !draft.description.trim() || Boolean(duplicate)
            }
          >
            <Plus className="size-4" aria-hidden />
            Προσθήκη
          </Button>
        </form>

        <section aria-labelledby="visual-terms" className="space-y-2">
          <h3 id="visual-terms" className="text-sm font-bold">
            Όροι {terms ? `(${terms.length})` : ""}
          </h3>
          {loadError ? (
            <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
              {loadError}
            </Note>
          ) : terms === null ? (
            <p className="text-sm text-muted">Φόρτωση…</p>
          ) : terms.length === 0 ? (
            <p className="text-sm text-muted">Το λεξικό είναι άδειο.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {terms.map((term) => (
                <li
                  key={term.id}
                  data-visual-term={term.id}
                  className="flex items-start gap-3 py-2 pr-2 pl-4"
                >
                  <div className="min-w-0 flex-1 text-sm">
                    <span className="font-bold break-words">
                      {[term.term, ...term.aliases].join(" / ")}
                    </span>
                    <span className="mt-0.5 block font-mono text-xs break-words text-muted">
                      {term.description}
                    </span>
                  </div>
                  <IconButton
                    label={`Διαγραφή: ${term.term}`}
                    className="hover:text-danger"
                    onClick={() => void remove(term)}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
};
