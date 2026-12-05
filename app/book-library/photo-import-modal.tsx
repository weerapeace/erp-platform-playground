"use client";

/**
 * 📷 โยนรูปให้ AI — ลาก/วาง/ถ่ายรูปปก · สันหนังสือบนชั้น · หลายเล่มในรูปเดียว → AI อ่านชื่อ/ชุด/เล่ม → หาปก → "ร่าง" ให้ตรวจ → บันทึก
 *
 * ปก (เรียงตามความน่าเชื่อ): ① ตัดจากรูปที่ถ่ายเอง (เห็นหน้าปกเต็ม = ปกฉบับไทยของเราจริง · ฟรี)
 *                          ② Google Books (ฟรี) ③ ร้านหนังสือไทย (AI ค้นเว็บ ~0.5 บาท/เล่ม · กดเอง + ยืนยันราคาก่อน)
 * ห้ามบันทึกเอง — คนกด "บันทึก" เท่านั้น · บันทึกแล้วมี "ย้อนกลับ" ในแจ้งผล (เล่มใหม่ = ลบแบบเก็บไว้ · เล่มเดิม = คืนค่าเดิม)
 * AI ปิด/งบหมด/เลือกเอง → โหมด prompt (ฟรี) ของกลาง: คัดลอกคำสั่ง+รูปไป ChatGPT แล้ววางผลกลับเป็นร่างเหมือนกัน
 *
 * ของกลางที่ใช้: ERPModal · useFileDrop (ลาก/Ctrl+V) · useToast (undo) · AiPromptPanel/AiModeSwitch · lib/book-photo (คำสั่ง+ตัวอ่านผล)
 * API: /api/book-library/read-photo · /lookup-cover · /drafts   คู่มือ docs/book-library-import.md
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { AiModeSwitch, AiPromptPanel, useAiPrompt } from "@/components/ai-prompt-mode";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { getStatusStyle } from "@/lib/status-config";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  BOOK_COVER_WEB_THB, BOOK_PHOTO_KEY, BOOK_PHOTO_THB, draftTitle, findExisting, parseBookPhotoText,
  type BookPhotoDraft,
} from "@/lib/book-photo";
import { COVER_SIDE, loadImage, toJpeg } from "./cover-image";
import { CoverFillModal, type PickedCover } from "./cover-fill-modal";

export type ShelfBook = { id: string; title: string; series: string; volume: string; status: string; cover_r2_key: string | null };

const STATUSES = ["owned", "wishlist", "upcoming", "skipped"] as const;
const MAX_PHOTOS = 20;
const READ_SIDE = 1600;    // ย่อรูปก่อนส่ง AI (ด้านยาว)

type Photo = { id: string; name: string; url: string; img: HTMLImageElement | null; state: "wait" | "reading" | "done" | "error"; error?: string; found?: number };
type WebCover = { url: string; source: "google" | "shop"; matched: string };
type Row = {
  key: string; photoId: string;
  series: string; volume: string; title: string; author: string; status: string;
  kind: BookPhotoDraft["kind"]; confidence: number;
  existing: ShelfBook | null;
  use: boolean;
  photoCover: string | null;          // dataURL ที่ตัดจากรูป
  webCover: WebCover | null;
  manualCover: PickedCover | null;    // ปกที่หาเองจาก "เติมเอง" (ลากรูป/วางลิงก์)
  pick: "photo" | "web" | "manual" | "none";
  looking: "google" | "shop" | null;
  googleTried: boolean; shopTried: boolean;
};

let seq = 0;
const nextKey = () => `r${Date.now().toString(36)}${(seq++).toString(36)}`;

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await apiFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok && !j.error) throw new Error(`HTTP ${res.status}`);
  return j as T;
}

const confLabel = (c: number) => (c >= 0.8 ? null : c >= 0.5 ? "ไม่ค่อยชัด — เช็กอีกที" : "อ่านไม่ชัด — เช็กชื่อ/เลขเล่ม");

export function PhotoImportModal({ open, onClose, books, onSaved, initialFiles }: {
  open: boolean; onClose: () => void; books: ShelfBook[]; onSaved: () => void;
  /** รูปที่ลากมาวางบนหน้าชั้นหนังสือ (เปิดป๊อปแล้วอ่านต่อทันที) */
  initialFiles?: File[] | null;
}) {
  const toast = useToast();
  const ai = useAiPrompt(BOOK_PHOTO_KEY);
  const phone = useMediaQuery("(max-width: 767px)");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [newStatus, setNewStatus] = useState<string>("owned");
  const [saving, setSaving] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [fillKey, setFillKey] = useState<string | null>(null);   // แถวที่กำลัง "เติมเอง"
  const fileRef = useRef<HTMLInputElement>(null);
  const booksRef = useRef(books); booksRef.current = books;
  const rowsRef = useRef(rows); rowsRef.current = rows;
  const queue = useRef<Promise<void>>(Promise.resolve());

  // แก้ชื่อ/ชุด/เล่ม = เทียบกับคลังใหม่ (พิมพ์แก้เลขเล่มที่อ่านผิด → อาจกลายเป็นเล่มที่มีอยู่แล้ว)
  const patch = useCallback((key: string, p: Partial<Row>) =>
    setRows((prev) => prev.map((r) => {
      if (r.key !== key) return r;
      const next = { ...r, ...p };
      if ("series" in p || "volume" in p || "title" in p) next.existing = findExisting(next, booksRef.current);
      return next;
    })), []);

  // ── สร้างแถวร่างจากผลอ่าน + ตัดปกจากรูป
  const addDrafts = useCallback((photo: Photo, drafts: BookPhotoDraft[]) => {
    const img = photo.img;
    const made: Row[] = drafts.map((d) => {
      const existing = findExisting(d, booksRef.current);
      // เห็นหน้าปก: มีกรอบ = ตัดตามกรอบ · รูปนี้มีเล่มเดียว = ใช้ทั้งรูป
      let photoCover: string | null = null;
      if (img && d.kind === "cover" && (d.box || drafts.length === 1)) {
        try { photoCover = toJpeg(img, COVER_SIDE, d.box); } catch { photoCover = null; }
      }
      const series = d.series || "";
      const hasCover = !!existing?.cover_r2_key;
      // เล่มเดิมที่มีแล้ว + มีปกแล้ว = ไม่ต้องทำอะไร (ข้าม) · อยากได้/รอวางขาย = เสนอเปลี่ยนเป็นมีแล้ว
      const nothingToDo = !!existing && existing.status === "owned" && hasCover;
      return {
        key: nextKey(), photoId: photo.id,
        series, volume: d.volume, title: d.title || draftTitle(d), author: d.author,
        status: existing && existing.status !== "skipped" ? "owned" : newStatus,
        kind: d.kind, confidence: d.confidence, existing,
        use: !nothingToDo,
        photoCover, webCover: null, manualCover: null, pick: photoCover ? "photo" : "none",
        looking: null, googleTried: false, shopTried: false,
      };
    });
    setRows((prev) => [...prev, ...made]);
    return made;
  }, [newStatus]);

  // ── หาปกจาก Google (ฟรี) ให้แถวที่ยังไม่มีปกจากรูป · ทีละแถว
  const lookup = useCallback(async (list: Row[], web: boolean) => {
    for (const r of list) {
      const cur = rowsRef.current.find((x) => x.key === r.key);
      if (!cur) continue;
      patch(r.key, { looking: web ? "shop" : "google" });
      try {
        const j = await post<{ url: string | null; matched: string | null; source: "google" | "shop" | null; error: string | null }>(
          "/api/book-library/lookup-cover",
          { title: draftTitle(cur), series: cur.series, volume: cur.volume, web },
        );
        if (j.error) {
          patch(r.key, { looking: null, ...(web ? { shopTried: true } : { googleTried: true }) });
          if (web) { toast.error(j.error); return; }   // ค้นเว็บติดงบ/ปิด → หยุดทั้งชุด
          continue;
        }
        const now = rowsRef.current.find((x) => x.key === r.key);
        patch(r.key, {
          looking: null, ...(web ? { shopTried: true } : { googleTried: true }),
          ...(j.url ? { webCover: { url: j.url, source: j.source ?? "google", matched: j.matched ?? "" }, pick: now?.pick === "photo" ? "photo" : "web" } : {}),
        });
      } catch { patch(r.key, { looking: null, ...(web ? { shopTried: true } : { googleTried: true }) }); }
    }
  }, [patch, toast]);

  // ── อ่านรูปทีละรูป (โหมดให้ AI ทำ)
  const readPhoto = useCallback(async (p: Photo) => {
    setPhotos((prev) => prev.map((x) => (x.id === p.id ? { ...x, state: "reading" } : x)));
    try {
      if (!p.img) throw new Error("เปิดรูปไม่ได้");
      const j = await post<{ books: BookPhotoDraft[]; error: string | null }>("/api/book-library/read-photo", { image: toJpeg(p.img, READ_SIDE) });
      if (j.error) throw new Error(j.error);
      const made = addDrafts(p, j.books ?? []);
      setPhotos((prev) => prev.map((x) => (x.id === p.id ? { ...x, state: "done", found: made.length } : x)));
      void lookup(made.filter((r) => !r.photoCover && !r.existing?.cover_r2_key), false);
    } catch (e) {
      setPhotos((prev) => prev.map((x) => (x.id === p.id ? { ...x, state: "error", error: (e as Error).message } : x)));
    }
  }, [addDrafts, lookup]);

  const addFiles = useCallback(async (files: File[]) => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) { toast.error("รับได้เฉพาะไฟล์รูป"); return; }
    const room = MAX_PHOTOS - photos.length;
    if (room <= 0) { toast.warning(`ครั้งละไม่เกิน ${MAX_PHOTOS} รูป — บันทึกชุดนี้ก่อน`); return; }
    if (imgs.length > room) toast.warning(`รับ ${room} รูปแรก (ครั้งละไม่เกิน ${MAX_PHOTOS} รูป)`);
    const added: Photo[] = [];
    for (const f of imgs.slice(0, room)) {
      const url = URL.createObjectURL(f);
      let img: HTMLImageElement | null = null;
      try { img = await loadImage(url); } catch { /* โชว์ error ที่รูปนั้น */ }
      added.push({ id: nextKey(), name: f.name || "รูปที่วาง", url, img, state: img ? "wait" : "error", error: img ? undefined : "เปิดรูปไม่ได้ (ลองไฟล์ JPG/PNG)" });
    }
    setPhotos((prev) => [...prev, ...added]);
    if (ai.mode === "api") {
      // คิวเดียวทั้งป๊อป — ลากเพิ่มระหว่างอ่าน = ต่อท้าย ไม่ยิงรัวพร้อมกัน
      for (const p of added.filter((x) => x.img)) queue.current = queue.current.then(() => readPhoto(p));
    }
  }, [photos.length, ai.mode, readPhoto, toast]);

  // รูปที่ลากมาจากหน้าชั้นหนังสือ
  const consumed = useRef<File[] | null>(null);
  useEffect(() => {
    if (!open || !initialFiles?.length || consumed.current === initialFiles || ai.loading) return;
    consumed.current = initialFiles;
    void addFiles(initialFiles);
  }, [open, initialFiles, ai.loading, addFiles]);

  // โหมด prompt: ประกอบคำสั่งตามจำนวนรูป (ข้อความเดียวกับที่ส่ง AI · แอดมินเติมคำห่อได้ที่ศูนย์ AI)
  const promptPhotos = photos.filter((p) => p.img).length;
  useEffect(() => {
    if (!open || ai.mode !== "prompt" || promptPhotos === 0) return;
    let alive = true;
    post<{ prompt?: string; error?: string | null }>("/api/book-library/read-photo", { prompt_only: true, photos: promptPhotos })
      .then((j) => { if (alive && j.prompt) setPrompt(j.prompt); }).catch(() => { /* ปุ่มคัดลอกยังใช้ prompt เดิม */ });
    return () => { alive = false; };
  }, [open, ai.mode, promptPhotos]);

  const onPasteResult = useCallback((text: string): string | void => {
    const ready = photos.filter((p) => p.img);
    const r = parseBookPhotoText(text, ready.length);
    if (!r.ok) return r.error;
    if (r.drafts.length === 0) return "คำตอบไม่มีรายการหนังสือ — ลองถามใหม่ หรือถ่ายรูปให้ชัดขึ้น";
    const made: Row[] = [];
    ready.forEach((p, i) => { made.push(...addDrafts(p, r.drafts.filter((d) => d.photo === i))); });
    setPhotos((prev) => prev.map((x) => (x.img ? { ...x, state: "done" } : x)));
    void lookup(made.filter((m) => !m.photoCover && !m.existing?.cover_r2_key), false);
  }, [photos, addDrafts, lookup]);

  const drop = useFileDrop((files) => void addFiles(files), { accept: "image/", onReject: () => toast.error("วางได้เฉพาะรูป") });

  // ── สรุป + บันทึก
  const picked = rows.filter((r) => r.use && (r.series.trim() || r.title.trim()));
  const needShop = picked.filter((r) => r.pick === "none" && !r.existing?.cover_r2_key && !r.shopTried && !r.looking);
  const reading = photos.some((p) => p.state === "reading" || p.state === "wait") && ai.mode === "api";
  const looking = rows.some((r) => r.looking);

  const findShop = async () => {
    if (needShop.length === 0) return;
    const cost = Math.ceil(needShop.length * BOOK_COVER_WEB_THB);
    if (!confirm(`หาปกจากร้านหนังสือไทย ${needShop.length} เล่ม\nค่า AI ค้นเว็บประมาณ ${cost} บาท (~${BOOK_COVER_WEB_THB} บาท/เล่ม)\n\nเริ่มเลยไหม?`)) return;
    await lookup(needShop, true);
  };

  const reset = () => {
    photos.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]); setRows([]); setPrompt(""); setSaving(false);
    queue.current = Promise.resolve();
  };
  const close = () => { reset(); onClose(); };

  const save = async () => {
    if (picked.length === 0) { toast.warning("ยังไม่ได้เลือกเล่มไหนเลย"); return; }
    setSaving(true);
    try {
      const payload = picked.map((r) => {
        const m = r.manualCover;
        const cover = r.pick === "photo" && r.photoCover ? { data: r.photoCover } : r.pick === "web" && r.webCover ? { url: r.webCover.url }
          : r.pick === "manual" && m ? (m.data ? { data: m.data } : { url: m.url }) : null;
        return {
          existing_id: r.existing?.id,
          title: draftTitle(r), series: r.series.trim(), volume: r.volume.trim(), author: r.author.trim(), status: r.status, cover,
        };
      });
      const j = await post<{ created?: { id: string; title: string }[]; updated?: { id: string; before: Record<string, unknown> }[]; failed?: { title: string; error: string }[]; error: string | null }>(
        "/api/book-library/drafts", { op: "save", rows: payload });
      if (j.error) { toast.error(j.error); return; }
      const created = j.created ?? [], updated = j.updated ?? [], failed = j.failed ?? [];
      const okN = created.length + updated.length;
      if (okN > 0) {
        const undo = async () => {
          const u = await post<{ undone?: number; error: string | null }>("/api/book-library/drafts", { op: "undo", created: created.map((c) => c.id), updated });
          if (u.error) toast.error(u.error); else toast.success(`ย้อนกลับแล้ว ${u.undone ?? 0} เล่ม`);
          onSaved();
        };
        const msg = [created.length ? `เพิ่มเข้าคลัง ${created.length} เล่ม` : "", updated.length ? `อัปเดต ${updated.length} เล่ม` : ""].filter(Boolean).join(" · ");
        toast.undo(msg, undo, { ms: 10000 });
      }
      if (failed.length > 0) toast.warning(`ไม่สำเร็จ ${failed.length} เล่ม — ${failed[0].title}: ${failed[0].error}`);
      onSaved();
      if (failed.length === 0) close();
      else {
        // เหลือไว้เฉพาะแถวที่ไม่สำเร็จ ให้แก้แล้วกดใหม่
        const bad = new Set(failed.map((f) => f.title));
        setRows((prev) => prev.filter((r) => r.use && bad.has(draftTitle(r))));
      }
    } catch (e) {
      toast.error((e as Error).message ?? "บันทึกไม่สำเร็จ");
    } finally { setSaving(false); }
  };

  const fillRow = fillKey ? rows.find((r) => r.key === fillKey) ?? null : null;
  const photoById = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  const doneCount = photos.filter((p) => p.state === "done").length;
  const cell = "h-8 w-full px-2 text-xs border border-slate-200 rounded focus:outline-none focus:ring-1 focus:ring-blue-300";

  return (
    <ERPModal
      open={open}
      onClose={close}
      size="xl"
      title="📷 โยนรูปให้ AI"
      description="รูปปก · รูปสันหนังสือบนชั้น · รูปหลายเล่มพร้อมกัน — AI อ่านชื่อ ชุด เล่มที่ แล้วหาปกให้ ตรวจแล้วค่อยกดบันทึก"
      hasUnsavedChanges={rows.length > 0 && !saving}
      storageKey="book-library-photo-import"
      footer={
        <>
          <span className="mr-auto text-[11px] text-slate-400 hidden sm:inline">
            {ai.mode === "api" ? `ค่า AI ~${BOOK_PHOTO_THB} บาท/รูป · หาปกจาก Google ฟรี` : "โหมด prompt — ไม่เสียค่า AI"}
          </span>
          <button onClick={close} disabled={saving}
            className="h-9 px-4 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50">ยกเลิก</button>
          <button onClick={save} disabled={saving || picked.length === 0 || reading}
            className="h-9 px-5 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40">
            {saving ? "กำลังบันทึก…" : reading ? "รออ่านรูป…" : `บันทึก ${picked.length} เล่มเข้าคลัง`}
          </button>
        </>
      }
    >
      <div {...drop.guard} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <AiModeSwitch ai={ai} apiLabel={`ให้ AI อ่าน (~${BOOK_PHOTO_THB} บาท/รูป)`} />
          <label className="text-xs text-slate-500 inline-flex items-center gap-1.5">
            เล่มใหม่ใส่สถานะ
            <select value={newStatus} onChange={(e) => setNewStatus(e.target.value)} className="h-7 px-1.5 text-xs border border-slate-200 rounded">
              {STATUSES.map((s) => <option key={s} value={s}>{getStatusStyle(s, "book_library").label}</option>)}
            </select>
          </label>
        </div>

        {/* กล่องรับรูป: ลาก · Ctrl+V (เมาส์ชี้กล่อง) · กดเลือก/ถ่ายรูป (มือถือเปิดกล้องได้) */}
        <div {...drop.zone("photos")} onClick={() => fileRef.current?.click()}
          className="relative cursor-pointer rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/30 px-4 py-5 text-center transition-colors">
          <FileDropHint show={drop.over === "photos"} label="วางรูปเพื่อให้ AI อ่าน" />
          <div className="text-2xl">📷</div>
          <div className="text-sm text-slate-700 mt-1">
            {phone ? "แตะเพื่อถ่ายรูป หรือเลือกจากอัลบั้ม (หลายรูปได้)" : "ลากรูปมาวาง · ชี้แล้วกด Ctrl+V · หรือกดเลือกหลายรูป"}
          </div>
          <div className="text-xs text-slate-400 mt-0.5">รูปหน้าปกชัด ๆ = ได้ปกฉบับไทยของคุณเองด้วย · รูปสันบนชั้นอ่านได้ทีละหลายเล่ม</div>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden
            onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) void addFiles(f); }} />
        </div>

        {/* รูปที่ใส่แล้ว + สถานะการอ่าน */}
        {photos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {photos.map((p, i) => (
              <div key={p.id} className="relative w-16" title={p.error ?? p.name}>
                <img src={p.url} alt="" className="w-16 h-16 object-cover rounded-md ring-1 ring-black/10" />
                <span className="absolute top-0.5 left-0.5 px-1 rounded bg-black/60 text-white text-[10px]">{i + 1}</span>
                <div className={`text-[10px] mt-0.5 truncate ${p.state === "error" ? "text-rose-600" : "text-slate-500"}`}>
                  {p.state === "reading" ? "กำลังอ่าน…" : p.state === "wait" ? (ai.mode === "api" ? "รอคิว" : "รอวางผล") : p.state === "error" ? "อ่านไม่ได้" : `เจอ ${p.found ?? 0} เล่ม`}
                </div>
                {p.state === "error" && p.img && ai.mode === "api" && (
                  <button onClick={() => { queue.current = queue.current.then(() => readPhoto(p)); }} className="text-[10px] text-blue-600 hover:underline">ลองใหม่</button>
                )}
              </div>
            ))}
          </div>
        )}
        {photos.some((p) => p.state === "error" && p.error) && (
          <div className="text-xs text-rose-600">{photos.find((p) => p.state === "error")?.error}</div>
        )}

        {/* โหมด prompt (ฟรี) */}
        {ai.mode === "prompt" && promptPhotos > 0 && rows.length === 0 && (
          <AiPromptPanel ai={ai} prompt={prompt} images={photos.filter((p) => p.img).map((p) => p.url)} result="text" onText={onPasteResult} phone={phone} />
        )}

        {/* ร่าง */}
        {rows.length > 0 && (
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1.5">
              <span className="text-sm font-medium text-slate-700">ร่างที่อ่านได้ {rows.length} เล่ม — ตรวจ/แก้ แล้วติ๊กเล่มที่จะบันทึก</span>
              {doneCount < photos.length && ai.mode === "api" && <span className="text-xs text-slate-400">อ่านแล้ว {doneCount}/{photos.length} รูป</span>}
              {looking && <span className="text-xs text-slate-400">กำลังหาปก…</span>}
              {needShop.length > 0 && !looking && (
                <button onClick={() => void findShop()} className="ml-auto text-xs px-2.5 h-7 rounded-md border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100">
                  หาปกจากร้านหนังสือไทย ({needShop.length} เล่ม ≈ {Math.ceil(needShop.length * BOOK_COVER_WEB_THB)} บาท)
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg max-h-[48vh] overflow-auto">
              {rows.map((r) => {
                const ph = photoById.get(r.photoId);
                const warn = confLabel(r.confidence);
                const ex = r.existing;
                const coverSrc = r.pick === "photo" ? r.photoCover : r.pick === "web" ? r.webCover?.url ?? null : r.pick === "manual" ? r.manualCover?.preview ?? null : (ex?.cover_r2_key ? r2ImageUrl(ex.cover_r2_key, 160) : null);
                return (
                  <div key={r.key} className={`flex gap-2.5 p-2 items-start ${r.use ? "" : "opacity-50"}`}>
                    <input type="checkbox" className="mt-1" checked={r.use} onChange={(e) => patch(r.key, { use: e.target.checked })} aria-label="เลือกเล่มนี้" />
                    {/* ปก + เลือกที่มาของปก */}
                    <div className="w-[52px] shrink-0">
                      <div className="w-[52px] h-[74px] rounded overflow-hidden ring-1 ring-black/10 bg-slate-100 flex items-center justify-center">
                        {coverSrc ? <img src={coverSrc} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                          : <span className="text-[10px] text-slate-400 text-center leading-tight px-0.5">{r.looking ? "กำลังหา…" : "ไม่มีปก"}</span>}
                      </div>
                      <div className="flex flex-wrap gap-0.5 mt-1">
                        {r.photoCover && <button onClick={() => patch(r.key, { pick: "photo" })} title="ใช้ปกจากรูปที่ถ่าย"
                          className={`text-[9px] px-1 rounded border ${r.pick === "photo" ? "bg-slate-800 text-white border-slate-800" : "border-slate-200 text-slate-500"}`}>รูป</button>}
                        {r.webCover && <button onClick={() => patch(r.key, { pick: "web" })} title={`ปกที่หาเจอ: ${r.webCover.matched}`}
                          className={`text-[9px] px-1 rounded border ${r.pick === "web" ? "bg-slate-800 text-white border-slate-800" : "border-slate-200 text-slate-500"}`}>{r.webCover.source === "shop" ? "ร้าน" : "Google"}</button>}
                        {r.manualCover && <button onClick={() => patch(r.key, { pick: "manual" })} title={r.manualCover.pageTitle ? `ปกที่หาเอง: ${r.manualCover.pageTitle}` : "ปกที่หาเอง"}
                          className={`text-[9px] px-1 rounded border ${r.pick === "manual" ? "bg-slate-800 text-white border-slate-800" : "border-slate-200 text-slate-500"}`}>เอง</button>}
                        {(r.photoCover || r.webCover || r.manualCover) && <button onClick={() => patch(r.key, { pick: "none" })} title="ไม่ใส่ปก"
                          className={`text-[9px] px-1 rounded border ${r.pick === "none" ? "bg-slate-800 text-white border-slate-800" : "border-slate-200 text-slate-500"}`}>ไม่ใส่</button>}
                      </div>
                      <button onClick={() => setFillKey(r.key)} title="หาปกเองจากร้าน — ลากรูป / Ctrl+V / วางลิงก์ (ฟรี)"
                        className="mt-0.5 text-[10px] text-blue-600 hover:underline">{r.manualCover ? "เติมใหม่" : "เติมเอง"}</button>
                    </div>
                    {/* ช่องแก้ */}
                    <div className="flex-1 min-w-0">
                      <div className="grid grid-cols-[1fr_56px] sm:grid-cols-[minmax(0,2fr)_64px_minmax(0,1fr)_110px] gap-1.5">
                        <input value={r.series || r.title} placeholder="ชื่อชุด / ชื่อเรื่อง"
                          onChange={(e) => patch(r.key, r.series || !r.title ? { series: e.target.value } : { title: e.target.value })} className={cell} />
                        <input value={r.volume} placeholder="เล่ม" onChange={(e) => patch(r.key, { volume: e.target.value })} className={`${cell} tabular-nums`} />
                        <input value={r.author} placeholder="ผู้แต่ง" onChange={(e) => patch(r.key, { author: e.target.value })} className={`${cell} col-span-1`} />
                        <select value={r.status} onChange={(e) => patch(r.key, { status: e.target.value })} className={cell}>
                          {STATUSES.map((s) => <option key={s} value={s}>{getStatusStyle(s, "book_library").label}</option>)}
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center gap-1 mt-1 text-[10px]">
                        <span className="text-slate-500">จะบันทึกเป็น: <b className="font-medium text-slate-700">{draftTitle(r) || "—"}</b></span>
                        {ex ? (
                          ex.status === "owned" && ex.cover_r2_key
                            ? <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">มีในคลังแล้ว — ข้ามให้</span>
                            : ex.status !== "owned"
                              ? <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">อยู่ใน &quot;{getStatusStyle(ex.status, "book_library").label}&quot; → อัปเดตเล่มเดิม</span>
                              : <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">มีแล้วแต่ยังไม่มีปก → ใส่ปกให้</span>
                        ) : <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">เล่มใหม่</span>}
                        {warn && <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-600 border border-rose-200">{warn}</span>}
                        {r.kind === "spine" && <span className="text-slate-400">อ่านจากสัน</span>}
                        {ph && <span className="text-slate-400">· รูป {photos.indexOf(ph) + 1}</span>}
                      </div>
                    </div>
                    <button onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))} title="เอาร่างนี้ออก"
                      className="shrink-0 w-7 h-7 rounded text-slate-400 hover:bg-slate-100 hover:text-rose-600">✕</button>
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-400">
              เล่มที่ตรงกับในคลังจะอัปเดตเล่มเดิม (สถานะ · ปก · ผู้แต่งที่ว่าง) ไม่สร้างซ้ำ · บันทึกแล้วกด &quot;ย้อนกลับ&quot; ในแจ้งผลได้ 10 วินาที
            </div>
          </div>
        )}
      </div>
      {fillRow && (
        <CoverFillModal open zIndex={60}
          queue={[{ title: draftTitle(fillRow), series: fillRow.series, volume: fillRow.volume }]}
          onClose={() => setFillKey(null)}
          onPick={(c) => patch(fillRow.key, { manualCover: c, pick: "manual" })} />
      )}
    </ERPModal>
  );
}
