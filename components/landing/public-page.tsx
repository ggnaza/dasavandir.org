"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LanguageToggle } from "@/components/language-toggle";
import { AuthModal } from "@/components/auth-modal";
import { translations, type Lang } from "@/lib/i18n";
import type { Block } from "@/lib/landing/blocks";
import type { MenuItem } from "@/lib/landing/defaults";
import type { CoursePreview } from "@/lib/landing/course-preview";
import { BlockView, type AuthTab } from "./block-views";
import { AEI, AeiLockup, AeiPattern, DasavandirLogo } from "./brand";

interface Props {
  blocks: Block[];
  nav: MenuItem[];
  footer: MenuItem[];
  lang: Lang;
  courses?: CoursePreview[];
}

const FOOT = {
  tagline: {
    en: "The learning platform of Armenia Education Initiative — built on a decade of transforming classrooms across Armenia.",
    hy: "Հայաստանի կրթական նախաձեռնության ուսուցման հարթակը՝ կառուցված Հայաստանի դասարանները փոխակերպելու տասնամյա փորձի վրա։",
  },
  org: { en: "Armenia Education Initiative", hy: "Հայաստանի կրթական նախաձեռնություն" },
};

/** "#about" or "/#about" → "about" (a link to a section of the homepage). */
function sectionId(href: string): string | null {
  const m = href.match(/^\/?#([a-z0-9-]+)$/);
  return m ? m[1] : null;
}

function MenuLink({ item, lang, className, onClick }: { item: MenuItem; lang: Lang; className: string; onClick?: () => void }) {
  const label = item.label[lang] || item.label.en;
  if (!label) return null;
  const id = sectionId(item.href);
  if (id) {
    // Same page: smooth-scroll to the section. Other pages: go to the homepage section.
    return (
      <a
        href={`/#${id}`}
        className={className}
        onClick={(e) => {
          const el = document.getElementById(id);
          if (el) {
            e.preventDefault();
            el.scrollIntoView({ behavior: "smooth", block: "start" });
            history.replaceState(null, "", `#${id}`);
          }
          onClick?.();
        }}
      >
        {label}
      </a>
    );
  }
  const external = /^https?:\/\//.test(item.href);
  return external ? (
    <a href={item.href} className={className} target="_blank" rel="noopener noreferrer" onClick={onClick}>{label}</a>
  ) : (
    <Link href={item.href} className={className} onClick={onClick}>{label}</Link>
  );
}

export function PublicPage({ blocks, nav, footer, lang, courses = [] }: Props) {
  const T = translations[lang];
  const [modal, setModal] = useState<AuthTab | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const onAuth = (tab: AuthTab) => { setMenuOpen(false); setModal(tab); };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Scroll-spy: highlight the menu link of the section currently in view.
  useEffect(() => {
    const ids = nav.map((m) => sectionId(m.href)).filter((x): x is string => !!x);
    const els = ids.map((id) => document.getElementById(id)).filter((x): x is HTMLElement => !!x);
    if (els.length === 0 || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id);
      },
      { rootMargin: "-35% 0px -55% 0px" },
    );
    els.forEach((el) => io.observe(el));
    const onTop = () => { if (window.scrollY < 200) setActive(null); };
    window.addEventListener("scroll", onTop, { passive: true });
    return () => { io.disconnect(); window.removeEventListener("scroll", onTop); };
  }, [nav]);

  const visibleBlocks = blocks.filter((b) => b.visible);
  const firstIsHero = visibleBlocks[0]?.type === "hero";
  const navLinks = nav.filter((m) => m.visible);
  const footerLinks = footer.filter((m) => m.visible);
  const solid = scrolled || !firstIsHero || menuOpen;

  return (
    <div className={`min-h-screen bg-white font-body text-[#272626] antialiased ${lang === "hy" ? "aei-hy" : ""}`}>
      {modal && <AuthModal defaultTab={modal} onClose={() => setModal(null)} lang={lang} />}

      {/* Nav: transparent over the hero, frosted charcoal once scrolled */}
      <nav
        className={`fixed top-0 z-40 w-full transition-all duration-500 ${solid ? "border-b border-white/10 bg-[#272626]/85 py-3 shadow-[0_10px_40px_-20px_rgba(0,0,0,.6)] backdrop-blur-xl" : "py-6"}`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6">
          <DasavandirLogo lang={lang} />
          <div className="hidden items-center gap-5 whitespace-nowrap lg:flex">
            {navLinks.map((m) => {
              const on = active !== null && sectionId(m.href) === active;
              return (
                <MenuLink
                  key={m.id}
                  item={m}
                  lang={lang}
                  className={`relative whitespace-nowrap py-1 text-sm font-bold uppercase tracking-wider transition-colors after:absolute after:-bottom-0.5 after:left-0 after:h-0.5 after:bg-[#EF5F10] after:transition-all after:duration-300 hover:text-white ${on ? "text-white after:w-full" : "text-white/70 after:w-0 hover:after:w-full"}`}
                />
              );
            })}
            <LanguageToggle current={lang} variant="dark" />
            <button onClick={() => onAuth("login")} className="text-sm font-bold uppercase tracking-wider text-white/75 transition-colors hover:text-white">{T.signIn}</button>
            <button
              onClick={() => onAuth("signup")}
              className="rounded-full px-6 py-2.5 text-sm font-black uppercase tracking-wider text-white transition-all duration-300 hover:-translate-y-0.5 hover:bg-[#EF5F10]"
              style={{ backgroundColor: AEI.purple }}
            >
              {T.getStarted}
            </button>
          </div>
          <button className="flex h-10 w-10 flex-col items-center justify-center gap-1.5 lg:hidden" aria-label="Menu" onClick={() => setMenuOpen((o) => !o)}>
            <span className={`h-0.5 w-6 bg-white transition-transform ${menuOpen ? "translate-y-2 rotate-45" : ""}`} />
            <span className={`h-0.5 w-6 bg-white transition-opacity ${menuOpen ? "opacity-0" : ""}`} />
            <span className={`h-0.5 w-6 bg-white transition-transform ${menuOpen ? "-translate-y-2 -rotate-45" : ""}`} />
          </button>
        </div>
        {menuOpen && (
          <div className="mx-6 mt-3 flex flex-col gap-4 border-t border-white/10 pb-4 pt-4 lg:hidden">
            {navLinks.map((m) => (
              <MenuLink key={m.id} item={m} lang={lang} onClick={() => setMenuOpen(false)} className="font-display text-3xl uppercase text-white" />
            ))}
            <button onClick={() => onAuth("login")} className="text-left font-display text-3xl uppercase text-white/80">{T.signIn}</button>
            <div className="flex items-center gap-3">
              <button onClick={() => onAuth("signup")} className="rounded-full px-6 py-3 text-sm font-black uppercase tracking-wider text-white" style={{ backgroundColor: AEI.purple }}>{T.getStarted}</button>
              <LanguageToggle current={lang} variant="dark" />
            </div>
          </div>
        )}
      </nav>

      <div className={firstIsHero ? "" : "pt-24"}>
        {visibleBlocks.map((b) =>
          b.anchor ? (
            <div key={b.id} id={b.anchor} className="scroll-mt-16">
              <BlockView block={b} ctx={{ lang, onAuth, courses }} />
            </div>
          ) : (
            <BlockView key={b.id} block={b} ctx={{ lang, onAuth, courses }} />
          ),
        )}
      </div>

      {/* Footer */}
      <footer className="relative overflow-hidden" style={{ backgroundColor: AEI.ink }}>
        <AeiPattern color="#FFFFFF" opacity={0.04} id="footer-pattern" />
        <div className="relative mx-auto max-w-7xl px-6 pb-10 pt-20">
          <div className="grid gap-12 border-b border-white/10 pb-14 md:grid-cols-[1.4fr_1fr]">
            <div>
              <p className="font-display text-[clamp(3rem,8vw,6.5rem)] leading-[0.85] text-white">
                DASAVANDIR<span style={{ color: AEI.orange }}>.ORG</span>
              </p>
              <p className="mt-5 max-w-md text-sm leading-relaxed text-white/55">{FOOT.tagline[lang]}</p>
            </div>
            <div className="flex flex-col items-start justify-between gap-8 md:items-end">
              <AeiLockup color="#FFFFFF" className="md:items-end" />
              <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm font-bold text-white/60">
                <button onClick={() => onAuth("login")} className="hover:text-white">{T.signIn}</button>
                <button onClick={() => onAuth("signup")} className="hover:text-white">{T.getStarted}</button>
                {footerLinks.map((m) => (
                  <MenuLink key={m.id} item={m} lang={lang} className="hover:text-white" />
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-col items-center justify-between gap-3 pt-8 text-xs text-white/40 sm:flex-row">
            <p>© {new Date().getFullYear()} {FOOT.org[lang]}. {T.allRights}</p>
            <div className="flex gap-2">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: AEI.purple }} />
              <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: AEI.orange }} />
              <span className="h-2 w-2 rounded-full bg-white/60" />
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
