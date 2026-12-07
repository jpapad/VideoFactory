import { Check, LoaderCircle, Pencil, Trash2, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { useSeries } from "@/hooks/useSeries";
import { MAX_SERIES_DESCRIPTION, MAX_SERIES_NAME } from "@/lib/series";
import type { PresetId, Series } from "@/types/episode";
import { Button, FieldLabel, IconButton, Note } from "./ui";
import { useVoices, VoiceSelect } from "./VoiceSelect";

const NEW_SERIES = "__new-series__";

const errorText = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/**
 * Επιλογή σειράς μέσα σε ένα κανάλι: «Χωρίς σειρά», οι σειρές του καναλιού (μόνο αυτού) και
 * «+ Νέα σειρά…» για γρήγορη δημιουργία, χωρίς να φύγεις από εκεί που είσαι.
 */
export const SeriesField = ({
  id,
  channelId,
  value,
  onChange,
  label = "Σειρά",
  hint,
  compact = false,
  series: provided,
}: {
  id: string;
  channelId: PresetId;
  value: string | undefined;
  onChange: (seriesId: string | undefined) => void;
  label?: string;
  hint?: string;
  /** Μικρό, χωρίς ορατή ετικέτα (π.χ. στο top bar). */
  compact?: boolean;
  /** Για tests: οι σειρές του καναλιού, αντί για φόρτωση από τον server. */
  series?: readonly Series[];
}) => {
  const loadedSeries = useSeries(channelId);
  const options = provided ?? loadedSeries.series;
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Μια σειρά που δεν υπάρχει πια (ή είναι άλλου καναλιού) φαίνεται ως «Χωρίς σειρά».
  const selected = value && options.some((series) => series.id === value) ? value : "";

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      const created = await loadedSeries.create(channelId, { name: trimmed });
      onChange(created.id);
      setCreating(false);
      setName("");
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={compact ? "flex items-center gap-1.5" : undefined} data-series-field>
      {compact ? (
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
      ) : (
        <FieldLabel htmlFor={id} hint={hint}>
          {label}
        </FieldLabel>
      )}
      {creating ? (
        <div className="flex min-w-0 items-center gap-1.5">
          <label htmlFor={`${id}-new`} className="sr-only">
            Όνομα νέας σειράς
          </label>
          <input
            id={`${id}-new`}
            className={compact ? "field min-h-9 w-44 py-1 text-sm" : "field min-h-11"}
            maxLength={MAX_SERIES_NAME}
            placeholder="Όνομα νέας σειράς"
            value={name}
            autoFocus
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void create();
              } else if (event.key === "Escape") {
                event.preventDefault();
                setCreating(false);
              }
            }}
          />
          <IconButton label="Δημιουργία σειράς" disabled={busy || !name.trim()} onClick={() => void create()}>
            {busy ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            ) : (
              <Check className="size-4" aria-hidden />
            )}
          </IconButton>
          <IconButton label="Άκυρο" onClick={() => setCreating(false)}>
            <X className="size-4" aria-hidden />
          </IconButton>
        </div>
      ) : (
        <select
          id={id}
          className={compact ? "field min-h-9 max-w-52 py-1 text-sm" : "field min-h-11"}
          value={selected}
          title={label}
          onChange={(event) => {
            const next = event.target.value;
            if (next === NEW_SERIES) {
              setCreating(true);
              setError(null);
              return;
            }
            onChange(next || undefined);
          }}
        >
          <option value="">Χωρίς σειρά</option>
          {options.map((series) => (
            <option key={series.id} value={series.id}>
              {series.name}
            </option>
          ))}
          <option value={NEW_SERIES}>+ Νέα σειρά…</option>
        </select>
      )}
      {error ? (
        <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
          {error}
        </Note>
      ) : null}
    </div>
  );
};

/** Διαχείριση των σειρών ενός καναλιού: όνομα, περιγραφή, φωνή, διαγραφή. */
export const SeriesManager = ({
  channelId,
  counts = {},
  onDeleted,
}: {
  channelId: PresetId;
  /** Πόσα επεισόδια έχει κάθε σειρά (για την επιβεβαίωση διαγραφής). */
  counts?: Record<string, number>;
  onDeleted?: (series: Series, episodesUpdated: number) => void;
}) => {
  const { series, update, remove } = useSeries(channelId);
  const { voices } = useVoices();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; description: string; defaultVoiceId?: string }>({
    name: "",
    description: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (series.length === 0) {
    return (
      <p className="text-xs text-muted" data-series-manager>
        Το κανάλι δεν έχει σειρές ακόμη. Φτιάξε μία από το «+ Νέα σειρά…».
      </p>
    );
  }

  const save = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await update(id, draft);
      setEditing(null);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const del = async (item: Series) => {
    const count = counts[item.id] ?? 0;
    const message =
      count > 0
        ? `Να διαγραφεί η σειρά «${item.name}»;\n\nΤα ${count} επεισόδιά της δεν σβήνονται: μένουν στο κανάλι χωρίς σειρά.`
        : `Να διαγραφεί η σειρά «${item.name}»;`;
    if (!window.confirm(message)) return;
    setBusy(true);
    setError(null);
    try {
      const result = await remove(item.id);
      onDeleted?.(item, result.episodesUpdated);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ul className="space-y-2" aria-label="Σειρές του καναλιού" data-series-manager>
      {series.map((item) =>
        editing === item.id ? (
          <li key={item.id} className="space-y-2 rounded-lg border border-accent/60 p-3">
            <div>
              <FieldLabel htmlFor={`series-name-${item.id}`}>Όνομα</FieldLabel>
              <input
                id={`series-name-${item.id}`}
                className="field min-h-10"
                maxLength={MAX_SERIES_NAME}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </div>
            <div>
              <FieldLabel htmlFor={`series-desc-${item.id}`} hint="προαιρετικά, βοηθά τις προτάσεις ιδεών">
                Περιγραφή
              </FieldLabel>
              <input
                id={`series-desc-${item.id}`}
                className="field min-h-10"
                maxLength={MAX_SERIES_DESCRIPTION}
                value={draft.description}
                onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              />
            </div>
            <VoiceSelect
              id={`series-voice-${item.id}`}
              label="Φωνή νέων επεισοδίων"
              compact
              value={draft.defaultVoiceId}
              inheritLabel="Φωνή καναλιού"
              voices={voices}
              onChange={(defaultVoiceId) => setDraft({ ...draft, defaultVoiceId })}
            />
            <div className="flex gap-2">
              <Button variant="primary" className="min-h-9" disabled={busy || !draft.name.trim()} onClick={() => void save(item.id)}>
                Αποθήκευση
              </Button>
              <Button className="min-h-9" onClick={() => setEditing(null)}>
                Άκυρο
              </Button>
            </div>
          </li>
        ) : (
          <li
            key={item.id}
            data-series-id={item.id}
            className="flex items-center gap-2 rounded-lg border border-line px-3 py-1.5"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{item.name}</span>
              {item.description ? (
                <span className="block truncate text-xs text-muted">{item.description}</span>
              ) : null}
            </span>
            <span className="text-xs text-muted tabular-nums">
              {counts[item.id] ?? 0} επεισ.
            </span>
            <IconButton
              label={`Επεξεργασία σειράς: ${item.name}`}
              disabled={busy}
              onClick={() => {
                setEditing(item.id);
                setDraft({
                  name: item.name,
                  description: item.description ?? "",
                  defaultVoiceId: item.defaultVoiceId,
                });
              }}
            >
              <Pencil className="size-4" aria-hidden />
            </IconButton>
            <IconButton
              label={`Διαγραφή σειράς: ${item.name}`}
              disabled={busy}
              className="hover:text-danger"
              onClick={() => void del(item)}
            >
              <Trash2 className="size-4" aria-hidden />
            </IconButton>
          </li>
        ),
      )}
      {error ? (
        <li>
          <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
            {error}
          </Note>
        </li>
      ) : null}
    </ul>
  );
};

