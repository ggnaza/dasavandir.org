"use client";

import type { Lang } from "@/lib/i18n";
import type { Block, Localized, PhotoStyle, PhotoFocus } from "@/lib/landing/blocks";
import type { CoursePreview } from "@/lib/landing/course-preview";
import { LessonContentEditor } from "@/components/lesson-content-editor";
import { AEI_EDUCATORS } from "@/lib/landing/defaults";
import { Field, LocalizedInput, ColorInput, ImageInput, ButtonEditor, TextInput } from "./field-inputs";

type Props = { block: Block; lang: Lang; onChange: (data: Block["data"]) => void; courses?: CoursePreview[] };

const emptyL = (): Localized => ({ en: "", hy: "" });

/** Photo look for a whole section: AEI tint / black & white / colour, and which part of the photo to keep. */
function PhotoOptions({ style, focus, defaultFocus = "center", onChange }: {
  style?: PhotoStyle; focus?: PhotoFocus; defaultFocus?: PhotoFocus;
  onChange: (p: { photoStyle?: PhotoStyle; photoFocus?: PhotoFocus }) => void;
}) {
  const sel = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm";
  return (
    <div className="grid grid-cols-2 gap-2 rounded-lg border border-gray-200 p-3">
      <Field label="Photo style">
        <select className={sel} value={style ?? "tint"} onChange={(e) => onChange({ photoStyle: e.target.value as PhotoStyle, photoFocus: focus })}>
          <option value="tint">AEI style (B&amp;W + colour tint)</option>
          <option value="bw">Black &amp; white</option>
          <option value="color">Full colour</option>
        </select>
      </Field>
      <Field label="Keep this part of the photo">
        <select className={sel} value={focus ?? defaultFocus} onChange={(e) => onChange({ photoStyle: style, photoFocus: e.target.value as PhotoFocus })}>
          <option value="center">Centre</option>
          <option value="top">Top (faces)</option>
          <option value="bottom">Bottom</option>
          <option value="left">Left</option>
          <option value="right">Right</option>
        </select>
      </Field>
    </div>
  );
}

const addBtn = "text-xs font-medium text-brand-600 hover:text-brand-700";
const removeBtn = "text-xs text-red-500 hover:text-red-600";

export function BlockFields({ block, lang, onChange, courses = [] }: Props) {
  switch (block.type) {
    case "hero": {
      const d = block.data;
      return (
        <div className="space-y-3">
          <LocalizedInput label="Eyebrow / tag" value={d.tag} lang={lang} onChange={(tag) => onChange({ ...d, tag })} />
          <LocalizedInput label="Title" value={d.title} lang={lang} onChange={(title) => onChange({ ...d, title })} />
          <LocalizedInput label="Title accent (coloured line)" value={d.titleAccent} lang={lang} onChange={(titleAccent) => onChange({ ...d, titleAccent })} />
          <LocalizedInput label="Description" value={d.desc} lang={lang} multiline onChange={(desc) => onChange({ ...d, desc })} />
          <div className="grid grid-cols-2 gap-2">
            <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
            <ColorInput label="Accent" value={d.accentColor} onChange={(accentColor) => onChange({ ...d, accentColor })} />
          </div>
          <ButtonEditor label="Primary button" value={d.primary} lang={lang} onChange={(primary) => onChange({ ...d, primary })} />
          <ButtonEditor label="Secondary button" value={d.secondary} lang={lang} onChange={(secondary) => onChange({ ...d, secondary })} />
          <LocalizedInput label="Floating badge (optional)" value={d.badge ?? emptyL()} lang={lang} onChange={(badge) => onChange({ ...d, badge })} />
          <div className="rounded-lg border border-gray-200 p-3 space-y-2">
            <p className="text-xs font-semibold text-gray-600">Hero photos — shown in the AEI circle, square and hexagon</p>
            {(["Circle photo", "Square photo", "Hexagon photo"] as const).map((label, i) => (
              <ImageInput
                key={i}
                label={label}
                value={d.images?.[i] ?? ""}
                onChange={(src) => {
                  const images = [0, 1, 2].map((j) => (j === i ? src : d.images?.[j] ?? ""));
                  onChange({ ...d, images });
                }}
              />
            ))}
            <PhotoOptions style={d.photoStyle} focus={d.photoFocus} onChange={(p) => onChange({ ...d, ...p })} />
          </div>
        </div>
      );
    }
    case "stats": {
      const d = block.data;
      const setItem = (i: number, patch: Partial<typeof d.items[number]>) =>
        onChange({ ...d, items: d.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
      return (
        <div className="space-y-3">
          <LocalizedInput label="Heading (optional, e.g. AEI at a glance)" value={d.title ?? emptyL()} lang={lang} onChange={(title) => onChange({ ...d, title })} />
          <LocalizedInput label="Intro text (optional)" value={d.desc ?? emptyL()} lang={lang} multiline onChange={(desc) => onChange({ ...d, desc })} />
          <ButtonEditor label="Button (optional — leave text empty to hide)" value={d.button ?? { label: emptyL(), action: "link", href: "" }} lang={lang} onChange={(button) => onChange({ ...d, button })} />
          <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
          {d.items.map((it, i) => (
            <div key={i} className="rounded-lg border border-gray-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-600">Stat {i + 1}</span>
                <button className={removeBtn} onClick={() => onChange({ ...d, items: d.items.filter((_, j) => j !== i) })}>Remove</button>
              </div>
              <LocalizedInput label="Number" value={it.number} lang={lang} onChange={(number) => setItem(i, { number })} />
              <LocalizedInput label="Label" value={it.label} lang={lang} onChange={(label) => setItem(i, { label })} />
            </div>
          ))}
          {d.items.length < 8 && (
            <button className={addBtn} onClick={() => onChange({ ...d, items: [...d.items, { number: { en: "", hy: "" }, label: { en: "", hy: "" } }] })}>+ Add stat</button>
          )}
        </div>
      );
    }
    case "features": {
      const d = block.data;
      const setCard = (i: number, patch: Partial<typeof d.cards[number]>) =>
        onChange({ ...d, cards: d.cards.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
      return (
        <div className="space-y-3">
          <LocalizedInput label="Section title" value={d.title} lang={lang} onChange={(title) => onChange({ ...d, title })} />
          <LocalizedInput label="Section subtitle" value={d.subtitle} lang={lang} onChange={(subtitle) => onChange({ ...d, subtitle })} />
          <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
          {d.cards.map((c, i) => (
            <div key={i} className="rounded-lg border border-gray-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-600">Card {i + 1}</span>
                <button className={removeBtn} onClick={() => onChange({ ...d, cards: d.cards.filter((_, j) => j !== i) })}>Remove</button>
              </div>
              <div className="grid grid-cols-[70px_1fr] gap-2">
                <Field label="Icon"><TextInput value={c.icon} placeholder="✦" onChange={(icon) => setCard(i, { icon })} /></Field>
                <ColorInput label="Icon colour" value={c.color} onChange={(color) => setCard(i, { color })} />
              </div>
              <LocalizedInput label="Title" value={c.title} lang={lang} onChange={(title) => setCard(i, { title })} />
              <LocalizedInput label="Description" value={c.desc} lang={lang} multiline onChange={(desc) => setCard(i, { desc })} />
            </div>
          ))}
          {d.cards.length < 12 && (
            <button className={addBtn} onClick={() => onChange({ ...d, cards: [...d.cards, { icon: "✦", color: "#EC5328", title: { en: "", hy: "" }, desc: { en: "", hy: "" } }] })}>+ Add card</button>
          )}
        </div>
      );
    }
    case "cta": {
      const d = block.data;
      return (
        <div className="space-y-3">
          <LocalizedInput label="Title" value={d.title} lang={lang} onChange={(title) => onChange({ ...d, title })} />
          <LocalizedInput label="Description" value={d.desc} lang={lang} multiline onChange={(desc) => onChange({ ...d, desc })} />
          <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
          <ButtonEditor label="Button" value={d.button} lang={lang} onChange={(button) => onChange({ ...d, button })} />
        </div>
      );
    }
    case "richtext": {
      const d = block.data;
      return (
        <div className="space-y-3">
          <Field label={`Content · ${lang.toUpperCase()}`}>
            <LessonContentEditor key={`${block.id}-${lang}`} value={d.html[lang]} onChange={(html) => onChange({ ...d, html: { ...d.html, [lang]: html } })} />
          </Field>
          <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
        </div>
      );
    }
    case "image": {
      const d = block.data;
      return (
        <div className="space-y-3">
          <ImageInput label="Image" value={d.src} onChange={(src) => onChange({ ...d, src })} />
          <LocalizedInput label="Alt text" value={d.alt} lang={lang} onChange={(alt) => onChange({ ...d, alt })} />
          <LocalizedInput label="Caption" value={d.caption} lang={lang} onChange={(caption) => onChange({ ...d, caption })} />
          <Field label="Width">
            <select
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
              value={d.width}
              onChange={(e) => onChange({ ...d, width: e.target.value as "full" | "contained" })}
            >
              <option value="contained">Contained</option>
              <option value="full">Full width</option>
            </select>
          </Field>
        </div>
      );
    }
    case "marquee": {
      const d = block.data;
      return (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
            <ColorInput label="Text colour" value={d.textColor} onChange={(textColor) => onChange({ ...d, textColor })} />
          </div>
          {d.items.map((it, i) => (
            <div key={i} className="flex items-end gap-2">
              <div className="flex-1"><LocalizedInput label={`Phrase ${i + 1}`} value={it} lang={lang} onChange={(v) => onChange({ ...d, items: d.items.map((x, j) => (j === i ? v : x)) })} /></div>
              <button className={`${removeBtn} pb-2`} onClick={() => onChange({ ...d, items: d.items.filter((_, j) => j !== i) })}>Remove</button>
            </div>
          ))}
          {d.items.length < 12 && <button className={addBtn} onClick={() => onChange({ ...d, items: [...d.items, emptyL()] })}>+ Add phrase</button>}
        </div>
      );
    }
    case "steps": {
      const d = block.data;
      const setItem = (i: number, patch: Partial<typeof d.items[number]>) =>
        onChange({ ...d, items: d.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });
      return (
        <div className="space-y-3">
          <LocalizedInput label="Section title" value={d.title} lang={lang} onChange={(title) => onChange({ ...d, title })} />
          <LocalizedInput label="Section subtitle" value={d.subtitle} lang={lang} onChange={(subtitle) => onChange({ ...d, subtitle })} />
          <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
          {d.items.map((it, i) => (
            <div key={i} className="rounded-lg border border-gray-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-600">Step {i + 1}</span>
                <button className={removeBtn} onClick={() => onChange({ ...d, items: d.items.filter((_, j) => j !== i) })}>Remove</button>
              </div>
              <LocalizedInput label="Title" value={it.title} lang={lang} onChange={(title) => setItem(i, { title })} />
              <LocalizedInput label="Description" value={it.desc} lang={lang} multiline onChange={(desc) => setItem(i, { desc })} />
            </div>
          ))}
          {d.items.length < 6 && <button className={addBtn} onClick={() => onChange({ ...d, items: [...d.items, { title: emptyL(), desc: emptyL() }] })}>+ Add step</button>}
        </div>
      );
    }
    case "about": {
      const d = block.data;
      const setP = (i: number, patch: Partial<typeof d.pillars[number]>) =>
        onChange({ ...d, pillars: d.pillars.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
      return (
        <div className="space-y-3">
          <LocalizedInput label="Small label above title" value={d.eyebrow} lang={lang} onChange={(eyebrow) => onChange({ ...d, eyebrow })} />
          <LocalizedInput label="Title" value={d.title} lang={lang} onChange={(title) => onChange({ ...d, title })} />
          <LocalizedInput label="Title accent (purple line)" value={d.titleAccent} lang={lang} onChange={(titleAccent) => onChange({ ...d, titleAccent })} />
          <LocalizedInput label="Description" value={d.desc} lang={lang} multiline onChange={(desc) => onChange({ ...d, desc })} />
          <ImageInput label="Photo" value={d.image} onChange={(image) => onChange({ ...d, image })} />
          <PhotoOptions style={d.photoStyle} focus={d.photoFocus} onChange={(p) => onChange({ ...d, ...p })} />
          <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
          {d.pillars.map((p, i) => (
            <div key={i} className="rounded-lg border border-gray-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-600">Pillar {i + 1}</span>
                <button className={removeBtn} onClick={() => onChange({ ...d, pillars: d.pillars.filter((_, j) => j !== i) })}>Remove</button>
              </div>
              <LocalizedInput label="Title" value={p.title} lang={lang} onChange={(title) => setP(i, { title })} />
              <LocalizedInput label="Description" value={p.desc} lang={lang} multiline onChange={(desc) => setP(i, { desc })} />
            </div>
          ))}
          {d.pillars.length < 6 && <button className={addBtn} onClick={() => onChange({ ...d, pillars: [...d.pillars, { title: emptyL(), desc: emptyL() }] })}>+ Add pillar</button>}
        </div>
      );
    }
    case "people": {
      const d = block.data;
      const setPerson = (i: number, patch: Partial<typeof d.people[number]>) =>
        onChange({ ...d, people: d.people.map((p, j) => (j === i ? { ...p, ...patch } : p)) });
      const movePerson = (i: number, dir: -1 | 1) => {
        const j = i + dir;
        if (j < 0 || j >= d.people.length) return;
        const next = [...d.people];
        [next[i], next[j]] = [next[j], next[i]];
        onChange({ ...d, people: next });
      };
      return (
        <div className="space-y-3">
          <LocalizedInput label="Section title" value={d.title} lang={lang} onChange={(title) => onChange({ ...d, title })} />
          <LocalizedInput label="Section subtitle" value={d.subtitle} lang={lang} multiline onChange={(subtitle) => onChange({ ...d, subtitle })} />
          <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
          <PhotoOptions style={d.photoStyle} focus={d.photoFocus} defaultFocus="top" onChange={(p) => onChange({ ...d, ...p })} />
          <button
            className="w-full rounded-lg border border-[#7000E3]/30 px-3 py-2 text-sm font-medium text-[#7000E3] hover:bg-[#7000E3]/5"
            onClick={() => {
              if (d.people.length && !window.confirm("Replace the people below with the 10 AEI educators (names, titles and photos)? Click Save afterwards.")) return;
              onChange({ ...d, people: AEI_EDUCATORS.map((p) => ({ ...p, name: { ...p.name }, role: { ...p.role }, bio: { ...p.bio } })) });
            }}
          >
            ↺ Load AEI educators (names, titles, photos)
          </button>
          {d.people.map((p, i) => (
            <div key={i} className="rounded-lg border border-gray-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-gray-600">Person {i + 1}</span>
                <span className="flex gap-2">
                  <button className="text-xs text-gray-400 hover:text-gray-700 disabled:opacity-30" disabled={i === 0} onClick={() => movePerson(i, -1)}>↑</button>
                  <button className="text-xs text-gray-400 hover:text-gray-700 disabled:opacity-30" disabled={i === d.people.length - 1} onClick={() => movePerson(i, 1)}>↓</button>
                  <button className={removeBtn} onClick={() => onChange({ ...d, people: d.people.filter((_, j) => j !== i) })}>Remove</button>
                </span>
              </div>
              <ImageInput label="Photo" value={p.photo} onChange={(photo) => setPerson(i, { photo })} />
              <LocalizedInput label="Name" value={p.name} lang={lang} onChange={(name) => setPerson(i, { name })} />
              <LocalizedInput label="Role" value={p.role} lang={lang} onChange={(role) => setPerson(i, { role })} />
              <LocalizedInput label="Short bio (optional)" value={p.bio ?? emptyL()} lang={lang} multiline onChange={(bio) => setPerson(i, { bio })} />
            </div>
          ))}
          {d.people.length < 24 && <button className={addBtn} onClick={() => onChange({ ...d, people: [...d.people, { name: emptyL(), role: emptyL(), bio: emptyL(), photo: "" }] })}>+ Add person</button>}
        </div>
      );
    }
    case "courses": {
      const d = block.data;
      return (
        <div className="space-y-3">
          <LocalizedInput label="Section title" value={d.title} lang={lang} onChange={(title) => onChange({ ...d, title })} />
          <LocalizedInput label="Section subtitle" value={d.subtitle} lang={lang} multiline onChange={(subtitle) => onChange({ ...d, subtitle })} />
          <LocalizedInput label="Card button text" value={d.cardCta} lang={lang} onChange={(cardCta) => onChange({ ...d, cardCta })} />
          <ColorInput label="Background" value={d.bgColor} onChange={(bgColor) => onChange({ ...d, bgColor })} />
          <PhotoOptions style={d.photoStyle} focus={d.photoFocus} onChange={(p) => onChange({ ...d, ...p })} />
          <CoursePicker value={d.courseIds} limit={d.limit} courses={courses} onChange={(courseIds) => onChange({ ...d, courseIds })} onLimit={(limit) => onChange({ ...d, limit })} />
          <ButtonEditor label="“See all” button" value={d.viewAll} lang={lang} onChange={(viewAll) => onChange({ ...d, viewAll })} />
        </div>
      );
    }
  }
}

/**
 * Choose which courses the "Featured courses" section shows, and in what order.
 * Only published public/paid courses are offered (private/internal are never shown publicly).
 * Leaving the list empty shows the newest courses automatically.
 */
function CoursePicker({
  value, limit, courses, onChange, onLimit,
}: { value: string[]; limit: number; courses: CoursePreview[]; onChange: (ids: string[]) => void; onLimit: (n: number) => void }) {
  const byId = new Map(courses.map((c) => [c.id, c]));
  const selected = value.filter((id) => byId.has(id));
  const missing = value.length - selected.length;
  const available = courses.filter((c) => !value.includes(c.id));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= selected.length) return;
    const next = [...selected];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const price = (c: CoursePreview) => (c.is_paid ? (c.price_amd ? `${c.price_amd.toLocaleString("en-US")} ֏` : "Paid") : "Free");

  return (
    <div className="rounded-lg border border-gray-200 p-3 space-y-3">
      <div>
        <p className="text-xs font-semibold text-gray-600">Courses shown</p>
        <p className="mt-0.5 text-xs text-gray-400">
          Visitors click a card → course preview page → create account → buy / enrol. Only published public &amp; paid courses can be featured.
        </p>
      </div>

      {selected.length === 0 ? (
        <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-500 space-y-2">
          <p>Automatic: showing the newest courses. Pick courses below to choose them yourself.</p>
          <label className="flex items-center gap-2">
            How many:
            <input type="number" min={1} max={12} value={limit} onChange={(e) => onLimit(Math.min(12, Math.max(1, Number(e.target.value) || 1)))} className="w-16 rounded border border-gray-200 px-2 py-1" />
          </label>
        </div>
      ) : (
        <ol className="space-y-1.5">
          {selected.map((id, i) => {
            const c = byId.get(id)!;
            return (
              <li key={id} className="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-2 py-1.5">
                <span className="w-5 text-center text-xs font-bold text-gray-400">{i + 1}</span>
                {c.cover_image_url
                  ? <img src={c.cover_image_url} alt="" className="h-8 w-12 rounded object-cover" />
                  : <span className="h-8 w-12 rounded bg-[#7000E3]" />}
                <span className="flex-1 truncate text-sm text-gray-800">{c.title}</span>
                <span className="text-xs text-gray-500">{price(c)}</span>
                <button title="Move up" onClick={() => move(i, -1)} disabled={i === 0} className="px-1 text-gray-400 hover:text-gray-700 disabled:opacity-30">↑</button>
                <button title="Move down" onClick={() => move(i, 1)} disabled={i === selected.length - 1} className="px-1 text-gray-400 hover:text-gray-700 disabled:opacity-30">↓</button>
                <button title="Remove" onClick={() => onChange(selected.filter((x) => x !== id))} className="px-1 text-red-400 hover:text-red-600">✕</button>
              </li>
            );
          })}
        </ol>
      )}
      {missing > 0 && (
        <p className="text-xs text-amber-600">{missing} picked course{missing > 1 ? "s are" : " is"} no longer published/public and won&apos;t show (remove it or publish it again).</p>
      )}

      {selected.length < 12 && (
        available.length > 0 ? (
          <select
            className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm"
            value=""
            onChange={(e) => { if (e.target.value) onChange([...selected, e.target.value]); }}
          >
            <option value="">+ Add a course…</option>
            {available.map((c) => (
              <option key={c.id} value={c.id}>{c.title} · {price(c)}</option>
            ))}
          </select>
        ) : courses.length === 0 ? (
          <p className="text-xs text-gray-400">No published public or paid courses yet. Publish a course (Access: Public or Paid) to feature it here.</p>
        ) : null
      )}
    </div>
  );
}
