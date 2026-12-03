import { Palette, Play, RotateCcw } from "lucide-react";
import type { CSSProperties, Dispatch } from "react";
import {
  getChannelName,
  getDefaultSubtitleStyle,
  getDefaultTransitionSfx,
  getDefaultVisualEffect,
  MAX_SFX_UI_VOLUME,
  MAX_WATERMARK_LENGTH,
  resolveEpisodeLook,
  sfxPath,
  SUBTITLE_STYLE_IDS,
  SUBTITLE_STYLE_INFO,
  TRANSITION_SFX_LABELS,
  TRANSITION_SFX_TYPES,
  VISUAL_EFFECT_IDS,
  VISUAL_EFFECT_LABELS,
} from "@/lib/episode-look";
import {
  CARD_THEME_IDS,
  CARD_THEME_INFO,
  getDefaultCardTheme,
  resolveCardTheme,
} from "@/lib/card-theme";
import type { EpisodeAction } from "@/lib/episode-reducer";
import {
  PAPER_NOTE_COLORS,
  PAPER_NOTE_FONT_STACK,
  paperTearClipPath,
} from "@/lib/paper-note";
import { getFontStack } from "@/remotion/fonts";
import type {
  ChannelPreset,
  Episode,
  SubtitleStyleId,
  TransitionSfx,
  TransitionSfxType,
  VisualEffectId,
} from "@/types/episode";
import { HelpPopover, WithHelp } from "./HelpPopover";
import { Button, FieldLabel } from "./ui";

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** Μικρό δείγμα κάθε στυλ υποτίτλων, πάνω σε «εικόνα» από gradient. */
const StyleSample = ({
  style,
  preset,
}: {
  style: SubtitleStyleId;
  preset: ChannelPreset;
}) => {
  const { theme } = preset;
  const font = getFontStack(theme.fontFamily);
  const base: CSSProperties = { fontFamily: font, fontSize: 13, lineHeight: 1.2 };
  let sample;
  if (style === "pop-karaoke") {
    const stroke: CSSProperties = {
      WebkitTextStroke: "3px #000",
      paintOrder: "stroke fill",
    };
    sample = (
      <span
        style={{
          ...base,
          fontSize: 16,
          fontWeight: 800,
          color: "#FFF",
          display: "inline-flex",
          gap: "0.4em",
        }}
      >
        <span style={stroke}>Ο</span>
        <span
          style={{
            ...stroke,
            color: theme.accentColor,
            display: "inline-block",
            transform: "scale(1.12)",
          }}
        >
          Ίκαρος
        </span>
        <span style={stroke}>πέταξε</span>
      </span>
    );
  } else if (style === "paper-note-top") {
    sample = (
      <span
        style={{
          ...base,
          fontFamily: PAPER_NOTE_FONT_STACK,
          fontSize: 12,
          fontWeight: 500,
          color: PAPER_NOTE_COLORS.ink,
          backgroundColor: PAPER_NOTE_COLORS.paper,
          backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent 14px, ${PAPER_NOTE_COLORS.rule} 14px, ${PAPER_NOTE_COLORS.rule} 15px)`,
          borderLeft: `2px solid ${PAPER_NOTE_COLORS.margin}`,
          clipPath: paperTearClipPath(7),
          padding: "4px 10px 5px 12px",
          filter: "drop-shadow(0 2px 3px rgba(0,0,0,0.4))",
        }}
      >
        Ο Ίκαρος πέταξε ψηλά
      </span>
    );
  } else if (style === "cinematic-box") {
    sample = (
      <span
        style={{
          ...base,
          fontWeight: 700,
          color: "#F6ECD6",
          backgroundColor: "#0F1115CC",
          border: `1px solid ${theme.accentColor}`,
          borderRadius: 3,
          padding: "3px 8px",
        }}
      >
        Ο Ίκαρος πέταξε ψηλά
      </span>
    );
  } else if (style === "storybook-pill") {
    sample = (
      <span
        style={{
          ...base,
          fontSize: 14,
          fontWeight: 700,
          color: "#3B2416",
          backgroundColor: "#FFF4E2",
          border: `2px solid ${theme.accentColor}99`,
          borderRadius: 999,
          padding: "3px 10px",
          boxShadow: "0 2px 6px rgba(70,35,10,0.35)",
        }}
      >
        Μια φορά κι έναν καιρό
      </span>
    );
  } else {
    sample = (
      <span
        style={{
          ...base,
          fontWeight: 600,
          color: "#FFF",
          textShadow: "0 1px 3px rgba(0,0,0,0.9)",
        }}
      >
        Ο Ίκαρος πέταξε ψηλά
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className={`flex h-16 justify-center overflow-hidden rounded-md ${style === "paper-note-top" ? "items-start pt-1.5" : "items-end pb-2"}`}
      style={{
        background:
          "linear-gradient(140deg, #5B6B7D 0%, #9C7A55 55%, #3A2E26 100%)",
      }}
    >
      {sample}
    </span>
  );
};

/** Στυλ υποτίτλων, εφέ, μπάρα προόδου, υδατογράφημα και ήχοι μετάβασης, με live preview. */
export const StylePanel = ({
  episode,
  preset,
  dispatch,
}: {
  episode: Episode;
  preset: ChannelPreset;
  dispatch: Dispatch<EpisodeAction>;
}) => {
  const look = resolveEpisodeLook(episode, preset);
  const defaultStyle = getDefaultSubtitleStyle(preset);
  const defaultEffect = getDefaultVisualEffect(preset);
  const defaultProgress = preset.aspectRatio === "9:16";
  const defaultCardTheme = getDefaultCardTheme(preset);
  const cardTheme = resolveCardTheme(episode, preset);
  const sfx: TransitionSfx =
    episode.transitionSfx ?? getDefaultTransitionSfx(preset);
  const channelName = getChannelName(preset);
  const customized =
    episode.subtitleStyleOverride !== undefined ||
    episode.visualEffect !== undefined ||
    episode.showProgressBar !== undefined ||
    episode.transitionSfx !== undefined ||
    episode.cardThemeOverride !== undefined;

  const setSfx = (patch: Partial<TransitionSfx>) =>
    dispatch({ type: "set-look", patch: { transitionSfx: { ...sfx, ...patch } } });

  const previewSfx = () => {
    if (sfx.type === "none") return;
    const audio = new Audio(sfxPath(sfx.type));
    audio.volume = Math.min(1, Math.max(0, sfx.volume));
    void audio.play().catch(() => undefined);
  };

  return (
    <section
      aria-labelledby="style-heading"
      className="space-y-5 rounded-xl border border-line bg-panel p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2
            id="style-heading"
            className="flex items-center gap-2 text-sm font-bold"
          >
            <Palette className="size-4 text-accent" aria-hidden />
            Στυλ βίντεο
          </h2>
          <HelpPopover topic="video-style" />
        </div>
        {customized ? (
          <Button
            onClick={() =>
              dispatch({
                type: "set-look",
                patch: {
                  subtitleStyleOverride: undefined,
                  visualEffect: undefined,
                  showProgressBar: undefined,
                  transitionSfx: undefined,
                  cardThemeOverride: undefined,
                },
              })
            }
            title="Υπότιτλοι, εφέ, κάρτες, μπάρα προόδου και ήχοι όπως ορίζει το κανάλι"
          >
            <RotateCcw className="size-4" aria-hidden />
            Όπως το κανάλι
          </Button>
        ) : null}
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">Στυλ Υποτίτλων</legend>
        <div className="grid grid-cols-2 gap-2">
          {SUBTITLE_STYLE_IDS.map((style) => {
            const info = SUBTITLE_STYLE_INFO[style];
            const checked = look.subtitleStyle === style;
            return (
              <label
                key={style}
                className={`flex cursor-pointer flex-col gap-1.5 rounded-lg border p-2 transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                  checked
                    ? "border-accent bg-ground"
                    : "border-line hover:border-line-strong"
                }`}
              >
                <input
                  type="radio"
                  name="subtitle-style"
                  value={style}
                  className="sr-only"
                  checked={checked}
                  onChange={() =>
                    dispatch({
                      type: "set-look",
                      // Το default του καναλιού δεν αποθηκεύεται: αν αλλάξει το κανάλι, ακολουθεί.
                      patch: {
                        subtitleStyleOverride:
                          style === defaultStyle ? undefined : style,
                      },
                    })
                  }
                />
                <StyleSample style={style} preset={preset} />
                <span className="flex flex-wrap items-baseline gap-x-1.5 text-sm font-bold">
                  {info.name}
                  {style === defaultStyle ? (
                    <span className="text-xs font-normal text-muted">
                      (κανάλι)
                    </span>
                  ) : null}
                </span>
                <span className="text-xs leading-snug text-muted">
                  {info.description}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="look-card-theme" hint="βήματα, υλικά, outro">
            Στυλ καρτών
          </FieldLabel>
          <select
            id="look-card-theme"
            className="field min-h-11"
            value={cardTheme}
            onChange={(event) => {
              const value = event.target.value as (typeof CARD_THEME_IDS)[number];
              dispatch({
                type: "set-look",
                patch: {
                  cardThemeOverride:
                    value === defaultCardTheme ? undefined : value,
                },
              });
            }}
          >
            {CARD_THEME_IDS.map((id) => (
              <option key={id} value={id}>
                {CARD_THEME_INFO[id].name}
                {id === defaultCardTheme ? " (κανάλι)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="look-effect">Ατμοσφαιρικό εφέ</FieldLabel>
          <select
            id="look-effect"
            className="field min-h-11"
            value={look.visualEffect}
            onChange={(event) => {
              const effect = event.target.value as VisualEffectId;
              dispatch({
                type: "set-look",
                patch: {
                  visualEffect: effect === defaultEffect ? undefined : effect,
                },
              });
            }}
          >
            {VISUAL_EFFECT_IDS.map((effect) => (
              <option key={effect} value={effect}>
                {VISUAL_EFFECT_LABELS[effect]}
                {effect === defaultEffect ? " (κανάλι)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <FieldLabel
            htmlFor="look-watermark"
            hint={`έως ${MAX_WATERMARK_LENGTH}`}
          >
            Υδατογράφημα
          </FieldLabel>
          <div className="flex gap-2">
            <input
              id="look-watermark"
              className="field min-h-11 min-w-0"
              maxLength={MAX_WATERMARK_LENGTH}
              placeholder="Κενό = χωρίς"
              value={episode.watermarkText ?? ""}
              onChange={(event) =>
                dispatch({
                  type: "set-look",
                  patch: { watermarkText: event.target.value || undefined },
                })
              }
            />
            <Button
              className="shrink-0 px-3"
              title={`Χρήση του ονόματος του καναλιού: «${channelName}»`}
              onClick={() =>
                dispatch({
                  type: "set-look",
                  patch: {
                    watermarkText: channelName.slice(0, MAX_WATERMARK_LENGTH),
                  },
                })
              }
            >
              Κανάλι
            </Button>
          </div>
        </div>
      </div>

      <label className="flex min-h-9 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-accent"
          checked={look.showProgressBar}
          onChange={(event) =>
            dispatch({
              type: "set-look",
              patch: {
                showProgressBar:
                  event.target.checked === defaultProgress
                    ? undefined
                    : event.target.checked,
              },
            })
          }
        />
        Μπάρα προόδου
        <span className="text-xs text-muted">
          ({preset.aspectRatio === "9:16" ? "πάνω άκρο" : "κάτω άκρο"}, default{" "}
          {defaultProgress ? "ναι" : "όχι"} στα {preset.aspectRatio})
        </span>
      </label>

      <fieldset className="space-y-3">
        <legend className="mb-1 text-sm font-bold">
          <WithHelp topic="music-sfx">Ήχος μετάβασης (SFX)</WithHelp>
        </legend>
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={sfx.enabled}
            onChange={(event) => setSfx({ enabled: event.target.checked })}
          />
          Ήχος σε κάθε αλλαγή σκηνής
        </label>
        <div className="flex gap-2">
          <select
            aria-label="Ήχος μετάβασης"
            className="field min-h-11"
            value={sfx.type}
            disabled={!sfx.enabled}
            onChange={(event) =>
              setSfx({ type: event.target.value as TransitionSfxType })
            }
          >
            {TRANSITION_SFX_TYPES.map((type) => (
              <option key={type} value={type}>
                {TRANSITION_SFX_LABELS[type]}
              </option>
            ))}
          </select>
          <Button
            className="shrink-0 px-3"
            disabled={!sfx.enabled || sfx.type === "none"}
            onClick={previewSfx}
            aria-label="Ακρόαση του ήχου μετάβασης"
            title="Ακρόαση"
          >
            <Play className="size-4" aria-hidden />
          </Button>
        </div>
        <div>
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <label htmlFor="look-sfx-volume" className="text-sm font-bold">
              Ένταση
            </label>
            <span className="text-sm text-muted tabular-nums">
              {percent(sfx.volume)}
            </span>
          </div>
          <input
            id="look-sfx-volume"
            type="range"
            min={0}
            max={MAX_SFX_UI_VOLUME}
            step={0.01}
            value={Math.min(sfx.volume, MAX_SFX_UI_VOLUME)}
            disabled={!sfx.enabled}
            aria-valuetext={percent(sfx.volume)}
            onChange={(event) =>
              setSfx({ volume: Number(event.target.value) })
            }
            className="h-6 w-full accent-accent"
          />
          <p className="text-xs text-muted">
            Χαμηλά, κάτω από την αφήγηση. Η μουσική υπόκρουση και το ducking
            δεν επηρεάζονται.
          </p>
        </div>
      </fieldset>
    </section>
  );
};
