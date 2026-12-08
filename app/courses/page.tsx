import { createAdminClient } from "@/lib/supabase/admin";
import Link from "next/link";
import { cookies } from "next/headers";
import { getLang, translations } from "@/lib/i18n";
import { getSiteTexts } from "@/lib/landing/site-texts-store";
import { st } from "@/lib/landing/site-texts";
import { Rich, plain } from "@/components/landing/rich";
import { SiteHeader, SiteFooter, HeaderCta, headerLinkCls } from "@/components/landing/site-header";
import { AEI, AeiMark, AeiPattern, AeiShape, SHAPES } from "@/components/landing/brand";

export const dynamic = "force-dynamic";

export default async function CourseCatalogPage({
  searchParams,
}: {
  searchParams: { filter?: string; lang_filter?: string };
}) {
  const admin = createAdminClient();

  // The public catalog is the org's storefront: EVERY published public/paid course is discoverable to
  // everyone, signed-in or not (private courses are invitation-only and excluded). Space membership does
  // NOT gate public discovery — it scopes private/assigned content and the learner's own course list
  // (ADR-0004, revised 2026-08-21: registered users must see all published free + paid courses).
  const { data: courses } = await admin
    .from("courses")
    .select("id, title, description, cover_image_url, is_paid, price_amd, language, access_type")
    .eq("published", true)
    .in("access_type", ["public", "paid"])
    .neq("status", "archived") // archived courses stay reachable for enrolled learners, not discoverable
    .order("created_at", { ascending: false });

  const visible = courses ?? [];

  const uiLang = getLang(cookies().get("lang")?.value);
  const T = translations[uiLang];
  const texts = await getSiteTexts();
  const tx = (k: string) => plain(st(texts, k, uiLang));

  const filter = searchParams.filter ?? "all";
  const langFilter = searchParams.lang_filter ?? "all";

  const filtered = visible.filter((c) => {
    const priceMatch = filter === "free" ? !c.is_paid : filter === "paid" ? c.is_paid : true;
    const langMatch = langFilter === "hy" ? c.language === "hy" : langFilter === "en" ? c.language === "en" : true;
    return priceMatch && langMatch;
  });

  const priceTabs = [
    { key: "all", label: T.filterAll },
    { key: "free", label: T.filterFree },
    { key: "paid", label: T.filterPaid },
  ];

  const langTabs = [
    { key: "all", label: T.filterAll },
    { key: "hy", label: T.filterArmenian },
    { key: "en", label: T.filterEnglish },
  ];

  function buildUrl(newFilter?: string, newLangFilter?: string) {
    const f = newFilter ?? filter;
    const l = newLangFilter ?? langFilter;
    return `/courses?filter=${f}&lang_filter=${l}`;
  }

  return (
    <div className={`min-h-screen bg-[#F2F2F2] font-body text-[#272626] ${uiLang === "hy" ? "aei-hy" : ""}`}>
      <SiteHeader lang={uiLang}>
        <Link href="/auth/login" className={headerLinkCls()}>{tx("signIn")}</Link>
        <HeaderCta href="/auth/signup" label={tx("getStarted")} />
      </SiteHeader>

      <div className="relative overflow-hidden bg-[#272626]">
        <AeiPattern color="#FFFFFF" opacity={0.05} id="catalog-pattern" />
        <div className="pointer-events-none absolute -right-32 -top-32 h-[420px] w-[420px] rounded-full blur-3xl" style={{ backgroundColor: AEI.purple, opacity: 0.35 }} />
        <div className="relative mx-auto max-w-7xl px-6 pb-12 pt-16">
          <AeiMark className="mb-6 h-7 w-auto" color={AEI.orange} strokeWidth={9} />
          <h1 className="font-display text-6xl uppercase leading-[0.9] text-white sm:text-8xl"><Rich text={st(texts, "catalogTitle", uiLang)} /></h1>
          <p className="mt-4 max-w-xl text-lg text-white/65"><Rich text={st(texts, "catalogSubtitle", uiLang)} /></p>

          <div className="mt-10 flex flex-wrap gap-6">
            <div className="flex gap-1 rounded-full bg-white/5 p-1 ring-1 ring-white/10">
              {priceTabs.map((tab) => (
                <Link
                  key={tab.key}
                  href={buildUrl(tab.key, langFilter)}
                  className={`rounded-full px-5 py-2 text-xs font-black uppercase tracking-wider transition ${filter === tab.key ? "text-white" : "text-white/60 hover:text-white"}`}
                  style={filter === tab.key ? { backgroundColor: AEI.purple } : {}}
                >
                  {tab.label}
                </Link>
              ))}
            </div>
            <div className="flex gap-1 rounded-full bg-white/5 p-1 ring-1 ring-white/10">
              {langTabs.map((tab) => (
                <Link
                  key={tab.key}
                  href={buildUrl(filter, tab.key)}
                  className={`rounded-full px-5 py-2 text-xs font-black uppercase tracking-wider transition ${langFilter === tab.key ? "text-white" : "text-white/60 hover:text-white"}`}
                  style={langFilter === tab.key ? { backgroundColor: AEI.orange } : {}}
                >
                  {tab.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-14">
        {filtered.length === 0 ? (
          <p className="text-[#272626]/60"><Rich text={st(texts, "catalogEmpty", uiLang)} /></p>
        ) : (
          <div className="grid grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((course, i) => {
              const tint = i % 2 === 0 ? AEI.purple : AEI.orange;
              return (
                <Link
                  key={course.id}
                  href={`/courses/${course.id}`}
                  className="group flex flex-col overflow-hidden rounded-[28px] bg-white ring-1 ring-black/5 transition-all duration-500 hover:-translate-y-2 hover:shadow-[0_30px_60px_-25px_rgba(112,0,227,.45)]"
                >
                  <div className="relative aspect-[16/10] overflow-hidden" style={{ backgroundColor: tint }}>
                    {course.cover_image_url ? (
                      <>
                        <img src={course.cover_image_url} alt="" className="aei-photo absolute inset-0 h-full w-full object-cover" />
                        <div className="absolute inset-0 mix-blend-multiply transition-opacity duration-700 group-hover:opacity-0" style={{ backgroundColor: tint, opacity: 0.45 }} />
                      </>
                    ) : (
                      <AeiPattern color="#FFFFFF" opacity={0.18} id={`cat-${course.id}`} />
                    )}
                    <AeiShape kind={SHAPES[i % 3]} className="absolute -bottom-6 -right-6 h-24 w-24 transition-transform duration-700 group-hover:rotate-45" color="#FFFFFF" strokeWidth={2} />
                    <div className="absolute left-4 top-4 flex gap-2">
                      <span className="rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider text-white shadow" style={{ backgroundColor: course.is_paid ? AEI.orange : AEI.purple }}>
                        {course.is_paid ? (course.price_amd ? `${course.price_amd.toLocaleString("en-US")} ֏` : tx("paid")) : tx("free")}
                      </span>
                      <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-bold text-[#272626]">
                        {course.language === "en" ? tx("langEn") : tx("langHy")}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col p-6">
                    <h2 className="text-xl font-black leading-snug">{course.title}</h2>
                    {course.description && (
                      <p className="mt-2 line-clamp-2 flex-1 text-sm leading-relaxed text-[#272626]/60">{course.description}</p>
                    )}
                    <p className="mt-6 text-sm font-black uppercase tracking-wider" style={{ color: AEI.purple }}>{tx("viewCourse")}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      <SiteFooter lang={uiLang} texts={texts} />
    </div>
  );
}
