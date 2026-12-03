import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { MAX_SCENE_SECONDS, MIN_SCENE_SECONDS } from "@/lib/timing";
import type { Scene } from "@/types/episode";
import { FieldLabel, IconButton } from "./ui";

const formatSeconds = (seconds: number) => String(Number(seconds.toFixed(2)));

export const DurationField = ({
  scene,
  onChange,
  onReset,
}: {
  scene: Scene;
  onChange: (seconds: number) => void;
  onReset: () => void;
}) => {
  // Όσο πληκτρολογεί ο χρήστης κρατάμε το κείμενο ως έχει (π.χ. «4.») και το εφαρμόζουμε στο τέλος.
  const [draft, setDraft] = useState<string | null>(null);
  const shown = formatSeconds(scene.durationInSeconds);
  const inputId = `duration-${scene.id}`;
  const canReset = scene.isDurationManual && scene.audioMeta;

  const commit = () => {
    if (draft !== null && draft !== shown) {
      const seconds = Number(draft.replace(",", "."));
      if (draft.trim() !== "" && Number.isFinite(seconds)) onChange(seconds);
    }
    setDraft(null);
  };

  return (
    <div>
      <FieldLabel
        htmlFor={inputId}
        hint={
          scene.isDurationManual
            ? "χειροκίνητη"
            : scene.audioMeta
              ? "από τον ήχο"
              : undefined
        }
      >
        Διάρκεια (δευτ.)
      </FieldLabel>
      <div className="flex gap-1">
        <input
          id={inputId}
          className="field min-h-11 tabular-nums"
          inputMode="decimal"
          autoComplete="off"
          value={draft ?? shown}
          title={`Από ${MIN_SCENE_SECONDS} έως ${MAX_SCENE_SECONDS} δευτερόλεπτα`}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") commit();
            if (event.key === "Escape") setDraft(null);
          }}
        />
        {canReset ? (
          <IconButton
            label="Επαναφορά στη διάρκεια του ήχου"
            onClick={onReset}
            className="size-11"
          >
            <RotateCcw className="size-4" aria-hidden />
          </IconButton>
        ) : null}
      </div>
    </div>
  );
};
