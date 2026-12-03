import { Copy, Pencil, Trash2 } from "lucide-react";
import { usePresets } from "@/hooks/usePresets";
import { isCustomPresetId } from "@/lib/preset-schema";
import type { ChannelPreset, PresetId } from "@/types/episode";
import { WithHelp } from "./HelpPopover";
import { IconButton } from "./ui";

/** Μικρό δείγμα καρέ στις αναλογίες και τα χρώματα του καναλιού. */
export const PresetSwatch = ({ preset }: { preset: ChannelPreset }) => (
  <span aria-hidden className="flex w-12 shrink-0 items-center justify-center">
    <span
      className="flex items-end justify-center rounded border border-line-strong pb-1"
      style={{
        width: preset.aspectRatio === "16:9" ? 48 : 27,
        height: preset.aspectRatio === "16:9" ? 27 : 48,
        backgroundColor: preset.theme.backgroundColor,
      }}
    >
      <span
        className="h-1 w-3/5 rounded-full"
        style={{ backgroundColor: preset.theme.accentColor }}
      />
    </span>
  </span>
);

export const PresetPicker = ({
  value,
  onChange,
  onDuplicate,
  onEdit,
  onDeleted,
}: {
  value: PresetId;
  onChange: (id: PresetId) => void;
  onDuplicate: (preset: ChannelPreset) => void;
  onEdit: (preset: ChannelPreset) => void;
  onDeleted: (preset: ChannelPreset) => void;
}) => {
  const { presets, remove } = usePresets();

  const confirmRemove = async (preset: ChannelPreset) => {
    if (!window.confirm(`Να διαγραφεί το preset «${preset.name}»;`)) return;
    try {
      await remove(preset.id);
      onDeleted(preset);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : String(error));
    }
  };

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-bold">
        <WithHelp topic="presets-logo">Κανάλι</WithHelp>
      </legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2">
        {presets.map((preset) => {
          const selected = preset.id === value;
          const custom = isCustomPresetId(preset.id);
          return (
            <div
              key={preset.id}
              className={`flex flex-col rounded-xl border transition-colors duration-150 ${
                selected
                  ? "border-accent bg-raised"
                  : "border-line bg-panel hover:border-line-strong"
              }`}
            >
              <label className="flex flex-1 cursor-pointer gap-3 p-3 pb-1">
                <input
                  type="radio"
                  name="preset"
                  className="sr-only"
                  checked={selected}
                  onChange={() => onChange(preset.id)}
                />
                <PresetSwatch preset={preset} />
                <span className="min-w-0">
                  <span className="block text-sm leading-snug font-bold">
                    {preset.name}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted">
                    {preset.aspectRatio}, {preset.width}×{preset.height}
                    {custom ? " · custom" : ""}
                  </span>
                </span>
              </label>
              <div className="flex justify-end px-1 pb-1">
                <IconButton
                  label={`Αντίγραφο του «${preset.name}» για επεξεργασία`}
                  className="size-9"
                  onClick={() => onDuplicate(preset)}
                >
                  <Copy className="size-4" aria-hidden />
                </IconButton>
                {custom ? (
                  <>
                    <IconButton
                      label={`Επεξεργασία «${preset.name}»`}
                      className="size-9"
                      onClick={() => onEdit(preset)}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </IconButton>
                    <IconButton
                      label={`Διαγραφή «${preset.name}»`}
                      className="size-9 hover:text-danger"
                      onClick={() => void confirmRemove(preset)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </IconButton>
                  </>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
};
