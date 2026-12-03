import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { getSubtitleStyleName } from "@/lib/episode-look";
import { placePopover } from "@/lib/help-content";
import { isCustomPresetId } from "@/lib/preset-schema";
import type { ChannelPreset, PresetId } from "@/types/episode";
import { HelpPopover } from "./HelpPopover";
import { PresetPicker, PresetSwatch } from "./PresetPicker";

/**
 * Ο επιλογέας καναλιού στο top bar: δείχνει το τρέχον κανάλι (με το λογότυπό του) και ανοίγει
 * τις κάρτες όλων των καναλιών σε native popover (Esc / κλικ έξω κλείνουν, μένει στην οθόνη).
 */
export const PresetSelector = ({
  preset,
  value,
  onChange,
  onDuplicate,
  onEdit,
  onDeleted,
}: {
  preset: ChannelPreset;
  value: PresetId;
  onChange: (id: PresetId) => void;
  onDuplicate: (preset: ChannelPreset) => void;
  onEdit: (preset: ChannelPreset) => void;
  onDeleted: (preset: ChannelPreset) => void;
}) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const position = useCallback(() => {
    const popover = popoverRef.current;
    const button = buttonRef.current;
    if (!popover || !button) return;
    popover.style.maxHeight = "";
    const place = placePopover(
      button.getBoundingClientRect(),
      { width: popover.offsetWidth, height: popover.scrollHeight },
      { width: window.innerWidth, height: window.innerHeight },
    );
    popover.style.top = `${place.top}px`;
    popover.style.left = `${place.left}px`;
    popover.style.maxHeight = `${place.maxHeight}px`;
  }, []);

  useEffect(() => {
    if (!open) return;
    position();
    window.addEventListener("resize", position);
    return () => window.removeEventListener("resize", position);
  }, [open, position]);

  /** Πριν ανοίξει ένα παράθυρο (Duplicate/Επεξεργασία), το popover κλείνει. */
  const close = () => popoverRef.current?.hidePopover();

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        popoverTarget="preset-selector"
        aria-haspopup="dialog"
        aria-expanded={open}
        data-preset-selector
        className="flex min-h-11 max-w-[min(22rem,34vw)] min-w-0 items-center gap-2.5 rounded-[10px] border border-line-strong bg-raised py-1.5 pr-3 pl-1.5 text-left transition-colors duration-150 hover:border-white/25 aria-expanded:border-accent"
      >
        {preset.logoUrl ? (
          <span className="flex h-8 w-12 shrink-0 items-center justify-center rounded-md bg-ground p-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preset.logoUrl} alt="" className="max-h-full max-w-full object-contain" />
          </span>
        ) : (
          <PresetSwatch preset={preset} />
        )}
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-semibold">{preset.name}</span>
          <span className="truncate text-xs text-muted">
            {isCustomPresetId(preset.id) ? "Custom · " : "Κανάλι · "}
            {preset.width}×{preset.height} · {getSubtitleStyleName(preset)}
          </span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted" aria-hidden />
      </button>
      {/* Πριν από το popover στο DOM: το ορατό «?» είναι το πρώτο με αυτό το θέμα. */}
      <HelpPopover topic="presets-logo" className="-ml-1.5" />
      <div
        ref={popoverRef}
        id="preset-selector"
        popover="auto"
        role="dialog"
        aria-label="Κανάλια"
        onToggle={(event) => setOpen(event.newState === "open")}
        className="fixed inset-auto m-0 w-[min(56rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border border-line-strong bg-panel p-4 text-ink shadow-2xl"
      >
        <PresetPicker
          value={value}
          onChange={(id) => {
            onChange(id);
            close();
          }}
          onDuplicate={(source) => {
            close();
            onDuplicate(source);
          }}
          onEdit={(edited) => {
            close();
            onEdit(edited);
          }}
          onDeleted={onDeleted}
        />
      </div>
    </>
  );
};
