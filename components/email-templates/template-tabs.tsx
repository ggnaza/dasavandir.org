"use client";

import { useState } from "react";
import type { TemplateKind } from "@/lib/email-template";
import { TemplateEditor } from "./template-editor";

/** Switch between the editable emails of one scope (global or one course). */
export function TemplateTabs({ tabs, courseId = null }: { tabs: { kind: TemplateKind; label: string; note: string }[]; courseId?: string | null }) {
  const [active, setActive] = useState(tabs[0].kind);
  const [dirty, setDirty] = useState(false);
  const tab = tabs.find((t) => t.kind === active)!;
  return (
    <div>
      <div className="mb-4 flex gap-1 border-b" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.kind}
            type="button"
            role="tab"
            aria-selected={t.kind === active}
            onClick={() => {
              if (t.kind === active) return;
              if (dirty && !window.confirm("You have unsaved changes to this email. Leave without saving?")) return;
              setDirty(false);
              setActive(t.kind);
            }}
            className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${t.kind === active ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:text-gray-700"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <TemplateEditor key={`${active}-${courseId ?? "global"}`} kind={active} courseId={courseId} intro={<p className="text-sm text-gray-600">{tab.note}</p>} onDirtyChange={setDirty} />
    </div>
  );
}
