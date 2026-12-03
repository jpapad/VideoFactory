import { segmentByPronunciation } from "@/lib/pronunciation";
import type { PronunciationRule } from "@/types/pronunciation";

/** Το κείμενο όπως θα το διαβάσει το TTS, με τις αντικαταστάσεις του λεξικού τονισμένες. */
export const SpokenText = ({
  text,
  rules,
}: {
  text: string;
  rules: readonly PronunciationRule[];
}) => (
  <>
    {segmentByPronunciation(text, rules).map((segment, index) =>
      segment.rule ? (
        <mark
          key={index}
          title={`${segment.original} → ${segment.text}`}
          className="rounded bg-accent/20 px-0.5 text-ink"
        >
          {segment.text}
        </mark>
      ) : (
        <span key={index}>{segment.text}</span>
      ),
    )}
  </>
);
