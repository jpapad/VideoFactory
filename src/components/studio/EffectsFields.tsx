import { RotateCcw, Sparkles, Wand2 } from "lucide-react";
import type { Dispatch } from "react";
import type { EpisodeAction } from "@/lib/episode-reducer";
import {
  EFFECT_AXES,
  EFFECT_AXIS_LABELS,
  EFFECT_OPTION_IDS,
  effectLabel,
  findMatchingStylePack,
  getSceneOverrides,
  inheritedEffectLabel,
  STYLE_PACKS,
  type EffectAxis,
} from "@/lib/scene-effects";
import { getSceneTitle } from "@/lib/scene";
import type { Episode, Scene, SceneEffects } from "@/types/episode";
import { HelpPopover } from "./HelpPopover";
import { Button } from "./ui";

/** Τι ισχύει στο επεισόδιο όταν ένας άξονας δεν ορίζεται: η εμφάνιση που είχαν πάντα. */
const EPISODE_DEFAULT_LABELS: Record<EffectAxis, string> = {
  motion: "Προεπιλογή: η κίνηση κάθε σκηνής",
  filter: "Προεπιλογή: Φυσικό",
  overlay: "Προεπιλογή: χωρίς overlay",
  transition: "Προεπιλογή: Crossfade",
};

/** Μια λίστα επιλογής ενός άξονα· η πρώτη επιλογή ("") είναι η κληρονομιά. */
export const EffectSelect = ({
  id,
  axis,
  value,
  inheritLabel,
  compact = false,
  onChange,
}: {
  id: string;
  axis: EffectAxis;
  value: string | undefined;
  inheritLabel: string;
  compact?: boolean;
  onChange: (value: string | undefined) => void;
}) => (
  <div className="min-w-0">
    <label
      htmlFor={id}
      className={compact ? "mb-1 block text-[11px] font-semibold text-muted" : "mb-1.5 block text-sm font-bold text-ink"}
    >
      {EFFECT_AXIS_LABELS[axis]}
    </label>
    <select
      id={id}
      data-effect-axis={axis}
      className={compact ? "field min-h-9 py-1 text-[13px]" : "field min-h-11"}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value || undefined)}
    >
      <option value="">{inheritLabel}</option>
      {EFFECT_OPTION_IDS[axis].map((option) => (
        <option key={option} value={option}>
          {effectLabel(axis, option as never)}
        </option>
      ))}
    </select>
  </div>
);

/**
 * Εφέ εικόνας του επεισοδίου: Style Packs με ένα κλικ και οι τέσσερις άξονες χωριστά. Οι σκηνές
 * τα κληρονομούν, εκτός αν έχουν δικά τους (Timeline).
 */
export const EpisodeEffectsPanel = ({
  episode,
  dispatch,
}: {
  episode: Episode;
  dispatch: Dispatch<EpisodeAction>;
}) => {
  const active = findMatchingStylePack(episode.effects);
  const overridden = episode.scenes.filter((scene) => getSceneOverrides(scene).length > 0);

  const setAxis = (axis: EffectAxis, value: string | undefined) =>
    dispatch({
      type: "set-episode-effects",
      patch: { [axis]: value } as Partial<SceneEffects>,
    });

  return (
    <section
      aria-labelledby="effects-heading"
      data-episode-effects
      className="space-y-4 rounded-xl border border-line bg-panel p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 id="effects-heading" className="flex items-center gap-2 text-sm font-bold">
            <Wand2 className="size-4 text-accent" aria-hidden />
            Εφέ εικόνας & Style Pack
          </h2>
          <HelpPopover topic="video-style" />
        </div>
        {episode.effects ? (
          <Button
            onClick={() => dispatch({ type: "set-episode-effects", patch: null })}
            title="Κίνηση κάθε σκηνής, φυσικά χρώματα, χωρίς overlay, crossfade"
          >
            <RotateCcw className="size-4" aria-hidden />
            Χωρίς εφέ
          </Button>
        ) : null}
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">
          Style Pack{" "}
          <span className="text-xs font-normal text-muted" data-active-pack>
            {active
              ? `· ${active.name}`
              : episode.effects
                ? "· προσαρμοσμένα εφέ"
                : "· κανένα"}
          </span>
        </legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {STYLE_PACKS.map((pack) => {
            const selected = active?.id === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                aria-pressed={selected}
                data-style-pack={pack.id}
                onClick={() => dispatch({ type: "set-episode-effects", patch: pack.effects })}
                className={`flex flex-col gap-1 rounded-lg border p-2.5 text-left transition-colors duration-150 ${
                  selected ? "border-accent bg-ground" : "border-line hover:border-line-strong"
                }`}
              >
                <span className="text-sm font-bold">{pack.name}</span>
                <span className="text-xs leading-snug text-muted">{pack.description}</span>
                <span className="text-[11px] text-subtle">
                  {EFFECT_AXES.map((axis) => effectLabel(axis, pack.effects[axis])).join(" · ")}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        {EFFECT_AXES.map((axis) => (
          <EffectSelect
            key={axis}
            id={`episode-effect-${axis}`}
            axis={axis}
            value={episode.effects?.[axis]}
            inheritLabel={EPISODE_DEFAULT_LABELS[axis]}
            onChange={(value) => setAxis(axis, value)}
          />
        ))}
      </div>

      <p className="text-xs leading-normal text-muted">
        Ισχύουν σε όλες τις σκηνές, στο Preview και στο MP4. Μια σκηνή αλλάζει δικά της εφέ από
        το Timeline. Το «Ατμοσφαιρικό εφέ» πιο πάνω μένει σε όλο το βίντεο, πάνω από το overlay της
        σκηνής.
      </p>
      {overridden.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted" data-scene-overrides>
          <Sparkles className="size-3.5 text-accent" aria-hidden />
          {overridden.length === 1
            ? "1 σκηνή έχει δικά της εφέ"
            : `${overridden.length} σκηνές έχουν δικά τους εφέ`}
          <Button
            variant="ghost"
            className="min-h-8 px-2 text-xs"
            onClick={() => {
              for (const scene of overridden) {
                dispatch({ type: "set-scene-effects", id: scene.id, patch: null });
              }
            }}
          >
            Όλες από το επεισόδιο
          </Button>
        </div>
      ) : null}
    </section>
  );
};

/**
 * Τα εφέ της επιλεγμένης σκηνής, μέσα στο Timeline: κάθε άξονας κληρονομείται από το επεισόδιο
 * ή ορίζεται μόνο γι' αυτή τη σκηνή. Δουλεύει και σε ολοκληρωμένο έργο: το MP4 μένει ως έχει
 * μέχρι το επόμενο Export.
 */
export const SceneEffectsPanel = ({
  scene,
  index,
  episode,
  dispatch,
}: {
  scene: Scene;
  index: number;
  episode: Pick<Episode, "effects">;
  dispatch: Dispatch<EpisodeAction>;
}) => {
  const overrides = getSceneOverrides(scene);
  return (
    <div
      role="group"
      aria-label={`Εφέ σκηνής ${index + 1}: ${getSceneTitle(scene)}`}
      data-scene-effects={scene.id}
      className="rounded-lg border border-line bg-raised p-2"
    >
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-ink-2">
          <Sparkles className="mr-1 inline size-3.5 text-accent" aria-hidden />
          Εφέ σκηνής {String(index + 1).padStart(2, "0")}
        </span>
        <span className="text-[11px] text-subtle">
          {overrides.length > 0
            ? `δικά της: ${overrides.map((axis) => EFFECT_AXIS_LABELS[axis].split(" (")[0].toLowerCase()).join(", ")}`
            : "όλα από το επεισόδιο"}
        </span>
        {overrides.length > 0 ? (
          <Button
            variant="ghost"
            className="ml-auto min-h-8 px-2 text-xs"
            onClick={() => dispatch({ type: "set-scene-effects", id: scene.id, patch: null })}
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Όλα από το επεισόδιο
          </Button>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {EFFECT_AXES.map((axis) => (
          <EffectSelect
            key={axis}
            id={`scene-effect-${axis}`}
            axis={axis}
            compact
            value={scene.effects?.[axis]}
            inheritLabel={inheritedEffectLabel(scene, episode, axis)}
            onChange={(value) =>
              dispatch({
                type: "set-scene-effects",
                id: scene.id,
                patch: { [axis]: value } as Partial<SceneEffects>,
              })
            }
          />
        ))}
      </div>
      {index === 0 && (scene.effects?.transition ?? episode.effects?.transition) ? (
        <p className="mt-1 text-[11px] text-subtle">
          Η πρώτη σκηνή ξεκινά χωρίς μετάβαση· η μετάβαση ισχύει από τη 2η σκηνή.
        </p>
      ) : null}
    </div>
  );
};
