"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Block, Localized, Button as BlockButton, PhotoStyle, PhotoFocus } from "@/lib/landing/blocks";
import type { Lang } from "@/lib/i18n";
import { pickCourses, type CoursePreview } from "@/lib/landing/course-preview";
import { Rich, plain } from "./rich";
import { DEFAULT_SITE_TEXTS, st, type SiteTexts } from "@/lib/landing/site-texts";
import { AEI, AeiMark, AeiPattern, AeiShape, SHAPES, SHAPE_CROP } from "./brand";

/** Pick the string for the active language. */
function t(v: Localized | undefined, lang: Lang): string {
  if (!v) return "";
  return v[lang] ?? v.en ?? "";
}

/** The same text, rendered with its **bold** / *italic* / ==highlight== / [link](url) formatting. */
function r(v: Localized | undefined, lang: Lang) {
  return <Rich text={t(v, lang)} />;
}

/**
 * Pages saved before the AEI rebrand still carry the old TFA palette. Map those exact
 * values onto the AEI palette so an un-migrated page still looks on-brand.
 */
const LEGACY: Record<string, string> = {
  "#ec5328": AEI.orange,
  "#2085c7": AEI.purple,
  "#323131": AEI.ink,
  "#e8e7e5": AEI.paper,
  "#efa159": AEI.orange,
};
function c(hex: string): string {
  return LEGACY[hex.toLowerCase()] ?? hex;
}

/** True when a background is dark enough to need light text. */
function isDark(hex: string): boolean {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return false;
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.6;
}

type AuthTab = "login" | "signup";

/** Armenian has no Bebas glyphs and its words run longer — set display type a step smaller. */
const H2 = (lang: Lang) => (lang === "hy" ? "text-5xl sm:text-6xl" : "text-6xl sm:text-7xl");

export interface Ctx {
  lang: Lang;
  onAuth: (tab: AuthTab) => void;
  /** Published public/paid courses, newest first — the pool the "Featured courses" section picks from. */
  courses?: CoursePreview[];
  /** Site-wide texts (course-card labels etc.). Defaults when absent. */
  texts?: SiteTexts;
  /** True inside the admin editor preview: show placeholders instead of hiding empty sections. */
  editing?: boolean;
}

/** Admin-preview-only hint (never shown to visitors). */
const UI = {
  noCourses: { en: "Pick courses for this section in the editor.", hy: "Ընտրեք դասընթացներ խմբագրիչում։" },
} satisfies Record<string, Localized>;

/** Add `.is-visible` once the element scrolls into view (CSS handles the animation). */
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { el.classList.add("is-visible"); return; }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); }
      }),
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    el.querySelectorAll(".aei-reveal").forEach((n) => io.observe(n));
    if (el.classList.contains("aei-reveal")) io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

/** Counts a stat like "60,000+" up from 0 when it first scrolls into view. Non-numeric text is shown as-is. */
function CountUp({ value }: { value: string }) {
  const m = value.match(/^(\D*)([\d,.\s]+)(.*)$/);
  const target = m ? parseFloat(m[2].replace(/[,\s]/g, "")) : NaN;
  const [shown, setShown] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!m || Number.isNaN(target) || !el || typeof IntersectionObserver === "undefined") { setShown(value); return; }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setShown(value); return; }
    const decimals = (m[2].split(".")[1] ?? "").length;
    const hasComma = m[2].includes(",");
    const fmt = (n: number) => {
      const s = n.toFixed(decimals);
      return hasComma ? Number(s).toLocaleString("en-US", { minimumFractionDigits: decimals }) : s;
    };
    setShown(`${m[1]}${fmt(0)}${m[3]}`);
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const dur = 1600;
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        setShown(p < 1 ? `${m[1]}${fmt(target * eased)}${m[3]}` : value);
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <span ref={ref}>{shown}</span>;
}

function BlockButtonEl({ btn, ctx, className, style }: { btn: BlockButton; ctx: Ctx; className: string; style?: React.CSSProperties }) {
  const label = plain(t(btn.label, ctx.lang));
  if (!label) return null;
  if (btn.action === "signup") return <button type="button" onClick={() => ctx.onAuth("signup")} className={className} style={style}>{label}</button>;
  if (btn.action === "login") return <button type="button" onClick={() => ctx.onAuth("login")} className={className} style={style}>{label}</button>;
  const href = btn.href || "#";
  const external = /^https?:\/\//.test(href);
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} style={style}>{label}</a>
  ) : (
    <Link href={href} className={className} style={style}>{label}</Link>
  );
}

/** A photo cropped to an AEI shape: B&W with a brand-colour tint; colour returns on hover. */
const FOCUS: Record<PhotoFocus, string> = { center: "50% 50%", top: "50% 15%", bottom: "50% 85%", left: "15% 50%", right: "85% 50%" };

/** Photo classes + overlay for a section's chosen photo style (AEI tint, B&W, or full colour). */
function photoLook(style: PhotoStyle | undefined) {
  const st = style ?? "tint";
  return {
    imgClass: st === "color" ? "aei-photo-color" : "aei-photo",
    showTint: st === "tint",
  };
}

/** A photo cropped to an AEI shape. Style: B&W + brand tint (default), B&W, or colour. */
function ShapePhoto({ src, shape, tint, className = "", style, focus }: { src: string; shape: (typeof SHAPES)[number]; tint: string; className?: string; style?: PhotoStyle; focus?: PhotoFocus }) {
  const [failed, setFailed] = useState(false);
  const look = photoLook(style);
  return (
    <div className={`group relative overflow-hidden ${className}`} style={{ ...SHAPE_CROP[shape], backgroundColor: tint }}>
      {src && !failed ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- admin-uploaded / external URLs */}
          <img src={src} alt="" onError={() => setFailed(true)} className={`${look.imgClass} absolute inset-0 h-full w-full object-cover`} style={{ objectPosition: FOCUS[focus ?? "center"] }} />
          {look.showTint && <div className="absolute inset-0 mix-blend-multiply transition-opacity duration-700 group-hover:opacity-30" style={{ backgroundColor: tint, opacity: 0.55 }} />}
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <AeiShape kind={shape} className="h-1/2 w-1/2 opacity-40" color="#FFFFFF" />
        </div>
      )}
    </div>
  );
}

// ── Hero ──────────────────────────────────────────────────────────────────────

function HeroBlock({ data, ctx }: { data: Extract<Block, { type: "hero" }>["data"]; ctx: Ctx }) {
  const ref = useReveal<HTMLElement>();
  const bg = c(data.bgColor);
  const accent = c(data.accentColor);
  const dark = isDark(bg);
  const fg = dark ? "#FFFFFF" : AEI.ink;
  const images = data.images ?? [];
  const badge = t(data.badge, ctx.lang);

  return (
    <section ref={ref} className="relative flex min-h-[92vh] items-center overflow-hidden pb-16 pt-32" style={{ backgroundColor: bg }}>
      <AeiPattern color={dark ? "#FFFFFF" : AEI.ink} opacity={dark ? 0.05 : 0.07} id="hero-pattern" />
      {/* soft brand glow */}
      <div className="pointer-events-none absolute -right-40 -top-40 h-[640px] w-[640px] rounded-full blur-3xl" style={{ backgroundColor: accent, opacity: 0.28 }} />
      <div className="pointer-events-none absolute -bottom-48 -left-24 h-[420px] w-[420px] rounded-full blur-3xl" style={{ backgroundColor: AEI.orange, opacity: 0.12 }} />

      <div className="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-14 px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div>
          {t(data.tag, ctx.lang) && (
            <div className="aei-reveal mb-7 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold uppercase tracking-[0.2em] backdrop-blur" style={{ borderColor: dark ? "rgba(255,255,255,.18)" : "rgba(39,38,38,.15)", color: fg }}>
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" style={{ backgroundColor: AEI.orange }} />
                <span className="relative inline-flex h-2 w-2 rounded-full" style={{ backgroundColor: AEI.orange }} />
              </span>
              {r(data.tag, ctx.lang)}
            </div>
          )}
          <h1 className={`aei-reveal font-display uppercase ${ctx.lang === "hy" ? "text-[clamp(2.6rem,5.6vw,5.5rem)] leading-[0.98]" : "text-[clamp(3.6rem,9vw,8.75rem)] leading-[0.86]"}`} style={{ color: fg, transitionDelay: "80ms" }}>
            {r(data.title, ctx.lang)}
            {t(data.titleAccent, ctx.lang) && (
              <span className="block" style={{ color: accent === bg ? AEI.orange : accent }}>{r(data.titleAccent, ctx.lang)}</span>
            )}
          </h1>
          {t(data.desc, ctx.lang) && (
            <p className="aei-reveal mt-8 max-w-xl text-lg leading-relaxed" style={{ color: dark ? "rgba(242,242,242,.75)" : "rgba(39,38,38,.75)", transitionDelay: "160ms" }}>
              {r(data.desc, ctx.lang)}
            </p>
          )}
          <div className="aei-reveal mt-10 flex flex-wrap gap-4" style={{ transitionDelay: "240ms" }}>
            <BlockButtonEl
              btn={data.primary}
              ctx={ctx}
              className="inline-flex items-center gap-2 rounded-full px-8 py-4 text-sm font-bold uppercase tracking-wider text-white shadow-[0_10px_40px_-10px] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_18px_50px_-10px]"
              style={{ backgroundColor: accent, boxShadow: `0 12px 40px -12px ${accent}` }}
            />
            <BlockButtonEl
              btn={data.secondary}
              ctx={ctx}
              className={`inline-flex items-center gap-2 rounded-full border px-8 py-4 text-sm font-bold uppercase tracking-wider transition-all duration-300 hover:-translate-y-0.5 ${dark ? "border-white/25 text-white hover:border-white hover:bg-white hover:text-[#272626]" : "border-[#272626]/25 text-[#272626] hover:bg-[#272626] hover:text-white"}`}
            />
          </div>
        </div>

        {/* Shape collage — mirrors the AEI mark: circle · rounded square · hexagon */}
        <div className="aei-reveal relative mx-auto aspect-square w-full max-w-[540px]" style={{ transitionDelay: "200ms" }}>
          <AeiShape kind="circle" className="aei-spin absolute inset-[-6%] h-[112%] w-[112%] opacity-25" color={dark ? "#FFFFFF" : AEI.ink} strokeWidth={1} />
          <div className="aei-float absolute left-0 top-[6%] w-[58%]">
            <div className="rounded-full p-1.5" style={{ border: `3px solid ${AEI.orange}` }}>
              <ShapePhoto src={images[0] ?? ""} style={data.photoStyle} focus={data.photoFocus} shape="circle" tint={accent} className="aspect-square w-full" />
            </div>
          </div>
          <div className="aei-float-slow absolute right-0 top-0 w-[40%]">
            <ShapePhoto src={images[1] ?? ""} style={data.photoStyle} focus={data.photoFocus} shape="square" tint={AEI.orange} className="aspect-square w-full" />
          </div>
          <div className="aei-float absolute bottom-0 right-[8%] w-[48%]" style={{ animationDelay: "-1.5s" }}>
            <ShapePhoto src={images[2] ?? ""} style={data.photoStyle} focus={data.photoFocus} shape="hex" tint={accent} className="aspect-[1.1] w-full" />
          </div>
          {badge && (
            <div className="absolute bottom-[14%] left-[2%] flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-3 shadow-2xl backdrop-blur-xl">
              <span className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-black text-white" style={{ backgroundColor: AEI.orange }}>AI</span>
              <span className="max-w-[12rem] text-sm font-bold leading-tight" style={{ color: fg }}><Rich text={badge} /></span>
            </div>
          )}
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 lg:flex" style={{ color: dark ? "rgba(255,255,255,.4)" : "rgba(39,38,38,.4)" }}>
        <span className="h-10 w-px animate-pulse" style={{ backgroundColor: "currentColor" }} />
      </div>
    </section>
  );
}

// ── Marquee ───────────────────────────────────────────────────────────────────

function MarqueeBlock({ data, ctx }: { data: Extract<Block, { type: "marquee" }>["data"]; ctx: Ctx }) {
  const items = data.items.map((i) => plain(t(i, ctx.lang))).filter(Boolean);
  if (items.length === 0) return null;
  const color = c(data.textColor);
  const row = (key: string) => (
    <div key={key} className="flex shrink-0 items-center" aria-hidden={key === "b"}>
      {items.map((txt, i) => (
        <span key={i} className="flex items-center">
          <span className="font-display whitespace-nowrap px-8 text-5xl uppercase leading-none sm:text-6xl" style={{ color }}>{txt}</span>
          <AeiShape kind={SHAPES[i % 3]} className="h-8 w-8 shrink-0" color={color} strokeWidth={3} />
        </span>
      ))}
    </div>
  );
  return (
    <section className="relative overflow-hidden py-2" style={{ backgroundColor: c(data.bgColor) }}>
      <div className="aei-marquee -my-1 -rotate-[1.2deg] py-5">
        <div className="aei-marquee-track flex">{row("a")}{row("b")}</div>
      </div>
    </section>
  );
}

// ── Featured courses ──────────────────────────────────────────────────────────

function formatAmd(n: number) {
  return `${n.toLocaleString("en-US")} ֏`;
}

function CourseCard({ course, ctx, cta, index, photoStyle, photoFocus }: { course: CoursePreview; ctx: Ctx; cta: string; index: number; photoStyle?: PhotoStyle; photoFocus?: PhotoFocus }) {
  const look = photoLook(photoStyle);
  const shape = SHAPES[index % 3];
  const tint = index % 2 === 0 ? AEI.purple : AEI.orange;
  return (
    <Link
      href={`/courses/${course.id}`}
      className="aei-reveal group relative flex flex-col overflow-hidden rounded-[28px] bg-white ring-1 ring-black/5 transition-all duration-500 hover:-translate-y-2 hover:shadow-[0_30px_60px_-25px_rgba(112,0,227,.45)]"
      style={{ transitionDelay: `${(index % 3) * 90}ms` }}
    >
      <div className="relative aspect-[16/10] overflow-hidden" style={{ backgroundColor: AEI.ink }}>
        {course.cover_image_url ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element -- storage URLs */}
            <img src={course.cover_image_url} alt="" className={`${look.imgClass} absolute inset-0 h-full w-full object-cover`} style={{ objectPosition: FOCUS[photoFocus ?? "center"] }} />
            {look.showTint && <div className="absolute inset-0 mix-blend-multiply transition-opacity duration-700 group-hover:opacity-0" style={{ backgroundColor: tint, opacity: 0.45 }} />}
          </>
        ) : (
          <div className="absolute inset-0" style={{ backgroundColor: tint }}>
            <AeiPattern color="#FFFFFF" opacity={0.18} id={`course-pattern-${course.id}`} />
          </div>
        )}
        <AeiShape kind={shape} className="absolute -bottom-6 -right-6 h-24 w-24 transition-transform duration-700 group-hover:rotate-45" color="#FFFFFF" strokeWidth={2} />
        <div className="absolute left-4 top-4 flex gap-2">
          <span className="rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider text-white shadow" style={{ backgroundColor: course.is_paid ? AEI.orange : AEI.purple }}>
            {course.is_paid ? (course.price_amd ? formatAmd(course.price_amd) : plain(st(ctx.texts ?? DEFAULT_SITE_TEXTS, "paid", ctx.lang))) : plain(st(ctx.texts ?? DEFAULT_SITE_TEXTS, "free", ctx.lang))}
          </span>
          {course.language && (
            <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-[#272626] backdrop-blur">
              {course.language === "hy" ? plain(st(ctx.texts ?? DEFAULT_SITE_TEXTS, "langHy", ctx.lang)) : plain(st(ctx.texts ?? DEFAULT_SITE_TEXTS, "langEn", ctx.lang))}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-1 flex-col p-6">
        {course.category && <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em]" style={{ color: AEI.purple }}>{course.category}</p>}
        <h3 className="text-xl font-black leading-snug text-[#272626]">{course.title}</h3>
        {course.description && <p className="mt-2 line-clamp-2 flex-1 text-sm leading-relaxed text-[#272626]/60">{course.description}</p>}
        <span className="mt-6 inline-flex items-center gap-2 text-sm font-black uppercase tracking-wider" style={{ color: AEI.purple }}>
          {cta}
          <span className="inline-block transition-transform duration-300 group-hover:translate-x-1.5">→</span>
        </span>
      </div>
    </Link>
  );
}

function CoursesBlock({ data, ctx }: { data: Extract<Block, { type: "courses" }>["data"]; ctx: Ctx }) {
  const ref = useReveal<HTMLElement>();
  const list = pickCourses(ctx.courses ?? [], data.courseIds, data.limit);
  if (list.length === 0 && !ctx.editing) return null;
  const bg = c(data.bgColor);
  const dark = isDark(bg);
  return (
    <section ref={ref} className="relative overflow-hidden py-24 sm:py-32" style={{ backgroundColor: bg }}>
      <div className="relative mx-auto max-w-7xl px-6">
        <div className="mb-14 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="aei-reveal max-w-2xl">
            <AeiMark className="mb-5 h-6 w-auto" color={AEI.orange} strokeWidth={9} />
            {t(data.title, ctx.lang) && <h2 className={`font-display ${H2(ctx.lang)} uppercase leading-[0.95] ${dark ? "text-white" : "text-[#272626]"}`}>{r(data.title, ctx.lang)}</h2>}
            {t(data.subtitle, ctx.lang) && <p className={`mt-4 text-lg ${dark ? "text-white/70" : "text-[#272626]/65"}`}>{r(data.subtitle, ctx.lang)}</p>}
          </div>
          <BlockButtonEl
            btn={data.viewAll}
            ctx={ctx}
            className={`aei-reveal inline-flex shrink-0 items-center rounded-full border-2 px-7 py-3 text-sm font-black uppercase tracking-wider transition-colors duration-300 ${dark ? "border-white text-white hover:bg-white hover:text-[#272626]" : "border-[#272626] text-[#272626] hover:bg-[#272626] hover:text-white"}`}
          />
        </div>
        {list.length === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-[#272626]/20 p-12 text-center text-sm text-[#272626]/50">{r(UI.noCourses, ctx.lang)}</div>
        ) : (
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((course, i) => (
              <CourseCard key={course.id} course={course} ctx={ctx} cta={plain(t(data.cardCta, ctx.lang))} index={i} photoStyle={data.photoStyle} photoFocus={data.photoFocus} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// ── Stats ─────────────────────────────────────────────────────────────────────

const STAT_COLS: Record<number, string> = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

function StatsBlock({ data, ctx }: { data: Extract<Block, { type: "stats" }>["data"]; ctx: Ctx }) {
  const ref = useReveal<HTMLElement>();
  const bg = c(data.bgColor);
  const dark = isDark(bg);
  return (
    <section ref={ref} className="relative overflow-hidden py-20 sm:py-24" style={{ backgroundColor: bg }}>
      <AeiPattern color={dark ? "#FFFFFF" : AEI.ink} opacity={0.07} id="stats-pattern" />
      {(t(data.title, ctx.lang) || t(data.desc, ctx.lang)) && (
        <div className="relative mx-auto mb-16 flex max-w-7xl flex-col gap-8 px-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="aei-reveal max-w-3xl">
            <AeiMark className="mb-5 h-6 w-auto" color={dark ? "#FFFFFF" : AEI.purple} strokeWidth={9} />
            {t(data.title, ctx.lang) && <h2 className={`font-display ${H2(ctx.lang)} uppercase leading-[0.95] ${dark ? "text-white" : "text-[#272626]"}`}>{r(data.title, ctx.lang)}</h2>}
            {t(data.desc, ctx.lang) && <p className={`mt-5 text-lg leading-relaxed ${dark ? "text-white/80" : "text-[#272626]/70"}`}>{r(data.desc, ctx.lang)}</p>}
          </div>
          {data.button && (
            <BlockButtonEl
              btn={data.button}
              ctx={ctx}
              className={`aei-reveal inline-flex shrink-0 items-center rounded-full border-2 px-7 py-3 text-sm font-black uppercase tracking-wider transition-colors duration-300 ${dark ? "border-white text-white hover:bg-white hover:text-[#7000E3]" : "border-[#272626] text-[#272626] hover:bg-[#272626] hover:text-white"}`}
            />
          )}
        </div>
      )}
      <div className={`relative mx-auto grid max-w-7xl grid-cols-2 gap-y-12 px-6 ${STAT_COLS[Math.min(Math.max(data.items.length, 2), 4)]}`}>
        {data.items.map((s, i) => (
          <div key={i} className={`aei-reveal px-4 sm:px-8 ${i > 0 ? "lg:border-l" : ""} ${dark ? "border-white/20" : "border-[#272626]/15"}`} style={{ transitionDelay: `${i * 90}ms` }}>
            <p className={`font-display text-6xl leading-none sm:text-7xl lg:text-8xl ${dark ? "text-white" : "text-[#272626]"}`}><CountUp value={plain(t(s.number, ctx.lang))} /></p>
            <p className={`mt-3 max-w-[14rem] text-sm font-bold uppercase leading-snug tracking-wider ${dark ? "text-white/75" : "text-[#272626]/65"}`}>{r(s.label, ctx.lang)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

// ── How it works ──────────────────────────────────────────────────────────────

function StepsBlock({ data, ctx }: { data: Extract<Block, { type: "steps" }>["data"]; ctx: Ctx }) {
  const ref = useReveal<HTMLElement>();
  const bg = c(data.bgColor);
  const dark = isDark(bg);
  return (
    <section ref={ref} className="relative overflow-hidden py-24 sm:py-32" style={{ backgroundColor: bg }}>
      <div className="pointer-events-none absolute left-1/2 top-0 h-[480px] w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl" style={{ backgroundColor: AEI.purple, opacity: 0.25 }} />
      <div className="relative mx-auto max-w-7xl px-6">
        <div className="aei-reveal mx-auto mb-16 max-w-2xl text-center">
          {t(data.title, ctx.lang) && <h2 className={`font-display ${H2(ctx.lang)} uppercase leading-[0.95] ${dark ? "text-white" : "text-[#272626]"}`}>{r(data.title, ctx.lang)}</h2>}
          {t(data.subtitle, ctx.lang) && <p className={`mt-4 text-lg ${dark ? "text-white/65" : "text-[#272626]/65"}`}>{r(data.subtitle, ctx.lang)}</p>}
        </div>
        <div className="relative grid gap-6 md:grid-cols-3">
          <div className={`pointer-events-none absolute left-[16%] right-[16%] top-14 hidden h-px md:block ${dark ? "bg-white/15" : "bg-[#272626]/15"}`} />
          {data.items.map((s, i) => {
            const shape = SHAPES[i % 3];
            const accent = i % 2 === 0 ? AEI.purple : AEI.orange;
            return (
              <div key={i} className={`aei-reveal group relative rounded-[28px] border p-8 backdrop-blur transition-colors duration-500 ${dark ? "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]" : "border-[#272626]/10 bg-white hover:bg-[#F2F2F2]"}`} style={{ transitionDelay: `${i * 120}ms` }}>
                <div className="relative mb-8 flex h-28 w-28 items-center justify-center">
                  <AeiShape kind={shape} className="absolute inset-0 h-full w-full transition-transform duration-700 group-hover:rotate-12 group-hover:scale-105" color={accent} strokeWidth={3} />
                  <span className={`font-display text-6xl leading-none ${dark ? "text-white" : "text-[#272626]"}`}>{String(i + 1).padStart(2, "0")}</span>
                </div>
                <h3 className={`text-2xl font-black ${dark ? "text-white" : "text-[#272626]"}`}>{r(s.title, ctx.lang)}</h3>
                <p className={`mt-3 leading-relaxed ${dark ? "text-white/60" : "text-[#272626]/60"}`}>{r(s.desc, ctx.lang)}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ── Features (bento) ──────────────────────────────────────────────────────────

function FeaturesBlock({ data, ctx }: { data: Extract<Block, { type: "features" }>["data"]; ctx: Ctx }) {
  const ref = useReveal<HTMLElement>();
  const bg = c(data.bgColor);
  const dark = isDark(bg);
  return (
    <section ref={ref} className="relative py-24 sm:py-32" style={{ backgroundColor: bg }}>
      <div className="mx-auto max-w-7xl px-6">
        <div className="aei-reveal mb-14 max-w-3xl">
          {t(data.title, ctx.lang) && <h2 className={`font-display ${H2(ctx.lang)} uppercase leading-[0.95] ${dark ? "text-white" : "text-[#272626]"}`}>{r(data.title, ctx.lang)}</h2>}
          {t(data.subtitle, ctx.lang) && <p className={`mt-4 text-lg ${dark ? "text-white/65" : "text-[#272626]/65"}`}>{r(data.subtitle, ctx.lang)}</p>}
        </div>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {data.cards.map((f, i) => {
            const color = c(f.color);
            const hero = i === 0; // the first card is the bold "lead" tile (spans two rows on desktop)
            const shape = SHAPES[i % 3];
            // Cards after the 2×2 block beside the lead tile flow in rows of 3; stretch the last one to close the row.
            const extras = data.cards.length - 5;
            const isLast = i === data.cards.length - 1 && i >= 5;
            const stretch = isLast && extras % 3 === 1 ? "lg:col-span-3" : isLast && extras % 3 === 2 ? "lg:col-span-2" : "";
            return (
              <div
                key={i}
                className={`aei-reveal group relative overflow-hidden rounded-[28px] p-8 transition-all duration-500 hover:-translate-y-1 ${hero ? "sm:col-span-2 lg:col-span-1 lg:row-span-2" : stretch} ${hero ? "" : dark ? "bg-white/5 ring-1 ring-white/10" : "bg-[#F2F2F2] ring-1 ring-black/5 hover:bg-white hover:shadow-[0_24px_50px_-25px_rgba(39,38,38,.35)]"}`}
                style={{ ...(hero ? { backgroundColor: color } : {}), transitionDelay: `${(i % 3) * 80}ms` }}
              >
                {hero && <AeiShape kind="hex" className="absolute -bottom-16 -right-16 h-64 w-64 opacity-25 transition-transform duration-1000 group-hover:rotate-90" color="#FFFFFF" strokeWidth={2} />}
                <div className="relative mb-6 flex h-14 w-14 items-center justify-center">
                  <AeiShape kind={shape} className="absolute inset-0 h-full w-full" color={hero ? "#FFFFFF" : color} strokeWidth={2.5} />
                  <span className="text-lg font-black" style={{ color: hero ? "#FFFFFF" : color }}>{f.icon}</span>
                </div>
                <h3 className={`relative font-black ${hero ? "text-3xl text-white lg:mt-24" : `text-xl ${dark ? "text-white" : "text-[#272626]"}`}`}>{r(f.title, ctx.lang)}</h3>
                <p className={`relative mt-3 leading-relaxed ${hero ? "text-lg text-white/85" : `text-sm ${dark ? "text-white/60" : "text-[#272626]/60"}`}`}>{r(f.desc, ctx.lang)}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ── About ─────────────────────────────────────────────────────────────────────

function AboutBlock({ data, ctx }: { data: Extract<Block, { type: "about" }>["data"]; ctx: Ctx }) {
  const ref = useReveal<HTMLElement>();
  const bg = c(data.bgColor);
  const dark = isDark(bg);
  const fg = dark ? "text-white" : "text-[#272626]";
  const muted = dark ? "text-white/65" : "text-[#272626]/65";
  return (
    <section ref={ref} className="relative overflow-hidden py-24 sm:py-32" style={{ backgroundColor: bg }}>
      <div className="mx-auto grid max-w-7xl items-center gap-14 px-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div>
          {t(data.eyebrow, ctx.lang) && (
            <p className="aei-reveal mb-5 inline-flex items-center gap-3 text-xs font-black uppercase tracking-[0.25em]" style={{ color: AEI.orange }}>
              <span className="h-px w-10" style={{ backgroundColor: AEI.orange }} />
              {r(data.eyebrow, ctx.lang)}
            </p>
          )}
          <h2 className={`aei-reveal font-display uppercase ${ctx.lang === "hy" ? "text-[clamp(2.4rem,4.6vw,4.25rem)] leading-[1.02]" : "text-[clamp(3rem,6.4vw,6rem)] leading-[0.9]"} ${fg}`}>
            {r(data.title, ctx.lang)}
            {t(data.titleAccent, ctx.lang) && <span className="block" style={{ color: AEI.purple }}>{r(data.titleAccent, ctx.lang)}</span>}
          </h2>
          {t(data.desc, ctx.lang) && <p className={`aei-reveal mt-7 max-w-2xl text-lg leading-relaxed ${muted}`} style={{ transitionDelay: "100ms" }}>{r(data.desc, ctx.lang)}</p>}
        </div>
        <div className="aei-reveal relative mx-auto w-full max-w-md" style={{ transitionDelay: "150ms" }}>
          <AeiShape kind="hex" className="aei-spin absolute -inset-8 h-[calc(100%+4rem)] w-[calc(100%+4rem)] opacity-20" color={AEI.orange} strokeWidth={1.5} />
          <div className="rounded-[26%] p-2" style={{ border: `3px solid ${AEI.orange}` }}>
            <ShapePhoto src={data.image} style={data.photoStyle} focus={data.photoFocus} shape="square" tint={AEI.purple} className="aspect-square w-full" />
          </div>
        </div>
      </div>
      {data.pillars.length > 0 && (
        <div className={`mx-auto mt-20 grid max-w-7xl gap-px overflow-hidden px-6 sm:grid-cols-2 ${data.pillars.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
          {data.pillars.map((p, i) => {
            const accent = i % 2 === 0 ? AEI.purple : AEI.orange;
            return (
              <div key={i} className={`aei-reveal group relative border-t-2 pr-6 pt-8 pb-4 transition-colors`} style={{ borderColor: accent, transitionDelay: `${i * 90}ms` }}>
                <div className="mb-5 flex items-center gap-3">
                  <AeiShape kind={SHAPES[i % 3]} className="h-9 w-9 transition-transform duration-700 group-hover:rotate-45" color={accent} strokeWidth={3} />
                  <span className="font-display text-xl leading-none" style={{ color: accent }}>{String(i + 1).padStart(2, "0")}</span>
                </div>
                <h3 className={`font-display text-4xl uppercase leading-none ${fg}`}>{r(p.title, ctx.lang)}</h3>
                <p className={`mt-3 text-sm leading-relaxed ${muted}`}>{r(p.desc, ctx.lang)}</p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ── People ("Our educators") ──────────────────────────────────────────────────

function PeopleBlock({ data, ctx }: { data: Extract<Block, { type: "people" }>["data"]; ctx: Ctx }) {
  const ref = useReveal<HTMLElement>();
  const bg = c(data.bgColor);
  const dark = isDark(bg);
  if (data.people.length === 0 && !ctx.editing) return null;
  return (
    <section ref={ref} className="relative overflow-hidden py-24 sm:py-32" style={{ backgroundColor: bg }}>
      <div className="mx-auto max-w-7xl px-6">
        <div className="aei-reveal mb-16 max-w-3xl">
          <AeiMark className="mb-5 h-6 w-auto" color={AEI.orange} strokeWidth={9} />
          {t(data.title, ctx.lang) && <h2 className={`font-display ${H2(ctx.lang)} uppercase leading-[0.95] ${dark ? "text-white" : "text-[#272626]"}`}>{r(data.title, ctx.lang)}</h2>}
          {t(data.subtitle, ctx.lang) && <p className={`mt-4 text-lg ${dark ? "text-white/65" : "text-[#272626]/65"}`}>{r(data.subtitle, ctx.lang)}</p>}
        </div>
      </div>
      {/* Running line (վազող տող): educators glide sideways; hover pauses it. */}
      <div className="aei-marquee aei-people-strip relative">
        <div className="aei-marquee-track flex" style={{ animationDuration: `${Math.max(20, data.people.length * 6)}s` }}>
          {[0, 1].map((copy) =>
            data.people.map((p, i) => {
              const shape = SHAPES[i % 3];
              const tint = i % 2 === 0 ? AEI.purple : AEI.orange;
              return (
                <div key={`${copy}-${i}`} aria-hidden={copy === 1 || undefined} className="group w-56 shrink-0 px-5 text-center sm:w-64">
                  <div className="relative mx-auto w-full max-w-[220px]">
                    <AeiShape kind={shape} className="absolute -inset-3 h-[calc(100%+1.5rem)] w-[calc(100%+1.5rem)] opacity-0 transition-all duration-700 group-hover:rotate-6 group-hover:opacity-100" color={tint} strokeWidth={2} />
                    <ShapePhoto src={p.photo} style={data.photoStyle} focus={data.photoFocus ?? "top"} shape={shape} tint={tint} className="aspect-square w-full" />
                  </div>
                  <h3 className={`mt-6 text-lg font-black leading-tight ${dark ? "text-white" : "text-[#272626]"}`}>{r(p.name, ctx.lang)}</h3>
                  {t(p.role, ctx.lang) && <p className="mt-1 text-xs font-bold uppercase tracking-[0.15em]" style={{ color: tint }}>{r(p.role, ctx.lang)}</p>}
                  {t(p.bio, ctx.lang) && <p className={`mx-auto mt-3 max-w-[14rem] text-sm leading-relaxed ${dark ? "text-white/60" : "text-[#272626]/60"}`}>{r(p.bio, ctx.lang)}</p>}
                </div>
              );
            }),
          )}
        </div>
      </div>
    </section>
  );
}

// ── Call to action ────────────────────────────────────────────────────────────

function CtaBlock({ data, ctx }: { data: Extract<Block, { type: "cta" }>["data"]; ctx: Ctx }) {
  const ref = useReveal<HTMLElement>();
  const bg = c(data.bgColor);
  const dark = isDark(bg);
  return (
    <section ref={ref} className="relative overflow-hidden py-28 sm:py-36" style={{ backgroundColor: bg }}>
      {/* oversized, edge-cropped AEI shapes */}
      <AeiShape kind="circle" className="aei-float pointer-events-none absolute -left-24 -top-24 h-80 w-80 opacity-20" color={dark ? "#FFFFFF" : AEI.ink} strokeWidth={2} />
      <AeiShape kind="square" className="aei-spin pointer-events-none absolute -bottom-28 left-1/3 h-72 w-72 opacity-15" color={dark ? "#FFFFFF" : AEI.ink} strokeWidth={2} />
      <AeiShape kind="hex" className="aei-float-slow pointer-events-none absolute -right-20 top-10 h-96 w-96 opacity-30" color={AEI.orange} strokeWidth={2} />
      <div className="relative z-10 mx-auto max-w-4xl px-6 text-center">
        {t(data.title, ctx.lang) && <h2 className={`aei-reveal font-display uppercase ${ctx.lang === "hy" ? "text-[clamp(2.6rem,5.5vw,5rem)] leading-[1]" : "text-[clamp(3.5rem,8vw,7.5rem)] leading-[0.88]"} ${dark ? "text-white" : "text-[#272626]"}`}>{r(data.title, ctx.lang)}</h2>}
        {t(data.desc, ctx.lang) && <p className={`aei-reveal mx-auto mt-6 max-w-2xl text-lg ${dark ? "text-white/80" : "text-[#272626]/70"}`} style={{ transitionDelay: "100ms" }}>{r(data.desc, ctx.lang)}</p>}
        <div className="aei-reveal mt-10" style={{ transitionDelay: "200ms" }}>
          <BlockButtonEl
            btn={data.button}
            ctx={ctx}
            className={`inline-flex items-center rounded-full px-10 py-5 text-base font-black uppercase tracking-wider shadow-2xl transition-all duration-300 hover:-translate-y-1 hover:scale-[1.03] ${dark ? "bg-white hover:bg-[#EF5F10] hover:text-white" : "bg-[#272626] text-white hover:bg-[#7000E3]"}`}
            style={dark ? { color: bg } : undefined}
          />
        </div>
      </div>
    </section>
  );
}

// ── Rich text & image ─────────────────────────────────────────────────────────

function RichTextBlock({ data, ctx }: { data: Extract<Block, { type: "richtext" }>["data"]; ctx: Ctx }) {
  const html = t(data.html, ctx.lang);
  const dark = isDark(c(data.bgColor));
  return (
    <section className="py-16" style={{ backgroundColor: c(data.bgColor) }}>
      <div
        className={`prose mx-auto max-w-3xl px-6 prose-headings:font-display prose-headings:font-normal prose-headings:uppercase prose-a:text-[#7000E3] ${dark ? "prose-invert" : "prose-gray"}`}
        // Content is authored by admins via TipTap and sanitised server-side on save.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </section>
  );
}

function ImageBlock({ data, ctx }: { data: Extract<Block, { type: "image" }>["data"]; ctx: Ctx }) {
  if (!data.src) return null;
  return (
    <section className="py-12">
      <div className={data.width === "full" ? "px-0" : "mx-auto max-w-5xl px-6"}>
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element -- arbitrary external/upload URLs, not build-time assets */}
          <img src={data.src} alt={plain(t(data.alt, ctx.lang))} className={`w-full ${data.width === "full" ? "" : "rounded-[28px]"}`} />
          {t(data.caption, ctx.lang) && <figcaption className="mt-3 text-center text-sm text-[#272626]/60">{r(data.caption, ctx.lang)}</figcaption>}
        </figure>
      </div>
    </section>
  );
}

/** Render one block by type. Returns null for a hidden block. */
export function BlockView({ block, ctx }: { block: Block; ctx: Ctx }) {
  if (!block.visible) return null;
  switch (block.type) {
    case "hero": return <HeroBlock data={block.data} ctx={ctx} />;
    case "stats": return <StatsBlock data={block.data} ctx={ctx} />;
    case "features": return <FeaturesBlock data={block.data} ctx={ctx} />;
    case "cta": return <CtaBlock data={block.data} ctx={ctx} />;
    case "richtext": return <RichTextBlock data={block.data} ctx={ctx} />;
    case "image": return <ImageBlock data={block.data} ctx={ctx} />;
    case "marquee": return <MarqueeBlock data={block.data} ctx={ctx} />;
    case "courses": return <CoursesBlock data={block.data} ctx={ctx} />;
    case "steps": return <StepsBlock data={block.data} ctx={ctx} />;
    case "about": return <AboutBlock data={block.data} ctx={ctx} />;
    case "people": return <PeopleBlock data={block.data} ctx={ctx} />;
  }
}

export type { AuthTab };
