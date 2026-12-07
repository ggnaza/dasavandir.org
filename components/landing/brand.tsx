import Link from "next/link";
import type { Lang } from "@/lib/i18n";

/**
 * AEI brand primitives (Armenia Education Initiative brand guidelines).
 * Palette: Charcoal #272626 · Electric Purple #7000E3 · Vivid Orange #EF5F10 · Off White #F2F2F2.
 * The mark is three linked outline shapes — circle, rounded square, hexagon — drawn as SVG so it
 * stays crisp and can take any colour.
 */
export const AEI = {
  ink: "#272626",
  purple: "#7000E3",
  orange: "#EF5F10",
  paper: "#F2F2F2",
} as const;

/** The three-shape AEI symbol, outline only. `color` is the stroke. */
export function AeiMark({ color = "currentColor", className = "", strokeWidth = 7 }: { color?: string; className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 330 104" className={className} fill="none" stroke={color} strokeWidth={strokeWidth} aria-hidden="true">
      <circle cx="52" cy="52" r="46" />
      <path d="M98 47h14M98 57h14" />
      <rect x="112" y="6" width="92" height="92" rx="16" />
      <path d="M204 47h14M204 57h14" />
      <path d="M233 9h50a10 10 0 0 1 8.7 5l19.8 33a10 10 0 0 1 0 10l-19.8 33a10 10 0 0 1-8.7 5h-50a10 10 0 0 1-8.7-5L204.5 57a10 10 0 0 1 0-10l19.8-33A10 10 0 0 1 233 9z" />
    </svg>
  );
}

/** One AEI shape outline — used as decoration and icon frames. */
export function AeiShape({ kind, className = "", color = "currentColor", strokeWidth = 2 }: { kind: "circle" | "square" | "hex"; className?: string; color?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 100 100" className={className} fill="none" stroke={color} strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke" aria-hidden="true">
      {kind === "circle" && <circle cx="50" cy="50" r="48" vectorEffect="non-scaling-stroke" />}
      {kind === "square" && <rect x="2" y="2" width="96" height="96" rx="20" vectorEffect="non-scaling-stroke" />}
      {kind === "hex" && <path d="M26 6h48l24 44-24 44H26L2 50z" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

export const SHAPES = ["circle", "square", "hex"] as const;

/** CSS crop for a photo in one of the three AEI shapes. */
export const SHAPE_CROP: Record<(typeof SHAPES)[number], React.CSSProperties> = {
  circle: { borderRadius: "9999px" },
  square: { borderRadius: "22%" },
  hex: { clipPath: "polygon(25% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%)" },
};

/**
 * The Dasavandir wordmark: "Դasavandir" with the Armenian Դ in Vivid Orange.
 * The orange Դ on its own (<DasavandirMark />) is the standalone logo / app icon.
 */
export function DasavandirWordmark({ color = "#FFFFFF", showOrg = true, className = "" }: { color?: string; showOrg?: boolean; className?: string }) {
  return (
    <span className={`font-body font-black leading-none tracking-tight ${className}`} style={{ color }}>
      <span style={{ color: AEI.orange }}>Դ</span>asavandir
      {showOrg && <span className="text-[0.45em] font-bold tracking-normal opacity-50">.org</span>}
    </span>
  );
}

/** Standalone mark: the orange Դ (optionally on a charcoal tile). */
export function DasavandirMark({ size = 40, tile = true }: { size?: number; tile?: boolean }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center font-body font-black leading-none"
      style={{ width: size, height: size, fontSize: size * 0.72, color: AEI.orange, backgroundColor: tile ? AEI.ink : "transparent", borderRadius: size * 0.22 }}
      aria-hidden="true"
    >
      Դ
    </span>
  );
}

const POWERED: Record<Lang, string> = { en: "powered by", hy: "ստեղծել է" };

/** Header logo: Դasavandir wordmark with a compact "powered by AEI" lock-up. */
export function DasavandirLogo({ lang, dark = true, compact = false }: { lang: Lang; dark?: boolean; compact?: boolean }) {
  const fg = dark ? "#FFFFFF" : AEI.ink;
  return (
    <Link href="/" className="group flex items-center gap-3" aria-label="Dasavandir.org — powered by Armenia Education Initiative">
      <DasavandirWordmark color={fg} className="text-[1.7rem]" />
      {!compact && (
        <span className="hidden items-center gap-2 whitespace-nowrap border-l pl-3 xl:flex" style={{ borderColor: dark ? "rgba(255,255,255,.2)" : "rgba(39,38,38,.15)" }}>
          <span className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: dark ? "rgba(255,255,255,.55)" : "rgba(39,38,38,.55)" }}>{POWERED[lang]}</span>
          <AeiMark className="h-4 w-auto transition-transform duration-500 group-hover:scale-110" color={dark ? "#FFFFFF" : AEI.ink} strokeWidth={9} />
          <span className="font-display text-base leading-none tracking-wider" style={{ color: fg }}>AEI</span>
        </span>
      )}
    </Link>
  );
}

/** Full AEI lock-up: symbol above "ARMENIA EDUCATION INITIATIVE". */
export function AeiLockup({ color = "#FFFFFF", className = "" }: { color?: string; className?: string }) {
  return (
    <div className={`inline-flex flex-col items-center gap-2 ${className}`}>
      <AeiMark className="h-10 w-auto" color={color} strokeWidth={6} />
      <span className="font-display text-lg leading-none tracking-[0.08em]" style={{ color }}>ARMENIA EDUCATION INITIATIVE</span>
    </div>
  );
}

/** Tiled AEI pattern (outline shapes) as a decorative background layer. */
export function AeiPattern({ color = "#FFFFFF", opacity = 0.06, id = "aei-pattern" }: { color?: string; opacity?: number; id?: string }) {
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" style={{ opacity }}>
      <defs>
        <pattern id={id} width="180" height="72" patternUnits="userSpaceOnUse">
          <g fill="none" stroke={color} strokeWidth="1.5">
            <circle cx="30" cy="36" r="22" />
            <rect x="68" y="14" width="44" height="44" rx="9" />
            <path d="M136 14h24l12 22-12 22h-24l-12-22z" strokeLinejoin="round" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
