// Server-only: uses the service-role admin client. Never import into a client component.
import { createAdminClient } from "@/lib/supabase/admin";
import type { CoursePreview } from "./course-preview";

/**
 * Every course the public storefront may show: published, public or paid, not archived.
 * Same filter as the public catalog (app/courses/page.tsx) — private / internal courses
 * are invite-only and must never appear on the landing page.
 */
export async function listPublicCourses(): Promise<CoursePreview[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("courses")
    .select("id, title, description, cover_image_url, is_paid, price_amd, language, category, course_type")
    .eq("published", true)
    .in("access_type", ["public", "paid"])
    .neq("status", "archived")
    .order("created_at", { ascending: false });

  return (data ?? [])
    .filter((c) => c.course_type !== "internal")
    .map((c) => ({
      id: c.id as string,
      title: (c.title as string) ?? "",
      description: (c.description as string | null) ?? null,
      cover_image_url: (c.cover_image_url as string | null) ?? null,
      is_paid: !!c.is_paid,
      price_amd: (c.price_amd as number | null) ?? null,
      language: (c.language as string | null) ?? null,
      category: (c.category as string | null) ?? null,
    }));
}
