import Link from "next/link";
import type { Lang } from "@/lib/i18n";
import { LanguageToggle } from "@/components/language-toggle";
import { AeiLockup, AeiPattern, DasavandirLogo, AEI } from "./brand";

/** AEI-branded header for the public course pages (catalog + course preview). */
export function SiteHeader({ lang, children }: { lang: Lang; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/10 bg-[#272626]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3.5">
        <DasavandirLogo lang={lang} />
        <div className="flex items-center gap-4 text-sm">{children}<LanguageToggle current={lang} variant="dark" /></div>
      </div>
    </header>
  );
}

export function headerLinkCls() {
  return "hidden font-bold uppercase tracking-wider text-white/75 transition-colors hover:text-white sm:inline";
}

export function HeaderCta({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="rounded-full px-5 py-2 text-xs font-black uppercase tracking-wider text-white transition-colors hover:bg-[#EF5F10]" style={{ backgroundColor: AEI.purple }}>
      {label}
    </Link>
  );
}

const ORG = { en: "Armenia Education Initiative", hy: "Հայաստանի կրթական նախաձեռնություն" };

export function SiteFooter({ lang }: { lang: Lang }) {
  return (
    <footer className="relative overflow-hidden" style={{ backgroundColor: AEI.ink }}>
      <AeiPattern color="#FFFFFF" opacity={0.04} id="site-footer-pattern" />
      <div className="relative mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-6 py-12 sm:flex-row">
        <p className="font-display text-4xl leading-none text-white">DASAVANDIR<span style={{ color: AEI.orange }}>.ORG</span></p>
        <AeiLockup color="#FFFFFF" />
        <p className="text-xs text-white/40">© {new Date().getFullYear()} {ORG[lang]}</p>
      </div>
    </footer>
  );
}
