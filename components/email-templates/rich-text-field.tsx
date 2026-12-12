"use client";

import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";

/**
 * Rich text for an email `text` block (ADR-0015). Only what an email can carry:
 * bold, italic, underline, strike, links, colour, lists. The server cleans the HTML
 * again on save and on send, so this is a convenience, not the safety boundary.
 */
export function RichTextField({
  value,
  onChange,
  variables,
}: {
  value: string;
  onChange: (html: string) => void;
  variables: { token: string; label: string }[];
}) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        code: false,
        horizontalRule: false,
        link: { openOnClick: false, autolink: true, protocols: ["mailto"], HTMLAttributes: { target: null, rel: null } },
      }),
      TextStyle,
      Color,
    ],
    content: value,
    immediatelyRender: false,
    editorProps: { attributes: { class: "prose prose-sm max-w-none min-h-[90px] px-3 py-2 focus:outline-none", "aria-label": "Text" } },
    onUpdate: ({ editor: e }) => onChange(e.getHTML()),
  });

  if (!editor) return <div className="min-h-[120px] rounded-lg border bg-gray-50" />;

  const btn = (active: boolean) =>
    `rounded px-2 py-1 text-xs font-medium ${active ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-100"}`;

  const setLink = () => {
    const prev = (editor.getAttributes("link").href as string | undefined) ?? "https://";
    const href = window.prompt("Link address (https://… or mailto:…). Use {link} for the recipient's own link.", prev);
    if (href === null) return;
    if (!href.trim()) editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: href.trim() }).run();
  };

  return (
    <div className="rounded-lg border bg-white">
      <div className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5">
        <button type="button" className={btn(editor.isActive("bold"))} onClick={() => editor.chain().focus().toggleBold().run()} aria-label="Bold"><b>B</b></button>
        <button type="button" className={btn(editor.isActive("italic"))} onClick={() => editor.chain().focus().toggleItalic().run()} aria-label="Italic"><i>I</i></button>
        <button type="button" className={btn(editor.isActive("underline"))} onClick={() => editor.chain().focus().toggleUnderline().run()} aria-label="Underline"><u>U</u></button>
        <button type="button" className={btn(editor.isActive("strike"))} onClick={() => editor.chain().focus().toggleStrike().run()} aria-label="Strikethrough"><s>S</s></button>
        <span className="mx-1 h-4 w-px bg-gray-200" />
        <button type="button" className={btn(editor.isActive("bulletList"))} onClick={() => editor.chain().focus().toggleBulletList().run()} aria-label="Bulleted list">• List</button>
        <button type="button" className={btn(editor.isActive("orderedList"))} onClick={() => editor.chain().focus().toggleOrderedList().run()} aria-label="Numbered list">1. List</button>
        <button type="button" className={btn(editor.isActive("link"))} onClick={setLink} aria-label="Link">Link</button>
        <label className="flex items-center gap-1 rounded px-1 text-xs text-gray-700" title="Text colour">
          <span>Colour</span>
          <input
            type="color"
            className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
            value={(editor.getAttributes("textStyle").color as string | undefined) ?? "#374151"}
            onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
            aria-label="Text colour"
          />
        </label>
        <button type="button" className={btn(false)} onClick={() => editor.chain().focus().unsetColor().run()}>Clear colour</button>
      </div>
      <EditorContent editor={editor} />
      <div className="flex flex-wrap gap-1 border-t px-2 py-1.5">
        <span className="text-[11px] text-gray-500">Insert:</span>
        {variables.map((v) => (
          <button
            key={v.token}
            type="button"
            className="rounded bg-orange-50 px-1.5 py-0.5 text-[11px] font-medium text-orange-700 hover:bg-orange-100"
            onClick={() => editor.chain().focus().insertContent(`{${v.token}}`).run()}
            title={v.label}
          >
            {`{${v.token}}`}
          </button>
        ))}
      </div>
    </div>
  );
}
