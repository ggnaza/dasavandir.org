"use client";

import { useState } from "react";
import { TemplateEditor } from "@/components/email-templates/template-editor";

/** Managers: the email teachers get when invited to tests (ADR-0015). Collapsed by default. */
export function InviteEmailPanel() {
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-xl border bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Invitation email</h2>
          <p className="text-sm text-gray-500">What teachers receive when you invite them. Applies to single and bulk invites.</p>
        </div>
        <button type="button" onClick={() => setOpen((o) => !o)} className="rounded-lg border px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50" aria-expanded={open}>
          {open ? "Close" : "Customize"}
        </button>
      </div>
      {open && (
        <div className="mt-4">
          <TemplateEditor
            kind="attestation_invite"
            intro={
              <p className="text-sm text-gray-600">
                Blocks can be shown to everyone, only to teachers without an account (their {"{link}"} creates a password), or only
                to teachers who already have one (their {"{link}"} opens the tests). The test list block shows each teacher&apos;s own tests and time limits.
              </p>
            }
          />
        </div>
      )}
    </section>
  );
}
