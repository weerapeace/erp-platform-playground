"use client";
// ============================================================
// 📝 กล่องบรีฟแบบกะทัดรัด (แบบ C — เจ้าของเลือก 2026-12-15) ของป๊อปเพิ่ม/แก้แผน
//   กล่องข้อความจัดรูปแบบกลาง RichTextEditor (toolbar="compact" สูง ~3 บรรทัด)
//   แถบล่างในกล่องเดียวกัน: ซ้าย = รูปอ้างอิงเล็ก 32px + ลิงก์ + ปุ่ม + (เลือกไฟล์ · ใส่ลิงก์) · วาง Ctrl+V / ลากรูปมาวางที่กล่องได้
//                         ขวา = ปุ่มจัดรูปแบบ (ของ RichTextEditor)
//   กดรูปเล็ก = แถวโน้ตของรูปนั้นโผล่ใต้ข้อความ (กดซ้ำ = ซ่อน) · ดับเบิลคลิก / กดค้าง = เปิดรูปใหญ่ (ImageLightbox)
//   ลากเรียงรูป (เมาส์ · ของกลาง sortable-list) · ลบ = มีปุ่มย้อนกลับ (toast.undo)
//   โน้ตต่อรูป (จุดส้ม = มีโน้ต) — เปิดเมื่อผู้เรียกส่ง notes/onNotes มา
// เก็บ = ช่องเดิมของคอนเทนต์ brief (HTML) · ref_image_keys · ref_links (ผู้เรียกบันทึก)
// ============================================================
import { useRef, useState } from "react";
import { RichTextEditor } from "@/components/rich-text";
import { ImageLightbox } from "@/components/image-lightbox";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { useUploadResize, resizeAndCap } from "@/components/upload-resize";
import { useAuth } from "@/components/auth";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { moveItem, useDragReorder } from "@/components/sortable-list";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { r2ImageUrl } from "@/lib/r2-image";
import type { BriefRefLink } from "../../content/brief-ref-slots";

export const MAX_PLAN_REF_IMAGES = 12;   // ตรงกับเพดานฝั่งเซิร์ฟเวอร์ (api/creative-content/shared.ts)
export const MAX_PLAN_REF_LINKS = 12;

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

export function BriefBox({ html, onHtml, images, onImages, links, onLinks, notes, onNotes, placeholder }: {
  html: string; onHtml: (v: string) => void;
  images: string[]; onImages: (v: string[]) => void;
  links: BriefRefLink[]; onLinks: (v: BriefRefLink[]) => void;
  /** โน้ตสั้นต่อรูป { r2_key: โน้ต } — ไม่ส่ง = ไม่มีโน้ตต่อรูป */
  notes?: Record<string, string>; onNotes?: (v: Record<string, string>) => void;
  placeholder?: string;
}) {
  const t = useT();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  // 🗜 ขนาดรูปตามกฎกลางจุด "รูปอ้างอิงในแผน / บรีฟ" (ค่าเริ่ม ≤600KB · ≤1600px) — แอดมินแก้ที่ /master/storage-rules?tab=image
  const rz = useUploadResize("content_plan_brief", { fallbackPx: 1600 });
  const { can } = useAuth();
  const canSetSize = can("assets.manage" as Parameters<typeof can>[0]);
  const imgsRef = useRef(images); imgsRef.current = images;
  const [up, setUp] = useState<UploadProgressState | null>(null);
  const [menu, setMenu] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkErr, setLinkErr] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);   // รูปที่เปิดแถวโน้ตอยู่
  const [noteEdit, setNoteEdit] = useState<string | null>(null);
  const [lb, setLb] = useState(-1);
  const holdRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdFired = useRef(false);
  const notesOn = !!onNotes;

  const addFiles = async (files: File[]) => {
    const list = files.filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    const room = MAX_PLAN_REF_IMAGES - imgsRef.current.length;
    if (room <= 0) { toast.info(t(`ใส่รูปอ้างอิงได้สูงสุด ${MAX_PLAN_REF_IMAGES} รูป`, `Up to ${MAX_PLAN_REF_IMAGES} reference images`)); return; }
    if (list.length > room) toast.info(t(`เหลือที่ ${room} รูป — ใช้แค่ ${room} รูปแรก`, `Only ${room} left — using the first ${room}`));
    const d = await rz.resolve();
    if (!d) return;
    try {
      const r = await uploadImagesWithDupCheck(list.slice(0, room), {
        folder: "content-brief", existingKeys: imgsRef.current, onProgress: setUp,
        prepare: async (f) => (await resizeAndCap(f, d, "long")).file,
        onError: (_, e) => toast.error(t("อัปโหลดรูปไม่สำเร็จ: ", "Upload failed: ") + e.message),
      });
      const keys = (r?.keys ?? []).filter((k): k is string => typeof k === "string" && !!k && !imgsRef.current.includes(k));
      if (keys.length) onImages([...imgsRef.current, ...keys]);
    } catch (e) { toast.error(t("อัปโหลดรูปไม่สำเร็จ: ", "Upload failed: ") + (e as Error).message); }
    finally { setUp(null); }
  };

  const addLink = () => {
    const s = linkUrl.trim();
    const url = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    if (!/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url)) { setLinkErr(t("ลิงก์ไม่ถูกต้อง — เช่น https://www.tiktok.com/@…", "Invalid link — e.g. https://www.tiktok.com/@…")); return; }
    if (links.some((l) => l.url === url)) { setLinkErr(t("มีลิงก์นี้แล้ว", "This link is already added")); return; }
    if (links.length >= MAX_PLAN_REF_LINKS) { setLinkErr(t(`ใส่ลิงก์ได้สูงสุด ${MAX_PLAN_REF_LINKS}`, `Up to ${MAX_PLAN_REF_LINKS} links`)); return; }
    onLinks([...links, { url }]); setLinkUrl(""); setLinkOpen(false); setLinkErr(null);
  };

  const removeImage = (k: string) => {
    const prevImgs = images, prevNotes = notes;
    onImages(images.filter((x) => x !== k));
    if (notes && onNotes && notes[k]) { const n = { ...notes }; delete n[k]; onNotes(n); }
    if (openKey === k) setOpenKey(null);
    toast.undo(t("เอารูปอ้างอิงออกแล้ว", "Reference image removed"), () => { onImages(prevImgs); if (prevNotes && onNotes) onNotes(prevNotes); }, { label: t("ย้อนกลับ", "Undo") });
  };
  const removeLink = (url: string) => {
    const prev = links;
    onLinks(links.filter((l) => l.url !== url));
    toast.undo(t("เอาลิงก์ออกแล้ว", "Link removed"), () => onLinks(prev), { label: t("ย้อนกลับ", "Undo") });
  };

  const drag = useDragReorder((from, to) => onImages(moveItem(images, from, to)));

  const strip = (
    <div className="flex items-center gap-1 overflow-x-auto">
      {images.map((k, i) => {
        const hasNote = notesOn && !!notes?.[k]?.trim();
        const on = openKey === k;
        return (
          <div key={k} {...drag.rowProps(i)} className={`group relative shrink-0 ${drag.rowCls(i)}`}>
            <button type="button" title={hasNote ? notes![k] : t("กด = โน้ต · ดับเบิลคลิก/กดค้าง = ดูรูปใหญ่", "Click = note · double-click / hold = enlarge")}
              onPointerDown={(e) => {
                if (e.pointerType === "mouse") { drag.handleProps(i).onPointerDown(e); return; }
                holdFired.current = false;
                holdRef.current = setTimeout(() => { holdFired.current = true; setLb(i); }, 500);
              }}
              onPointerUp={() => { if (holdRef.current) clearTimeout(holdRef.current); }}
              onPointerLeave={() => { if (holdRef.current) clearTimeout(holdRef.current); }}
              onClick={() => { if (holdFired.current) { holdFired.current = false; return; } if (notesOn) { setOpenKey(on ? null : k); setNoteEdit(null); } else setLb(i); }}
              onDoubleClick={() => setLb(i)}
              onContextMenu={(e) => e.preventDefault()}
              className={`block h-8 w-8 overflow-hidden rounded-md border ${on ? "border-violet-500 ring-1 ring-violet-400" : "border-slate-200"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r2ImageUrl(k, 120) ?? ""} alt="" draggable={false} className="h-full w-full object-cover" />
            </button>
            {hasNote && <span className="pointer-events-none absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-white bg-orange-500" />}
            <button type="button" onClick={() => removeImage(k)} title={t("เอารูปนี้ออก", "Remove image")} aria-label={t("เอารูปนี้ออก", "Remove image")}
              className="absolute -left-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-white text-rose-600 shadow group-hover:flex"><Icon value="i:x" size={10} /></button>
          </div>
        );
      })}
      {links.map((l) => (
        <span key={l.url} className="group relative inline-flex h-8 max-w-[120px] shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-1.5 text-[10px] text-slate-600">
          <Icon value="i:link" size={11} />
          <a href={l.url} target="_blank" rel="noreferrer" title={l.label ? `${l.label}\n${l.url}` : l.url} className="truncate hover:underline">{l.label || hostOf(l.url)}</a>
          <button type="button" onClick={() => removeLink(l.url)} title={t("เอาลิงก์ออก", "Remove link")} aria-label={t("เอาลิงก์ออก", "Remove link")}
            className="absolute -left-1 -top-1 hidden h-4 w-4 items-center justify-center rounded-full bg-white text-rose-600 shadow group-hover:flex"><Icon value="i:x" size={10} /></button>
        </span>
      ))}
      {up ? <span className="shrink-0 text-[10px]"><UploadProgress {...up} /></span> : (
        <span className="relative shrink-0">
          <button type="button" onClick={() => setMenu((v) => !v)} title={t("เพิ่มรูปอ้างอิง / ลิงก์ (วาง Ctrl+V หรือลากรูปมาวางได้)", "Add a reference image / link (Ctrl+V or drop works too)")}
            aria-label={t("เพิ่มรูปอ้างอิง", "Add reference")}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-400 hover:border-violet-400 hover:text-violet-600"><Icon value="i:plus" size={14} /></button>
          {menu && (
            <div className="absolute bottom-9 left-0 z-20 w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              <button type="button" onClick={() => { setMenu(false); fileRef.current?.click(); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-50"><Icon value="i:photo" />{t("เลือกรูปจากเครื่อง", "Choose images")}</button>
              <button type="button" onClick={() => { setMenu(false); setLinkOpen(true); setLinkErr(null); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-slate-50"><Icon value="i:link" />{t("ใส่ลิงก์ TikTok / Pinterest / IG", "Add a TikTok / Pinterest / IG link")}</button>
              <p className="px-3 pt-1 text-[10px] text-slate-400">{t("หรือวางรูปด้วย Ctrl+V / ลากมาวางที่กล่อง", "Or paste with Ctrl+V / drop onto the box")}</p>
              {canSetSize && (
                <a href="/master/storage-rules?tab=image&spot=content_plan_brief" target="_blank" rel="noopener" onClick={() => setMenu(false)}
                  className="mt-1 flex w-full items-center gap-2 border-t border-slate-100 px-3 pt-1.5 text-left text-[11px] text-slate-500 hover:text-violet-700">
                  <Icon value="i:settings" />{t("ตั้งค่าขนาดรูป", "Image size settings")}{rz.rule.max_kb ? <span className="ml-auto text-slate-400">≤{rz.rule.max_kb}KB</span> : null}
                </a>
              )}
            </div>
          )}
        </span>
      )}
      {images.length === 0 && links.length === 0 && !up && <span className="shrink-0 text-[10px] text-slate-400">{t("รูปอ้างอิง", "References")}</span>}
    </div>
  );

  const openNote = openKey && images.includes(openKey) ? openKey : null;
  return (
    <div
      onPasteCapture={(e) => {
        const files = Array.from(e.clipboardData?.items ?? []).map((it) => it.getAsFile()).filter((f): f is File => !!f && f.type.startsWith("image/"));
        if (files.length) { e.preventDefault(); e.stopPropagation(); void addFiles(files); }
      }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDrop={(e) => { if (e.dataTransfer.files?.length) { e.preventDefault(); e.stopPropagation(); void addFiles(Array.from(e.dataTransfer.files)); } }}>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) void addFiles(Array.from(e.target.files)); e.target.value = ""; }} />
      <RichTextEditor toolbar="compact" value={html} onChange={onHtml} minHeight={66} placeholder={placeholder} footer={strip} />
      {linkOpen && (
        <div className="mt-1.5">
          <div className="flex gap-1.5">
            <input autoFocus value={linkUrl} onChange={(e) => { setLinkUrl(e.target.value); setLinkErr(null); }} placeholder="https://www.tiktok.com/@…"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } if (e.key === "Escape") { e.stopPropagation(); setLinkOpen(false); } }}
              className="flex-1 min-w-0 h-8 rounded-lg border border-slate-200 px-2 text-xs" />
            <button type="button" onClick={addLink} className="h-8 px-3 rounded-lg bg-violet-600 text-xs font-medium text-white hover:bg-violet-700">{t("เพิ่ม", "Add")}</button>
            <button type="button" onClick={() => setLinkOpen(false)} className="h-8 px-2 rounded-lg border border-slate-200 text-xs text-slate-500">{t("ยกเลิก", "Cancel")}</button>
          </div>
          {linkErr && <p className="mt-1 text-[11px] text-rose-600">{linkErr}</p>}
        </div>
      )}
      {notesOn && openNote && (
        <div className="mt-1 flex items-center gap-2 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={r2ImageUrl(openNote, 80) ?? ""} alt="" className="h-5 w-5 shrink-0 rounded object-cover" />
          {noteEdit !== null ? (<>
            <input autoFocus value={noteEdit} maxLength={200} onChange={(e) => setNoteEdit(e.target.value)} placeholder={t("โน้ตสั้น ๆ ของรูปนี้ เช่น ใช้มุมนี้", "Short note, e.g. use this angle")}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); onNotes!({ ...(notes ?? {}), [openNote]: noteEdit.trim() }); setNoteEdit(null); }
                if (e.key === "Escape") { e.stopPropagation(); setNoteEdit(null); }
              }}
              className="flex-1 min-w-0 h-7 rounded border border-amber-200 bg-white px-2 text-xs" />
            <button type="button" onClick={() => { onNotes!({ ...(notes ?? {}), [openNote]: noteEdit.trim() }); setNoteEdit(null); }} className="h-7 px-2 rounded bg-amber-600 text-white">{t("ตกลง", "OK")}</button>
          </>) : (<>
            <span className={`flex-1 min-w-0 truncate ${notes?.[openNote] ? "" : "text-amber-700/60"}`}>{notes?.[openNote] || t("ยังไม่มีโน้ต", "No note yet")}</span>
            <button type="button" onClick={() => setNoteEdit(notes?.[openNote] ?? "")} className="shrink-0 font-medium text-violet-700 hover:underline"><Icon value="i:pencil" size={11} className="mr-0.5" />{notes?.[openNote] ? t("แก้", "Edit") : t("ใส่โน้ต", "Add note")}</button>
            <button type="button" onClick={() => setLb(images.indexOf(openNote))} title={t("ดูรูปใหญ่", "Enlarge")} aria-label={t("ดูรูปใหญ่", "Enlarge")} className="shrink-0 text-slate-500"><Icon value="i:maximize" size={12} /></button>
            <button type="button" onClick={() => removeImage(openNote)} title={t("เอารูปนี้ออก", "Remove image")} aria-label={t("เอารูปนี้ออก", "Remove image")} className="shrink-0 text-rose-500"><Icon value="i:trash" size={12} /></button>
          </>)}
        </div>
      )}
      <ImageLightbox images={images.map((k) => ({ url: r2ImageUrl(k, 1600) ?? "", label: notes?.[k] || null }))} index={lb} onClose={() => setLb(-1)} onIndex={setLb} />
    </div>
  );
}
