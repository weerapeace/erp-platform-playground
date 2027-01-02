"use client";
// ช่อง Ref ของกลาง (BriefRefSlots) — รูป + ลิงก์ รวมไม่เกิน 6 · ใช้ในป๊อปโพสต์ / การ์ดไอเดียหน้าวางแผน / ตัวแก้เทมเพลตบรีฟ
// เพิ่มได้ 3 ทาง: กดเลือก / ลากวาง / ชี้ที่ช่องแล้ว Ctrl+V (รูป = อัป · ข้อความที่เป็นลิงก์ = เพิ่มเป็นลิงก์)
// โหมด board (ป๊อปเพิ่มแผน/สร้างคอนเทนต์ · เจ้าของเลือก 2027-01-02): ช่องใหญ่ + ช่องวางลิงก์ + วางรูปได้ทุกที่ในป๊อป + โน้ต "ชอบตรงไหน" + ลากเรียง + ย้อนกลับ
// กดรูป = เต็มจอ · กดลิงก์ = ดูโพสต์ในหน้านี้ (RefLinkPreview) ทุกโหมด
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { ImageLightbox } from "@/components/image-lightbox";
import { uploadImagesWithDupCheck } from "@/components/duplicate-upload";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { useT } from "@/components/i18n";
import { useToast, type ToastVariant } from "@/components/toast";
import { PlatformIcon } from "@/components/platform-icon";
import { moveItem, useDragReorder } from "@/components/sortable-list";
import { REF_PROVIDER_META, refProvider } from "@/lib/content-album-refs";
import { fetchSocialInfo } from "@/components/canvas-sketch/social-embed-frame";
import { parseTaskLinkUrl } from "@/lib/record-tasks";
import { MAX_PLAN_REF_IMAGES, MAX_PLAN_REF_LINKS } from "@/lib/content-plan-refs";
import { r2ImageUrl } from "@/lib/r2-image";
import { getLinkPreview } from "../data";

const RefLinkPreview = dynamic(() => import("./ref-link-preview"), { ssr: false });

export const MAX_BRIEF_REFS = 6;
export type BriefRefLink = { url: string; label?: string };

// ข้อมูลตัวอย่างของลิงก์ (หัวข้อ + รูป OG) — จำไว้ทั้งหน้า ไม่ยิงซ้ำทุกครั้งที่เปิดป๊อป
const previewCache = new Map<string, Promise<{ title: string | null; image: string | null }>>();
const previewOf = (url: string) => {
  let p = previewCache.get(url);
  if (!p) {
    p = getLinkPreview(url).then((r) => ({ title: r.title === hostOf(url) || r.title === new URL(url).hostname ? null : r.title, image: r.image })).catch(() => ({ title: null, image: null }))
      // Pinterest บางครั้งไม่ให้รูปหน้าเว็บ → ใช้รูปจากข้อมูลพิน (ตัวเดียวกับกระดาน)
      .then(async (r) => (r.image || refProvider(url) !== "pinterest" ? r : { ...r, image: (await fetchSocialInfo(url))?.image ?? null }));
    previewCache.set(url, p); }
  return p;
};
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };
const isTyping = (el: Element | null) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || (el as HTMLElement).isContentEditable);

/** ช่อง Ref รูป + ลิงก์ (รวมกันไม่เกิน max) — ควบคุมจากข้างนอก: onImages/onLinks ได้รายการใหม่ทั้งชุด */
export function BriefRefSlots({ images, links, onImages, onLinks, onMessage, max = MAX_BRIEF_REFS, title, disabled = false, imagesOnly = false, board = false, notes, onNotes, prepare }: {
  images: string[];
  links: BriefRefLink[];
  onImages: (next: string[]) => void | Promise<void>;
  onLinks: (next: BriefRefLink[]) => void | Promise<void>;
  /** แจ้งเตือน (อัปไม่สำเร็จ / เต็มแล้ว) */
  onMessage: (type: ToastVariant, m: string) => void;
  max?: number;
  /** หัวข้อเหนือช่อง (ไม่ใส่ = ไม่มีหัว ใช้ป้ายของฟอร์มแทน) */
  title?: string;
  disabled?: boolean;
  /** รับเฉพาะรูป (ไม่มีปุ่ม/วางลิงก์) — เช่น รูปอ้างอิงของเทรนด์ */
  imagesOnly?: boolean;
  /** กล่องใหญ่ของป๊อปเพิ่มแผน/สร้างคอนเทนต์ — รูปและลิงก์นับเพดานแยกกัน (lib/content-plan-refs) · ไม่ใช้ max */
  board?: boolean;
  /** โน้ต "ชอบตรงไหน" { ไฟล์รูป หรือ url: โน้ต } · มี onNotes = แก้ได้ */
  notes?: Record<string, string>;
  onNotes?: (next: Record<string, string>) => void;
  /** ย่อรูปก่อนอัปตามกฎของจุดนั้น · คืน null = ผู้ใช้ยกเลิก · ไม่ส่ง = ย่อด้านยาว 1600 */
  prepare?: () => Promise<((f: File) => Promise<File>) | null>;
}) {
  const t = useT();
  const toast = useToast();
  const imgsRef = useRef(images); imgsRef.current = images;
  const linksRef = useRef(links); linksRef.current = links;
  const used = images.length + links.length;
  const room = Math.max(0, board ? MAX_PLAN_REF_IMAGES - images.length : max - used);
  const roomRef = useRef(room); roomRef.current = room;
  const linkRoom = board ? Math.max(0, MAX_PLAN_REF_LINKS - links.length) : room;
  const linkRoomRef = useRef(linkRoom); linkRoomRef.current = linkRoom;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [view, setView] = useState<BriefRefLink | null>(null);      // ลิงก์ที่เปิดดูตัวอย่าง
  const [noteFor, setNoteFor] = useState<{ key: string; value: string } | null>(null);
  const [up, setUp] = useState<UploadProgressState | null>(null);
  const [lb, setLb] = useState(-1);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [linkErr, setLinkErr] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef(false);
  const [previews, setPreviews] = useState<Record<string, string | null>>({});

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!list.length || disabled) return;
    const left = roomRef.current;
    if (left <= 0) { onMessage("info", board ? t(`ใส่รูปอ้างอิงได้สูงสุด ${MAX_PLAN_REF_IMAGES} รูป`, `Up to ${MAX_PLAN_REF_IMAGES} reference images`) : t(`ใส่ Ref ได้สูงสุด ${max} ช่อง`, `Up to ${max} refs`)); return; }
    if (list.length > left) onMessage("info", t(`เหลือที่ ${left} ช่อง — ใช้แค่ ${left} รูปแรก`, `Only ${left} slot(s) left — using the first ${left}`));
    const prep = prepare ? await prepare() : undefined;
    if (prep === null) return;
    try {
      const r = await uploadImagesWithDupCheck(list.slice(0, left), {
        folder: "content-brief", ...(prep ? { prepare: prep } : { max: 1600 }), existingKeys: imgsRef.current,
        onError: (_, e) => onMessage("error", t("อัปโหลดรูปไม่สำเร็จ: ", "Upload failed: ") + e.message),
        onProgress: setUp,
      });
      const keys = (r?.keys ?? []).filter((k): k is string => typeof k === "string" && !!k && !imgsRef.current.includes(k));
      if (keys.length) await onImages([...imgsRef.current, ...keys]);
    } catch (e) { onMessage("error", t("อัปโหลดรูปไม่สำเร็จ: ", "Upload failed: ") + (e as Error).message); }
    finally { setUp(null); }
  };

  /** เพิ่มลิงก์ — คืนข้อความ error (null = สำเร็จ) */
  const addLinkUrl = async (raw: string): Promise<string | null> => {
    const url = parseTaskLinkUrl(raw);   // พิมพ์แค่ pinterest.com/... ก็ได้ · รูปแบบเดียวกับที่เซิร์ฟเวอร์เก็บ (โน้ตผูกกับ url)
    if (!url) return t("ลิงก์ไม่ถูกต้อง — เช่น https://www.tiktok.com/@…", "Invalid link — e.g. https://www.tiktok.com/@…");
    if (linksRef.current.some((l) => l.url === url)) return t("มีลิงก์นี้แล้ว", "This link is already added");
    if (linkRoomRef.current <= 0) return board ? t(`ใส่ลิงก์ได้สูงสุด ${MAX_PLAN_REF_LINKS} ลิงก์`, `Up to ${MAX_PLAN_REF_LINKS} links`) : t(`ใส่ Ref ได้สูงสุด ${max} ช่อง`, `Up to ${max} refs`);
    // กล่องใหญ่: ขึ้นทันที แล้วเติมชื่อหน้าเว็บทีหลัง (บางเว็บตอบช้า ~6 วิ)
    if (board) {
      linksRef.current = [...linksRef.current, { url }];
      await onLinks(linksRef.current);
      void previewOf(url).then((p) => {
        const label = p.title?.trim().slice(0, 60);
        if (label && alive.current && linksRef.current.some((l) => l.url === url && !l.label)) void onLinks(linksRef.current.map((l) => (l.url === url ? { ...l, label } : l)));
      });
      return null;
    }
    const p = await previewOf(url);
    setPreviews((m) => ({ ...m, [url]: p.image }));
    const label = p.title?.trim().slice(0, 120);
    await onLinks([...linksRef.current, label ? { url, label } : { url }]);
    return null;
  };
  const submitLink = async () => {
    setLinkBusy(true);
    const err = await addLinkUrl(linkUrl);
    setLinkBusy(false);
    if (err) { setLinkErr(err); return; }
    setLinkUrl(""); setLinkOpen(false);
  };

  // วาง (Ctrl+V) เมื่อชี้เมาส์อยู่ที่ช่อง Ref หรือคลิกเลือกช่องไว้: รูป → อัปเป็น Ref · ลิงก์ → เพิ่มเป็นลิงก์ Ref
  // ดักแบบ capture แล้วหยุดต่อ — ไม่ให้ตัวอัปรูปอื่นในป๊อปเดียวกันรับรูปซ้ำ · กำลังพิมพ์ที่อื่น (โน้ต/ช่องกรอก) = ไม่ยุ่ง
  const pasteRef = useRef({ addFiles, addLinkUrl }); pasteRef.current = { addFiles, addLinkUrl };
  useEffect(() => {
    if (disabled) return;
    const onPaste = (e: ClipboardEvent) => {
      const box = boxRef.current; if (!box) return;
      const pastedImage = Array.from(e.clipboardData?.items ?? []).some((i) => i.type.startsWith("image/"));
      const ae = document.activeElement;
      const inside = !!ae && box.contains(ae);
      // board: รูปวางได้ทุกที่ในป๊อปเดียวกัน (รวมตอนพิมพ์บรีฟ) · ลิงก์ = เฉพาะตอนไม่ได้พิมพ์อยู่
      const top = box.closest("[data-erp-modal]");
      // มีป๊อปอื่นเปิดทับอยู่ (คลังรูป / ตัวแต่งรูป) = ของที่วางเป็นของป๊อปนั้น
      if (top) {
        const z = (el: Element) => parseInt(getComputedStyle(el).zIndex, 10) || 0;
        const front = [...document.querySelectorAll("[data-erp-modal]")].reduce((a, b) => (z(b) >= z(a) ? b : a), top);
        if (front !== top) return;
      }
      const sameModal = board && (!ae || ae === document.body || !top || top.contains(ae));
      if (board ? !sameModal || (!pastedImage && isTyping(ae)) : inside ? isTyping(ae) : !(hoverRef.current && !isTyping(ae))) return;
      const files = Array.from(e.clipboardData?.items ?? []).map((i) => i.getAsFile()).filter((f): f is File => !!f && f.type.startsWith("image/"));
      if (files.length) { e.preventDefault(); e.stopPropagation(); void pasteRef.current.addFiles(files); return; }
      const text = e.clipboardData?.getData("text/plain")?.trim() ?? "";
      if (!imagesOnly && /^https?:\/\/\S+$/i.test(text)) {
        e.preventDefault(); e.stopPropagation();
        void pasteRef.current.addLinkUrl(text).then((err) => { if (err) onMessage("info", err); });
      }
    };
    window.addEventListener("paste", onPaste, true);
    return () => window.removeEventListener("paste", onPaste, true);
  }, [disabled, onMessage, imagesOnly, board]);

  // รูปตัวอย่างของลิงก์ที่มีอยู่แล้ว
  useEffect(() => {
    for (const l of links) void previewOf(l.url).then((p) => setPreviews((m) => (m[l.url] === p.image ? m : { ...m, [l.url]: p.image })));
  }, [links]);

  const removeImage = (k: string) => {
    void onImages(images.filter((x) => x !== k));
    if (board) toast.undo(t("เอารูปอ้างอิงออกแล้ว", "Reference image removed"), () => { if (!imgsRef.current.includes(k)) void onImages([...imgsRef.current, k]); }, { label: t("ย้อนกลับ", "Undo") });
  };
  const removeLink = (l: BriefRefLink) => {
    void onLinks(links.filter((x) => x.url !== l.url));
    if (board) toast.undo(t("เอาลิงก์ออกแล้ว", "Link removed"), () => { if (!linksRef.current.some((x) => x.url === l.url)) void onLinks([...linksRef.current, l]); }, { label: t("ย้อนกลับ", "Undo") });
  };
  const drag = useDragReorder((from, to) => void onImages(moveItem(images, from, to)));
  const saveNote = () => { if (noteFor && onNotes) onNotes({ ...(notes ?? {}), [noteFor.key]: noteFor.value.trim() }); setNoteFor(null); };
  /** โน้ตใต้ช่อง: มีโน้ต = ข้อความ · ยังไม่มี = "+ ชอบตรงไหน" */
  const noteLine = (key: string) => {
    const n = notes?.[key]?.trim();
    if (!onNotes || disabled) return n ? <p className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-slate-600" title={n}>{n}</p> : null;
    return (
      <button type="button" onClick={() => setNoteFor({ key, value: n ?? "" })} title={n || undefined}
        className={`mt-0.5 block w-full truncate py-0.5 text-left text-[11px] leading-tight hover:text-violet-700 ${n ? "text-slate-700" : "text-slate-400"}`}>{n || t("+ ชอบตรงไหน", "+ What you like")}</button>
    );
  };
  const delCls = "absolute top-0.5 right-0.5 h-6 w-6 flex items-center justify-center bg-white/90 rounded-full text-rose-600 shadow opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100";
  const cell = board ? "w-[88px] shrink-0" : "";
  const tile = "relative group aspect-square rounded-lg overflow-hidden";

  return (
    <div>
      {title && (
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-semibold text-amber-900 flex items-center gap-1.5"><Icon name="image" /> {title}</span>
          <span className="text-[11px] text-slate-400">{used}/{max}</span>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
      <div ref={boxRef} tabIndex={disabled ? undefined : 0} aria-label={t("ช่อง Ref — วางรูปหรือลิงก์ด้วย Ctrl+V ได้", "Reference slots — paste an image or link with Ctrl+V")}
        onMouseEnter={() => { hoverRef.current = true; }} onMouseLeave={() => { hoverRef.current = false; }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files); }}
        className={board ? "flex flex-wrap gap-2 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-violet-300" : "grid gap-1.5 grid-cols-6 max-w-[480px] rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus:ring-2 focus:ring-amber-200"}>
        {images.map((k, i) => (
          <div key={k} {...(board && !disabled ? drag.rowProps(i) : {})} className={`${cell} ${board ? drag.rowCls(i) : ""}`}>
          <div className={`${tile} border border-slate-200 bg-white`}
            onPointerDown={board && !disabled ? (e) => { if (e.pointerType === "mouse") drag.handleProps(i).onPointerDown(e); } : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r2ImageUrl(k, 320) ?? ""} alt="" draggable={false} onClick={() => setLb(i)} title={t("กดดูเต็มจอ", "Click to enlarge")} className="w-full h-full object-cover cursor-zoom-in" />
            {!disabled && <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={() => removeImage(k)} title={t("เอารูปนี้ออก", "Remove image")} aria-label={t("เอารูปนี้ออก", "Remove image")}
              className={delCls}><Icon name="cancel" size={12} /></button>}
          </div>
          {noteLine(k)}
          </div>
        ))}
        {links.map((l) => {
          const img = previews[l.url];
          const prov = refProvider(l.url);
          return (
            <div key={l.url} className={cell}>
            <div className={`${tile} border border-slate-200 bg-white`}>
              <a href={l.url} target="_blank" rel="noreferrer" draggable={false}
                onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); setView(l); }} title={l.label ? `${l.label}\n${l.url}` : l.url} className="flex flex-col w-full h-full">
                {img
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={img} alt="" referrerPolicy="no-referrer" className="w-full flex-1 min-h-0 object-cover" onError={() => setPreviews((m) => ({ ...m, [l.url]: null }))} />
                  : <span className="flex-1 flex items-center justify-center text-slate-400 bg-slate-50">{prov === "web" ? <Icon name="link" size={20} /> : <PlatformIcon code={prov} size={24} />}</span>}
                <span className="px-1 py-0.5 text-[10px] leading-tight text-slate-600 truncate bg-white/95">{l.label || (prov === "web" ? hostOf(l.url) : REF_PROVIDER_META[prov].label)}</span>
              </a>
              {!disabled && <button type="button" onClick={() => removeLink(l)} title={t("เอาลิงก์นี้ออก", "Remove link")} aria-label={t("เอาลิงก์นี้ออก", "Remove link")}
                className={delCls}><Icon name="cancel" size={12} /></button>}
            </div>
            {noteLine(l.url)}
            </div>
          );
        })}
        {board && !disabled && (up ? <div className="w-[88px] text-[10px]"><UploadProgress {...up} /></div> : room > 0 && (
          <button type="button" onClick={() => fileRef.current?.click()} className="flex h-[88px] w-[88px] flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 text-[11px] text-slate-500 hover:border-violet-400 hover:text-violet-700"><Icon value="i:photo" size={20} />{t("เลือกรูป", "Choose image")}</button>
        ))}
        {!board && !disabled && room > 0 && (
          <div className={`${tile} border border-dashed border-amber-300 bg-white flex flex-col`}>
            {up ? <div className="p-1 text-[10px]"><UploadProgress {...up} /></div> : <>
              <button type="button" onClick={() => fileRef.current?.click()} className="flex-1 flex items-center justify-center gap-1 text-[11px] text-amber-800 hover:bg-amber-50"><Icon name="add" /> {t("รูป", "Image")}</button>
              {!imagesOnly && <button type="button" onClick={() => { setLinkOpen(true); setLinkErr(null); }} className="flex-1 flex items-center justify-center gap-1 text-[11px] text-amber-800 border-t border-dashed border-amber-200 hover:bg-amber-50"><Icon name="link" /> {t("ลิงก์", "Link")}</button>}
            </>}
          </div>
        )}
        {!board && !disabled && Array.from({ length: Math.max(0, room - 1) }, (_, i) => (
          <button key={`empty-${i}`} type="button" onClick={() => fileRef.current?.click()} title={t("เพิ่มรูป Ref (ลากรูปมาวาง หรือ Ctrl+V ก็ได้)", "Add a ref image (drop or Ctrl+V works too)")}
            className={`${tile} border border-dashed border-slate-200 text-slate-300 hover:border-amber-300 hover:text-amber-700 flex items-center justify-center`}><Icon name="add" /></button>
        ))}
      </div>
      {noteFor && (
        <div className="mt-2 flex gap-1.5">
          <input autoFocus value={noteFor.value} maxLength={200} onChange={(e) => setNoteFor({ ...noteFor, value: e.target.value })} aria-label={t("ชอบตรงไหน", "What you like")}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); saveNote(); } if (e.key === "Escape") { e.stopPropagation(); setNoteFor(null); } }}
            placeholder={t("ชอบตรงไหน เช่น ใช้มุมนี้ แสงแบบนี้", "What you like, e.g. this angle, this light")} className="h-9 min-w-0 flex-1 rounded-lg border border-violet-300 px-2 text-sm" />
          <button type="button" onClick={saveNote} className="h-9 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700">{t("ตกลง", "OK")}</button>
          <button type="button" onClick={() => setNoteFor(null)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        </div>
      )}
      {board && !disabled && (
        <div className="mt-2">
          <div className="flex gap-1.5">
            <input value={linkUrl} onChange={(e) => { setLinkUrl(e.target.value); setLinkErr(null); }} aria-label={t("วางรูปหรือลิงก์", "Paste an image or link")}
              onPaste={(e) => { const s = e.clipboardData.getData("text/plain").trim(); if (!linkUrl && /^https?:\/\/\S+$/i.test(s)) { e.preventDefault(); void addLinkUrl(s).then(setLinkErr); } }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void submitLink(); } }}
              placeholder={t("Ctrl+V วางรูป หรือวางลิงก์ Pinterest / TikTok / IG", "Ctrl+V an image, or paste a Pinterest / TikTok / IG link")} className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
            <button type="button" onClick={() => void submitLink()} disabled={linkBusy || !linkUrl.trim()} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">{t("เพิ่ม", "Add")}</button>
          </div>
          {linkErr && <p role="alert" className="mt-1 text-xs text-rose-600">{linkErr}</p>}
        </div>
      )}
      {!board && linkOpen && (
        <div className="mt-2">
          <div className="flex gap-1.5">
            <input autoFocus value={linkUrl} onChange={(e) => { setLinkUrl(e.target.value); setLinkErr(null); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void submitLink(); } if (e.key === "Escape") setLinkOpen(false); }}
              placeholder="https://www.tiktok.com/@…" className="flex-1 min-w-0 h-8 border border-slate-200 rounded-lg px-2 text-xs bg-white" />
            <button type="button" onClick={() => void submitLink()} disabled={linkBusy} className="h-8 px-3 text-xs font-medium text-white bg-amber-600 rounded-lg hover:bg-amber-700 disabled:opacity-50">{linkBusy ? t("กำลังเพิ่ม…", "Adding…") : t("เพิ่ม", "Add")}</button>
            <button type="button" onClick={() => setLinkOpen(false)} className="h-8 px-2 text-xs text-slate-500 border border-slate-200 rounded-lg bg-white hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          </div>
          {linkErr && <p className="text-[11px] text-rose-600 mt-1">{linkErr}</p>}
        </div>
      )}
      {!board && !disabled && !linkOpen && (
        <p className="text-[11px] text-slate-400 mt-1.5">
          {used === 0 && !imagesOnly ? t("ใส่รูปหรือลิงก์ (TikTok / Pinterest / IG) ที่อยากให้ทำตาม · ", "Add images or links (TikTok / Pinterest / IG) to follow · ") : ""}
          {imagesOnly ? t("ลากรูปมาวาง หรือชี้ที่ช่องแล้วกด Ctrl+V", "Drop images, or point here and press Ctrl+V") : t("ลากรูปมาวาง หรือชี้ที่ช่องแล้วกด Ctrl+V (วางรูปหรือลิงก์)", "Drop images, or point here and press Ctrl+V (image or link)")}
          {!title && <span className="ml-1">· {used}/{max}</span>}
        </p>
      )}
      {view && <RefLinkPreview url={view.url} title={view.label} image={previews[view.url]} note={notes?.[view.url]} onClose={() => setView(null)} />}
      <ImageLightbox images={images.map((k) => ({ url: r2ImageUrl(k, 1600) ?? "", label: notes?.[k] || null }))} index={lb} onClose={() => setLb(-1)} onIndex={setLb} />
    </div>
  );
}

