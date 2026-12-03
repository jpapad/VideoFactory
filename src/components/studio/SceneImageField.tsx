import { ImageOff, ImagePlus, LoaderCircle, X } from "lucide-react";
import { useState } from "react";
import { uploadSceneImage } from "@/lib/api-client";
import { getSceneTitle } from "@/lib/scene";
import type { Scene } from "@/types/episode";
import { IconButton, Note } from "./ui";

export const SceneImageField = ({
  scene,
  onChange,
}: {
  scene: Scene;
  onChange: (imageUrl: string) => void;
}) => {
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const inputId = `image-${scene.id}`;
  const isBroken = scene.imageUrl !== "" && brokenUrl === scene.imageUrl;

  const upload = async (file: File) => {
    setIsUploading(true);
    setError(null);
    try {
      onChange(await uploadSceneImage(scene.id, file));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setIsUploading(false);
    }
  };

  const showImage = scene.imageUrl !== "" && !isBroken;
  return (
    <div className="space-y-2">
      <div className="relative">
        <label
          htmlFor={inputId}
          className={`flex aspect-video w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-lg border text-center text-xs font-bold transition-colors duration-150 ${
            showImage
              ? "border-line hover:border-accent"
              : "border-dashed border-line-strong bg-ground px-2 text-muted hover:border-accent hover:text-ink"
          }`}
        >
          <input
            id={inputId}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={isUploading}
            onChange={(event) => {
              const file = event.target.files?.[0];
              // Αδειάζει το input ώστε να μπορεί να ξαναδιαλεχτεί το ίδιο αρχείο.
              event.target.value = "";
              if (file) void upload(file);
            }}
          />
          {isUploading ? (
            <>
              <LoaderCircle className="size-5 animate-spin" aria-hidden />
              Ανέβασμα…
            </>
          ) : showImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- τοπικό αρχείο, δεν θέλει optimizer
            <img
              src={scene.imageUrl}
              alt={`Εικόνα για: ${getSceneTitle(scene)}. Κλικ για αλλαγή.`}
              className="size-full object-cover"
              onError={() => setBrokenUrl(scene.imageUrl)}
            />
          ) : isBroken ? (
            <>
              <ImageOff className="size-5" aria-hidden />
              Το αρχείο λείπει. Ανέβασε ξανά.
            </>
          ) : (
            <>
              <ImagePlus className="size-5" aria-hidden />
              Ανέβασμα εικόνας
            </>
          )}
        </label>
        {scene.imageUrl !== "" && !isUploading ? (
          <IconButton
            label="Αφαίρεση εικόνας από τη σκηνή"
            onClick={() => onChange("")}
            className="absolute top-1 right-1 size-8 bg-ground/85 text-ink"
          >
            <X className="size-4" aria-hidden />
          </IconButton>
        ) : null}
      </div>
      {error ? <Note tone="danger">{error}</Note> : null}
    </div>
  );
};
