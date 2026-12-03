import { AbsoluteFill } from "remotion";
import { getSceneTitle } from "../lib/scene";
import type { ChannelPreset, Scene } from "../types/episode";
import { getFontStack, getTitleFont } from "./fonts";
import { MOTIFS } from "./placeholders";

/**
 * Θεματικό φόντο με τον τίτλο της σκηνής, όσο δεν έχει οριστεί εικόνα. Με showTitle=false
 * (όταν η σκηνή έχει δική της κάρτα τίτλου) μένει μόνο το φόντο.
 */
export const ScenePlaceholder = ({
  scene,
  preset,
  showTitle = true,
}: {
  scene: Scene;
  preset: ChannelPreset;
  showTitle?: boolean;
}) => {
  const { theme, width, height } = preset;
  const Motif = MOTIFS[preset.placeholderMotif];
  const title = getSceneTitle(scene);
  const unit = Math.min(width, height);
  // Στο κάθετο κάδρο ο τίτλος χρειάζεται σχεδόν όλο το πλάτος.
  const titleInset = preset.aspectRatio === "9:16" ? "8%" : "18%";

  return (
    <AbsoluteFill style={{ backgroundColor: theme.backgroundColor }}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden
      >
        <Motif
          idPrefix={`placeholder-${scene.id}`}
          theme={theme}
          width={width}
          height={height}
          variant={scene.order}
        />
      </svg>
      {showTitle ? (
        <AbsoluteFill
          style={{
            top: "18%",
            height: "48%",
            left: titleInset,
            right: titleInset,
            width: "auto",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: unit * 0.03,
            textAlign: "center",
            fontFamily: getFontStack(getTitleFont(theme)),
            color: theme.primaryColor,
          }}
        >
          <div
            style={{
              width: unit * 0.12,
              height: unit * 0.007,
              backgroundColor: theme.accentColor,
            }}
          />
          <div
            style={{
              fontSize: unit * (title.length > 28 ? 0.075 : 0.095),
              fontWeight: 700,
              lineHeight: 1.15,
              textWrap: "balance",
              overflowWrap: "anywhere",
              fontVariantNumeric: "lining-nums",
            }}
          >
            {title}
          </div>
          <div
            style={{
              width: unit * 0.12,
              height: unit * 0.007,
              backgroundColor: theme.accentColor,
            }}
          />
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
