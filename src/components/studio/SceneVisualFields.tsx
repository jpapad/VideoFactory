import { ImageIcon, Layers } from "lucide-react";
import { getOutroConfig, outroShowsLogo } from "@/lib/card-theme";
import { getChannelName } from "@/lib/episode-look";
import type { EditableSceneFields } from "@/lib/episode-reducer";
import { MAX_IMAGE_PROMPT_LENGTH } from "@/lib/episode-schema";
import {
  MAX_OVERLAY_ITEMS,
  MAX_OVERLAY_TEXT,
  OVERLAY_CARD_LABELS,
  OVERLAY_CARD_TYPES,
} from "@/lib/overlay";
import type {
  ChannelPreset,
  OverlayCardType,
  Scene,
  SceneOverlayCard,
} from "@/types/episode";
import { CopyButton, FieldLabel } from "./ui";

const HEADING_PLACEHOLDERS: Record<OverlayCardType, string> = {
  none: "",
  "title-card": "π.χ. Γεμιστά της γιαγιάς",
  "lower-third": "π.χ. Κυρία Ελένη",
  ingredients: "Υλικά",
  "step-badge": "π.χ. Βήμα 1: Καβουρδίζουμε",
  "fact-callout": "π.χ. 1.200 χρόνια ιστορίας",
  "end-screen-cta": "π.χ. Κάνε εγγραφή για περισσότερους μύθους",
  "intro-bumper": "π.χ. Ο μύθος του Ικάρου",
};

const SUBHEADING_PLACEHOLDERS: Record<OverlayCardType, string> = {
  none: "",
  "title-card": "π.χ. Νάξος, Κυκλάδες",
  "lower-third": "π.χ. Μαγείρισσα, Αμοργός 1962",
  ingredients: "π.χ. για 4 μερίδες",
  "step-badge": "π.χ. 180°C • 45'",
  "fact-callout": "Badge, π.χ. Ήξερες ότι;",
  "end-screen-cta": "Επόμενο βίντεο, π.χ. Ο μύθος του Προμηθέα",
  "intro-bumper": "π.χ. Ελληνική Μυθολογία • Επεισόδιο 3",
};

/** Midjourney prompt και κάρτα πληροφοριών (overlay) της σκηνής. */
export const SceneVisualFields = ({
  scene,
  preset,
  onChange,
}: {
  scene: Scene;
  preset: ChannelPreset;
  onChange: (patch: Partial<EditableSceneFields>) => void;
}) => {
  const id = scene.id;
  const card: SceneOverlayCard = scene.overlayCard ?? { type: "none" };
  const setCard = (patch: Partial<SceneOverlayCard>) =>
    onChange({ overlayCard: { ...card, ...patch } });
  const outro = getOutroConfig(preset);
  const placeholder = (type: OverlayCardType) =>
    type === "end-screen-cta" && outro?.title?.trim()
      ? `Κενό = «${outro.title.trim()}» (Outro καναλιού)`
      : HEADING_PLACEHOLDERS[type];
  const isGastronomy =
    preset.id === "gastronomy-16-9" || preset.basedOn === "gastronomy-16-9";

  return (
    <div className="space-y-4 rounded-lg border border-line bg-ground/50 p-3">
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label
            htmlFor={`prompt-${id}`}
            className="flex items-center gap-1.5 text-sm font-bold"
          >
            <ImageIcon className="size-4 text-accent" aria-hidden />
            Midjourney prompt
          </label>
          <CopyButton
            compact
            label="Αντιγραφή prompt"
            text={scene.imagePrompt ?? ""}
            disabled={!scene.imagePrompt?.trim()}
          />
        </div>
        <textarea
          id={`prompt-${id}`}
          className="field min-h-16 resize-y font-mono text-xs leading-relaxed"
          rows={2}
          maxLength={MAX_IMAGE_PROMPT_LENGTH}
          placeholder={`Περιγραφή της εικόνας στα αγγλικά${preset.midjourneyStyleSuffix ? `, μετά: ${preset.midjourneyStyleSuffix}` : ""}`}
          value={scene.imagePrompt ?? ""}
          onChange={(event) => onChange({ imagePrompt: event.target.value })}
        />
        <p className="mt-1 text-xs text-muted">
          Για ίδιο ύφος σε όλες τις σκηνές, πρόσθεσε <code>--sref</code> με μια
          εικόνα αναφοράς.
          {isGastronomy
            ? " Στη γαστρονομία, οι δικές σου φωτογραφίες από το πραγματικό πιάτο πείθουν πάντα περισσότερο."
            : ""}
        </p>
      </div>

      <div className="space-y-2">
        <FieldLabel htmlFor={`overlay-${id}`}>
          <span className="flex items-center gap-1.5">
            <Layers className="size-4 text-accent" aria-hidden />
            Κάρτα πάνω στην εικόνα
          </span>
        </FieldLabel>
        <select
          id={`overlay-${id}`}
          className="field min-h-11"
          value={card.type}
          onChange={(event) =>
            setCard({ type: event.target.value as OverlayCardType })
          }
        >
          {OVERLAY_CARD_TYPES.map((type) => (
            <option key={type} value={type}>
              {OVERLAY_CARD_LABELS[type]}
            </option>
          ))}
        </select>

        {card.type !== "none" ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <input
              aria-label="Κύριο κείμενο κάρτας"
              className="field"
              maxLength={MAX_OVERLAY_TEXT}
              placeholder={placeholder(card.type)}
              value={card.heading ?? ""}
              onChange={(event) => setCard({ heading: event.target.value })}
            />
            <input
              aria-label="Δευτερεύον κείμενο κάρτας"
              className="field"
              maxLength={MAX_OVERLAY_TEXT}
              placeholder={SUBHEADING_PLACEHOLDERS[card.type]}
              value={card.subheading ?? ""}
              onChange={(event) => setCard({ subheading: event.target.value })}
            />
          </div>
        ) : null}

        {card.type === "fact-callout" ? (
          <p className="text-xs text-muted">
            Αν το κείμενο ξεκινά με αριθμό (1.200, 2,5, 180°C), ο αριθμός μετρά
            από το μηδέν μέχρι την τιμή του.
          </p>
        ) : null}
        {card.type === "intro-bumper" ? (
          <p className="text-xs text-muted">
            Κάρτα εισαγωγής με{" "}
            {preset.logoUrl ? "το λογότυπο και " : ""}το όνομα «
            {getChannelName(preset)}». Ταιριάζει στην πρώτη σκηνή.
            {preset.logoUrl
              ? ""
              : " Λογότυπο ανεβαίνει στην επεξεργασία ενός custom καναλιού."}
          </p>
        ) : null}
        {card.type === "step-badge" ? (
          <p className="text-xs text-muted">
            Με «Βήμα 1: …» ή «ΒΗΜΑ 1 — …» το βήμα γίνεται χωριστό σήμα και το
            υπόλοιπο τίτλος.
          </p>
        ) : null}
        {card.type === "end-screen-cta" ? (
          <p className="text-xs text-muted">
            Δείχνει {outroShowsLogo(preset) ? "το λογότυπο και " : ""}το όνομα
            του καναλιού «{getChannelName(preset)}» και κουμπί εγγραφής που
            πατιέται. Ταιριάζει στην τελευταία σκηνή. Τα κενά πεδία παίρνουν
            την Κάρτα Outro του καναλιού.
          </p>
        ) : null}
        {card.type === "ingredients" ? (
          <div>
            <FieldLabel
              htmlFor={`items-${id}`}
              hint={`ένα υλικό ανά γραμμή, έως ${MAX_OVERLAY_ITEMS}`}
            >
              Υλικά
            </FieldLabel>
            <textarea
              id={`items-${id}`}
              className="field min-h-24 resize-y"
              rows={5}
              placeholder={
                "500 γρ. αλεύρι\n2 κ.σ. ελαιόλαδο\n250 ml χλιαρό νερό"
              }
              value={(card.items ?? []).join("\n")}
              onChange={(event) =>
                setCard({
                  items: event.target.value
                    .split("\n")
                    .slice(0, MAX_OVERLAY_ITEMS)
                    .map((item) => item.slice(0, MAX_OVERLAY_TEXT)),
                })
              }
            />
          </div>
        ) : null}
      </div>
    </div>
  );
};
