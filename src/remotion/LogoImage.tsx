import { useState } from "react";
import { Img, useRemotionEnvironment } from "remotion";
import type { ImageComponent } from "./VisualEffectsOverlay";

/**
 * Το λογότυπο του καναλιού στη σύνθεση (γωνία, κάρτα εισαγωγής, κάρτα κλεισίματος).
 * - Στο render: το Img του Remotion, που περιμένει να φορτώσει. Ο server έχει ήδη αφαιρέσει ένα
 *   λογότυπο που λείπει από τον δίσκο (server/logo.ts: withRenderableLogo).
 * - Στο Preview: αν το αρχείο δεν φορτώνει (π.χ. σβήστηκε ή το κανάλι ήρθε από άλλον υπολογιστή),
 *   το λογότυπο απλώς δεν φαίνεται, αντί να σταματήσει ο Player με σφάλμα.
 */
export const LogoImage: ImageComponent = ({ src, alt, style }) => {
  const { isRendering } = useRemotionEnvironment();
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (failedSrc === src) return null;
  return (
    <Img
      src={src}
      alt={alt}
      style={style}
      onError={isRendering ? undefined : () => setFailedSrc(src)}
    />
  );
};
