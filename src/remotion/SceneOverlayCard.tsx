import type { CSSProperties } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { LogoImage } from "./LogoImage";
import { contrastRatio } from "../lib/color";
import {
  getCardPalette,
  getOutroTexts,
  outroShowsLogo,
  type CardPalette,
} from "../lib/card-theme";
import { getChannelLogo, getChannelName } from "../lib/episode-look";
import {
  END_SCREEN_BUTTON,
  END_SCREEN_BUTTON_DONE,
  END_SCREEN_DEFAULT_CTA,
  END_SCREEN_NEXT_LABEL,
  formatCountUp,
  formatStepBadge,
  getChannelInitials,
  parseLeadingNumber,
  splitStepBadge,
} from "../lib/overlay";
import {
  getButtonPress,
  getCountUpProgress,
  getItemReveal,
  getItemStagger,
  getOverlayEntrance,
  getOverlayExit,
  getStaggeredEntrance,
  getSubscribeClickFrame,
} from "../lib/overlay-animation";
import { balanceLines } from "../lib/subtitles";
import type {
  CardThemeId,
  ChannelPreset,
  ChannelTheme,
  SceneOverlayCard as OverlayCardData,
} from "../types/episode";
import { getFontStack, getTitleFont } from "./fonts";
import { resolveMediaSrc } from "./media";
import type { ImageComponent } from "./VisualEffectsOverlay";

const PlainImage: ImageComponent = ({ src, alt, style }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt={alt} style={style} />
);

/** Οι γραμματοσειρές της κάρτας: του καναλιού («dark-glass», «clean-light») ή του θέματος. */
function cardFonts(
  palette: CardPalette,
  theme: ChannelTheme,
): { title: string; body: string } {
  if (palette.font === "serif") {
    const serif = getFontStack("Noto Serif");
    return { title: serif, body: serif };
  }
  if (palette.font === "sans") {
    const sans = getFontStack("Noto Sans");
    return { title: sans, body: sans };
  }
  return {
    title: getFontStack(getTitleFont(theme)),
    body: getFontStack(theme.fontFamily),
  };
}

/** Λεπτό περίγραμμα και σκιά του θέματος· στο "dark-glass" τίποτα (η κάρτα όπως ήταν πάντα). */
function themedShadow(palette: CardPalette, fallback?: string): CSSProperties {
  const parts = [palette.ring && `inset 0 0 0 1px ${palette.ring}`, palette.shadow ?? fallback];
  const value = parts.filter(Boolean).join(", ");
  return palette.ring || palette.shadow ? { boxShadow: value } : {};
}

interface OverlayViewProps {
  card: OverlayCardData;
  preset: ChannelPreset;
  frame: number;
  fps: number;
  durationInFrames: number;
  /** Στη σύνθεση το Img του Remotion· στα tests ένα απλό <img>. */
  Image?: ImageComponent;
  /** Στυλ καρτών του επεισοδίου (default "dark-glass", η εμφάνιση που είχαν πάντα). */
  cardTheme?: CardThemeId;
  /**
   * Πόσο κατεβαίνει η κάρτα (ποσοστό του ύψους): με τους υπότιτλους «paper-note-top» στην κορυφή,
   * οι κάρτες πάνε στο ελεύθερο μέρος από κάτω. 0 = η θέση της, όπως πάντα.
   */
  offsetTop?: number;
}

/** Η κάρτα, μετακινημένη κάτω από τη χάρτινη κάρτα υποτίτλων όταν χρειάζεται. */
export const OverlayCardView = ({
  offsetTop = 0,
  ...props
}: OverlayViewProps) => {
  if (offsetTop <= 0) return <OverlayCardAtPosition {...props} />;
  return (
    <AbsoluteFill
      data-overlay-offset={offsetTop.toFixed(2)}
      style={{
        transform: `translateY(${Math.round(offsetTop * props.preset.height)}px)`,
      }}
    >
      <OverlayCardAtPosition {...props} />
    </AbsoluteFill>
  );
};

/**
 * Η κάρτα για ένα συγκεκριμένο frame, χωρίς hooks του Remotion: έτσι ελέγχεται και σε tests.
 * Οι θέσεις αποφεύγουν τη ζώνη των υποτίτλων (κάτω) και, στα 9:16, τα κουμπιά των πλατφορμών.
 */
const OverlayCardAtPosition = ({
  card,
  preset,
  frame,
  fps,
  durationInFrames,
  Image = PlainImage,
  cardTheme = "dark-glass",
}: Omit<OverlayViewProps, "offsetTop">) => {
  const { theme, width, height } = preset;
  const unit = Math.min(width, height);
  const portrait = preset.aspectRatio === "9:16";
  const enter = getOverlayEntrance(frame, fps);
  const visibility = enter * getOverlayExit(frame, durationInFrames);
  const titleFont = getFontStack(getTitleFont(theme));
  const bodyFont = getFontStack(theme.fontFamily);
  const panel = `${theme.backgroundColor}E6`;
  const p = getCardPalette(cardTheme, theme);
  const cf = cardFonts(p, theme);

  if (card.type === "title-card") {
    const heading = card.heading ?? "";
    return (
      <AbsoluteFill
        data-overlay="title-card"
        style={{
          opacity: visibility,
          background: `radial-gradient(ellipse at 50% ${portrait ? 38 : 42}%, ${theme.backgroundColor}B3 0%, ${theme.backgroundColor}00 62%)`,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: "8%",
            right: "8%",
            top: portrait ? "24%" : "22%",
            height: portrait ? "30%" : "42%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: unit * 0.028,
            textAlign: "center",
            color: theme.primaryColor,
            transform: `translateY(${(1 - enter) * unit * 0.03}px)`,
          }}
        >
          {heading ? (
            <div
              style={{
                fontFamily: titleFont,
                fontSize: unit * (heading.length > 32 ? 0.072 : 0.092),
                fontWeight: 700,
                lineHeight: 1.12,
                textWrap: "balance",
                fontVariantNumeric: "lining-nums",
                textShadow: "0 4px 28px rgba(0,0,0,0.55)",
              }}
            >
              {heading}
            </div>
          ) : null}
          <div
            style={{
              width: unit * 0.14 * enter,
              height: unit * 0.006,
              backgroundColor: theme.accentColor,
            }}
          />
          {card.subheading ? (
            <div
              style={{
                fontFamily: bodyFont,
                fontSize: unit * 0.036,
                fontWeight: 600,
                letterSpacing: "0.04em",
                color: theme.accentColor,
                textShadow: "0 2px 16px rgba(0,0,0,0.6)",
              }}
            >
              {card.subheading}
            </div>
          ) : null}
        </div>
      </AbsoluteFill>
    );
  }

  if (card.type === "lower-third") {
    const position: CSSProperties = portrait
      ? { left: "7%", top: "9%" }
      : { left: "5%", bottom: "29%" };
    return (
      <AbsoluteFill data-overlay="lower-third" style={{ opacity: visibility }}>
        <div
          style={{
            position: "absolute",
            ...position,
            maxWidth: portrait ? "86%" : "52%",
            display: "flex",
            transform: `translateX(${(enter - 1) * unit * 0.06}px)`,
          }}
        >
          <div
            style={{ width: unit * 0.008, backgroundColor: theme.accentColor }}
          />
          <div
            style={{
              backgroundColor: panel,
              padding: `${unit * 0.016}px ${unit * 0.028}px`,
              color: theme.primaryColor,
            }}
          >
            {card.heading ? (
              <div
                style={{
                  fontFamily: titleFont,
                  fontSize: unit * 0.044,
                  fontWeight: 700,
                  lineHeight: 1.2,
                }}
              >
                {card.heading}
              </div>
            ) : null}
            {card.subheading ? (
              <div
                style={{
                  fontFamily: bodyFont,
                  fontSize: unit * 0.028,
                  lineHeight: 1.35,
                  opacity: 0.82,
                  marginTop: unit * 0.004,
                  fontVariantNumeric: "lining-nums",
                }}
              >
                {card.subheading}
              </div>
            ) : null}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  if (card.type === "ingredients") {
    const items = card.items ?? [];
    const stagger = getItemStagger(items.length, durationInFrames);
    const itemSize =
      unit * (items.length <= 6 ? 0.034 : items.length <= 10 ? 0.03 : 0.025);
    const position: CSSProperties = portrait
      ? { left: "7%", right: "7%", top: "7%", maxHeight: "46%" }
      : { right: "4%", top: "9%", width: "36%", maxHeight: "62%" };
    const slide = (1 - enter) * unit * 0.05;
    return (
      <AbsoluteFill data-overlay="ingredients" style={{ opacity: visibility }}>
        <div
          style={{
            position: "absolute",
            ...position,
            overflow: "hidden",
            backgroundColor: p.panel,
            borderTop: `${unit * 0.006}px solid ${p.accent}`,
            borderRadius: unit * 0.014,
            padding: `${unit * 0.026}px ${unit * 0.032}px`,
            color: p.text,
            transform: portrait
              ? `translateY(${-slide}px)`
              : `translateX(${slide}px)`,
            ...themedShadow(p),
          }}
        >
          <div
            style={{
              fontFamily: cf.title,
              fontSize: unit * 0.046,
              fontWeight: 700,
              lineHeight: 1.15,
            }}
          >
            {card.heading || "Υλικά"}
          </div>
          {card.subheading ? (
            <div
              style={{
                fontFamily: cf.body,
                fontSize: unit * 0.026,
                opacity: 0.8,
                marginTop: unit * 0.004,
              }}
            >
              {card.subheading}
            </div>
          ) : null}
          <ul
            style={{
              listStyle: "none",
              margin: `${unit * 0.018}px 0 0`,
              padding: 0,
              fontFamily: cf.body,
              fontSize: itemSize,
              lineHeight: 1.32,
              fontVariantNumeric: "lining-nums",
            }}
          >
            {items.map((item, index) => {
              const reveal = getItemReveal(frame, index, fps, stagger);
              return (
                <li
                  key={index}
                  data-reveal={reveal.toFixed(3)}
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    gap: itemSize * 0.55,
                    padding: `${itemSize * 0.16}px 0`,
                    opacity: reveal,
                    transform: `translateX(${(1 - reveal) * itemSize * 0.8}px)`,
                  }}
                >
                  <span
                    style={{
                      flexShrink: 0,
                      width: itemSize * 0.32,
                      height: itemSize * 0.32,
                      borderRadius: "50%",
                      backgroundColor: p.accent,
                      transform: `translateY(-${itemSize * 0.08}px)`,
                    }}
                  />
                  <span>{item}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </AbsoluteFill>
    );
  }

  if (card.type === "step-badge") {
    const step = splitStepBadge(card);
    if (step.title) {
      return (
        <AbsoluteFill
          data-overlay="step-badge"
          data-step-split
          style={{ opacity: visibility }}
        >
          <div
            style={{
              position: "absolute",
              left: portrait ? "7%" : "5%",
              top: portrait ? "8%" : "7%",
              maxWidth: portrait ? "86%" : "62%",
              display: "flex",
              alignItems: "center",
              gap: unit * 0.018,
              padding: `${unit * 0.012}px ${unit * 0.028}px ${unit * 0.012}px ${unit * 0.012}px`,
              borderRadius: unit * 0.05,
              backgroundColor: p.panel,
              color: p.text,
              boxShadow: [
                p.ring && `inset 0 0 0 1px ${p.ring}`,
                p.shadow ?? "0 6px 24px rgba(0,0,0,0.35)",
              ]
                .filter(Boolean)
                .join(", "),
              transform: `scale(${0.7 + 0.3 * enter})`,
              transformOrigin: "left center",
            }}
          >
            <span
              data-step-label
              lang="el"
              style={{
                flexShrink: 0,
                padding: `${unit * 0.01}px ${unit * 0.022}px`,
                borderRadius: unit,
                backgroundColor: p.badgeBg,
                color: p.badgeText,
                fontFamily: cf.body,
                fontSize: unit * 0.028,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                fontVariantNumeric: "lining-nums",
              }}
            >
              {step.label}
            </span>
            <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span
                data-step-title
                lang="el"
                style={{
                  fontFamily: cf.title,
                  fontSize: unit * 0.036,
                  fontWeight: 700,
                  lineHeight: 1.2,
                  textWrap: "balance",
                }}
              >
                {step.title}
              </span>
              {card.subheading ? (
                <span
                  data-step-meta
                  style={{
                    fontFamily: cf.body,
                    fontSize: unit * 0.025,
                    fontWeight: 600,
                    marginTop: unit * 0.004,
                    color: p.accent,
                    fontVariantNumeric: "lining-nums",
                  }}
                >
                  {card.subheading}
                </span>
              ) : null}
            </span>
          </div>
        </AbsoluteFill>
      );
    }
    const text = formatStepBadge(card);
    return (
      <AbsoluteFill data-overlay="step-badge" style={{ opacity: visibility }}>
        <div
          style={{
            position: "absolute",
            left: portrait ? "7%" : "5%",
            top: portrait ? "8%" : "7%",
            padding: `${unit * 0.014}px ${unit * 0.032}px`,
            borderRadius: unit,
            backgroundColor: p.badgeBg,
            color: p.badgeText,
            fontFamily: cf.body,
            fontSize: unit * 0.036,
            fontWeight: 800,
            letterSpacing: "0.02em",
            fontVariantNumeric: "lining-nums",
            boxShadow: "0 6px 24px rgba(0,0,0,0.35)",
            transform: `scale(${0.7 + 0.3 * enter})`,
            transformOrigin: "left center",
            ...themedShadow(p, "0 6px 24px rgba(0,0,0,0.35)"),
          }}
        >
          {text}
        </div>
      </AbsoluteFill>
    );
  }

  if (card.type === "fact-callout") {
    return (
      <FactCallout
        card={card}
        preset={preset}
        frame={frame}
        fps={fps}
        visibility={getOverlayExit(frame, durationInFrames)}
        cardTheme={cardTheme}
      />
    );
  }

  if (card.type === "end-screen-cta") {
    return (
      <EndScreenCta
        card={card}
        preset={preset}
        frame={frame}
        fps={fps}
        durationInFrames={durationInFrames}
        Image={Image}
        cardTheme={cardTheme}
      />
    );
  }

  if (card.type === "intro-bumper") {
    return (
      <IntroBumper
        card={card}
        preset={preset}
        frame={frame}
        fps={fps}
        durationInFrames={durationInFrames}
        Image={Image}
        cardTheme={cardTheme}
      />
    );
  }

  return null;
};

/**
 * Κάρτα εισαγωγής (Milestone 6): το λογότυπο (ή τα αρχικά) του καναλιού εμφανίζεται με ελατήριο,
 * μετά το όνομα του καναλιού ανάμεσα σε δύο λεπτές γραμμές, ο τίτλος και ο υπότιτλος. Καθαρή,
 * editorial, κάτω από τη ζώνη των υποτίτλων δεν μπαίνει τίποτα.
 */
const IntroBumper = ({
  card,
  preset,
  frame,
  fps,
  durationInFrames,
  Image,
  cardTheme,
}: Required<Omit<OverlayViewProps, "offsetTop">>) => {
  const { theme, width, height } = preset;
  const unit = Math.min(width, height);
  const portrait = preset.aspectRatio === "9:16";
  const logo = getChannelLogo(preset);
  const channelName = getChannelName(preset);
  const p = getCardPalette(cardTheme, theme);
  const { title: titleFont, body: bodyFont } = cardFonts(p, theme);

  const backdrop = getOverlayEntrance(frame, fps);
  const visibility = getOverlayExit(frame, durationInFrames);
  const mark = getStaggeredEntrance(frame, fps, 2, true);
  const markFade = getStaggeredEntrance(frame, fps, 2);
  const name = getStaggeredEntrance(frame, fps, 9);
  const rule = getStaggeredEntrance(frame, fps, 13);
  const title = getStaggeredEntrance(frame, fps, 16);
  const subtitle = getStaggeredEntrance(frame, fps, 22);

  const heading = card.heading ?? "";
  const markSize = unit * (portrait ? 0.2 : 0.17);
  const ringWidth = unit * 0.006;
  const radius = (markSize - ringWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const area: CSSProperties = portrait
    ? { left: "8%", right: "8%", top: "16%", bottom: "40%" }
    : { left: "10%", right: "10%", top: "10%", bottom: "27%" };
  const hairline = (side: "left" | "right"): CSSProperties => ({
    width: unit * 0.07 * rule,
    height: Math.max(2, unit * 0.0022),
    backgroundColor: p.accent,
    opacity: 0.85,
    [side === "left" ? "marginRight" : "marginLeft"]: unit * 0.016,
  });

  return (
    <AbsoluteFill data-overlay="intro-bumper" style={{ opacity: visibility }}>
      <AbsoluteFill
        style={{
          opacity: backdrop,
          background: `radial-gradient(ellipse at 50% ${portrait ? 34 : 40}%, ${p.backdrop}F0 0%, ${p.backdrop}C7 50%, ${p.backdrop}80 100%)`,
        }}
      />
      <div
        lang="el"
        style={{
          position: "absolute",
          ...area,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: unit * 0.022,
          textAlign: "center",
          color: p.text,
        }}
      >
        {logo ? (
          <div
            data-intro-logo
            style={{
              height: markSize,
              maxWidth: unit * 0.6,
              display: "flex",
              justifyContent: "center",
              opacity: markFade,
              transform: `scale(${0.7 + 0.3 * mark})`,
              filter: "drop-shadow(0 6px 22px rgba(0,0,0,0.4))",
            }}
          >
            <Image
              src={resolveMediaSrc(logo.url)}
              alt=""
              style={{
                height: "100%",
                width: "auto",
                maxWidth: "100%",
                objectFit: "contain",
                display: "block",
              }}
            />
          </div>
        ) : (
          <div
            data-intro-initials
            style={{
              position: "relative",
              width: markSize,
              height: markSize,
              transform: `scale(${mark})`,
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: ringWidth * 1.8,
                borderRadius: "50%",
                backgroundColor: p.panelBase,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: titleFont,
                fontSize: markSize * 0.36,
                fontWeight: 700,
                color: p.accent,
              }}
            >
              {getChannelInitials(channelName)}
            </div>
            <svg
              width={markSize}
              height={markSize}
              style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}
              aria-hidden
            >
              <circle
                cx={markSize / 2}
                cy={markSize / 2}
                r={radius}
                fill="none"
                stroke={p.accent}
                strokeWidth={ringWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={circumference * (1 - markFade)}
              />
            </svg>
          </div>
        )}

        <div
          data-intro-channel
          style={{
            display: "flex",
            alignItems: "center",
            fontFamily: bodyFont,
            fontSize: unit * 0.028,
            fontWeight: 700,
            letterSpacing: "0.22em",
            textTransform: "uppercase",
            color: p.accent,
            opacity: name,
            transform: `translateY(${(1 - name) * unit * 0.015}px)`,
          }}
        >
          <span style={hairline("left")} />
          <span>{channelName}</span>
          <span style={hairline("right")} />
        </div>

        {heading ? (
          <div
            style={{
              fontFamily: titleFont,
              fontSize: unit * (heading.length > 30 ? 0.066 : 0.084),
              fontWeight: 700,
              lineHeight: 1.12,
              textWrap: "balance",
              fontVariantNumeric: "lining-nums",
              textShadow: p.light ? "none" : "0 4px 26px rgba(0,0,0,0.5)",
              opacity: title,
              transform: `translateY(${(1 - title) * unit * 0.025}px)`,
            }}
          >
            {heading}
          </div>
        ) : null}

        {card.subheading ? (
          <div
            style={{
              fontFamily: bodyFont,
              fontSize: unit * 0.034,
              fontWeight: 500,
              lineHeight: 1.35,
              textWrap: "balance",
              opacity: 0.88 * subtitle,
              transform: `translateY(${(1 - subtitle) * unit * 0.02}px)`,
            }}
          >
            {card.subheading}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

const SparkleIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path
      d="M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z"
      fill="currentColor"
    />
  </svg>
);

/**
 * Πλαίσιο έμφασης για στατιστικό, φράση ή μυστικό επιτυχίας. Το πλαίσιο αποκαλύπτεται σαν
 * wipe, η μπάρα έμφασης μεγαλώνει, το badge «σκάει» και ένας αριθμός στην αρχή μετρά ως την τιμή του.
 */
const FactCallout = ({
  card,
  preset,
  frame,
  fps,
  visibility,
  cardTheme,
}: {
  card: OverlayCardData;
  preset: ChannelPreset;
  frame: number;
  fps: number;
  visibility: number;
  cardTheme: CardThemeId;
}) => {
  const { theme, width, height } = preset;
  const unit = Math.min(width, height);
  const portrait = preset.aspectRatio === "9:16";
  const heading = card.heading ?? "";
  const p = getCardPalette(cardTheme, theme);
  const cf = cardFonts(p, theme);
  const panelColor = p.panelBase;

  const reveal = getStaggeredEntrance(frame, fps, 0);
  const bar = getStaggeredEntrance(frame, fps, 4);
  const badge = getStaggeredEntrance(frame, fps, 7, true);
  const text = getStaggeredEntrance(frame, fps, 10);
  const number = parseLeadingNumber(heading);
  const countUp = getCountUpProgress(frame);

  const numberText = number
    ? heading.slice(0, heading.length - number.rest.length)
    : "";

  const [sizeRatio, charsPerLine] =
    heading.length <= 22 ? [0.068, 22] : heading.length <= 48 ? [0.054, 26] : [0.044, 32];
  const fontSize = unit * sizeRatio;
  // Γραμμές ισομήκεις από πριν (όπως στους υπότιτλους): με text-wrap: balance το πλαίσιο θα
  // έμενε στο πλάτος της αρχικής, μεγαλύτερης γραμμής, με κενό χώρο δεξιά.
  const lines = balanceLines(heading, charsPerLine);
  const badgeColor = p.badgeText;
  const numberColor =
    contrastRatio(p.accent, panelColor) >= 3 ? p.accent : p.text;
  const position: CSSProperties = portrait
    ? { left: "7%", right: "9%", top: "12%" }
    : { left: "6%", top: "13%", maxWidth: "50%" };

  return (
    <AbsoluteFill data-overlay="fact-callout" style={{ opacity: visibility }}>
      <div
        style={{
          position: "absolute",
          ...position,
          display: "flex",
          backgroundColor: p.panel,
          borderRadius: unit * 0.012,
          boxShadow: p.ring
            ? `inset 0 0 0 1px ${p.ring}, 0 10px 40px rgba(0,0,0,0.35)`
            : "0 10px 40px rgba(0,0,0,0.35)",
          clipPath: `inset(0 ${(1 - reveal) * 100}% 0 0 round ${unit * 0.012}px)`,
        }}
      >
        <div
          data-accent-bar={bar.toFixed(3)}
          style={{
            flexShrink: 0,
            width: unit * 0.009,
            backgroundColor: p.accent,
            transform: `scaleY(${bar})`,
            transformOrigin: "50% 0%",
          }}
        />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: unit * 0.018,
            padding: `${unit * 0.028}px ${unit * 0.036}px ${unit * 0.032}px`,
          }}
        >
          <div
            data-badge
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: unit * 0.01,
              padding: card.subheading
                ? `${unit * 0.008}px ${unit * 0.02}px`
                : unit * 0.01,
              borderRadius: unit,
              backgroundColor: p.badgeBg,
              color: badgeColor,
              fontFamily: cf.body,
              fontSize: unit * 0.026,
              fontWeight: 800,
              letterSpacing: "0.03em",
              opacity: Math.min(1, badge * 1.5),
              transform: `scale(${0.6 + 0.4 * badge})`,
              transformOrigin: "0% 50%",
            }}
          >
            <SparkleIcon size={unit * 0.026} />
            {card.subheading ?? null}
          </div>
          <div
            lang="el"
            style={{
              fontFamily: cf.title,
              fontSize,
              fontWeight: 700,
              lineHeight: 1.14,
              color: p.text,
              whiteSpace: "nowrap",
              fontVariantNumeric: "lining-nums",
              opacity: text,
              transform: `translateX(${(1 - text) * unit * 0.04}px)`,
            }}
          >
            {lines.map((line, index) =>
              index === 0 && numberText ? (
                <div key={index}>
                  {/* Ο τελικός αριθμός, αόρατος, κρατά το πλάτος: το πλαίσιο δεν «μεγαλώνει» όσο μετρά. */}
                  <span
                    data-count-up={countUp.toFixed(3)}
                    style={{
                      display: "inline-grid",
                      color: numberColor,
                      fontVariantNumeric: "lining-nums tabular-nums",
                    }}
                  >
                    <span style={{ gridArea: "1 / 1", visibility: "hidden" }}>
                      {numberText}
                    </span>
                    <span style={{ gridArea: "1 / 1", textAlign: "right" }}>
                      {formatCountUp({ ...number!, rest: "" }, countUp)}
                    </span>
                  </span>
                  {line.slice(numberText.length)}
                </div>
              ) : (
                <div key={index}>{line}</div>
              ),
            )}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const CheckIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <polyline
      points="4 12.5 9.5 18 20 6"
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const BellIcon = ({ size, filled }: { size: number; filled: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path
      d="M12 3a6 6 0 0 0-6 6v4.2L4 16.5h16l-2-3.3V9a6 6 0 0 0-6-6Z"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinejoin="round"
    />
    <path
      d="M9.8 19.2a2.3 2.3 0 0 0 4.4 0"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
    />
  </svg>
);

const PlayIcon = ({ size }: { size: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path d="M7 4.5v15l12.5-7.5Z" fill="currentColor" />
  </svg>
);

/**
 * Κάρτα κλεισίματος: το «avatar» του καναλιού με δαχτυλίδι που σχεδιάζεται, το όνομα, η
 * προτροπή και ένα κουμπί εγγραφής που «πατιέται» και γίνεται «Εγγράφηκες», με το καμπανάκι να
 * χτυπά. Στο τέλος, προαιρετικά, το επόμενο βίντεο.
 */
const EndScreenCta = ({
  card,
  preset,
  frame,
  fps,
  durationInFrames,
  Image = PlainImage,
  cardTheme = "dark-glass",
}: {
  card: OverlayCardData;
  preset: ChannelPreset;
  frame: number;
  fps: number;
  durationInFrames: number;
  Image?: ImageComponent;
  cardTheme?: CardThemeId;
}) => {
  const { theme, width, height } = preset;
  const unit = Math.min(width, height);
  const portrait = preset.aspectRatio === "9:16";
  const channelName = getChannelName(preset);
  const p = getCardPalette(cardTheme, theme);
  const { title: titleFont, body: bodyFont } = cardFonts(p, theme);
  // Outro του καναλιού: λογότυπο αντί για τα αρχικά, και τα κείμενά του όταν η σκηνή δεν έχει.
  const logo = outroShowsLogo(preset) ? getChannelLogo(preset) : null;
  const outro = getOutroTexts(card, preset);

  const dim = getOverlayEntrance(frame, fps);
  const visibility = getOverlayExit(frame, durationInFrames);
  const avatar = getStaggeredEntrance(frame, fps, 0, true);
  const ring = getStaggeredEntrance(frame, fps, 3);
  const name = getStaggeredEntrance(frame, fps, 8);
  const cta = getStaggeredEntrance(frame, fps, 12);
  const button = getStaggeredEntrance(frame, fps, 16, true);
  const clickFrame = getSubscribeClickFrame(durationInFrames, fps);
  const subscribed = frame >= clickFrame;
  const press = getButtonPress(frame, clickFrame);
  const sinceClick = frame - clickFrame;
  const bellAngle = subscribed
    ? 18 * Math.exp(-sinceClick / 9) * Math.sin(sinceClick * 0.9)
    : 0;
  const next = getStaggeredEntrance(frame, fps, clickFrame + 8);

  const avatarSize = unit * 0.15;
  const ringWidth = unit * 0.007;
  const radius = (avatarSize - ringWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const buttonText = p.badgeText;
  const area: CSSProperties = portrait
    ? { left: "7%", right: "16%", top: "14%", bottom: "42%" }
    : { left: "10%", right: "10%", top: "11%", bottom: "30%" };

  return (
    <AbsoluteFill data-overlay="end-screen-cta" style={{ opacity: visibility }}>
      <AbsoluteFill
        style={{
          opacity: dim,
          background: `radial-gradient(ellipse at 50% ${portrait ? 36 : 42}%, ${p.backdrop}E6 0%, ${p.backdrop}B3 48%, ${p.backdrop}66 100%)`,
        }}
      />
      <div
        lang="el"
        style={{
          position: "absolute",
          ...area,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: unit * 0.02,
          textAlign: "center",
          color: p.text,
        }}
      >
        {logo ? (
          <div
            data-outro-logo
            style={{
              height: avatarSize,
              maxWidth: unit * 0.5,
              display: "flex",
              justifyContent: "center",
              transform: `scale(${avatar})`,
              filter: p.light ? "none" : "drop-shadow(0 6px 22px rgba(0,0,0,0.4))",
            }}
          >
            <Image
              src={resolveMediaSrc(logo.url)}
              alt=""
              style={{
                height: "100%",
                width: "auto",
                maxWidth: "100%",
                objectFit: "contain",
                display: "block",
              }}
            />
          </div>
        ) : (
        <div
          style={{
            position: "relative",
            width: avatarSize,
            height: avatarSize,
            transform: `scale(${avatar})`,
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: ringWidth * 1.6,
              borderRadius: "50%",
              backgroundColor: p.panelBase,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: titleFont,
              fontSize: avatarSize * 0.36,
              fontWeight: 700,
              color: p.accent,
            }}
          >
            {getChannelInitials(channelName)}
          </div>
          <svg
            width={avatarSize}
            height={avatarSize}
            style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}
            aria-hidden
          >
            <circle
              data-ring={ring.toFixed(3)}
              cx={avatarSize / 2}
              cy={avatarSize / 2}
              r={radius}
              fill="none"
              stroke={p.accent}
              strokeWidth={ringWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - ring)}
            />
          </svg>
        </div>
        )}

        <div
          style={{
            fontFamily: titleFont,
            fontSize: unit * (channelName.length > 26 ? 0.046 : 0.058),
            fontWeight: 700,
            lineHeight: 1.15,
            textWrap: "balance",
            textShadow: p.light ? "none" : "0 3px 22px rgba(0,0,0,0.45)",
            opacity: name,
            transform: `translateY(${(1 - name) * unit * 0.02}px)`,
          }}
        >
          {channelName}
        </div>

        <div
          style={{
            fontFamily: bodyFont,
            fontSize: unit * 0.03,
            lineHeight: 1.35,
            opacity: 0.9 * cta,
            textWrap: "balance",
          }}
        >
          {outro.headline || END_SCREEN_DEFAULT_CTA}
        </div>

        {outro.subline ? (
          <div
            data-outro-subtitle
            style={{
              fontFamily: bodyFont,
              fontSize: unit * 0.026,
              lineHeight: 1.35,
              opacity: 0.8 * cta,
              textWrap: "balance",
            }}
          >
            {outro.subline}
          </div>
        ) : null}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: unit * 0.018,
            marginTop: unit * 0.008,
            opacity: Math.min(1, button * 1.5),
            transform: `scale(${(0.6 + 0.4 * button) * press})`,
          }}
        >
          <div
            data-subscribed={subscribed ? "true" : "false"}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: unit * 0.01,
              padding: `${unit * 0.014}px ${unit * 0.036}px`,
              borderRadius: unit,
              fontFamily: bodyFont,
              fontSize: unit * 0.032,
              fontWeight: 800,
              letterSpacing: "0.02em",
              ...(subscribed
                ? {
                    backgroundColor: `${p.text}26`,
                    boxShadow: `inset 0 0 0 2px ${p.text}66`,
                    color: p.text,
                  }
                : {
                    backgroundColor: p.badgeBg,
                    color: buttonText,
                    boxShadow: "0 8px 28px rgba(0,0,0,0.35)",
                  }),
            }}
          >
            {subscribed ? <CheckIcon size={unit * 0.03} /> : null}
            {subscribed ? END_SCREEN_BUTTON_DONE : END_SCREEN_BUTTON}
          </div>
          <div
            style={{
              display: "flex",
              color: subscribed ? p.accent : p.text,
              transform: `rotate(${bellAngle}deg)`,
              transformOrigin: "50% 12%",
            }}
          >
            <BellIcon size={unit * 0.044} filled={subscribed} />
          </div>
        </div>

        {card.subheading ? (
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: unit * 0.012,
              marginTop: unit * 0.012,
              padding: `${unit * 0.012}px ${unit * 0.026}px`,
              borderRadius: unit * 0.012,
              backgroundColor: p.panelSoft,
              boxShadow: `inset 0 0 0 1px ${p.accent}80`,
              fontFamily: bodyFont,
              fontSize: unit * 0.028,
              fontWeight: 600,
              opacity: next,
              transform: `translateY(${(1 - next) * unit * 0.02}px)`,
            }}
          >
            <span style={{ display: "flex", color: p.accent }}>
              <PlayIcon size={unit * 0.03} />
            </span>
            <span>
              <span style={{ opacity: 0.75 }}>{`${END_SCREEN_NEXT_LABEL}: `}</span>
              {card.subheading}
            </span>
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/** Η κάρτα μέσα στο Sequence της σκηνής: το frame μετρά από την αρχή της σκηνής. */
export const SceneOverlayCard = ({
  card,
  preset,
  durationInFrames,
  offsetTop = 0,
  cardTheme = "dark-glass",
}: {
  card: OverlayCardData;
  preset: ChannelPreset;
  durationInFrames: number;
  offsetTop?: number;
  cardTheme?: CardThemeId;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <OverlayCardView
      card={card}
      preset={preset}
      frame={frame}
      fps={fps}
      durationInFrames={durationInFrames}
      Image={LogoImage}
      offsetTop={offsetTop}
      cardTheme={cardTheme}
    />
  );
};
