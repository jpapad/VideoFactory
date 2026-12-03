import { useMemo, type CSSProperties } from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { contrastRatio, isDarkColor, mostReadable } from "../lib/color";
import { buildKaraokeChunks, findKaraokeFrame } from "../lib/karaoke";
import {
  hashText,
  PAPER_NOTE_COLORS,
  PAPER_NOTE_FONT_STACK,
  PAPER_NOTE_LAYOUTS,
  paperTearClipPath,
  paperTilt,
} from "../lib/paper-note";
import { balanceLines, buildSubtitleCues } from "../lib/subtitles";
import type {
  AspectRatio,
  ChannelPreset,
  SubtitleStyleId,
} from "../types/episode";
import { getFontStack } from "./fonts";

interface SubtitleLayout {
  maxChars: number;
  charsPerLine: number;
  fontSize: number;
  maxWidth: string;
  /** Απόσταση από κάτω, ως ποσοστό του ύψους. */
  bottomRatio: number;
  lineHeight: number;
}

/** Τα μεγέθη είναι σε pixels της σύνθεσης (1920x1080 / 1080x1920). */
const LAYOUTS: Record<AspectRatio, SubtitleLayout> = {
  "16:9": {
    maxChars: 84,
    charsPerLine: 42,
    fontSize: 54,
    maxWidth: "78%",
    bottomRatio: 0.07,
    lineHeight: 1.32,
  },
  // Στα Shorts/Reels/TikTok το κάτω ~18% καλύπτεται από τα κουμπιά της πλατφόρμας.
  "9:16": {
    maxChars: 60,
    charsPerLine: 20,
    fontSize: 66,
    maxWidth: "86%",
    bottomRatio: 0.19,
    lineHeight: 1.25,
  },
};

/** Το storybook έχει λίγο μεγαλύτερα γράμματα, άρα λιγότερους χαρακτήρες ανά γραμμή. */
const STORYBOOK_SCALE = 1.1;

interface KaraokeLayout {
  fontSize: number;
  /** Χαρακτήρες ανά ομάδα λέξεων: έως δύο γραμμές με αυτά τα μεγάλα γράμματα. */
  maxChars: number;
  area: CSSProperties;
}

/**
 * Στα 9:16 οι λέξεις μένουν πάνω από την κάτω dead zone (τίτλος, λεζάντα, κουμπιά) και αριστερά
 * από τη στήλη like / σχόλια / κοινοποίηση στα δεξιά.
 */
export const KARAOKE_LAYOUTS: Record<AspectRatio, KaraokeLayout> = {
  "16:9": {
    fontSize: 78,
    maxChars: 30,
    area: { left: "10%", right: "10%", bottom: "11%" },
  },
  "9:16": {
    fontSize: 86,
    maxChars: 22,
    area: { left: "7%", right: "17%", bottom: "27%" },
  },
};

export interface SubtitleViewProps {
  text: string;
  preset: ChannelPreset;
  subtitleStyle: SubtitleStyleId;
  /** Frame μέσα στη σκηνή. */
  frame: number;
  fps: number;
  speechFrames: number;
  sceneFrames: number;
}

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Χρώμα έμφασης για την ενεργή λέξη: το accent, αν φαίνεται πάνω στο μαύρο περίγραμμα. */
function getKaraokeHighlight(accent: string): string {
  return contrastRatio(accent, "#000000") >= 7 ? accent : "#FFD84D";
}

const KaraokeView = ({
  text,
  preset,
  frame,
  fps,
  speechFrames,
  sceneFrames,
}: Omit<SubtitleViewProps, "subtitleStyle">) => {
  const layout = KARAOKE_LAYOUTS[preset.aspectRatio];
  const chunks = useMemo(
    () =>
      buildKaraokeChunks({
        text,
        speechFrames,
        sceneFrames,
        maxChars: layout.maxChars,
      }),
    [text, speechFrames, sceneFrames, layout.maxChars],
  );
  const current = findKaraokeFrame(chunks, frame);
  if (!current) return null;
  const { chunk, activeIndex } = current;

  const pop = spring({
    frame: frame - chunk.startFrame,
    fps,
    config: { damping: 12, stiffness: 240 },
  });
  const highlight = getKaraokeHighlight(preset.theme.accentColor);
  const stroke = layout.fontSize * 0.16;

  return (
    <AbsoluteFill data-subtitle-style="pop-karaoke">
      <div
        lang="el"
        data-chunk={chunk.words.map((word) => word.text).join(" ")}
        style={{
          position: "absolute",
          ...layout.area,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignContent: "flex-end",
          // Αρκετό κενό, ώστε η ενεργή λέξη να μεγαλώνει χωρίς να ακουμπά τις διπλανές.
          columnGap: "0.34em",
          rowGap: "0.02em",
          fontFamily: getFontStack(preset.theme.fontFamily),
          fontSize: layout.fontSize,
          fontWeight: 800,
          lineHeight: 1.14,
          textAlign: "center",
          fontVariantNumeric: "lining-nums",
          opacity: interpolate(pop, [0, 0.4], [0, 1], clamp),
          transform: `scale(${0.8 + 0.2 * pop})`,
          transformOrigin: "50% 100%",
        }}
      >
        {chunk.words.map((word, index) => {
          const active = index === activeIndex;
          const lift = active
            ? interpolate(frame - word.startFrame, [0, 3], [0, 1], clamp)
            : 0;
          return (
            <span
              key={index}
              data-word-active={active ? "true" : undefined}
              style={{
                display: "inline-block",
                color: active ? highlight : "#FFFFFF",
                // Το περίγραμμα ζωγραφίζεται κάτω από το γέμισμα: μένει μόνο το εξωτερικό μισό
                // και δεν φαίνονται οι εσωτερικές γραμμές των variable fonts.
                WebkitTextStroke: `${stroke}px #000000`,
                paintOrder: "stroke fill",
                textShadow: `0 ${layout.fontSize * 0.07}px ${layout.fontSize * 0.16}px rgba(0,0,0,0.55)`,
                transform: `scale(${1 + 0.08 * lift}) translateY(${-0.04 * lift}em)`,
              }}
            >
              {word.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/** Τα στυλ με προτάσεις σε πλαίσιο ή χωρίς: cinematic-box, storybook-pill, minimal-editorial. */
const SentenceView = ({
  text,
  preset,
  subtitleStyle,
  frame,
  fps,
  speechFrames,
  sceneFrames,
}: SubtitleViewProps) => {
  const { theme } = preset;
  const base = LAYOUTS[preset.aspectRatio];
  const storybook = subtitleStyle === "storybook-pill";
  const layout = storybook
    ? {
        ...base,
        fontSize: Math.round(base.fontSize * STORYBOOK_SCALE),
        charsPerLine: Math.round(base.charsPerLine / STORYBOOK_SCALE),
        maxChars: Math.round(base.maxChars / STORYBOOK_SCALE),
      }
    : base;

  const cues = useMemo(
    () =>
      buildSubtitleCues({
        text,
        maxChars: layout.maxChars,
        speechFrames,
        sceneFrames,
      }),
    [text, layout.maxChars, speechFrames, sceneFrames],
  );
  const index = cues.findIndex(
    (c) => frame >= c.startFrame && frame < c.endFrame,
  );
  if (index < 0) return null;
  const cue = cues[index];
  const sinceCue = frame - cue.startFrame;

  let containerOpacity = 1;
  let textOpacity = 1;
  let transform: string | undefined;
  let box: CSSProperties;

  if (subtitleStyle === "cinematic-box") {
    // Το πλαίσιο μπαίνει ομαλά στην αρχή της σκηνής και μένει. Στις επόμενες φράσεις αλλάζει
    // μόνο το κείμενο, χωρίς το πλαίσιο να αναβοσβήνει.
    const enter = interpolate(frame - cues[0].startFrame, [0, 9], [0, 1], {
      ...clamp,
    });
    containerOpacity = enter;
    textOpacity =
      index === 0 ? 1 : interpolate(sinceCue, [0, 5], [0.35, 1], clamp);
    transform = `translateY(${(1 - enter) * 0.25}em)`;
    const panel = isDarkColor(theme.backgroundColor)
      ? theme.backgroundColor
      : "#0F1115";
    box = {
      padding: "0.36em 0.9em 0.42em",
      borderRadius: "0.2em",
      backgroundColor: `${panel}CC`,
      border: `${Math.max(1.5, preset.height * 0.0016)}px solid ${theme.accentColor}CC`,
      boxShadow: "0 0.12em 0.7em rgba(0,0,0,0.35)",
      color: mostReadable(panel, [theme.primaryColor, "#FFFFFF"]),
      fontWeight: 700,
    };
  } else if (storybook) {
    const pop = spring({
      frame: sinceCue,
      fps,
      config: { damping: 14, stiffness: 180 },
    });
    containerOpacity = interpolate(sinceCue, [0, 5], [0, 1], clamp);
    transform = `scale(${0.92 + 0.08 * pop})`;
    const pill =
      contrastRatio(theme.backgroundColor, "#000000") >= 12
        ? theme.backgroundColor
        : "#FFF4E2";
    box = {
      padding: "0.34em 1em 0.42em",
      borderRadius: "0.9em",
      backgroundColor: pill,
      border: `${Math.max(2, preset.height * 0.0024)}px solid ${theme.accentColor}99`,
      boxShadow:
        "0 0.14em 0.55em rgba(70,35,10,0.32), 0 0.03em 0.1em rgba(70,35,10,0.2)",
      color: mostReadable(pill, [theme.primaryColor, "#3B2416"]),
      fontWeight: 700,
    };
  } else {
    containerOpacity = interpolate(sinceCue, [0, 6], [0, 1], clamp);
    transform = `translateY(${(1 - containerOpacity) * 0.12}em)`;
    box = {
      padding: "0 0.4em",
      color: "#FFFFFF",
      fontWeight: 600,
      letterSpacing: "0.005em",
      textShadow:
        "0 0.03em 0.08em rgba(0,0,0,0.9), 0 0 0.55em rgba(0,0,0,0.55)",
    };
  }

  return (
    <AbsoluteFill
      data-subtitle-style={subtitleStyle}
      style={{
        display: "flex",
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom: preset.height * layout.bottomRatio,
        // Χωρίς πλαίσιο, μια διακριτική σκίαση στο κάτω μέρος κρατά το λευκό κείμενο ευανάγνωστο.
        background:
          subtitleStyle === "minimal-editorial"
            ? "linear-gradient(to top, rgba(0,0,0,0.34) 0%, rgba(0,0,0,0) 34%)"
            : undefined,
      }}
    >
      <div
        lang="el"
        style={{
          ...box,
          opacity: containerOpacity,
          transform,
          maxWidth: layout.maxWidth,
          fontFamily: getFontStack(theme.fontFamily),
          fontSize: layout.fontSize,
          lineHeight: layout.lineHeight,
          textAlign: "center",
          overflowWrap: "anywhere",
          fontVariantNumeric: "lining-nums",
        }}
      >
        <div style={{ opacity: textOpacity }}>
          {balanceLines(cue.text, layout.charsPerLine).map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

/**
 * «paper-note-top»: κομμένο φύλλο τετραδίου στην κορυφή, με διακριτικές γραμμές, κόκκινη γραμμή
 * περιθωρίου, σκισμένες άκρες (σταθερό seed από το κείμενο), απαλή σκιά και serif μελάνι.
 * Αφήνει ελεύθερο το κέντρο και το κάτω μέρος της εικόνας.
 */
const PaperNoteView = ({
  text,
  preset,
  frame,
  fps,
  speechFrames,
  sceneFrames,
}: Omit<SubtitleViewProps, "subtitleStyle">) => {
  const layout = PAPER_NOTE_LAYOUTS[preset.aspectRatio];
  const cues = useMemo(
    () =>
      buildSubtitleCues({
        text,
        maxChars: layout.maxChars,
        speechFrames,
        sceneFrames,
      }),
    [text, layout.maxChars, speechFrames, sceneFrames],
  );
  const seed = hashText(text);
  const clipPath = useMemo(() => paperTearClipPath(seed), [seed]);
  const index = cues.findIndex(
    (c) => frame >= c.startFrame && frame < c.endFrame,
  );
  if (index < 0) return null;
  const cue = cues[index];

  // Το φύλλο «πέφτει» στη θέση του στην αρχή της σκηνής και μένει· στις επόμενες φράσεις
  // αλλάζει μόνο το κείμενο.
  const drop = spring({
    frame: frame - cues[0].startFrame,
    fps,
    config: { damping: 15, stiffness: 150 },
  });
  const textOpacity =
    index === 0
      ? 1
      : interpolate(frame - cue.startFrame, [0, 5], [0.3, 1], clamp);
  const { fontSize, lineHeight } = layout;
  const linePx = fontSize * lineHeight;
  const padTop = Math.round(fontSize * 0.7);
  const padBottom = Math.round(fontSize * 0.8);
  const marginLine = Math.round(fontSize * 1.45);
  const ruleWidth = Math.max(2, Math.round(fontSize * 0.04));

  return (
    <AbsoluteFill data-subtitle-style="paper-note-top">
      <div
        style={{
          position: "absolute",
          top: `${(layout.topRatio * 100).toFixed(1)}%`,
          left: `${(((1 - layout.widthRatio) / 2) * 100).toFixed(1)}%`,
          width: `${(layout.widthRatio * 100).toFixed(1)}%`,
          opacity: interpolate(drop, [0, 0.45], [0, 1], clamp),
          // Number(): χωρίς «-0.000em», ώστε το markup να μένει ίδιο μόλις το φύλλο σταθεροποιηθεί.
          transform: `translateY(${Number(((1 - drop) * -0.6).toFixed(3))}em) rotate(${paperTilt(seed)}deg)`,
          fontSize,
          // Η σκιά στον γονέα: το clip-path του φύλλου θα έκοβε ένα box-shadow.
          filter:
            "drop-shadow(0 0.2em 0.3em rgba(0,0,0,0.38)) drop-shadow(0 0.03em 0.05em rgba(0,0,0,0.28))",
        }}
      >
        <div
          data-paper-note
          style={{
            position: "relative",
            clipPath,
            backgroundColor: PAPER_NOTE_COLORS.paper,
            // Γραμμές τετραδίου στο ύψος κάθε γραμμής κειμένου.
            backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${(linePx - ruleWidth).toFixed(1)}px, ${PAPER_NOTE_COLORS.rule} ${(linePx - ruleWidth).toFixed(1)}px, ${PAPER_NOTE_COLORS.rule} ${linePx.toFixed(1)}px)`,
            backgroundPosition: `0 ${padTop}px`,
            padding: `${padTop}px ${Math.round(fontSize * 0.9)}px ${padBottom}px ${Math.round(fontSize * 2)}px`,
          }}
        >
          <div
            data-paper-margin
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: marginLine,
              width: ruleWidth,
              backgroundColor: PAPER_NOTE_COLORS.margin,
            }}
          />
          <div
            lang="el"
            style={{
              position: "relative",
              fontFamily: PAPER_NOTE_FONT_STACK,
              fontSize,
              lineHeight,
              fontWeight: 500,
              color: PAPER_NOTE_COLORS.ink,
              textAlign: "left",
              overflowWrap: "anywhere",
              fontVariantNumeric: "lining-nums",
              opacity: textOpacity,
            }}
          >
            {balanceLines(cue.text, layout.charsPerLine).map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/** Οι υπότιτλοι για ένα συγκεκριμένο frame, χωρίς hooks του Remotion: έτσι ελέγχονται και σε tests. */
export const SubtitleView = (props: SubtitleViewProps) =>
  props.subtitleStyle === "pop-karaoke" ? (
    <KaraokeView {...props} />
  ) : props.subtitleStyle === "paper-note-top" ? (
    <PaperNoteView {...props} />
  ) : (
    <SentenceView {...props} />
  );

export const SubtitleOverlay = ({
  text,
  preset,
  subtitleStyle,
  speechFrames,
  sceneFrames,
}: {
  text: string;
  preset: ChannelPreset;
  subtitleStyle: SubtitleStyleId;
  speechFrames: number;
  sceneFrames: number;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <SubtitleView
      text={text}
      preset={preset}
      subtitleStyle={subtitleStyle}
      frame={frame}
      fps={fps}
      speechFrames={speechFrames}
      sceneFrames={sceneFrames}
    />
  );
};
