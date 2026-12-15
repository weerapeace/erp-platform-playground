"use client";

// ============================================================
// RichTextEditor — กล่องข้อความจัดรูปแบบ (ของกลาง, Tiptap)
// bullet / หัวข้อ / ตัวหนา-เอียง-ขีดเส้นใต้ / ฟอนต์ / ขนาด / สี / ตาราง / รูป (วาง/ลาก → อัปโหลด)
// เก็บเป็น HTML string · ใช้ช่องไหนก็ได้ทั้งระบบ
// ใช้: <RichTextEditor value={html} onChange={setHtml} onUploadImage={fn} />
// แถบตัวหนา/เอียง/ขีด/ขนาด/สี/ไฮไลต์/ลิงก์ = ของกลาง components/text-format-bar (หน้าตาเดียวกับกระดาน · 2026-11-22) ผ่าน tiptapTextAdapter
// โน้ตสั้น: toolbar="basic" (หนา/เอียง/ธรรมดา/bullet/ลำดับเลข) + onBlur (บันทึกเองตอนคลิกออก) — ข้อความเดิมที่เป็นตัวหนังสือล้วนแปลงด้วย lib/rich-note
// ============================================================

import { useEditor, EditorContent, type Editor, ReactNodeViewRenderer, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import { FontFamily } from "@tiptap/extension-font-family";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import { Table } from "@tiptap/extension-table";
import { TableRow } from "@tiptap/extension-table-row";
import { TableHeader } from "@tiptap/extension-table-header";
import { TableCell } from "@tiptap/extension-table-cell";
import { Mark } from "@tiptap/core";
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { TextFormatBar, applyTextShortcut, useLinkRequest, type TextFormatAdapter } from "@/components/text-format-bar";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";

// ---- รูปย่อ-ขยายได้: ลากมุมขวาล่าง + กว้างจำได้ (width attribute) ----
function ImageNodeView({ node, updateAttributes, selected, editor }: NodeViewProps) {
  const imgRef = useRef<HTMLImageElement>(null);
  const startResize = (e: ReactMouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    const startX = e.clientX; const startW = imgRef.current?.offsetWidth ?? 200;
    const onMove = (ev: MouseEvent) => updateAttributes({ width: `${Math.max(40, Math.round(startW + (ev.clientX - startX)))}px` });
    const onUp = () => { document.removeEventListener("mousemove", onMove); document.removeEventListener("mouseup", onUp); };
    document.addEventListener("mousemove", onMove); document.addEventListener("mouseup", onUp);
  };
  return (
    <NodeViewWrapper as="span" className="inline-block relative leading-none" style={{ width: (node.attrs.width as string) || "auto", maxWidth: "100%" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={imgRef} src={node.attrs.src as string} alt="" draggable={false}
        className={`block max-w-full rounded ${selected ? "ring-2 ring-blue-400" : ""}`} style={{ width: "100%" }} />
      {editor.isEditable && selected && (
        <span onMouseDown={startResize} title={tr("ลากเพื่อย่อ/ขยาย", "Drag to resize")}
          className="absolute right-0 bottom-0 w-3.5 h-3.5 -mr-1 -mb-1 bg-blue-500 border-2 border-white rounded-sm cursor-nwse-resize" />
      )}
    </NodeViewWrapper>
  );
}
const ResizableImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => el.style.width || el.getAttribute("width") || null,
        renderHTML: (attrs: { width?: string }) => (attrs.width ? { style: `width:${attrs.width}` } : {}),
      },
    };
  },
  addNodeView() { return ReactNodeViewRenderer(ImageNodeView); },
});

// ---- FontSize: mark ตั้งขนาดตัวอักษร (ต่อจาก textStyle) ----
const FontSize = Mark.create({
  name: "fontSize",
  addOptions() { return { types: ["textStyle"] }; },
  addGlobalAttributes() {
    return [{
      types: ["textStyle"],
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (el: HTMLElement) => el.style.fontSize || null,
          renderHTML: (attrs: { fontSize?: string }) => (attrs.fontSize ? { style: `font-size:${attrs.fontSize}` } : {}),
        },
      },
    }];
  },
});

// ---- BackgroundColor: ไฮไลต์ (ต่อจาก textStyle เหมือน FontSize) ----
const BackgroundColor = Mark.create({
  name: "backgroundColor",
  addOptions() { return { types: ["textStyle"] }; },
  addGlobalAttributes() {
    return [{
      types: ["textStyle"],
      attributes: {
        backgroundColor: {
          default: null,
          parseHTML: (el: HTMLElement) => el.style.backgroundColor || null,
          renderHTML: (attrs: { backgroundColor?: string }) => (attrs.backgroundColor ? { style: `background-color:${attrs.backgroundColor}` } : {}),
        },
      },
    }];
  },
});

/** ตัวสั่งงานของแถบจัดข้อความกลาง สำหรับตัวแก้ Tiptap (ไม่มีจัดชิด — ซ่อนปุ่ม) */
export function tiptapTextAdapter(editor: Editor): TextFormatAdapter {
  const c = () => editor.chain().focus();
  return {
    run: (cmd) => {
      if (cmd === "bold") c().toggleBold().run();
      else if (cmd === "italic") c().toggleItalic().run();
      else if (cmd === "underline") c().toggleUnderline().run();
      else if (cmd === "strike") c().toggleStrike().run();
      else if (cmd === "list") c().toggleBulletList().run();
      else if (cmd === "clear") c().unsetAllMarks().run();
    },
    active: (cmd) => (cmd === "strike" ? editor.isActive("strike") : cmd === "list" ? editor.isActive("bulletList") : ["bold", "italic", "underline"].includes(cmd) ? editor.isActive(cmd) : false),
    color: (hex) => { c().setColor(hex).run(); },
    highlight: (hex) => { c().setMark("textStyle", { backgroundColor: hex }).run(); },
    size: (px) => { c().setMark("textStyle", { fontSize: `${px}px` }).run(); },
    link: (url) => { if (url) c().extendMarkRange("link").setLink({ href: url }).run(); else c().extendMarkRange("link").unsetLink().run(); },
    currentLink: () => (editor.getAttributes("link").href as string | undefined) ?? null,
    supports: (cmd) => !["alignLeft", "alignCenter", "alignRight"].includes(cmd),
  };
}

const FONTS = ["", "Sarabun", "Tahoma", "Arial", "Times New Roman", "Courier New"];

export function RichTextEditor({
  value, onChange, editable = true, placeholder, onUploadImage, minHeight = 160, toolbar = "full", onBlur, footer,
}: {
  value: string;
  onChange: (html: string) => void;
  editable?: boolean;
  placeholder?: string;
  /** อัปโหลดรูป (วาง/ลาก) → คืน URL ที่จะใส่ในเนื้อหา · ไม่ส่ง = ปิดการแทรกรูป */
  onUploadImage?: (file: File) => Promise<string>;
  minHeight?: number;
  /** "basic" = แถบปุ่มย่อ (หนา / เอียง / ธรรมดา / bullet / ลำดับเลข) สำหรับโน้ตสั้น ๆ */
  toolbar?: "full" | "basic" | "compact";
  /** (เฉพาะ compact) ของที่วางซ้ายของแถบล่างในกล่องเดียวกัน เช่น แถบรูปอ้างอิงเล็ก — ปุ่มจัดรูปแบบอยู่ขวา */
  footer?: ReactNode;
  /** คลิกออกจากกล่อง (เช่น บันทึกอัตโนมัติ) */
  onBlur?: () => void;
}) {
  const onBlurRef = useRef(onBlur); onBlurRef.current = onBlur;
  const t = useT();
  const [linkReq, askLink] = useLinkRequest();
  const askLinkRef = useRef(askLink); askLinkRef.current = askLink;
  const editorRef = useRef<Editor | null>(null);
  const [cLink, setCLink] = useState<string | null>(null);   // compact: ช่องใส่ลิงก์ในแถบล่าง
  const insertFiles = (editor: Editor | null, files: File[]) => {
    if (!onUploadImage || !editor) return;
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) return;
    imgs.forEach(async (f) => {
      try { const url = await onUploadImage(f); editor.chain().focus().setImage({ src: url }).run(); }
      catch { /* parent แจ้ง error เอง */ }
    });
  };

  const editor = useEditor({
    immediatelyRender: false,
    editable,
    extensions: [
      StarterKit,
      Underline,
      TextStyle, FontSize, BackgroundColor, Color, FontFamily,
      ResizableImage.configure({ inline: false, allowBase64: false }),
      Link.configure({ openOnClick: false, autolink: true }),
      Table.configure({ resizable: true }), TableRow, TableHeader, TableCell,
    ],
    content: value || "",
    onUpdate: ({ editor }) => onChange(editor.getHTML()),
    onBlur: () => onBlurRef.current?.(),
    editorProps: {
      // ปุ่มลัดแถบจัดข้อความ (Ctrl+B/I/U ตอนแป้นไทย · Ctrl+K ลิงก์)
      handleKeyDown: (_view, event) => (editorRef.current ? applyTextShortcut(event, tiptapTextAdapter(editorRef.current), () => askLinkRef.current()) : false),
      attributes: { class: "tiptap-content focus:outline-none px-3 py-2", style: `min-height:${minHeight}px` },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (files.some((f) => f.type.startsWith("image/")) && onUploadImage) { insertFiles(editor, files); return true; }
        return false;
      },
      handleDrop: (_view, event) => {
        const files = Array.from((event as DragEvent).dataTransfer?.files ?? []);
        if (files.some((f) => f.type.startsWith("image/")) && onUploadImage) { event.preventDefault(); insertFiles(editor, files); return true; }
        return false;
      },
    },
  });

  // sync ค่าจากภายนอก (เช่นเปิดเอกสารใหม่) — เฉพาะตอนต่างจริง กัน cursor กระโดด
  useEffect(() => {
    if (editor && value !== editor.getHTML()) editor.commands.setContent(value || "", { emitUpdate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, editor]);
  useEffect(() => { editor?.setEditable(editable); }, [editable, editor]);

  editorRef.current = editor;
  if (!editor) return <div className="border border-slate-200 rounded-lg" style={{ minHeight }} />;
  const adapter = tiptapTextAdapter(editor);

  const Btn = ({ on, active, label, title }: { on: () => void; active?: boolean; label: string; title?: string }) => (
    <button type="button" title={title} onMouseDown={(e) => { e.preventDefault(); on(); }}
      className={`h-7 min-w-7 px-1.5 text-sm rounded border ${active ? "bg-blue-100 border-blue-300 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{label}</button>
  );

  // compact = กล่องข้อความเตี้ย + แถบล่าง (ซ้าย = footer · ขวา = ปุ่มจัดรูปแบบไอคอนเล็ก: หัวข้อ · หนา · เอียง · ลิสต์ · ลิงก์)
  if (toolbar === "compact") {
    const cb = (on: () => void, active: boolean, label: ReactNode, title: string) => (
      <button type="button" title={title} aria-label={title} onMouseDown={(e) => { e.preventDefault(); on(); }}
        className={`h-6 min-w-6 px-1 text-[11px] rounded inline-flex items-center justify-center ${active ? "bg-violet-100 text-violet-800" : "text-slate-500 hover:bg-slate-100"}`}>{label}</button>
    );
    const applyLink = () => {
      const href = (cLink ?? "").trim();
      if (!href) editor.chain().focus().extendMarkRange("link").unsetLink().run();
      else editor.chain().focus().extendMarkRange("link").setLink({ href: /^https?:\/\//i.test(href) ? href : `https://${href}` }).run();
      setCLink(null);
    };
    return (
      <div className="border border-slate-200 rounded-lg bg-white focus-within:border-violet-300">
        <div className="relative">
          {placeholder && editor.isEmpty && <span className="pointer-events-none absolute left-3 top-2 text-sm text-slate-400">{placeholder}</span>}
          <EditorContent editor={editor} />
        </div>
        {cLink !== null && editable && (
          <div className="flex gap-1.5 px-2 pb-1.5">
            <input autoFocus value={cLink} onChange={(e) => setCLink(e.target.value)} placeholder="https://…"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyLink(); } if (e.key === "Escape") { e.stopPropagation(); setCLink(null); } }}
              className="flex-1 min-w-0 h-7 rounded border border-slate-200 px-2 text-xs" />
            <button type="button" onClick={applyLink} className="h-7 px-2 rounded bg-violet-600 text-white text-xs">{t("ใส่ลิงก์", "Link")}</button>
            <button type="button" onClick={() => setCLink(null)} className="h-7 px-2 rounded border border-slate-200 text-xs text-slate-500">{t("ยกเลิก", "Cancel")}</button>
          </div>
        )}
        <div className="flex items-center gap-2 border-t border-slate-100 px-2 py-1">
          <div className="min-w-0 flex-1">{footer}</div>
          {editable && (
            <div className="flex shrink-0 items-center gap-0.5">
              {cb(() => editor.chain().focus().toggleHeading({ level: 3 }).run(), editor.isActive("heading"), "H", t("หัวข้อ", "Heading"))}
              {cb(() => editor.chain().focus().toggleBold().run(), editor.isActive("bold"), <b>B</b>, t("ตัวหนา", "Bold"))}
              {cb(() => editor.chain().focus().toggleItalic().run(), editor.isActive("italic"), <i>I</i>, t("ตัวเอียง", "Italic"))}
              {cb(() => editor.chain().focus().toggleBulletList().run(), editor.isActive("bulletList"), <Icon value="i:list" size={12} />, t("ลิสต์", "Bullet list"))}
              {cb(() => editor.chain().focus().toggleOrderedList().run(), editor.isActive("orderedList"), "1.", t("ลำดับเลข", "Numbered list"))}
              {cb(() => setCLink(String(editor.getAttributes("link").href ?? "")), editor.isActive("link"), <Icon value="i:link" size={12} />, t("ลิงก์", "Link"))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (toolbar === "basic") return (
    <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
      {editable && (
        <div className="flex flex-wrap items-center gap-1 px-2 py-1 border-b border-slate-200 bg-slate-50">
          <TextFormatBar t={t} adapter={adapter} dock="never" flat linkRequest={linkReq}
            extra={<Btn on={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive("orderedList")} label="1." title={t("ลำดับเลข", "Numbered list")} />} />
          {placeholder && editor.isEmpty && <span className="ml-1 text-[11px] text-slate-400 truncate">{placeholder}</span>}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );

  return (
    <div className="border border-slate-200 rounded-lg overflow-hidden">
      {editable && (
        <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 border-b border-slate-200 bg-slate-50">
          <TextFormatBar t={t} adapter={adapter} dock="never" flat linkRequest={linkReq} className="!w-auto" />
          <span className="w-px h-5 bg-slate-200 mx-0.5" />
          <Btn on={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive("heading", { level: 1 })} label="H1" />
          <Btn on={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive("heading", { level: 2 })} label="H2" />
          <Btn on={() => editor.chain().focus().toggleOrderedList().run()} active={editor.isActive("orderedList")} label="1." title={t("ลำดับเลข", "Numbered list")} />
          <span className="w-px h-5 bg-slate-200 mx-0.5" />
          <select title={t("ฟอนต์", "Font")} onChange={(e) => e.target.value ? editor.chain().focus().setFontFamily(e.target.value).run() : editor.chain().focus().unsetFontFamily().run()}
            className="h-7 px-1 text-xs border border-slate-200 rounded bg-white">
            {FONTS.map((f) => <option key={f} value={f}>{f || t("ฟอนต์", "Font")}</option>)}
          </select>
          <span className="w-px h-5 bg-slate-200 mx-0.5" />
          <Btn on={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} label="⊞" title={t("แทรกตาราง", "Insert table")} />
          {onUploadImage && <Btn on={() => imgInput(editor, onUploadImage)} label="🖼" title={t("แทรกรูป", "Insert image")} />}
          {editor.isActive("image") && <>
            <span className="text-[11px] text-slate-400">{t("ขนาดรูป:", "Image size:")}</span>
            <Btn on={() => editor.chain().focus().updateAttributes("image", { width: "25%" }).run()} label={t("เล็ก", "S")} />
            <Btn on={() => editor.chain().focus().updateAttributes("image", { width: "50%" }).run()} label={t("กลาง", "M")} />
            <Btn on={() => editor.chain().focus().updateAttributes("image", { width: "75%" }).run()} label={t("ใหญ่", "L")} />
            <Btn on={() => editor.chain().focus().updateAttributes("image", { width: "100%" }).run()} label={t("เต็ม", "Full")} />
          </>}
          {editor.isActive("table") && <>
            <Btn on={() => editor.chain().focus().addColumnAfter().run()} label={t("+คอลัมน์", "+Column")} />
            <Btn on={() => editor.chain().focus().addRowAfter().run()} label={t("+แถว", "+Row")} />
            <Btn on={() => editor.chain().focus().deleteTable().run()} label={t("ลบตาราง", "Delete table")} />
          </>}
        </div>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}

// คลิกปุ่มรูป → เลือกไฟล์ → อัปโหลด → แทรก
function imgInput(editor: Editor | null, upload: (f: File) => Promise<string>) {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = "image/*";
  inp.onchange = async () => {
    const f = inp.files?.[0]; if (!f || !editor) return;
    try { const url = await upload(f); editor.chain().focus().setImage({ src: url }).run(); } catch { /* ignore */ }
  };
  inp.click();
}
