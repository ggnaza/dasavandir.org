import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { listPages, listMenu } from "@/lib/landing/store";
import { PagesAdmin, type PageSummary } from "@/components/admin/landing/pages-admin";
import { MenuManager } from "@/components/admin/landing/menu-manager";
import { SiteTextsEditor } from "@/components/admin/landing/site-texts-editor";
import { getSiteTexts } from "@/lib/landing/site-texts-store";

export const dynamic = "force-dynamic";

export default async function AdminPagesIndex() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");
  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") redirect("/admin");

  const [pages, menu, siteTexts] = await Promise.all([listPages(), listMenu(), getSiteTexts()]);

  const summaries: PageSummary[] = pages.map((p) => ({ slug: p.slug, title: p.title, status: p.status, is_system: p.is_system }));
  // The `home` page renders from defaults until first save — always show it.
  if (!summaries.some((s) => s.slug === "home")) {
    summaries.unshift({ slug: "home", title: { en: "Home", hy: "Գլխավոր" }, status: "published", is_system: true });
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Website</h1>
        <div className="mt-2 flex gap-4 text-sm">
          <a href="/admin/pages/home" className="font-medium text-[#7000E3] hover:underline">Edit homepage →</a>
          <a href="#menu" className="text-gray-600 hover:underline">Menu &amp; footer links</a>
          <a href="#site-texts" className="text-gray-600 hover:underline">Site texts</a>
        </div>
        <p className="mt-1 text-sm text-gray-500">Edit the public homepage (texts, photos, featured courses), add pages, manage the menu, and edit the site-wide texts.</p>
      </div>

      <PagesAdmin pages={summaries} />

      <MenuManager initialItems={menu} />

      <SiteTextsEditor initial={siteTexts} />
    </div>
  );
}
