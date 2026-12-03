import { Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { useState, type FormEvent } from "react";
import { usePronunciations } from "@/hooks/usePronunciations";
import {
  applyPronunciationDictionary,
  findDuplicateRule,
} from "@/lib/pronunciation";
import {
  MAX_SPOKEN_FORM_LENGTH,
  MAX_TERM_LENGTH,
} from "@/lib/pronunciation-schema";
import type { PronunciationRule } from "@/types/pronunciation";
import { Modal } from "./Modal";
import { SpokenText } from "./SpokenText";
import { Button, FieldLabel, IconButton, Note } from "./ui";

const SAMPLE = "Το ChatGPT και το AI στο YouTube. Η Άλωση έγινε το 1453 μ.Χ.";

interface Draft {
  id: string | null;
  term: string;
  spokenForm: string;
  caseSensitive: boolean;
  wholeWord: boolean;
}

const EMPTY_DRAFT: Draft = {
  id: null,
  term: "",
  spokenForm: "",
  caseSensitive: false,
  wholeWord: true,
};

export const PronunciationDialog = ({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) => {
  const { rules, loadError, create, update, remove } = usePronunciations();
  const [sample, setSample] = useState(SAMPLE);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const isEditing = draft.id !== null;
  const duplicate =
    rules && draft.term.trim()
      ? findDuplicateRule(
          rules,
          { ...draft, term: draft.term.trim() },
          draft.id ?? undefined,
        )
      : undefined;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const input = {
      term: draft.term.trim(),
      spokenForm: draft.spokenForm.trim(),
      caseSensitive: draft.caseSensitive,
      wholeWord: draft.wholeWord,
    };
    if (!input.term || !input.spokenForm || duplicate) return;
    setIsSaving(true);
    setError(null);
    try {
      if (draft.id) await update({ id: draft.id, ...input });
      else await create(input);
      setDraft(EMPTY_DRAFT);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setIsSaving(false);
    }
  };

  const removeRule = async (rule: PronunciationRule) => {
    setError(null);
    try {
      await remove(rule.id);
      if (draft.id === rule.id) setDraft(EMPTY_DRAFT);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const changed = rules
    ? applyPronunciationDictionary(sample, rules) !== sample
    : false;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Λεξικό Προφοράς"
      help="pronunciation-dictionary"
      description="Πώς διαβάζει το TTS λέξεις που γράφονται αλλιώς. Οι υπότιτλοι μένουν όπως είναι."
    >
      <div className="space-y-6">
        {loadError ? (
          <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
            {loadError}
          </Note>
        ) : null}

        <section aria-labelledby="pronunciation-preview" className="space-y-2">
          <FieldLabel htmlFor="pronunciation-sample" hint="δεν αποθηκεύεται">
            <span id="pronunciation-preview">Δοκιμή</span>
          </FieldLabel>
          <textarea
            id="pronunciation-sample"
            className="field resize-y"
            rows={2}
            value={sample}
            onChange={(event) => setSample(event.target.value)}
          />
          <p className="rounded-lg border border-line bg-ground px-3 py-2 text-sm leading-relaxed">
            <span className="mr-2 font-bold text-muted">Θα εκφωνηθεί:</span>
            {rules ? <SpokenText text={sample} rules={rules} /> : "…"}
            {rules && !changed && sample.trim() ? (
              <span className="ml-2 text-muted">(καμία αλλαγή)</span>
            ) : null}
          </p>
        </section>

        <form
          onSubmit={(event) => void submit(event)}
          className="space-y-3 rounded-xl border border-line bg-ground/60 p-4"
        >
          <h3 className="text-sm font-bold">
            {isEditing ? "Επεξεργασία κανόνα" : "Νέος κανόνας"}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="rule-term" hint="όπως στους υπότιτλους">
                Όρος
              </FieldLabel>
              <input
                id="rule-term"
                data-autofocus
                className="field"
                maxLength={MAX_TERM_LENGTH}
                placeholder="π.χ. ChatGPT"
                autoComplete="off"
                value={draft.term}
                onChange={(event) =>
                  setDraft({ ...draft, term: event.target.value })
                }
              />
            </div>
            <div>
              <FieldLabel htmlFor="rule-spoken" hint="όπως ακούγεται">
                Προφορά
              </FieldLabel>
              <input
                id="rule-spoken"
                className="field"
                maxLength={MAX_SPOKEN_FORM_LENGTH}
                placeholder="π.χ. Τσατ Τζι Πι Τι"
                autoComplete="off"
                value={draft.spokenForm}
                onChange={(event) =>
                  setDraft({ ...draft, spokenForm: event.target.value })
                }
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <label className="flex min-h-9 items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={draft.wholeWord}
                onChange={(event) =>
                  setDraft({ ...draft, wholeWord: event.target.checked })
                }
              />
              Μόνο ολόκληρη λέξη
            </label>
            <label className="flex min-h-9 items-center gap-2">
              <input
                type="checkbox"
                className="size-4 accent-accent"
                checked={draft.caseSensitive}
                onChange={(event) =>
                  setDraft({ ...draft, caseSensitive: event.target.checked })
                }
              />
              Διάκριση πεζών-κεφαλαίων
            </label>
          </div>
          {duplicate ? (
            <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
              Υπάρχει ήδη κανόνας για τον όρο «{duplicate.term}».
            </Note>
          ) : null}
          {error ? (
            <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
              {error}
            </Note>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="primary"
              disabled={
                isSaving ||
                !draft.term.trim() ||
                !draft.spokenForm.trim() ||
                Boolean(duplicate)
              }
            >
              <Plus className="size-4" aria-hidden />
              {isEditing ? "Αποθήκευση" : "Προσθήκη"}
            </Button>
            {isEditing ? (
              <Button onClick={() => setDraft(EMPTY_DRAFT)}>Ακύρωση</Button>
            ) : null}
          </div>
        </form>

        <section aria-labelledby="pronunciation-rules" className="space-y-2">
          <h3 id="pronunciation-rules" className="text-sm font-bold">
            Κανόνες {rules ? `(${rules.length})` : ""}
          </h3>
          {rules === null ? (
            <p className="text-sm text-muted">Φόρτωση…</p>
          ) : rules.length === 0 ? (
            <p className="text-sm text-muted">Το λεξικό είναι άδειο.</p>
          ) : (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {rules.map((rule) => (
                <li
                  key={rule.id}
                  className="flex items-center gap-3 py-1.5 pr-2 pl-4"
                >
                  <div className="min-w-0 flex-1 text-sm">
                    <span className="font-bold break-words">{rule.term}</span>
                    <span className="mx-2 text-muted" aria-hidden>
                      →
                    </span>
                    <span className="sr-only">διαβάζεται</span>
                    <span className="break-words">{rule.spokenForm}</span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {[
                        rule.wholeWord ? "ολόκληρη λέξη" : "και μέσα σε λέξη",
                        rule.caseSensitive
                          ? "με διάκριση πεζών-κεφαλαίων"
                          : "χωρίς διάκριση πεζών-κεφαλαίων",
                      ].join(", ")}
                    </span>
                  </div>
                  <IconButton
                    label={`Επεξεργασία: ${rule.term}`}
                    onClick={() => setDraft({ ...rule })}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </IconButton>
                  <IconButton
                    label={`Διαγραφή: ${rule.term}`}
                    className="hover:text-danger"
                    onClick={() => void removeRule(rule)}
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
