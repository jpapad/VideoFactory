import {
  CircleCheck,
  Download,
  ImageUp,
  LoaderCircle,
  Save,
  TriangleAlert,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { uploadSceneImage, uploadThumbnail } from "@/lib/api-client";
import {
  coverRect,
  getThumbnailColors,
  getThumbnailGradient,
  hexWithAlpha,
  layoutThumbnail,
  MAX_THUMBNAIL_BADGE,
  MAX_THUMBNAIL_TITLE,
  THUMBNAIL_HEIGHT,
  THUMBNAIL_POSITION_LABELS,
  THUMBNAIL_WIDTH,
  thumbnailBackgroundId,
  toThumbnailCase,
  type ThumbnailTextPosition,
} from "@/lib/thumbnail";
import { getFontStack, getTitleFont } from "@/remotion/fonts";
import type { ChannelPreset, Episode } from "@/types/episode";
import { Modal } from "./Modal";
import { Button, CopyButton, FieldLabel, Note } from "./ui";

interface ThumbnailDesign {
  backgroundUrl: string | null;
  title: string;
  badge: string;
  uppercase: boolean;
  position: ThumbnailTextPosition;
  /** 0..1, η αδιαφάνεια του σκοτεινιάσματος στο πιο σκούρο σημείο. */
  shade: number;
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();

function loadImage(url: string): Promise<HTMLImageElement> {
  let promise = imageCache.get(url);
  if (!promise) {
    promise = new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Η εικόνα δεν φορτώνει."));
      image.src = url;
    });
    imageCache.set(url, promise);
  }
  return promise;
}

/** Ζωγραφίζει το thumbnail 1280×720. Ίδιο για την προεπισκόπηση και για το JPEG. */
async function drawThumbnail(
  canvas: HTMLCanvasElement,
  design: ThumbnailDesign,
  preset: ChannelPreset,
): Promise<void> {
  const { theme } = preset;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = THUMBNAIL_WIDTH;
  const H = THUMBNAIL_HEIGHT;
  const colors = getThumbnailColors(theme);
  const title = toThumbnailCase(design.title, design.uppercase);
  const badge = toThumbnailCase(design.badge, true);
  const titleFont = getFontStack(getTitleFont(theme));
  const badgeFont = getFontStack(theme.fontFamily);

  const [image] = await Promise.all([
    design.backgroundUrl
      ? loadImage(design.backgroundUrl).catch(() => null)
      : Promise.resolve(null),
    document.fonts.load(`800 100px ${titleFont}`, title || "Αα"),
    document.fonts.load(`800 32px ${badgeFont}`, badge || "Αα"),
  ]);

  ctx.clearRect(0, 0, W, H);
  if (image) {
    const r = coverRect(image.naturalWidth, image.naturalHeight, W, H);
    ctx.drawImage(image, r.sx, r.sy, r.sw, r.sh, 0, 0, W, H);
  } else {
    ctx.fillStyle = theme.backgroundColor;
    ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * 0.78, H * 0.4, 0, W * 0.78, H * 0.4, W * 0.55);
    glow.addColorStop(0, hexWithAlpha(theme.accentColor, 0.45));
    glow.addColorStop(1, hexWithAlpha(theme.accentColor, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  const shade = getThumbnailGradient(design.position, design.shade);
  const gradient = ctx.createLinearGradient(...shade.from, ...shade.to);
  for (const [offset, alpha] of shade.stops) {
    gradient.addColorStop(offset, hexWithAlpha(colors.overlay, alpha));
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  const layout = layoutThumbnail({
    title,
    badge,
    position: design.position,
    measureTitle: (text, size) => {
      ctx.font = `800 ${size}px ${titleFont}`;
      return ctx.measureText(text).width;
    },
    measureBadge: (text, size) => {
      ctx.font = `800 ${size}px ${badgeFont}`;
      return ctx.measureText(text).width;
    },
  });

  if (layout.badge) {
    const b = layout.badge;
    ctx.fillStyle = colors.badgeBackground;
    ctx.beginPath();
    ctx.roundRect(b.x, b.y, b.width, b.height, b.height / 2);
    ctx.fill();
    ctx.fillStyle = colors.badgeText;
    ctx.font = `800 ${b.fontSize}px ${badgeFont}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(b.text, b.x + b.width / 2, b.y + b.height / 2 + 1);
  }

  ctx.font = `800 ${layout.fontSize}px ${titleFont}`;
  ctx.textAlign = layout.align;
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  for (const line of layout.lines) {
    // Περίγραμμα στο χρώμα φόντου και σκιά: ο τίτλος διαβάζεται και σε μικρό μέγεθος.
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = layout.fontSize * 0.25;
    ctx.shadowOffsetY = layout.fontSize * 0.04;
    ctx.strokeStyle = colors.outline;
    ctx.lineWidth = layout.fontSize * 0.12;
    ctx.strokeText(line.text, line.x, line.y);
    ctx.shadowColor = "transparent";
    ctx.fillStyle = colors.title;
    ctx.fillText(line.text, line.x, line.y);
  }
}

export const ThumbnailStudioModal = ({
  open,
  onClose,
  episode,
  preset,
  thumbnailUrl,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  episode: Episode;
  preset: ChannelPreset;
  thumbnailUrl: string | undefined;
  onSaved: (url: string) => void;
}) => {
  const sceneImages = [
    ...new Set(
      episode.scenes.map((scene) => scene.imageUrl).filter(Boolean),
    ),
  ];
  const [design, setDesign] = useState<ThumbnailDesign>(() => ({
    backgroundUrl: sceneImages[0] ?? null,
    title: (episode.seo?.youtubeTitles[0] ?? episode.title).slice(
      0,
      MAX_THUMBNAIL_TITLE,
    ),
    badge: "",
    uppercase: true,
    position: "left",
    shade: 0.75,
  }));
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [busy, setBusy] = useState<"upload" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const set = (patch: Partial<ThumbnailDesign>) => {
    setDesign((current) => ({ ...current, ...patch }));
    setSavedUrl(null);
  };

  useEffect(() => {
    if (!open || !canvas.current) return;
    void drawThumbnail(canvas.current, design, preset).catch(
      (cause: unknown) =>
        setError(cause instanceof Error ? cause.message : String(cause)),
    );
  }, [open, design, preset]);

  const uploadBackground = async (file: File) => {
    setBusy("upload");
    setError(null);
    try {
      const url = await uploadSceneImage(thumbnailBackgroundId(episode.id), file);
      imageCache.delete(url);
      setUploaded(url);
      set({ backgroundUrl: url });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!canvas.current) return;
    setBusy("save");
    setError(null);
    try {
      // Ξαναζωγραφίζει πριν την εξαγωγή, ώστε το JPEG να έχει σίγουρα τις τελευταίες ρυθμίσεις.
      await drawThumbnail(canvas.current, design, preset);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.current!.toBlob(resolve, "image/jpeg", 0.9),
      );
      if (!blob) throw new Error("Ο browser δεν μπόρεσε να φτιάξει το JPEG.");
      const url = await uploadThumbnail(episode.id, blob);
      setSavedUrl(url);
      onSaved(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(null);
    }
  };

  const backgrounds = [
    ...sceneImages.map((url) => ({ url, label: "Εικόνα σκηνής" })),
    ...(uploaded ? [{ url: uploaded, label: "Δική σου εικόνα" }] : []),
  ];
  const currentUrl = savedUrl ?? thumbnailUrl;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Thumbnail Studio"
      help="thumbnail-studio"
      description={`1280×720 JPG με τα χρώματα και τις γραμματοσειρές του καναλιού «${preset.name}».`}
      footer={
        <>
          {currentUrl ? (
            <a
              href={currentUrl}
              download={`${episode.id}-thumbnail.jpg`}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong bg-raised px-4 text-sm font-bold transition duration-150 hover:border-accent"
            >
              <Download className="size-4" aria-hidden />
              Λήψη JPG
            </a>
          ) : null}
          <Button
            variant="primary"
            disabled={busy !== null || design.title.trim() === ""}
            onClick={() => void save()}
          >
            {busy === "save" ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
            ) : (
              <Save className="size-4" aria-hidden />
            )}
            Εξαγωγή 1280×720 JPG
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <canvas
          ref={canvas}
          width={THUMBNAIL_WIDTH}
          height={THUMBNAIL_HEIGHT}
          aria-label="Προεπισκόπηση thumbnail"
          className="aspect-video w-full rounded-lg border border-line"
        />
        {savedUrl ? (
          <Note tone="ok" icon={<CircleCheck aria-hidden />}>
            Αποθηκεύτηκε στο {savedUrl.split("?")[0]} και στο επεισόδιο.
          </Note>
        ) : null}
        {error ? (
          <Note tone="danger" icon={<TriangleAlert aria-hidden />}>
            {error}
          </Note>
        ) : null}

        <fieldset>
          <legend className="mb-2 text-sm font-bold">Φόντο</legend>
          <div className="flex flex-wrap gap-2">
            {backgrounds.map(({ url, label }) => (
              <button
                key={url}
                type="button"
                aria-pressed={design.backgroundUrl === url}
                aria-label={label}
                onClick={() => set({ backgroundUrl: url })}
                className={`aspect-video w-24 overflow-hidden rounded-md border-2 ${
                  design.backgroundUrl === url ? "border-accent" : "border-line"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- τοπικά αρχεία */}
                <img src={url} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
            <button
              type="button"
              aria-pressed={design.backgroundUrl === null}
              onClick={() => set({ backgroundUrl: null })}
              className={`aspect-video w-24 rounded-md border-2 text-xs font-bold ${
                design.backgroundUrl === null ? "border-accent" : "border-line"
              }`}
              style={{
                backgroundColor: preset.theme.backgroundColor,
                color: preset.theme.primaryColor,
              }}
            >
              Χρώματα καναλιού
            </button>
            <label
              className={`inline-flex aspect-video w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-line-strong text-xs font-bold text-muted hover:border-accent ${busy ? "pointer-events-none opacity-60" : ""}`}
            >
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void uploadBackground(file);
                }}
              />
              {busy === "upload" ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
              ) : (
                <ImageUp className="size-4" aria-hidden />
              )}
              Ανέβασμα
            </label>
          </div>
          {episode.seo?.thumbnailPrompt ? (
            <div className="mt-2 flex items-start gap-2 text-xs text-muted">
              <p className="min-w-0 flex-1">
                Thumbnail prompt από το SEO pack: φτιάξε την εικόνα στο Midjourney και
                ανέβασέ τη εδώ.
              </p>
              <CopyButton
                compact
                label="Αντιγραφή thumbnail prompt"
                text={episode.seo.thumbnailPrompt}
              />
            </div>
          ) : null}
        </fieldset>

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]">
          <div>
            <FieldLabel
              htmlFor="thumb-title"
              hint={`${design.title.length} / ${MAX_THUMBNAIL_TITLE}`}
            >
              Τίτλος
            </FieldLabel>
            <input
              id="thumb-title"
              data-autofocus
              className="field min-h-11"
              maxLength={MAX_THUMBNAIL_TITLE}
              value={design.title}
              onChange={(event) => set({ title: event.target.value })}
            />
          </div>
          <div>
            <FieldLabel htmlFor="thumb-badge" hint="προαιρετικό">
              Badge
            </FieldLabel>
            <input
              id="thumb-badge"
              className="field min-h-11"
              maxLength={MAX_THUMBNAIL_BADGE}
              placeholder="π.χ. ΑΥΘΕΝΤΙΚΗ ΣΥΝΤΑΓΗ"
              value={design.badge}
              onChange={(event) => set({ badge: event.target.value })}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <fieldset>
            <legend className="mb-1.5 text-sm font-bold">Θέση κειμένου</legend>
            <div className="inline-flex rounded-lg border border-line bg-ground p-1">
              {(Object.keys(THUMBNAIL_POSITION_LABELS) as ThumbnailTextPosition[]).map(
                (position) => (
                  <button
                    key={position}
                    type="button"
                    aria-pressed={design.position === position}
                    onClick={() => set({ position })}
                    className={`min-h-9 rounded-md px-3 text-sm font-bold transition-colors duration-150 ${
                      design.position === position
                        ? "bg-accent text-ground"
                        : "text-muted hover:bg-raised hover:text-ink"
                    }`}
                  >
                    {THUMBNAIL_POSITION_LABELS[position]}
                  </button>
                ),
              )}
            </div>
          </fieldset>
          <div>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <label htmlFor="thumb-shade" className="text-sm font-bold">
                Σκοτείνιασμα
              </label>
              <span className="text-sm text-muted tabular-nums">
                {Math.round(design.shade * 100)}%
              </span>
            </div>
            <input
              id="thumb-shade"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={design.shade}
              onChange={(event) => set({ shade: Number(event.target.value) })}
              className="h-6 w-full accent-accent"
            />
          </div>
        </div>
        <label className="flex min-h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-accent"
            checked={design.uppercase}
            onChange={(event) => set({ uppercase: event.target.checked })}
          />
          Τίτλος με κεφαλαία (χωρίς τόνους, όπως γράφονται στα ελληνικά)
        </label>
      </div>
    </Modal>
  );
};
