import { usePronunciations } from "@/hooks/usePronunciations";
import { applyPronunciationDictionary } from "@/lib/pronunciation";
import { SpokenText } from "./SpokenText";

/** Εμφανίζεται μόνο όταν το λεξικό αλλάζει κάτι στο κείμενο της σκηνής. */
export const SpokenTextPreview = ({ text }: { text: string }) => {
  const { rules } = usePronunciations();
  if (!rules || !text || applyPronunciationDictionary(text, rules) === text)
    return null;
  return (
    <p className="mt-1.5 text-xs leading-relaxed text-muted">
      <span className="font-bold">Με το λεξικό: </span>
      <SpokenText text={text} rules={rules} />
    </p>
  );
};
