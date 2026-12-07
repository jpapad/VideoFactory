import { useMemo, type ComponentType, type CSSProperties } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { LogoImage } from "./LogoImage";
import {
  getChannelLogo,
  getLogoVisibility,
  type ChannelLogo,
} from "../lib/episode-look";
import {
  createParticles,
  createSteamWisps,
  createSunbeams,
  getFilmDefects,
  getGrainOffset,
  getParticleState,
  getProgress,
  getSteamWispState,
  getSunbeamState,
  type ParticleEffect,
} from "../lib/visual-effects";
import type { ChannelPreset, VisualEffectId } from "../types/episode";
import { getFontStack } from "./fonts";
import { resolveMediaSrc } from "./media";

/**
 * Το στοιχείο εικόνας. Στη σύνθεση είναι το Img του Remotion, που περιμένει να φορτώσει η
 * εικόνα πριν τραβηχτεί το καρέ· στα tests (SSR) ένα απλό <img>.
 */
export type ImageComponent = ComponentType<{
  src: string;
  alt?: string;
  style?: CSSProperties;
}>;

const PlainImage: ImageComponent = ({ src, alt, style }) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt={alt} style={style} />
);

// Όλα εδώ είναι συνάρτηση του frame: κανένα Math.random(), κανένα CSS animation ή transition.
// Έτσι το Remotion βγάζει ακριβώς το ίδιο καρέ όσες φορές κι αν το αποδώσει, με οποιαδήποτε σειρά.

const GOLD_TONES = ["#FFE3A1", "#E2B65C"];
const EMBER_TONES = ["#FFB347", "#FF7A1A", "#FFD27A"];
const STAR_PATH =
  "M12 0C13 8 16 11 24 12C16 13 13 16 12 24C11 16 8 13 0 12C8 11 11 8 12 0Z";

const ParticleField = ({
  effect,
  preset,
  frame,
  fps,
}: {
  effect: ParticleEffect;
  preset: ChannelPreset;
  frame: number;
  fps: number;
}) => {
  const { width, height } = preset;
  const unit = Math.min(width, height);
  const particles = useMemo(() => createParticles(effect), [effect]);
  const sparkles = effect === "storybook-sparkles";
  const embers = effect === "warm-embers";
  const tones = sparkles
    ? [preset.theme.accentColor, "#FFFFFF", "#FFE7A3"]
    : effect === "warm-embers"
      ? EMBER_TONES
      : GOLD_TONES;

  return (
    <svg
      data-effect={effect}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{
        position: "absolute",
        inset: 0,
        mixBlendMode: sparkles || embers ? "normal" : "screen",
      }}
      aria-hidden
    >
      <defs>
        {tones.map((tone, index) => (
          <radialGradient key={tone} id={`vf-glow-${effect}-${index}`}>
            <stop offset="0%" stopColor={tone} stopOpacity={1} />
            <stop offset="38%" stopColor={tone} stopOpacity={0.55} />
            <stop offset="100%" stopColor={tone} stopOpacity={0} />
          </radialGradient>
        ))}
      </defs>
      {particles.map((particle, index) => {
        const state = getParticleState(particle, frame, fps, effect);
        if (state.opacity <= 0.001) return null;
        const x = (state.x * width).toFixed(1);
        const y = (state.y * height).toFixed(1);
        const size = particle.size * unit * state.scale;
        const glow = `url(#vf-glow-${effect}-${particle.tone})`;
        if (embers) {
          // Λευκοκίτρινος πυρήνας με πορτοκαλί λάμψη: φαίνεται και σε φωτεινή εικόνα.
          return (
            <g key={index} opacity={state.opacity.toFixed(3)}>
              <circle cx={x} cy={y} r={(size * 2.6).toFixed(2)} fill={glow} opacity={0.75} />
              <circle cx={x} cy={y} r={(size * 0.55).toFixed(2)} fill="#FFF3CF" />
            </g>
          );
        }
        if (!sparkles) {
          return (
            <circle
              key={index}
              cx={x}
              cy={y}
              r={(size * 1.8).toFixed(2)}
              fill={glow}
              opacity={state.opacity.toFixed(3)}
            />
          );
        }
        return (
          <g
            key={index}
            transform={`translate(${x} ${y}) rotate(${state.rotation.toFixed(1)})`}
            opacity={state.opacity.toFixed(3)}
          >
            <circle r={(size * 1.1).toFixed(2)} fill={glow} opacity={0.6} />
            <path
              d={STAR_PATH}
              fill={tones[particle.tone]}
              // Λεπτό ζεστό περίγραμμα: τα λευκά αστεράκια φαίνονται και σε ανοιχτό φόντο.
              stroke="rgba(120,60,20,0.35)"
              strokeWidth={1.2}
              transform={`scale(${(size / 24).toFixed(4)}) translate(-12 -12)`}
            />
          </g>
        );
      })}
    </svg>
  );
};

const GRAIN_TILE = 240;
/** Ένα tile θορύβου, που το Chrome ζωγραφίζει μία φορά και απλώς μετακινείται σε κάθε frame. */
const GRAIN_IMAGE = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='${GRAIN_TILE}' height='${GRAIN_TILE}'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`,
)}")`;

const FilmGrain = ({
  preset,
  frame,
}: {
  preset: ChannelPreset;
  frame: number;
}) => {
  const unit = Math.min(preset.width, preset.height);
  const offset = getGrainOffset(frame, GRAIN_TILE);
  const defects = getFilmDefects(frame);
  return (
    <AbsoluteFill data-effect="film-grain">
      <div
        data-grain-offset={`${offset.x},${offset.y}`}
        style={{
          position: "absolute",
          inset: -GRAIN_TILE,
          backgroundImage: GRAIN_IMAGE,
          backgroundSize: `${GRAIN_TILE}px ${GRAIN_TILE}px`,
          transform: `translate(${offset.x}px, ${offset.y}px)`,
          opacity: 0.17,
          mixBlendMode: "overlay",
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.42) 100%)",
        }}
      />
      <AbsoluteFill
        style={{ backgroundColor: "#000000", opacity: defects.flicker }}
      />
      {defects.scratches.map((scratch, index) => (
        <div
          key={`s${index}`}
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${(scratch.x * 100).toFixed(2)}%`,
            width: Math.max(1, unit * 0.0012),
            backgroundColor: "#F4EEDC",
            opacity: scratch.opacity,
          }}
        />
      ))}
      {defects.specks.map((speck, index) => (
        <div
          key={`d${index}`}
          style={{
            position: "absolute",
            left: `${(speck.x * 100).toFixed(2)}%`,
            top: `${(speck.y * 100).toFixed(2)}%`,
            width: speck.size * unit,
            height: speck.size * unit,
            borderRadius: "50%",
            backgroundColor: "#1A1712",
            opacity: 0.55,
          }}
        />
      ))}
    </AbsoluteFill>
  );
};

/**
 * Ατμός που ανεβαίνει αργά από το κάτω μέρος του καρέ (ζεστά φαγητά): λεπτές κορδέλες σε σχήμα
 * S, με λευκό πυρήνα και αχνό φωτοστέφανο. Λίγο blur, ώστε να διαβάζονται ως ατμός και όχι ως
 * θολούρα που ξεπλένει τα χρώματα.
 */
const SteamWisps = ({
  preset,
  frame,
  fps,
}: {
  preset: ChannelPreset;
  frame: number;
  fps: number;
}) => {
  const { width, height } = preset;
  const unit = Math.min(width, height);
  const wisps = useMemo(() => createSteamWisps(), []);
  return (
    <svg
      data-effect="steam-wisps"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: "absolute", inset: 0 }}
      aria-hidden
    >
      <defs>
        {/* Περιοχή φίλτρου σε όλο το καρέ: με objectBoundingBox, μια σχεδόν κάθετη κορδέλα
            (bounding box χωρίς το πάχος της) θα έκοβε το blur σε ορθογώνιο. */}
        <filter
          id="vf-steam-soft"
          filterUnits="userSpaceOnUse"
          x={0}
          y={0}
          width={width}
          height={height}
        >
          <feGaussianBlur stdDeviation={(unit * 0.006).toFixed(1)} />
        </filter>
        <filter
          id="vf-steam-halo"
          filterUnits="userSpaceOnUse"
          x={0}
          y={0}
          width={width}
          height={height}
        >
          <feGaussianBlur stdDeviation={(unit * 0.02).toFixed(1)} />
        </filter>
      </defs>
      {wisps.map((wisp, index) => {
        const state = getSteamWispState(wisp, frame, fps);
        if (state.opacity <= 0.002) return null;
        const length = wisp.length * height * state.scale;
        const baseX = state.x * width;
        const baseY = state.y * height + length / 2;
        const topX = baseX + state.bend * width;
        const topY = state.y * height - length / 2;
        const midX = (baseX + topX) / 2;
        const midY = (baseY + topY) / 2;
        // Δύο αντίθετες καμπύλες: η κορδέλα στρίβει σαν S καθώς ανεβαίνει.
        const swing = (wisp.curl >= 0 ? 1 : -1) * unit * (0.025 + Math.abs(state.bend) * 0.6);
        const path = [
          `M ${baseX.toFixed(1)} ${baseY.toFixed(1)}`,
          `Q ${(baseX + swing).toFixed(1)} ${((baseY + midY) / 2).toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`,
          `T ${topX.toFixed(1)} ${topY.toFixed(1)}`,
        ].join(" ");
        const strokeWidth = wisp.width * unit * state.scale;
        const gradient = `vf-steam-${index}`;
        return (
          <g key={index} opacity={state.opacity.toFixed(3)}>
            <linearGradient
              id={gradient}
              gradientUnits="userSpaceOnUse"
              x1={baseX.toFixed(1)}
              y1={baseY.toFixed(1)}
              x2={topX.toFixed(1)}
              y2={topY.toFixed(1)}
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity={0} />
              <stop offset="30%" stopColor="#FFFFFF" stopOpacity={1} />
              <stop offset="70%" stopColor="#FFFFFF" stopOpacity={0.7} />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity={0} />
            </linearGradient>
            <linearGradient
              id={`${gradient}-shade`}
              gradientUnits="userSpaceOnUse"
              x1={baseX.toFixed(1)}
              y1={baseY.toFixed(1)}
              x2={topX.toFixed(1)}
              y2={topY.toFixed(1)}
            >
              <stop offset="0%" stopColor="#2B1D12" stopOpacity={0} />
              <stop offset="35%" stopColor="#2B1D12" stopOpacity={1} />
              <stop offset="100%" stopColor="#2B1D12" stopOpacity={0} />
            </linearGradient>
            {/* Πολύ θολή ζεστή σκιά, σβησμένη στις άκρες: σε σκούρο φόντο δεν φαίνεται, σε
                φωτεινό πιάτο δίνει στον λευκό ατμό περίγραμμα. */}
            <path
              d={path}
              fill="none"
              stroke={`url(#${gradient}-shade)`}
              strokeWidth={(strokeWidth * 2).toFixed(1)}
              strokeLinecap="round"
              opacity={0.22}
              filter="url(#vf-steam-halo)"
              transform={`translate(${(unit * 0.006).toFixed(1)} ${(unit * 0.008).toFixed(1)})`}
            />
            <path
              d={path}
              fill="none"
              stroke={`url(#${gradient})`}
              strokeWidth={(strokeWidth * 3).toFixed(1)}
              strokeLinecap="round"
              opacity={0.35}
              filter="url(#vf-steam-halo)"
            />
            <path
              d={path}
              fill="none"
              stroke={`url(#${gradient})`}
              strokeWidth={strokeWidth.toFixed(1)}
              strokeLinecap="round"
              filter="url(#vf-steam-soft)"
            />
          </g>
        );
      })}
    </svg>
  );
};

/** Διαγώνιες δέσμες φωτός από πάνω αριστερά, με χρυσά bokeh (καλοκαίρι, νησιά). */
const Sunbeams = ({
  preset,
  frame,
  fps,
}: {
  preset: ChannelPreset;
  frame: number;
  fps: number;
}) => {
  const { width, height } = preset;
  const unit = Math.min(width, height);
  const beams = useMemo(() => createSunbeams(), []);
  const source = { x: -0.06 * width, y: -0.14 * height };
  const reach = Math.hypot(width, height) * 1.5;
  const point = (degrees: number) => {
    const radians = (degrees * Math.PI) / 180;
    return `${(source.x + Math.cos(radians) * reach).toFixed(1)},${(source.y + Math.sin(radians) * reach).toFixed(1)}`;
  };
  return (
    <AbsoluteFill data-effect="sunbeams">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ position: "absolute", inset: 0, mixBlendMode: "screen" }}
        aria-hidden
      >
        <defs>
          <radialGradient
            id="vf-sunbeam"
            gradientUnits="userSpaceOnUse"
            cx={source.x.toFixed(1)}
            cy={source.y.toFixed(1)}
            r={(reach * 0.62).toFixed(1)}
          >
            <stop offset="0%" stopColor="#FFF4D6" stopOpacity={0.95} />
            <stop offset="55%" stopColor="#FFE2A0" stopOpacity={0.4} />
            <stop offset="100%" stopColor="#FFE2A0" stopOpacity={0} />
          </radialGradient>
          <filter id="vf-sunbeam-blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation={(unit * 0.012).toFixed(1)} />
          </filter>
        </defs>
        <g filter="url(#vf-sunbeam-blur)">
          {beams.map((beam, index) => {
            const state = getSunbeamState(beam, frame, fps);
            return (
              <polygon
                key={index}
                points={`${source.x.toFixed(1)},${source.y.toFixed(1)} ${point(state.angle - beam.spread / 2)} ${point(state.angle + beam.spread / 2)}`}
                fill="url(#vf-sunbeam)"
                opacity={(state.opacity * 0.7).toFixed(3)}
              />
            );
          })}
        </g>
      </svg>
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at 0% 0%, rgba(255,222,150,0.38) 0%, rgba(255,222,150,0) 50%)",
          mixBlendMode: "screen",
        }}
      />
      <ParticleField effect="sun-bokeh" preset={preset} frame={frame} fps={fps} />
    </AbsoluteFill>
  );
};

/**
 * Κινηματογραφική βινιέτα: σκοτεινές άκρες και λίγο πιο σκούρο πάνω και κάτω, για αντίθεση σε
 * υπότιτλους και κάρτες. Σταθερή σε κάθε frame.
 */
const CinemaVignette = () => (
  <AbsoluteFill data-effect="vignette-cinema">
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(ellipse 75% 70% at 50% 48%, rgba(0,0,0,0) 52%, rgba(0,0,0,0.38) 80%, rgba(0,0,0,0.72) 100%)",
      }}
    />
    <AbsoluteFill
      style={{
        background:
          "linear-gradient(to bottom, rgba(0,0,0,0.32) 0%, rgba(0,0,0,0) 18%, rgba(0,0,0,0) 70%, rgba(0,0,0,0.4) 100%)",
      }}
    />
  </AbsoluteFill>
);

/** Το ατμοσφαιρικό εφέ για ένα συγκεκριμένο frame, χωρίς hooks του Remotion (για tests). */
export const AtmosphereView = ({
  effect,
  preset,
  frame,
  fps,
}: {
  effect: VisualEffectId;
  preset: ChannelPreset;
  frame: number;
  fps: number;
}) => {
  if (effect === "none") return null;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {effect === "film-grain" ? (
        <FilmGrain preset={preset} frame={frame} />
      ) : effect === "steam-wisps" ? (
        <SteamWisps preset={preset} frame={frame} fps={fps} />
      ) : effect === "sunbeams" ? (
        <Sunbeams preset={preset} frame={frame} fps={fps} />
      ) : effect === "vignette-cinema" ? (
        <CinemaVignette />
      ) : (
        <ParticleField effect={effect} preset={preset} frame={frame} fps={fps} />
      )}
    </AbsoluteFill>
  );
};

/** Οι αποστάσεις από τις άκρες, ίδιες για λογότυπο και υδατογράφημα. */
const edgeInsets = (portrait: boolean) => ({
  top: portrait ? 0.055 : 0.042,
  bottom: portrait ? 0.13 : 0.05,
  side: portrait ? "6%" : "3.2%",
});

/** Το ύψος του λογοτύπου της γωνίας σε pixels. */
export const getLogoHeight = (preset: ChannelPreset) =>
  Math.round(
    Math.min(preset.width, preset.height) *
      (preset.aspectRatio === "9:16" ? 0.07 : 0.075),
  );

const ChannelLogoMark = ({
  logo,
  preset,
  visibility,
  Image,
}: {
  logo: ChannelLogo;
  preset: ChannelPreset;
  visibility: number;
  Image: ImageComponent;
}) => {
  const portrait = preset.aspectRatio === "9:16";
  const unit = Math.min(preset.width, preset.height);
  const insets = edgeInsets(portrait);
  const logoHeight = getLogoHeight(preset);
  const [vertical, horizontal] = logo.position.split("-") as [
    "top" | "bottom",
    "left" | "right",
  ];
  return (
    <div
      data-logo={logo.position}
      data-logo-opacity={(logo.opacity * visibility).toFixed(3)}
      style={{
        position: "absolute",
        [vertical]: `${(insets[vertical] * 100).toFixed(1)}%`,
        [horizontal]: insets.side,
        height: logoHeight,
        maxWidth: unit * 0.32,
        display: "flex",
        justifyContent: horizontal === "left" ? "flex-start" : "flex-end",
        opacity: logo.opacity * visibility,
        filter: "drop-shadow(0 2px 8px rgba(0,0,0,0.45))",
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
  );
};

/**
 * Μπάρα προόδου, υδατογράφημα και λογότυπο. Στα 9:16 η μπάρα είναι στο πάνω άκρο, γιατί κάτω
 * έχουν τη δική τους οι πλατφόρμες. Το υδατογράφημα μένει πάνω δεξιά, πάνω από τις κάρτες· αν
 * εκεί είναι και το λογότυπο, μπαίνει ακριβώς από κάτω του.
 */
export const ChannelChromeView = ({
  preset,
  frame,
  totalFrames,
  showProgressBar,
  watermarkText,
  logoVisibility = 1,
  Image = PlainImage,
}: {
  preset: ChannelPreset;
  frame: number;
  totalFrames: number;
  showProgressBar: boolean;
  watermarkText: string;
  /** 0 όσο το λογότυπο φαίνεται ήδη στην κάρτα εισαγωγής. */
  logoVisibility?: number;
  Image?: ImageComponent;
}) => {
  const logo = getChannelLogo(preset);
  if (!showProgressBar && !watermarkText && !logo) return null;
  const { theme, height } = preset;
  const unit = Math.min(preset.width, height);
  const portrait = preset.aspectRatio === "9:16";
  const insets = edgeInsets(portrait);
  const watermarkTop =
    logo?.position === "top-right"
      ? insets.top * height + getLogoHeight(preset) + unit * 0.014
      : `${(insets.top * 100).toFixed(1)}%`;
  const thickness = Math.max(
    6,
    Math.round(height * (portrait ? 0.005 : 0.0065)),
  );
  const progress = getProgress(frame, totalFrames);

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {showProgressBar ? (
        <div
          data-progress={progress.toFixed(4)}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            [portrait ? "top" : "bottom"]: 0,
            height: thickness,
            backgroundColor: "rgba(255,255,255,0.2)",
          }}
        >
          <div
            style={{
              width: `${(progress * 100).toFixed(3)}%`,
              height: "100%",
              backgroundColor: theme.accentColor,
              borderRadius: `0 ${thickness}px ${thickness}px 0`,
              boxShadow: `0 0 ${thickness * 1.6}px ${theme.accentColor}`,
            }}
          />
        </div>
      ) : null}
      {watermarkText ? (
        <div
          data-watermark
          lang="el"
          style={{
            position: "absolute",
            top: watermarkTop,
            right: insets.side,
            maxWidth: "42%",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
            fontFamily: getFontStack(theme.fontFamily),
            fontSize: unit * 0.024,
            fontWeight: 700,
            letterSpacing: "0.06em",
            color: "#FFFFFF",
            opacity: 0.62,
            textShadow: "0 1px 6px rgba(0,0,0,0.65)",
          }}
        >
          {watermarkText}
        </div>
      ) : null}
      {logo && logoVisibility > 0 ? (
        <ChannelLogoMark
          logo={logo}
          preset={preset}
          visibility={logoVisibility}
          Image={Image}
        />
      ) : null}
    </AbsoluteFill>
  );
};

/** Ατμοσφαιρικό εφέ σε όλο το επεισόδιο, πάνω από την εικόνα και κάτω από κάρτες και υπότιτλους. */
export const VisualEffectsOverlay = ({
  effect,
  preset,
}: {
  effect: VisualEffectId;
  preset: ChannelPreset;
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <AtmosphereView effect={effect} preset={preset} frame={frame} fps={fps} />
  );
};

export const ChannelChromeOverlay = ({
  preset,
  showProgressBar,
  watermarkText,
  logoHiddenRanges = [],
}: {
  preset: ChannelPreset;
  showProgressBar: boolean;
  watermarkText: string;
  /** Οι σκηνές με κάρτα εισαγωγής, όπου το λογότυπο φαίνεται ήδη μεγάλο. */
  logoHiddenRanges?: readonly { from: number; to: number }[];
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <ChannelChromeView
      preset={preset}
      frame={frame}
      totalFrames={durationInFrames}
      showProgressBar={showProgressBar}
      watermarkText={watermarkText}
      logoVisibility={getLogoVisibility(frame, logoHiddenRanges)}
      Image={LogoImage}
    />
  );
};
