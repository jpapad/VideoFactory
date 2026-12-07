import { ImageUp, Save, Trash2, TriangleAlert } from "lucide-react";
import { BRAND_CLIP_KINDS } from "@/lib/brand-clips";
import { useRef, useState, type FormEvent } from "react";
import { usePresets } from "@/hooks/usePresets";
import { uploadLogo } from "@/lib/api-client";
import {
  CARD_THEME_IDS,
  CARD_THEME_INFO,
  getCardPalette,
  getDefaultCardTheme,
  getOutroConfig,
  MAX_OUTRO_SUBTITLE,
  MAX_OUTRO_TITLE,
} from "@/lib/card-theme";
import {
  DEFAULT_LOGO_OPACITY,
  DEFAULT_LOGO_POSITION,
  getDefaultSubtitleStyle,
  getDefaultVisualEffect,
  LOGO_POSITION_LABELS,
  LOGO_POSITIONS,
  MIN_LOGO_OPACITY,
  SUBTITLE_STYLE_IDS,
  SUBTITLE_STYLE_INFO,
  TRANSITION_SFX_LABELS,
  TRANSITION_SFX_TYPES,
  VISUAL_EFFECT_IDS,
  VISUAL_EFFECT_LABELS,
} from "@/lib/episode-look";
import { MOTION_LABELS } from "@/lib/scene";
import {
  contrastRatio,
  MOTIF_VALUES,
  MOTION_VALUES,
  presetInputSchema,
  THEME_FONT_VALUES,
  type PresetInput,
} from "@/lib/preset-schema";
import { getFontStack } from "@/remotion/fonts";
import type {
  CardThemeId,
  ChannelPreset,
  LogoPosition,
  OutroConfig,
  PlaceholderMotif,
  SubtitleStyleId,
  TransitionSfxType,
  VisualEffectId,
} from "@/types/episode";
import { WithHelp } from "./HelpPopover";
import { Modal } from "./Modal";
import { useVoices, VoiceSelect } from "./VoiceSelect";
import { Button, FieldLabel, Note } from "./ui";

export type PresetEditorMode =
  | { kind: "duplicate"; source: ChannelPreset }
  | { kind: "edit"; preset: ChannelPreset };

const MOTIF_LABELS: Record<PlaceholderMotif, string> = {
  meander: "Μαίανδρος & κίονες",
  storybook: "Παραμύθι",
  grid: "Τεχνολογία",
  kitchen: "Κουζίνα",
};

function toInput(preset: ChannelPreset, duplicate: boolean): PresetInput {
  return {
    name: duplicate ? `${preset.name} (αντίγραφο)`.slice(0, 80) : preset.name,
    description: preset.description,
    aspectRatio: preset.aspectRatio,
    theme: { ...preset.theme },
    defaultMotion: preset.defaultMotion,
    placeholderMotif: preset.placeholderMotif,
    midjourneyStyleSuffix: preset.midjourneyStyleSuffix ?? "",
    defaultVoiceId: preset.defaultVoiceId,
    scriptPersona: preset.scriptPersona ?? "",
    musicMoodTag: preset.musicMoodTag ?? "",
    // Ένα αντίγραφο αντιγράφου κρατά το αρχικό έτοιμο κανάλι (π.χ. για τη μουσική βιβλιοθήκη).
    basedOn: duplicate ? (preset.basedOn ?? preset.id) : preset.basedOn,
    channelName: preset.channelName,
    // Ό,τι ισχύει σήμερα για το κανάλι, ώστε το αντίγραφο να ξεκινά με την ίδια εμφάνιση.
    defaultSubtitleStyle: getDefaultSubtitleStyle(preset),
    defaultVisualEffect: getDefaultVisualEffect(preset),
    defaultTransitionSfx: preset.defaultTransitionSfx,
    logoUrl: preset.logoUrl,
    logoPosition: preset.logoPosition,
    logoOpacity: preset.logoOpacity,
    thumbnailPromptStyle: preset.thumbnailPromptStyle,
    defaultSceneCount: preset.defaultSceneCount,
    // Στυλ καρτών και Outro: και αυτά περνούν στο αντίγραφο (και από το αρχικό έτοιμο κανάλι).
    cardTheme: getDefaultCardTheme(preset),
    outroConfig: copyOutro(getOutroConfig(preset)),
    brandClips: preset.brandClips ? { ...preset.brandClips } : undefined,
  };
}

function copyOutro(outro: OutroConfig | undefined): OutroConfig | undefined {
  return outro ? { ...outro } : undefined;
}

/** Μικρή προεπισκόπηση ενός στυλ καρτών: ένα «ΒΗΜΑ 1» και μια κάρτα κλεισίματος. */
const CardThemePreview = ({
  id,
  theme,
}: {
  id: CardThemeId;
  theme: PresetInput["theme"];
}) => {
  const p = getCardPalette(id, theme);
  const titleFont = getFontStack(
    p.font === "serif"
      ? "Noto Serif"
      : p.font === "sans"
        ? "Noto Sans"
        : (theme.titleFontFamily ?? theme.fontFamily),
  );
  const ring = p.ring ? `0 0 0 1px ${p.ring}` : undefined;
  return (
    <div
      aria-hidden
      data-card-theme-preview={id}
      className="flex flex-col gap-1.5 rounded-md p-2"
      style={{ backgroundColor: theme.backgroundColor }}
    >
      <div
        className="flex items-center gap-1.5 rounded px-1.5 py-1"
        style={{
          backgroundColor: p.panel,
          color: p.text,
          fontFamily: titleFont,
          boxShadow: ring,
          borderLeft: id === "paper-parchment" ? `2px solid ${p.accent}` : undefined,
        }}
      >
        <span
          className="rounded-full px-1.5 text-[9px] font-bold leading-4 tracking-wide"
          style={{ backgroundColor: p.badgeBg, color: p.badgeText }}
        >
          ΒΗΜΑ 1
        </span>
        <span className="truncate text-[11px] font-semibold">Προετοιμασία</span>
      </div>
      <div
        className="flex items-center justify-between gap-1.5 rounded px-1.5 py-1"
        style={{ backgroundColor: p.panelSoft, color: p.text, boxShadow: ring }}
      >
        <span className="truncate text-[10px] font-semibold" style={{ fontFamily: titleFont }}>
          Outro
        </span>
        <span
          className="rounded-full px-1.5 text-[9px] font-bold leading-4"
          style={{ backgroundColor: p.badgeBg, color: p.badgeText }}
        >
          Εγγραφή
        </span>
      </div>
    </div>
  );
};

const ColorField = ({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) => (
  <div>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <div className="flex gap-2">
      <input
        type="color"
        aria-label={`${label}: επιλογή`}
        className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-ground p-1"
        value={/^#[0-9A-Fa-f]{6}$/.test(value) ? value : "#000000"}
        onChange={(event) => onChange(event.target.value.toUpperCase())}
      />
      <input
        id={id}
        className="field min-h-11 font-mono uppercase"
        maxLength={7}
        value={value}
        onChange={(event) => onChange(event.target.value.trim())}
      />
    </div>
  </div>
);

/**
 * Duplicate & Edit: τα έτοιμα presets δεν αλλάζουν, οπότε κάθε επεξεργασία ξεκινά από αντίγραφο
 * που αποθηκεύεται στο data/presets.json.
 */
export const PresetEditorDialog = ({
  mode,
  onClose,
  onSaved,
}: {
  mode: PresetEditorMode;
  onClose: () => void;
  onSaved: (preset: ChannelPreset) => void;
}) => {
  const { create, update } = usePresets();
  const [draft, setDraft] = useState<PresetInput>(() =>
    mode.kind === "duplicate"
      ? toInput(mode.source, true)
      : toInput(mode.preset, false),
  );
  const [error, setError] = useState<string | null>(null);
  const { voices } = useVoices();
  const [saving, setSaving] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const logoInput = useRef<HTMLInputElement>(null);

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    setLogoBusy(true);
    setLogoError(null);
    try {
      const logoUrl = await uploadLogo(file);
      setDraft((current) => ({ ...current, logoUrl }));
    } catch (cause) {
      setLogoError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLogoBusy(false);
      if (logoInput.current) logoInput.current.value = "";
    }
  };
  const logoOpacity = draft.logoOpacity ?? DEFAULT_LOGO_OPACITY;
  // Functional updates: δύο αλλαγές πριν το επόμενο render (π.χ. autofill) δεν χάνουν η μία την άλλη.
  const set = (patch: Partial<PresetInput>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const setTheme = (patch: Partial<PresetInput["theme"]>) =>
    setDraft((current) => ({ ...current, theme: { ...current.theme, ...patch } }));
  const setOutro = (patch: Partial<OutroConfig>) =>
    setDraft((current) => ({
      ...current,
      outroConfig: { ...current.outroConfig, ...patch },
    }));
  const cardTheme = draft.cardTheme ?? "dark-glass";
  const outro = draft.outroConfig ?? {};

  const validation = presetInputSchema.safeParse(draft);
  const firstIssue = validation.success ? null : validation.error.issues[0];
  const contrast =
    /^#[0-9A-Fa-f]{6}$/.test(draft.theme.primaryColor) &&
    /^#[0-9A-Fa-f]{6}$/.test(draft.theme.backgroundColor)
      ? contrastRatio(draft.theme.primaryColor, draft.theme.backgroundColor)
      : null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!validation.success) return;
    setSaving(true);
    setError(null);
    try {
      const saved =
        mode.kind === "edit"
          ? await update(mode.preset.id, validation.data)
          : await create(validation.data);
      onSaved(saved);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };

  const titleFont = draft.theme.titleFontFamily ?? draft.theme.fontFamily;

  return (
    <Modal
      open
      onClose={onClose}
      help="presets-logo"
      title={
        mode.kind === "edit" ? "Επεξεργασία preset" : "Νέο preset από αντίγραφο"
      }
      description={
        mode.kind === "duplicate"
          ? `Βάση: «${mode.source.name}». Το έτοιμο preset μένει όπως είναι.`
          : "Οι αλλαγές ισχύουν σε κάθε επεισόδιο με αυτό το κανάλι."
      }
      footer={
        <Button
          type="submit"
          form="preset-editor"
          variant="primary"
          disabled={saving || !validation.success}
        >
          <Save className="size-4" aria-hidden />
          Αποθήκευση preset
        </Button>
      }
    >
      <form
        id="preset-editor"
        onSubmit={(event) => void submit(event)}
        className="space-y-5"
      >
        <div
          aria-hidden
          className="flex aspect-video max-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-line-strong px-6 text-center"
          style={{ backgroundColor: draft.theme.backgroundColor }}
        >
          <span
            className="text-xl font-bold"
            style={{
              color: draft.theme.primaryColor,
              fontFamily: getFontStack(titleFont),
            }}
          >
            {draft.name || "Όνομα καναλιού"}
          </span>
          <span
            className="h-1 w-16 rounded-full"
            style={{ backgroundColor: draft.theme.accentColor }}
          />
          <span
            className="text-sm"
            style={{
              color: draft.theme.primaryColor,
              fontFamily: getFontStack(draft.theme.fontFamily),
            }}
          >
            Έτσι διαβάζονται οι υπότιτλοι: ἀρχή, 180°C, 1453.
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="preset-name">Όνομα</FieldLabel>
            <input
              id="preset-name"
              data-autofocus
              className="field min-h-11"
              maxLength={80}
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor="preset-description">Περιγραφή</FieldLabel>
            <input
              id="preset-description"
              className="field min-h-11"
              maxLength={200}
              value={draft.description}
              onChange={(event) => set({ description: event.target.value })}
            />
          </div>
          <div>
            <FieldLabel htmlFor="preset-aspect">Αναλογίες</FieldLabel>
            <select
              id="preset-aspect"
              className="field min-h-11"
              value={draft.aspectRatio}
              onChange={(event) =>
                set({
                  aspectRatio: event.target.value as PresetInput["aspectRatio"],
                })
              }
            >
              <option value="16:9">16:9 (YouTube, 1920×1080)</option>
              <option value="9:16">
                9:16 (Shorts, Reels, TikTok, 1080×1920)
              </option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="preset-motion">
              Προεπιλεγμένη κίνηση
            </FieldLabel>
            <select
              id="preset-motion"
              className="field min-h-11"
              value={draft.defaultMotion}
              onChange={(event) =>
                set({
                  defaultMotion: event.target
                    .value as PresetInput["defaultMotion"],
                })
              }
            >
              {MOTION_VALUES.map((motion) => (
                <option key={motion} value={motion}>
                  {MOTION_LABELS[motion]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-bold">
            Χρώματα & γραμματοσειρές
          </legend>
          <div className="grid gap-3 sm:grid-cols-3">
            <ColorField
              id="preset-primary"
              label="Κείμενο"
              value={draft.theme.primaryColor}
              onChange={(primaryColor) => setTheme({ primaryColor })}
            />
            <ColorField
              id="preset-accent"
              label="Έμφαση"
              value={draft.theme.accentColor}
              onChange={(accentColor) => setTheme({ accentColor })}
            />
            <ColorField
              id="preset-background"
              label="Φόντο"
              value={draft.theme.backgroundColor}
              onChange={(backgroundColor) => setTheme({ backgroundColor })}
            />
          </div>
          {contrast !== null && contrast < 4.5 ? (
            <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
              Το κείμενο έχει χαμηλή αντίθεση με το φόντο ({contrast.toFixed(1)}
              :1). Για ευανάγνωστους υπότιτλους χρειάζεται τουλάχιστον 4,5:1.
            </Note>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <FieldLabel htmlFor="preset-font">Υπότιτλοι</FieldLabel>
              <select
                id="preset-font"
                className="field min-h-11"
                value={draft.theme.fontFamily}
                onChange={(event) =>
                  setTheme({
                    fontFamily: event.target
                      .value as PresetInput["theme"]["fontFamily"],
                  })
                }
              >
                {THEME_FONT_VALUES.map((font) => (
                  <option key={font} value={font}>
                    {font}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="preset-title-font">Τίτλοι</FieldLabel>
              <select
                id="preset-title-font"
                className="field min-h-11"
                value={draft.theme.titleFontFamily ?? ""}
                onChange={(event) =>
                  setTheme({
                    titleFontFamily: (event.target.value ||
                      undefined) as PresetInput["theme"]["titleFontFamily"],
                  })
                }
              >
                <option value="">Ίδια με τους υπότιτλους</option>
                {THEME_FONT_VALUES.map((font) => (
                  <option key={font} value={font}>
                    {font}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="preset-motif">Φόντο χωρίς εικόνα</FieldLabel>
              <select
                id="preset-motif"
                className="field min-h-11"
                value={draft.placeholderMotif}
                onChange={(event) =>
                  set({
                    placeholderMotif: event.target.value as PlaceholderMotif,
                  })
                }
              >
                {MOTIF_VALUES.map((motif) => (
                  <option key={motif} value={motif}>
                    {MOTIF_LABELS[motif]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-1 text-sm font-bold">Εμφάνιση βίντεο</legend>
          <div>
            <FieldLabel
              htmlFor="preset-channel-name"
              hint="στην κάρτα κλεισίματος· κενό = το όνομα του preset"
            >
              Όνομα καναλιού
            </FieldLabel>
            <input
              id="preset-channel-name"
              className="field min-h-11"
              maxLength={60}
              placeholder={draft.name}
              value={draft.channelName ?? ""}
              onChange={(event) =>
                set({ channelName: event.target.value || undefined })
              }
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <FieldLabel htmlFor="preset-subtitles">Στυλ υποτίτλων</FieldLabel>
              <select
                id="preset-subtitles"
                className="field min-h-11"
                value={draft.defaultSubtitleStyle ?? ""}
                onChange={(event) =>
                  set({
                    defaultSubtitleStyle: (event.target.value ||
                      undefined) as SubtitleStyleId | undefined,
                  })
                }
              >
                <option value="">Ανάλογα με τις αναλογίες</option>
                {SUBTITLE_STYLE_IDS.map((style) => (
                  <option key={style} value={style}>
                    {SUBTITLE_STYLE_INFO[style].name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="preset-effect">Εφέ</FieldLabel>
              <select
                id="preset-effect"
                className="field min-h-11"
                value={draft.defaultVisualEffect ?? "none"}
                onChange={(event) =>
                  set({
                    defaultVisualEffect: event.target.value as VisualEffectId,
                  })
                }
              >
                {VISUAL_EFFECT_IDS.map((effect) => (
                  <option key={effect} value={effect}>
                    {VISUAL_EFFECT_LABELS[effect]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel htmlFor="preset-sfx">Ήχος μετάβασης</FieldLabel>
              <select
                id="preset-sfx"
                className="field min-h-11"
                value={draft.defaultTransitionSfx ?? ""}
                onChange={(event) =>
                  set({
                    defaultTransitionSfx: (event.target.value ||
                      undefined) as TransitionSfxType | undefined,
                  })
                }
              >
                <option value="">Ανάλογα με τις αναλογίες</option>
                {TRANSITION_SFX_TYPES.filter((type) => type !== "none").map(
                  (type) => (
                    <option key={type} value={type}>
                      {TRANSITION_SFX_LABELS[type]}
                    </option>
                  ),
                )}
              </select>
            </div>
          </div>
        </fieldset>

        <fieldset className="relative space-y-3" data-card-theme-fieldset>
          <legend className="mb-1 text-sm font-bold">
            <WithHelp topic="scene-cards">Στυλ καρτών & βημάτων</WithHelp>
          </legend>
          <p className="text-xs text-muted">
            Πώς φαίνονται οι κάρτες σκηνής (Υλικά, Badge βήματος, Fact callout,
            Intro bumper, Κάρτα κλεισίματος) σε όλα τα επεισόδια του καναλιού.
          </p>
          <div
            role="radiogroup"
            aria-label="Στυλ καρτών & βημάτων"
            className="grid gap-2 sm:grid-cols-2"
          >
            {CARD_THEME_IDS.map((id) => {
              const checked = cardTheme === id;
              return (
                <label
                  key={id}
                  className={`relative flex cursor-pointer flex-col gap-2 rounded-lg border p-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
                    checked
                      ? "border-accent bg-accent/10"
                      : "border-line hover:border-muted"
                  }`}
                >
                  <input
                    type="radio"
                    name="preset-card-theme"
                    value={id}
                    checked={checked}
                    onChange={() => set({ cardTheme: id })}
                    className="sr-only"
                  />
                  <CardThemePreview id={id} theme={draft.theme} />
                  <span>
                    <span className="block text-sm font-bold">
                      {CARD_THEME_INFO[id].name}
                    </span>
                    <span className="block text-xs text-muted">
                      {CARD_THEME_INFO[id].description}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="space-y-3" data-outro-fieldset>
          <legend className="mb-1 text-sm font-bold">
            <WithHelp topic="scene-cards">Κάρτα Outro (Κλείσιμο)</WithHelp>
          </legend>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
            <input
              id="preset-outro-auto"
              type="checkbox"
              className="size-4 accent-accent"
              checked={outro.enabledByDefault === true}
              onChange={(event) =>
                setOutro({ enabledByDefault: event.target.checked || undefined })
              }
            />
            Αυτόματα στην τελευταία σκηνή (Δημιουργία από Ιδέα)
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="preset-outro-title" hint="κενό = «Κάνε εγγραφή»">
                Τίτλος
              </FieldLabel>
              <input
                id="preset-outro-title"
                className="field min-h-11"
                maxLength={MAX_OUTRO_TITLE}
                placeholder="π.χ. Μύθος ή αλήθεια;"
                value={outro.title ?? ""}
                onChange={(event) =>
                  setOutro({ title: event.target.value || undefined })
                }
              />
            </div>
            <div>
              <FieldLabel htmlFor="preset-outro-subtitle" hint="προαιρετικό">
                Υπότιτλος / CTA
              </FieldLabel>
              <input
                id="preset-outro-subtitle"
                className="field min-h-11"
                maxLength={MAX_OUTRO_SUBTITLE}
                placeholder="π.χ. Νέο βίντεο κάθε Πέμπτη"
                value={outro.subtitle ?? ""}
                onChange={(event) =>
                  setOutro({ subtitle: event.target.value || undefined })
                }
              />
            </div>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
            <input
              id="preset-outro-logo"
              type="checkbox"
              className="size-4 accent-accent"
              checked={outro.showLogo !== false}
              onChange={(event) =>
                setOutro({ showLogo: event.target.checked ? undefined : false })
              }
            />
            Λογότυπο στο Outro (αντί για τα αρχικά του καναλιού)
          </label>
          {!draft.logoUrl ? (
            <p className="text-xs text-muted">
              Το κανάλι δεν έχει λογότυπο ακόμη: η κάρτα δείχνει τα αρχικά του.
            </p>
          ) : null}
          <p className="text-xs text-muted">
            Ο τίτλος της κάρτας κλεισίματος μιας σκηνής, όταν συμπληρωθεί,
            υπερισχύει του τίτλου του καναλιού.
          </p>
        </fieldset>

        <fieldset className="space-y-2" data-brand-clips-fieldset>
          <legend className="mb-1 text-sm font-bold">
            <WithHelp topic="video-style">Intro & Outro βίντεο</WithHelp>
          </legend>
          {BRAND_CLIP_KINDS.map((kind) => (
            <label
              key={kind}
              className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm"
            >
              <input
                id={`preset-brand-clip-${kind}`}
                type="checkbox"
                className="size-4 accent-accent"
                checked={draft.brandClips?.[kind] === true}
                onChange={(event) => {
                  const next = { ...draft.brandClips, [kind]: event.target.checked || undefined };
                  set({ brandClips: next.intro || next.outro ? next : undefined });
                }}
              />
              {kind === "intro"
                ? "Intro βίντεο στην αρχή κάθε επεισοδίου"
                : "Outro βίντεο στο τέλος κάθε επεισοδίου"}
            </label>
          ))}
          <p className="text-xs text-muted">
            Από τα αρχεία public/assets/brand/intro.mp4 και outro.mp4 (ή intro-9x16.mp4 για
            κάθετα κανάλια). Κάθε επεισόδιο μπορεί να το αλλάξει από την καρτέλα Στυλ· αν
            λείπει το αρχείο, παραλείπεται.
          </p>
        </fieldset>

        <fieldset className="space-y-3" data-logo-fieldset>
          <legend className="mb-1 text-sm font-bold">
            <WithHelp topic="presets-logo">Λογότυπο καναλιού</WithHelp>
          </legend>
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex h-16 w-28 shrink-0 items-center justify-center rounded-lg border border-line p-2"
              style={{ backgroundColor: draft.theme.backgroundColor }}
            >
              {draft.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={draft.logoUrl}
                  alt="Λογότυπο καναλιού"
                  className="max-h-full max-w-full object-contain"
                  style={{ opacity: logoOpacity }}
                />
              ) : (
                <span className="text-xs text-muted">Χωρίς λογότυπο</span>
              )}
            </div>
            <input
              ref={logoInput}
              id="preset-logo-file"
              type="file"
              accept="image/png,image/webp,image/svg+xml,.png,.webp,.svg"
              className="sr-only"
              onChange={(event) => void pickLogo(event.target.files?.[0])}
            />
            <Button
              disabled={logoBusy}
              onClick={() => logoInput.current?.click()}
            >
              <ImageUp className="size-4" aria-hidden />
              {logoBusy
                ? "Ανέβασμα…"
                : draft.logoUrl
                  ? "Αλλαγή λογοτύπου"
                  : "Ανέβασμα λογοτύπου"}
            </Button>
            {draft.logoUrl ? (
              <Button
                onClick={() =>
                  set({
                    logoUrl: undefined,
                    logoPosition: undefined,
                    logoOpacity: undefined,
                  })
                }
              >
                <Trash2 className="size-4" aria-hidden />
                Αφαίρεση
              </Button>
            ) : null}
          </div>
          <p className="text-xs text-muted">
            PNG, WebP ή SVG έως 2 MB, ιδανικά με διάφανο φόντο. Εμφανίζεται στη
            γωνία όλου του βίντεο και μεγάλο στην κάρτα «Intro bumper».
          </p>
          {logoError ? (
            <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
              {logoError}
            </Note>
          ) : null}
          {draft.logoUrl ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="preset-logo-position">Θέση</FieldLabel>
                <select
                  id="preset-logo-position"
                  className="field min-h-11"
                  value={draft.logoPosition ?? DEFAULT_LOGO_POSITION}
                  onChange={(event) =>
                    set({ logoPosition: event.target.value as LogoPosition })
                  }
                >
                  {LOGO_POSITIONS.map((position) => (
                    <option key={position} value={position}>
                      {LOGO_POSITION_LABELS[position]}
                      {position === DEFAULT_LOGO_POSITION ? " (προτείνεται)" : ""}
                    </option>
                  ))}
                </select>
                {draft.aspectRatio === "9:16" &&
                (draft.logoPosition ?? DEFAULT_LOGO_POSITION) !== "top-left" ? (
                  <p className="mt-1 text-xs text-warn">
                    Στα Shorts/Reels τα κουμπιά της πλατφόρμας είναι δεξιά και κάτω.
                  </p>
                ) : null}
              </div>
              <div>
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <label htmlFor="preset-logo-opacity" className="text-sm font-bold">
                    Αδιαφάνεια
                  </label>
                  <span className="text-sm text-muted tabular-nums">
                    {Math.round(logoOpacity * 100)}%
                  </span>
                </div>
                <input
                  id="preset-logo-opacity"
                  type="range"
                  min={MIN_LOGO_OPACITY}
                  max={1}
                  step={0.05}
                  value={logoOpacity}
                  aria-valuetext={`${Math.round(logoOpacity * 100)}%`}
                  onChange={(event) =>
                    set({ logoOpacity: Number(event.target.value) })
                  }
                  className="h-11 w-full accent-accent"
                />
              </div>
            </div>
          ) : null}
        </fieldset>

        <div className="space-y-3">
          <div>
            <FieldLabel
              htmlFor="preset-style"
              hint="στο τέλος κάθε Midjourney prompt"
            >
              Midjourney style suffix
            </FieldLabel>
            <textarea
              id="preset-style"
              className="field min-h-16 resize-y font-mono text-xs"
              rows={2}
              maxLength={500}
              value={draft.midjourneyStyleSuffix}
              onChange={(event) =>
                set({ midjourneyStyleSuffix: event.target.value })
              }
            />
          </div>
          <div>
            <FieldLabel htmlFor="preset-persona" hint="ύφος και δομή σεναρίου">
              Persona αφηγητή
            </FieldLabel>
            <textarea
              id="preset-persona"
              className="field min-h-24 resize-y"
              rows={4}
              maxLength={2000}
              value={draft.scriptPersona}
              onChange={(event) => set({ scriptPersona: event.target.value })}
            />
          </div>
          <div>
            <FieldLabel
              htmlFor="preset-thumbnail-style"
              hint="στα αγγλικά· μπαίνει στο thumbnail prompt του SEO pack"
            >
              Thumbnail prompt style
            </FieldLabel>
            <textarea
              id="preset-thumbnail-style"
              className="field min-h-16 resize-y font-mono text-xs"
              rows={2}
              maxLength={500}
              value={draft.thumbnailPromptStyle ?? ""}
              onChange={(event) =>
                set({ thumbnailPromptStyle: event.target.value || undefined })
              }
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="preset-mood" hint="για αναζήτηση μουσικής">
                Music mood
              </FieldLabel>
              <input
                id="preset-mood"
                className="field min-h-11"
                maxLength={60}
                placeholder="π.χ. acoustic warm"
                value={draft.musicMoodTag}
                onChange={(event) => set({ musicMoodTag: event.target.value })}
              />
            </div>
            <VoiceSelect
              id="preset-voice"
              label="Προεπιλεγμένη φωνή καναλιού"
              hint="περνά και στο Duplicate"
              value={draft.defaultVoiceId}
              inheritLabel="Από το .env.local (ELEVENLABS_VOICE_ID)"
              voices={voices}
              onChange={(defaultVoiceId) => set({ defaultVoiceId })}
              preview={{ inheritedVoiceId: undefined }}
            />
          </div>
        </div>

        {firstIssue ? (
          <Note tone="warn" icon={<TriangleAlert aria-hidden />}>
            {firstIssue.message}
          </Note>
        ) : null}
        {error ? (
          <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
            {error}
          </Note>
        ) : null}
      </form>
    </Modal>
  );
};
