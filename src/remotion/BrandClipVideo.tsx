import { useState } from "react";
import {
  AbsoluteFill,
  OffthreadVideo,
  useRemotionEnvironment,
} from "remotion";
import type { BrandClipKind, BrandClipSegment } from "../lib/brand-clips";

/**
 * Ένα Intro/Outro βίντεο σε όλο το κάδρο, με τον δικό του ήχο. Αν οι αναλογίες του διαφέρουν από
 * του καναλιού, μπαίνει ολόκληρο (contain) σε μαύρο φόντο, χωρίς κόψιμο.
 *
 * Στο Preview ένα αρχείο που χάθηκε μετά τον έλεγχο δεν ρίχνει τον Player: μένει μαύρο, με την
 * ίδια διάρκεια. Στο render ο server έχει ήδη ελέγξει ότι το αρχείο υπάρχει.
 */
export const BrandClipVideo = ({
  kind,
  clip,
}: {
  kind: BrandClipKind;
  clip: BrandClipSegment;
}) => {
  const { isRendering } = useRemotionEnvironment();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return (
    <AbsoluteFill data-brand-clip={kind} style={{ backgroundColor: "#000" }}>
      {failedSrc === clip.src ? null : (
        <OffthreadVideo
          src={clip.src}
          style={{ width: "100%", height: "100%", objectFit: "contain" }}
          onError={isRendering ? undefined : () => setFailedSrc(clip.src)}
        />
      )}
    </AbsoluteFill>
  );
};
