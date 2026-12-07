import {
  MoveLeft,
  MoveRight,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import { MOTION_LABELS } from "@/lib/scene";
import type { MotionType } from "@/types/episode";

const MOTION_ICONS: Record<MotionType, LucideIcon> = {
  "zoom-in": ZoomIn,
  "zoom-out": ZoomOut,
  "pan-left": MoveLeft,
  "pan-right": MoveRight,
};

const MOTIONS = Object.keys(MOTION_LABELS) as MotionType[];

export const MotionField = ({
  sceneId,
  value,
  onChange,
  overriddenBy,
}: {
  sceneId: string;
  value: MotionType;
  onChange: (motion: MotionType) => void;
  /** Τα εφέ που ορίζουν τώρα την κίνηση της κάμερας (τότε αυτή η επιλογή κρατιέται για αργότερα). */
  overriddenBy?: string;
}) => (
  <fieldset>
    <legend className="mb-1.5 text-sm font-bold">Κίνηση</legend>
    {overriddenBy ? (
      <p className="mb-1.5 text-xs text-accent" data-motion-overridden>
        Τώρα ισχύει: {overriddenBy}. Η επιλογή εδώ χρησιμοποιείται όταν τα εφέ δεν ορίζουν κίνηση.
      </p>
    ) : null}
    <div className="grid grid-cols-2 gap-1 rounded-[10px] border border-line bg-ground p-1 @md:grid-cols-4">
      {MOTIONS.map((motion) => {
        const Icon = MOTION_ICONS[motion];
        return (
          <label
            key={motion}
            className={`flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-xs font-bold whitespace-nowrap transition-colors duration-150 ${
              motion === value
                ? "bg-accent text-ground"
                : "text-muted hover:bg-raised hover:text-ink"
            }`}
          >
            <input
              type="radio"
              name={`motion-${sceneId}`}
              className="sr-only"
              checked={motion === value}
              onChange={() => onChange(motion)}
            />
            <Icon className="size-4" aria-hidden />
            {MOTION_LABELS[motion]}
          </label>
        );
      })}
    </div>
  </fieldset>
);
