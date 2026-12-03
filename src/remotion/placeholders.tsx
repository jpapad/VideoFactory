import type { ReactElement } from "react";
import type { ChannelTheme, PlaceholderMotif } from "../types/episode";

export interface MotifProps {
  /** Μοναδικό πρόθεμα για τα ids των gradients· δύο σκηνές συνυπάρχουν στο crossfade. */
  idPrefix: string;
  theme: ChannelTheme;
  width: number;
  height: number;
  /** Σειρά της σκηνής, για να μη μοιάζουν όλες ίδιες. */
  variant: number;
}

const Meander = ({ idPrefix, theme, width, height, variant }: MotifProps) => {
  const sunX = [0.5, 0.3, 0.7][variant % 3] * width;
  const sunY = [0.46, 0.4, 0.56][variant % 3] * height;
  const tile = Math.round(Math.min(width, height) * 0.052);
  // Χαμηλότερα από όσο κόβει το Ken Burns (6.5% στο μέγιστο zoom), για να φαίνεται ολόκληρη.
  const friezeY = height * 0.075;
  const friezeHeight = tile * 1.15;
  const capitalY = friezeY + friezeHeight;
  const capitalHeight = height * 0.035;
  const floorY = height * 0.9;
  const columnWidth = width * 0.07;

  return (
    <>
      <defs>
        <radialGradient
          id={`${idPrefix}-glow`}
          gradientUnits="userSpaceOnUse"
          cx={sunX}
          cy={sunY}
          r={Math.max(width, height) * 0.62}
        >
          <stop offset="0%" stopColor="#4B4433" />
          <stop offset="38%" stopColor="#27303F" />
          <stop offset="100%" stopColor={theme.backgroundColor} />
        </radialGradient>
        <linearGradient id={`${idPrefix}-column`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="#0D1119" />
          <stop offset="45%" stopColor="#2B3444" />
          <stop offset="100%" stopColor="#0D1119" />
        </linearGradient>
        <pattern
          id={`${idPrefix}-key`}
          width={tile}
          height={tile}
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M0 38 H36 V4 H6 V28 H26 V15 H16 M36 38 H40"
            transform={`scale(${tile / 40})`}
            fill="none"
            stroke={theme.accentColor}
            strokeWidth={3.4}
          />
        </pattern>
      </defs>

      <rect width={width} height={height} fill={`url(#${idPrefix}-glow)`} />

      {[0.2, 0.3, 0.42, 0.56].map((radius, index) => (
        <circle
          key={radius}
          cx={sunX}
          cy={sunY}
          r={Math.min(width, height) * radius}
          fill="none"
          stroke={theme.accentColor}
          strokeWidth={index === 0 ? 4 : 2}
          opacity={0.42 - index * 0.09}
        />
      ))}
      <circle
        cx={sunX}
        cy={sunY}
        r={Math.min(width, height) * 0.2}
        fill={theme.accentColor}
        opacity={0.12}
      />

      {[-0.02, 0.085, 0.845, 0.95].map((x) => (
        <g key={x} transform={`translate(${x * width} 0)`}>
          <rect
            x={-columnWidth * 0.12}
            y={capitalY}
            width={columnWidth * 1.24}
            height={capitalHeight}
            fill="#323C4E"
          />
          <rect
            y={capitalY + capitalHeight}
            width={columnWidth}
            height={floorY - capitalY - capitalHeight}
            fill={`url(#${idPrefix}-column)`}
          />
          {[0.2, 0.4, 0.6, 0.8].map((flute) => (
            <line
              key={flute}
              x1={columnWidth * flute}
              x2={columnWidth * flute}
              y1={capitalY + capitalHeight * 1.4}
              y2={floorY}
              stroke="#0A0E15"
              strokeWidth={3}
              opacity={0.65}
            />
          ))}
        </g>
      ))}

      <rect width={width} height={capitalY} fill="#0C1018" />
      <g transform={`translate(0 ${friezeY})`}>
        <rect
          width={width}
          height={tile}
          fill={`url(#${idPrefix}-key)`}
          opacity={0.85}
        />
      </g>

      {["#222B3A", "#19202C", "#10151E"].map((fill, step) => (
        <rect
          key={fill}
          y={floorY + step * height * 0.03}
          width={width}
          height={height}
          fill={fill}
        />
      ))}
    </>
  );
};

const Storybook = ({ idPrefix, theme, width, height, variant }: MotifProps) => {
  const sky = [
    ["#FFD9A0", "#FFF1DC"],
    ["#FFC7A6", "#FFEBD6"],
    ["#FBD3B8", "#FFF4D6"],
  ][variant % 3];
  const sunX = [0.76, 0.22, 0.6][variant % 3] * width;
  const unit = Math.min(width, height);

  return (
    <>
      <defs>
        <linearGradient id={`${idPrefix}-sky`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={sky[0]} />
          <stop offset="75%" stopColor={sky[1]} />
        </linearGradient>
      </defs>
      <rect width={width} height={height} fill={`url(#${idPrefix}-sky)`} />
      <circle
        cx={sunX}
        cy={height * 0.24}
        r={unit * 0.2}
        fill="#FFE3A3"
        opacity={0.7}
      />
      <circle cx={sunX} cy={height * 0.24} r={unit * 0.14} fill="#FFC04D" />

      {[
        [0.16, 0.2, 1],
        [0.52, 0.12, 0.7],
        [0.86, 0.34, 0.85],
      ].map(([x, y, scale]) => (
        <g
          key={x}
          fill="#FFFFFF"
          opacity={0.9}
          transform={`translate(${x * width} ${y * height}) scale(${(scale * unit) / 1000})`}
        >
          <circle cx={-80} cy={0} r={52} />
          <circle cx={0} cy={-30} r={74} />
          <circle cx={82} cy={0} r={56} />
          <rect x={-130} y={-4} width={266} height={58} rx={29} />
        </g>
      ))}

      <path
        d={`M0 ${height * 0.68} Q ${width * 0.22} ${height * 0.5} ${width * 0.5} ${height * 0.66} T ${width} ${height * 0.62} V ${height} H 0 Z`}
        fill="#F6B678"
      />
      <path
        d={`M0 ${height * 0.8} Q ${width * 0.3} ${height * 0.62} ${width * 0.58} ${height * 0.78} T ${width} ${height * 0.74} V ${height} H 0 Z`}
        fill="#E8935A"
      />
      <path
        d={`M0 ${height * 0.9} Q ${width * 0.26} ${height * 0.78} ${width * 0.55} ${height * 0.88} T ${width} ${height * 0.84} V ${height} H 0 Z`}
        fill={theme.accentColor}
      />

      {[0.07, 0.15, 0.83, 0.93].map((x, index) => (
        <g
          key={x}
          transform={`translate(${x * width} ${height * (0.78 + (index % 2) * 0.05)}) scale(${unit / 1080})`}
        >
          <rect x={-11} y={-20} width={22} height={110} rx={8} fill="#7B4423" />
          <path d="M0 -240 L88 -10 H-88 Z" fill="#8C9A4B" />
          <path d="M0 -300 L66 -118 H-66 Z" fill="#A3B05B" />
        </g>
      ))}
    </>
  );
};

const Grid = ({ idPrefix, theme, width, height, variant }: MotifProps) => {
  const glow = [
    [0.8, 0.16],
    [0.15, 0.3],
    [0.75, 0.62],
  ][variant % 3];
  const step = Math.min(width, height) / 12;

  return (
    <>
      <defs>
        <radialGradient
          id={`${idPrefix}-glow`}
          gradientUnits="userSpaceOnUse"
          cx={glow[0] * width}
          cy={glow[1] * height}
          r={Math.max(width, height) * 0.55}
        >
          <stop offset="0%" stopColor={theme.accentColor} stopOpacity={0.5} />
          <stop offset="55%" stopColor={theme.accentColor} stopOpacity={0.09} />
          <stop offset="100%" stopColor={theme.accentColor} stopOpacity={0} />
        </radialGradient>
        <pattern
          id={`${idPrefix}-grid`}
          width={step}
          height={step}
          patternUnits="userSpaceOnUse"
        >
          <path
            d={`M${step} 0 H0 V${step}`}
            fill="none"
            stroke={theme.primaryColor}
            strokeOpacity={0.08}
            strokeWidth={2}
          />
        </pattern>
      </defs>
      <rect width={width} height={height} fill={theme.backgroundColor} />
      <rect width={width} height={height} fill={`url(#${idPrefix}-grid)`} />
      <rect width={width} height={height} fill={`url(#${idPrefix}-glow)`} />
      <g
        fill="none"
        stroke={theme.accentColor}
        transform={`rotate(${-18 + variant * 24} ${width / 2} ${height * 0.42})`}
      >
        {[0.34, 0.44, 0.56].map((radius, index) => (
          <ellipse
            key={radius}
            cx={width / 2}
            cy={height * 0.42}
            rx={Math.min(width, height) * radius}
            ry={Math.min(width, height) * radius * 0.42}
            strokeWidth={4 - index}
            opacity={0.5 - index * 0.13}
          />
        ))}
      </g>
    </>
  );
};

/** Ξύλινο τραπέζι με κεραμικό πιάτο, ατμό και πρωινό φως από παράθυρο. */
const Kitchen = ({ idPrefix, theme, width, height, variant }: MotifProps) => {
  const unit = Math.min(width, height);
  const plateX = [0.5, 0.36, 0.64][variant % 3] * width;
  const tableTop = height * 0.5;
  const plateY = height * 0.72;
  const plateRx = unit * 0.36;
  const plateRy = plateRx * 0.42;
  const plankHeight = (height - tableTop) / 5;

  return (
    <>
      <defs>
        <radialGradient
          id={`${idPrefix}-window`}
          gradientUnits="userSpaceOnUse"
          cx={width * 0.12}
          cy={height * 0.05}
          r={Math.max(width, height) * 0.75}
        >
          <stop offset="0%" stopColor="#6B4A2E" />
          <stop offset="45%" stopColor="#2A1E16" />
          <stop offset="100%" stopColor={theme.backgroundColor} />
        </radialGradient>
        <linearGradient id={`${idPrefix}-wood`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#5A3B24" />
          <stop offset="100%" stopColor="#2B1B10" />
        </linearGradient>
        <radialGradient id={`${idPrefix}-plate`} cx="0.45" cy="0.4" r="0.7">
          <stop offset="0%" stopColor="#F4E9DA" />
          <stop offset="70%" stopColor="#D9C6AE" />
          <stop offset="100%" stopColor="#A88C6C" />
        </radialGradient>
      </defs>

      <rect width={width} height={height} fill={`url(#${idPrefix}-window)`} />
      <rect
        y={tableTop}
        width={width}
        height={height - tableTop}
        fill={`url(#${idPrefix}-wood)`}
      />
      {Array.from({ length: 5 }, (_, index) => (
        <line
          key={index}
          x1={0}
          x2={width}
          y1={tableTop + index * plankHeight}
          y2={tableTop + index * plankHeight}
          stroke="#1C120B"
          strokeWidth={3}
          opacity={0.7}
        />
      ))}

      {/* Λινό πετσετάκι κάτω από το πιάτο. */}
      <rect
        x={plateX - plateRx * 1.25}
        y={plateY - plateRy * 0.6}
        width={plateRx * 0.9}
        height={plateRy * 2.4}
        rx={8}
        fill="#E9DCC6"
        opacity={0.55}
        transform={`rotate(-8 ${plateX} ${plateY})`}
      />
      <ellipse
        cx={plateX}
        cy={plateY + plateRy * 0.12}
        rx={plateRx * 1.04}
        ry={plateRy * 1.04}
        fill="#000000"
        opacity={0.35}
      />
      <ellipse
        cx={plateX}
        cy={plateY}
        rx={plateRx}
        ry={plateRy}
        fill={`url(#${idPrefix}-plate)`}
      />
      <ellipse
        cx={plateX}
        cy={plateY}
        rx={plateRx * 0.66}
        ry={plateRy * 0.66}
        fill="none"
        stroke={theme.accentColor}
        strokeWidth={4}
        opacity={0.55}
      />

      {[-1, 0, 1].map((offset) => {
        const x = plateX + offset * plateRx * 0.28;
        const top = plateY - plateRy * 2.6;
        return (
          <path
            key={offset}
            d={`M ${x} ${plateY - plateRy * 0.5} C ${x - 30} ${plateY - plateRy * 1.2}, ${x + 30} ${plateY - plateRy * 1.8}, ${x} ${top}`}
            fill="none"
            stroke="#F7EBDD"
            strokeWidth={5}
            strokeLinecap="round"
            opacity={0.22}
          />
        );
      })}

      {[
        [0.12, 0.86, -20],
        [0.18, 0.92, 35],
        [0.84, 0.82, 10],
        [0.9, 0.9, -40],
        [0.78, 0.95, 60],
      ].map(([x, y, angle]) => (
        <ellipse
          key={`${x}-${y}`}
          cx={x * width}
          cy={y * height}
          rx={unit * 0.022}
          ry={unit * 0.009}
          fill="#6E8B3D"
          opacity={0.85}
          transform={`rotate(${angle} ${x * width} ${y * height})`}
        />
      ))}
    </>
  );
};

export const MOTIFS: Record<
  PlaceholderMotif,
  (props: MotifProps) => ReactElement
> = {
  meander: Meander,
  storybook: Storybook,
  grid: Grid,
  kitchen: Kitchen,
};
