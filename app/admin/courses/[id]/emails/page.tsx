import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { assertCoursePageAccess } from "@/lib/assert-course-page-access";
import { EDITOR_ROLES } from "@/lib/auth/require-role";
import { TemplateTabs } from "@/components/email-templates/template-tabs";

export const dynamic = "force-dynamic";

/** This course's own invitation emails (ADR-0015); without one, the platform default is sent. */
export default async function CourseEmailsPage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");
  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).single();
  if (!(EDITOR_ROLES as readonly string[]).includes(profile?.role ?? "")) redirect("/admin/courses");
  await assertCoursePageAccess(params.id, user.id);
  const { data: course } = await admin.from("courses").select("id, title").eq("id", params.id).single();
  if (!course) notFound();

  return (
    <div className="max-w-6xl">
      <Link href={`/admin/courses/${course.id}/learners`} className="text-sm text-gray-500 hover:text-gray-700">← Back to learners</Link>
      <h1 className="mt-2 text-2xl font-bold">Invitation emails</h1>
      <p className="mb-6 mt-1 text-sm text-gray-500">
        For <span className="font-medium text-gray-700">{course.title}</span>. Saving here gives this course its own version;
        &ldquo;Reset to default&rdquo; goes back to the platform&apos;s email.
      </p>
      <TemplateTabs
        courseId={course.id}
        tabs={[
          { kind: "course_invite", label: "Course invitation", note: "Sent when you invite people who don't have an account yet. {link} is the sign-up page; they're enrolled when they sign up with this email." },
          { kind: "course_enrolled", label: "Enrolled in this course", note: "Sent when an admin enrolls existing users in this course from the learners page. {link} opens the course." },
        ]}
      />
    </div>
  );
}
