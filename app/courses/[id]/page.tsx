import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { EnrollButton } from "./enroll-button";
import { ModuleList } from "./module-list";
import { cookies } from "next/headers";
import { getLang } from "@/lib/i18n";
import { getSiteTexts } from "@/lib/landing/site-texts-store";
import { st } from "@/lib/landing/site-texts";
import { Rich, plain } from "@/components/landing/rich";
import { SiteHeader, SiteFooter, HeaderCta, headerLinkCls } from "@/components/landing/site-header";
import { AEI, AeiMark, AeiPattern, AeiShape } from "@/components/landing/brand";

export const dynamic = "force-dynamic";

export default async function CourseDetailPage({ params }: { params: { id: string } }) {
  const admin = createAdminClient();
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: course }, { data: lessons }] = await Promise.all([
    admin.from("courses").select("*").eq("id", params.id).eq("published", true).single(),
    admin
      .from("lessons")
      .select("id, title, order, what_you_learn, skills, duration_seconds")
      .eq("course_id", params.id)
      .order("order"),
  ]);

  if (!course) notFound();

  // Private and internal courses are not publicly accessible — invite-only
  if (course.access_type === "private" || course.course_type === "internal") notFound();

  let isEnrolled = false;
  if (user) {
    const { data: enrollment } = await admin
      .from("enrollments")
      .select("id")
      .eq("user_id", user.id)
      .eq("course_id", params.id)
      .single();
    isEnrolled = !!enrollment;
  }

  const lessonCount = lessons?.length ?? 0;
  const outcomes: string[] = course.outcomes ?? [];

  const displayHours = (() => {
    if (course.hours_to_complete) return `${course.hours_to_complete} hr`;
    const totalSeconds = (lessons ?? []).reduce((sum, l) => sum + (l.duration_seconds ?? 0), 0);
    if (!totalSeconds) return null;
    const h = Math.floor(totalSeconds / 3600);
    const m = Math.round((totalSeconds % 3600) / 60);
    if (h === 0) return `${m} min`;
    if (m === 0) return `${h} hr`;
    return `${h} hr ${m} min`;
  })();

  const lang = getLang(cookies().get("lang")?.value);
  const texts = await getSiteTexts();
  const tx = (k: string) => plain(st(texts, k, lang));
  const price = course.is_paid ? (course.price_amd ? `${course.price_amd.toLocaleString("en-US")} ֏` : tx("paid")) : tx("free");
  // "modules" for many, "module" for one (English); Armenian keeps the same word after numbers.
  const modulesWord = (n: number) => { const w = tx("modules"); return lang === "en" && n === 1 && w.endsWith("s") ? w.slice(0, -1) : w; };
  const langLabel = course.language === "hy" ? tx("langHy") : tx("langEn");
  const cardCls = "rounded-[28px] bg-white ring-1 ring-black/5";

  return (
    <div className={`min-h-screen bg-[#F2F2F2] font-body text-[#272626] ${lang === "hy" ? "aei-hy" : ""}`}>
      <SiteHeader lang={lang}>
        <Link href={user ? "/learn" : "/courses"} className={headerLinkCls()}>{tx("backToCourses")}</Link>
        {!user && <HeaderCta href={`/auth/signup?next=/courses/${course.id}`} label={tx("getStarted")} />}
      </SiteHeader>

      {/* Hero */}
      <div className="relative overflow-hidden bg-[#272626]">
        {course.cover_image_url && (
          <>
            <img src={course.cover_image_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-60 grayscale" />
            <div className="absolute inset-0 mix-blend-multiply" style={{ backgroundColor: AEI.purple, opacity: 0.6 }} />
            <div className="absolute inset-0 bg-gradient-to-t from-[#272626] via-[#272626]/40 to-transparent" />
          </>
        )}
        {!course.cover_image_url && <AeiPattern color="#FFFFFF" opacity={0.06} id="course-hero-pattern" />}
        <AeiShape kind="hex" className="pointer-events-none absolute -right-16 -top-10 h-80 w-80 opacity-30" color={AEI.orange} strokeWidth={2} />
        <div className="relative mx-auto max-w-7xl px-6 pb-14 pt-20 lg:pr-[26rem]">
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <span className="rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider text-white" style={{ backgroundColor: course.is_paid ? AEI.orange : AEI.purple }}>{price}</span>
            {course.category && <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white/85 ring-1 ring-white/15">{course.category}</span>}
            {course.language && (
              <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white/85 ring-1 ring-white/15">
                {langLabel}
              </span>
            )}
          </div>
          <h1 className="text-4xl font-black leading-tight text-white sm:text-5xl">{course.title}</h1>
          {course.description && <p className="mt-5 max-w-2xl text-lg leading-relaxed text-white/75">{course.description}</p>}
          <div className="mt-6 flex flex-wrap gap-6 text-sm font-bold uppercase tracking-wider text-white/70">
            {lessonCount > 0 && <span>{lessonCount} {modulesWord(lessonCount)}</span>}
            {displayHours && <span>⏱ {displayHours}</span>}
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-6 py-10 lg:flex lg:items-start lg:gap-10">
        <div className="min-w-0 flex-1">
          {outcomes.length > 0 && (
            <div className={`${cardCls} mb-6 p-8`}>
              <h2 className="font-display text-4xl uppercase leading-none"><Rich text={st(texts, "outcomesTitle", lang)} /></h2>
              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {outcomes.map((outcome, i) => (
                  <div key={i} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-black text-white" style={{ backgroundColor: i % 2 ? AEI.orange : AEI.purple }}>✓</span>
                    <span className="text-sm leading-relaxed text-[#272626]/80">{outcome}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {lessons && lessons.length > 0 && (
            <div className={`${cardCls} mb-6 overflow-hidden`}>
              <div className="border-b px-8 py-6">
                <h2 className="font-display text-4xl uppercase leading-none"><Rich text={st(texts, "modulesTitle", lang)} /></h2>
                <p className="mt-1 text-sm text-[#272626]/55">{lessonCount} {modulesWord(lessonCount)}</p>
              </div>
              <ModuleList lessons={lessons} courseId={course.id} isEnrolled={isEnrolled} />
            </div>
          )}
        </div>

        {/* Sticky purchase card — overlaps the hero on desktop */}
        <aside className="mt-6 w-full shrink-0 lg:sticky lg:top-24 lg:-mt-64 lg:w-[22rem]">
          <div className="relative overflow-hidden rounded-[28px] bg-white p-7 shadow-[0_40px_80px_-30px_rgba(39,38,38,.45)] ring-1 ring-black/5">
            <AeiMark className="mb-5 h-5 w-auto" color={AEI.purple} strokeWidth={9} />
            <p className="font-display text-6xl leading-none" style={{ color: course.is_paid ? AEI.ink : AEI.purple }}>{price}</p>
            <p className="mt-1 text-xs font-bold uppercase tracking-wider text-[#272626]/50">{course.is_paid ? tx("oneTime") : tx("freeForever")}</p>

            <div className="mt-6">
              {user ? (
                isEnrolled ? (
                  <Link
                    href={`/learn/courses/${course.id}`}
                    className="block w-full rounded-full px-6 py-4 text-center text-sm font-black uppercase tracking-wider text-white transition-colors hover:bg-[#EF5F10]"
                    style={{ backgroundColor: AEI.purple }}
                  >{tx("continueLearning")}</Link>
                ) : (
                  <EnrollButton courseId={course.id} isPaid={!!course.is_paid} label={course.is_paid ? tx("enrollPaid") : tx("enrollFree")} />
                )
              ) : (
                <div className="space-y-3">
                  <Link
                    href={`/auth/signup?next=/courses/${course.id}`}
                    className="block w-full rounded-full px-6 py-4 text-center text-sm font-black uppercase tracking-wider text-white shadow-[0_12px_30px_-10px_rgba(112,0,227,.7)] transition-all hover:-translate-y-0.5 hover:bg-[#EF5F10]"
                    style={{ backgroundColor: AEI.purple }}
                  >
                    {course.is_paid ? tx("enrollPaid") : tx("enrollFree")}
                  </Link>
                  <p className="text-center text-xs text-[#272626]/50">
                    <Rich text={st(texts, "createAccountHint", lang)} />{" "}
                    <Link href={`/auth/login?next=/courses/${course.id}`} className="font-bold underline hover:text-[#7000E3]">{tx("signInLink")}</Link>
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 space-y-3 border-t pt-5 text-sm text-[#272626]/70">
              {lessonCount > 0 && <div className="flex items-center gap-3"><AeiShape kind="circle" className="h-4 w-4" color={AEI.purple} strokeWidth={3} /> {lessonCount} {modulesWord(lessonCount)}</div>}
              {displayHours && <div className="flex items-center gap-3"><AeiShape kind="square" className="h-4 w-4" color={AEI.orange} strokeWidth={3} /> {displayHours} {tx("toComplete")}</div>}
              {course.language && <div className="flex items-center gap-3"><AeiShape kind="hex" className="h-4 w-4" color={AEI.purple} strokeWidth={3} /> {langLabel}</div>}
              <div className="flex items-center gap-3"><AeiShape kind="circle" className="h-4 w-4" color={AEI.orange} strokeWidth={3} /> <Rich text={st(texts, "perkTutor", lang)} /></div>
            </div>
          </div>
        </aside>
      </div>

      <SiteFooter lang={lang} texts={texts} />
    </div>
  );
}
