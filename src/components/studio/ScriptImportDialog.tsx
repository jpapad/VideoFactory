import {
  ArrowLeft,
  ListPlus,
  LoaderCircle,
  TriangleAlert,
  WandSparkles,
} from "lucide-react";
import { useRef, useState, type Dispatch } from "react";
import { splitScript } from "@/lib/api-client";
import type { EpisodeAction } from "@/lib/episode-reducer";
import { scenesFromDrafts } from "@/lib/scene";
import {
  DEFAULT_TARGET_SCENE_SECONDS,
  MAX_SCRIPT_LENGTH,
  MAX_TARGET_SCENE_SECONDS,
  MIN_TARGET_SCENE_SECONDS,
  type ScriptSplitProvider,
  type ScriptSplitResult,
} from "@/lib/script-split";
import type { Episode } from "@/types/episode";
import { Modal } from "./Modal";
import { Button, FieldLabel, Note } from "./ui";

const PROVIDER_LABELS: Record<ScriptSplitProvider, string> = {
  anthropic: "Claude",
  openai: "OpenAI",
  local: "Τοπικός διαχωρισμός (δωρεάν)",
};

type ImportMode = "append" | "replace";

export const ScriptImportDialog = ({
  open,
  onClose,
  episode,
  dispatch,
}: {
  open: boolean;
  onClose: () => void;
  episode: Episode;
  dispatch: Dispatch<EpisodeAction>;
}) => {
  const [script, setScript] = useState("");
  const [seconds, setSeconds] = useState(DEFAULT_TARGET_SCENE_SECONDS);
  const [mode, setMode] = useState<ImportMode>("append");
  const [result, setResult] = useState<ScriptSplitResult | null>(null);
  const [isSplitting, setIsSplitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  const close = () => {
    controller.current?.abort();
    onClose();
  };

  const split = async () => {
    const current = new AbortController();
    controller.current = current;
    setIsSplitting(true);
    setError(null);
    try {
      setResult(
        await splitScript(
          {
            rawScript: script,
            presetId: episode.presetId,
            targetSceneSeconds: seconds,
          },
          current.signal,
        ),
      );
    } catch (cause) {
      if (!current.signal.aborted) {
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      setIsSplitting(false);
    }
  };

  const apply = () => {
    if (!result) return;
    const firstOrder = mode === "replace" ? 0 : episode.scenes.length;
    dispatch({
      type: "import-scenes",
      scenes: scenesFromDrafts(result.scenes, firstOrder),
      mode,
    });
    setResult(null);
    setScript("");
    onClose();
  };

  const existing = episode.scenes.length;
  const footer = result ? (
    <>
      <Button onClick={() => setResult(null)}>
        <ArrowLeft className="size-4" aria-hidden />
        Πίσω στο κείμενο
      </Button>
      <Button variant="primary" onClick={apply}>
        <ListPlus className="size-4" aria-hidden />
        {mode === "replace" ? "Αντικατάσταση με" : "Προσθήκη"}{" "}
        {result.scenes.length}{" "}
        {result.scenes.length === 1 ? "σκηνής" : "σκηνών"}
      </Button>
    </>
  ) : (
    <Button
      variant="primary"
      disabled={
        isSplitting || script.trim() === "" || script.length > MAX_SCRIPT_LENGTH
      }
      onClick={() => void split()}
    >
      {isSplitting ? (
        <LoaderCircle className="size-4 animate-spin" aria-hidden />
      ) : (
        <WandSparkles className="size-4" aria-hidden />
      )}
      {isSplitting ? "Χωρισμός…" : "Χωρισμός σε σκηνές"}
    </Button>
  );

  return (
    <Modal
      open={open}
      onClose={close}
      title="Εισαγωγή Σεναρίου"
      help="scene-cards"
      description="Επικόλλησε όλο το κείμενο του επεισοδίου· χωρίζεται σε σκηνές με τίτλο, κίνηση και κείμενο εκφώνησης."
      footer={footer}
    >
      {result ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <p className="text-sm">
              <span className="font-bold">{result.scenes.length} σκηνές</span>
              <span className="text-muted">
                {" "}
                · {PROVIDER_LABELS[result.provider]}
              </span>
            </p>
            {result.warning ? (
              <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
                {result.warning}
              </Note>
            ) : null}
          </div>

          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-sm font-bold">
              Πού μπαίνουν οι σκηνές
            </legend>
            {(
              [
                ["append", `Στο τέλος, μετά τις ${existing} υπάρχουσες`],
                ["replace", `Αντικατάσταση όλων των ${existing} σκηνών`],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className="flex min-h-9 items-center gap-2 text-sm"
              >
                <input
                  type="radio"
                  name="import-mode"
                  className="size-4 accent-accent"
                  checked={mode === value}
                  onChange={() => setMode(value)}
                />
                {existing === 0 && value === "append" ? "Στο επεισόδιο" : label}
              </label>
            ))}
            {mode === "replace" && existing > 0 ? (
              <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
                Οι σημερινές σκηνές, μαζί με εικόνες και ήχο, θα φύγουν από το
                επεισόδιο.
              </Note>
            ) : null}
          </fieldset>

          <ol className="space-y-2">
            {result.scenes.map((scene, index) => (
              <li
                key={index}
                className="rounded-xl border border-line bg-ground p-3"
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-extrabold text-accent tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 font-bold break-words">
                    {scene.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    ~{scene.durationInSeconds.toFixed(1)} δευτ.
                  </span>
                </div>
                <p className="mt-1 text-sm leading-relaxed">
                  {scene.narrationText}
                </p>
                {scene.ttsText !== scene.narrationText ? (
                  <p className="mt-1 text-xs text-muted">
                    Εκφώνηση: {scene.ttsText}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="space-y-4">
          <div>
            <FieldLabel
              htmlFor="script-text"
              hint={`${script.length.toLocaleString("el-GR")} / ${MAX_SCRIPT_LENGTH.toLocaleString("el-GR")} χαρακτήρες`}
            >
              Σενάριο
            </FieldLabel>
            <textarea
              id="script-text"
              data-autofocus
              className="field min-h-64 resize-y"
              rows={12}
              maxLength={MAX_SCRIPT_LENGTH}
              placeholder={
                "Γράψε ή επικόλλησε το κείμενο της αφήγησης.\n\nΚενή γραμμή ανάμεσα σε παραγράφους = νέα σκηνή."
              }
              value={script}
              onChange={(event) => setScript(event.target.value)}
            />
          </div>
          <div className="max-w-60">
            <FieldLabel htmlFor="script-seconds" hint="περίπου, ανά σκηνή">
              Διάρκεια σκηνής (δευτ.)
            </FieldLabel>
            <input
              id="script-seconds"
              type="number"
              className="field min-h-11 tabular-nums"
              min={MIN_TARGET_SCENE_SECONDS}
              max={MAX_TARGET_SCENE_SECONDS}
              step={1}
              value={seconds}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isFinite(value) && value > 0) setSeconds(value);
              }}
              onBlur={() =>
                setSeconds((value) =>
                  Math.min(
                    MAX_TARGET_SCENE_SECONDS,
                    Math.max(MIN_TARGET_SCENE_SECONDS, value),
                  ),
                )
              }
            />
          </div>
          {error ? (
            <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
              {error}
            </Note>
          ) : null}
        </div>
      )}
    </Modal>
  );
};
