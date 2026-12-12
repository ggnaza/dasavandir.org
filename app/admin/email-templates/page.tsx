import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { TemplateTabs } from "@/components/email-templates/template-tabs";

export const dynamic = "force-dynamic";

/** Admin: the platform-wide course invitation emails (ADR-0015). Courses can override them. */
export default async function EmailTemplatesPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/auth/login");
  // Own role via the service role (CLAUDE.md: RLS on profiles).
  const { data: profile } = await createAdminClient().from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") redirect("/admin");

  return (
    <div className="max-w-6xl">
      <h1 className="text-2xl font-bold">Invitation emails</h1>
      <p className="mb-6 mt-1 text-sm text-gray-500">
        The default emails for every course. A course can have its own version (course → Learners → Invitation email).
        The attestation test invitation is edited in{" "}
        <Link href="/attestation/manage" className="text-orange-700 underline">Attestation → Manage</Link>.
      </p>
      <TemplateTabs
        tabs={[
          { kind: "course_invite", label: "Course invitation", note: "Sent when someone without an account is invited to a course. {link} is the sign-up page; they're enrolled when they sign up with this email." },
          { kind: "course_enrolled", label: "Enrolled in a course", note: "Sent when an admin enrolls existing users in a course. {link} opens the course." },
        ]}
      />
    </div>
  );
}
