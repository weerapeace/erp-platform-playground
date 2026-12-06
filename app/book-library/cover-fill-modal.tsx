"use client";

/**
 * 🖼 เติมปกเอง — ผู้ใช้หาปกเองจากร้าน แล้วเอากลับมาใส่ (ไม่เสียค่า AI)
 *
 * 1. ปุ่มร้าน = เปิดหน้าค้นของร้านในแท็บใหม่ (ใส่ชื่อชุด+เล่มให้แล้ว) · "ตั้งร้าน" = เรียง ↑↓ · สวิตช์ปิด = ไม่ต้องหา (ซ่อนปุ่ม)
 *    · เพิ่ม/แก้/ลบร้าน (ลบมีย้อนกลับ) · เก็บในบัญชี (useUserPref "book_cover_shops") ส่วนเสริม Chrome ใช้ลำดับเดียวกัน
 * 2. เอาปกกลับมา: ลากรูปมาวาง · คัดลอกรูปแล้ว Ctrl+V · วางลิงก์หน้าสินค้า/ลิงก์รูป (มือถือ: เลือกรูป หรือวางลิงก์)
 *    ลิงก์หน้าสินค้า → เซิร์ฟเวอร์อ่านชื่อ+ปก แล้วบอกว่าชื่อตรงกับเล่มไหม (ไม่ตรงยังใช้ได้ แต่มีป้ายเตือน)
 * 2.1 อ่านว่าเป็นเล่มไหน (รูปที่วาง/เลือกเอง): ฟรีก่อน = ชื่อที่ติดมากับรูปตอนคัดลอกจากเว็บ (alt) / ชื่อไฟล์
 *     · ไม่ใช้ AI (เจ้าของสั่งเอาออก 2026-12-06) · ตรงเล่มอื่นในคิว = ปุ่ม "ใส่ให้เล่มนั้นแทน"
 *     ตัวจับคู่ = lib/book-cover-match (กฎเดียวกับส่วนเสริม Chrome)
 * 3. ไล่ทีละเล่ม: บันทึกแล้วไปเล่มถัดไปเอง · Enter = บันทึก · ← → = เล่มก่อน/ถัดไป · ข้ามได้
 *
 * 2 แบบ:
 * - บันทึกเลย (ชั้นหนังสือ) → POST /api/book-library/set-cover · แจ้งผลมีปุ่ม "ย้อนกลับ" (คืนปกเดิม)
 * - เลือกอย่างเดียว (onPick · ร่างใน "โยนรูปให้ AI") → คืนปกให้ผู้เรียก ไม่บันทึกเอง
 *
 * ของกลางที่ใช้: ERPModal · useFileDrop (ลาก/Ctrl+V) · useToast (undo) · lib/book-cover-shops · lib/book-cover-search (ฝั่ง API)
 */

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  COVER_SHOP_PREF_KEY, coverSearchText, coverShopPrefOf, DEFAULT_COVER_SHOPS, enabledCoverShops, loadLegacyLocalShops,
  moveShop, parseCoverShopPref, resolveCoverShops, shopSearchUrl, type CoverShop, type CoverShopPref,
} from "@/lib/book-cover-shops";
import { useUserPref } from "@/lib/use-user-pref";
import { fileToCover } from "./cover-image";
import { fileText, htmlImg, matchFromTexts } from "@/lib/book-cover-match";

export type FillBook = { id?: string; title: string; series: string; volume: string; cover_r2_key?: string | null };
/** ปกที่ได้ — data = รูปที่ย่อแล้ว (ลาก/วาง/เลือกไฟล์) · url = ลิงก์รูปภายนอก (จากลิงก์ที่วาง) */
export type PickedCover = { data?: string; url?: string; preview: string; matched: boolean | null; pageTitle: string | null };

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await apiFetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok && !j.error) throw new Error(`HTTP ${res.status}`);
  return j as T;
}

const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());
const typing = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
};
/** ลิงก์จากของที่ลากมา (รูปจากเว็บอื่น = ลิงก์รูป) */
function droppedUrl(dt: DataTransfer): string {
  const list = dt.getData("text/uri-list").split(/\r?\n/).find((l) => l && !l.startsWith("#")) ?? "";
  if (isUrl(list)) return list.trim();
  const html = dt.getData("text/html");
  const src = /<img[^>]+src=["']([^"']+)["']/i.exec(html)?.[1] ?? "";
  if (isUrl(src)) return src.replace(/&amp;/g, "&");
  const txt = dt.getData("text/plain").trim();
  return isUrl(txt) ? txt : "";
}

export function CoverFillModal({ open, onClose, queue, start = 0, onSaved, onPick, zIndex }: {
  open: boolean;
  onClose: () => void;
  /** เล่มที่จะไล่เติม (ชั้นหนังสือ: เล่มที่ไม่มีปกของชุด · เปลี่ยนปกเล่มเดียว: 1 เล่ม) */
  queue: FillBook[];
  start?: number;
  /** บันทึกแล้ว (โหลดชั้นใหม่) */
  onSaved?: () => void;
  /** มี = แบบเลือกอย่างเดียว (ไม่บันทึก) */
  onPick?: (c: PickedCover) => void;
  zIndex?: number;
}) {
  const toast = useToast();
  const phone = useMediaQuery("(max-width: 767px)");
  const [idx, setIdx] = useState(start);
  const [cand, setCand] = useState<PickedCover | null>(null);
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [saved, setSaved] = useState<Record<string, string>>({});   // id → r2 key ที่ใส่ในรอบนี้
  const [pref, setPref] = useUserPref<CoverShopPref | null>(COVER_SHOP_PREF_KEY, null, parseCoverShopPref);
  const [legacy, setLegacy] = useState<CoverShop[] | null>(null);   // ค่าเก่าในเครื่อง (ก่อนเก็บในบัญชี)
  const [draft, setDraft] = useState<CoverShop[] | null>(null);     // ระหว่างแก้ (กันแถวที่ยังพิมพ์ไม่ครบหาย)
  const [editShops, setEditShops] = useState(false);
  const [uriOver, setUriOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  // ชื่อที่ติดมากับรูป (ฟรี) ของรูปที่วาง/เลือกเอง
  const [hint, setHint] = useState("");
  const pasteHint = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const keepCand = useRef(false);

  useEffect(() => { if (open) setLegacy(loadLegacyLocalShops()); }, [open]);
  const shops = draft ?? (pref ? resolveCoverShops(pref) : legacy ?? DEFAULT_COVER_SHOPS);
  useEffect(() => { if (open) { setIdx(Math.min(Math.max(0, start), Math.max(0, queue.length - 1))); setSaved({}); } }, [open, start, queue.length]);
  // เปลี่ยนเล่ม = ล้างปกที่ยังไม่บันทึก
  useEffect(() => {
    if (keepCand.current) { keepCand.current = false; return; }   // "ใส่ให้เล่มนั้นแทน" = ย้ายเล่มโดยเก็บปกไว้
    setCand(null); setLink(""); setMsg(null); setHint("");
  }, [idx]);

  const book = queue[idx] ?? null;
  const q = book ? coverSearchText(book) : "";
  const onShops = useMemo(() => enabledCoverShops(shops), [shops]);
  const pickMode = !!onPick;
  const left = queue.filter((b) => !(b.id && saved[b.id])).length;

  // ── เอาปกเข้ามา
  const takeFile = useCallback(async (f: File | undefined) => {
    if (!f) return;
    setMsg(null);
    try {
      const data = await fileToCover(f);
      const ph = pasteHint.current;
      setHint((Date.now() - ph.at < 3000 ? ph.text : "") || fileText(f.name));
      pasteHint.current = { text: "", at: 0 };
      setCand({ data, preview: data, matched: null, pageTitle: null });
    } catch (e) { setMsg((e as Error).message); }
  }, []);

  const takeLink = useCallback(async (raw: string) => {
    const url = raw.trim();
    if (!book || !url) return;
    if (!/^https:\/\//i.test(url)) { setMsg("ต้องเป็นลิงก์ https://"); return; }
    setBusy("read"); setMsg(null);
    try {
      const j = await post<{ image?: string; page_title?: string | null; matched?: boolean | null; error: string | null }>(
        "/api/book-library/set-cover", { op: "resolve", url, title: book.title, series: book.series, volume: book.volume });
      if (j.error || !j.image) { setMsg(j.error ?? "อ่านลิงก์ไม่ได้"); return; }
      setCand({ url: j.image, preview: j.image, matched: j.matched ?? null, pageTitle: j.page_title ?? null });
    } catch (e) { setMsg((e as Error).message ?? "อ่านลิงก์ไม่ได้"); }
    finally { setBusy(null); }
  }, [book]);

  const drop = useFileDrop((files) => void takeFile(files[0]), { accept: "image/", disabled: !open, onReject: () => setMsg("วางได้เฉพาะรูป") });
  const zone = drop.zone("cover");
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
  const zoneProps = {
    ...zone,
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (hasFiles(e)) { zone.onDragOver(e); return; }
      if (e.dataTransfer.types.includes("text/uri-list") || e.dataTransfer.types.includes("text/plain")) {
        e.preventDefault(); e.dataTransfer.dropEffect = "copy"; if (!uriOver) setUriOver(true);
      }
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => { zone.onDragLeave(e); const to = e.relatedTarget as Node | null; if (!to || !e.currentTarget.contains(to)) setUriOver(false); },
    onDrop: (e: DragEvent<HTMLElement>) => {
      setUriOver(false);
      if (hasFiles(e) && e.dataTransfer.files.length) { zone.onDrop(e); return; }
      const url = droppedUrl(e.dataTransfer);
      if (!url) return;
      e.preventDefault();
      setLink(url);
      void takeLink(url);
    },
  };

  // วางลิงก์ (Ctrl+V ข้อความ) ตอนไม่ได้พิมพ์ในช่องไหน
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      if ((e.clipboardData?.files.length ?? 0) > 0) {   // วางรูป: เก็บชื่อที่ติดมากับรูป (alt) ไว้จับคู่ — ตัวรับรูป = useFileDrop
        pasteHint.current = { text: htmlImg(e.clipboardData?.getData("text/html") ?? "").alt, at: Date.now() };
        return;
      }
      if (e.defaultPrevented || typing(e.target)) return;
      const t = e.clipboardData?.getData("text/plain")?.trim() ?? "";
      if (!isUrl(t)) return;
      e.preventDefault();
      setLink(t);
      void takeLink(t);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [open, takeLink]);

  // ── รูปที่วางเอง: เป็นเล่มไหน (ฟรีจากชื่อที่ติดมา)
  const own = !!cand?.data;
  const read = useMemo(() => (own
    ? matchFromTexts([{ from: "ชื่อที่ติดมากับรูป", text: hint }], queue)
    : { books: [] as FillBook[], from: "", text: "" }), [own, hint, queue]);
  const readTop = (read.books[0] ?? null) as FillBook | null;
  const readIdx = readTop ? queue.indexOf(readTop) : -1;
  const readMatched: boolean | null = !own ? null : readIdx === idx ? true : hint ? false : null;

  const moveCandTo = (i: number) => { if (i < 0 || i === idx) return; keepCand.current = true; setIdx(i); };

  // ── บันทึก / ไปเล่มถัดไป
  const nextUnsaved = useCallback((from: number, done: Record<string, string>) => {
    for (let i = from + 1; i < queue.length; i++) if (!(queue[i].id && done[queue[i].id!])) return i;
    for (let i = 0; i < from; i++) if (!(queue[i].id && done[queue[i].id!])) return i;
    return -1;
  }, [queue]);

  const close = useCallback(() => { setCand(null); setLink(""); setMsg(null); setEditShops(false); setDraft(null); onClose(); }, [onClose]);

  const skip = useCallback(() => { if (queue.length > 1) setIdx((i) => (i + 1) % queue.length); }, [queue.length]);

  const save = useCallback(async () => {
    if (!book || !cand || busy) return;
    if (pickMode) { onPick?.(cand.data ? { ...cand, matched: readMatched, pageTitle: read.text || null } : cand); close(); return; }
    if (!book.id) return;
    setBusy("save"); setMsg(null);
    try {
      const j = await post<{ r2_key?: string; before?: { cover_r2_key: string | null }; error: string | null }>("/api/book-library/set-cover", {
        op: "save", id: book.id, matched: cand.data ? readMatched : cand.matched, cover: cand.data ? { data: cand.data } : { url: cand.url },
      });
      if (j.error || !j.r2_key) { setMsg(j.error ?? "บันทึกไม่สำเร็จ"); return; }
      const id = book.id, before = j.before ?? { cover_r2_key: null };
      const label = book.volume ? `เล่ม ${book.volume}` : book.title;
      toast.undo(`ใส่ปก${label}แล้ว`, async () => {
        const u = await post<{ error: string | null }>("/api/book-library/set-cover", { op: "undo", id, before });
        if (u.error) toast.error(u.error); else toast.success(`คืนปกเดิมของ${label}แล้ว`);
        setSaved((s) => { const n = { ...s }; delete n[id]; return n; });
        onSaved?.();
      }, { ms: 10000 });
      const done = { ...saved, [id]: j.r2_key };
      setSaved(done);
      onSaved?.();
      const nx = nextUnsaved(idx, done);
      if (nx < 0) { if (queue.length > 1) toast.success("เติมปกครบทุกเล่มในรายการแล้ว"); close(); }
      else setIdx(nx);
    } catch (e) { setMsg((e as Error).message ?? "บันทึกไม่สำเร็จ"); }
    finally { setBusy(null); }
  }, [book, cand, busy, pickMode, onPick, close, toast, onSaved, saved, nextUnsaved, idx, queue.length, readMatched, read.text]);

  // Enter = บันทึก · ← → = เล่มก่อน/ถัดไป (ตอนไม่ได้พิมพ์ในช่อง)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Enter" && cand) { e.preventDefault(); void save(); }
      else if (e.key === "ArrowRight" && queue.length > 1) { e.preventDefault(); setIdx((i) => Math.min(queue.length - 1, i + 1)); }
      else if (e.key === "ArrowLeft" && queue.length > 1) { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, cand, save, queue.length]);

  const openShop = (s: CoverShop) => {
    const url = shopSearchUrl(s, q);
    if (!url) { toast.error(`ลิงก์ของร้าน ${s.label} ไม่ถูกต้อง — กด "ตั้งร้าน" เพื่อแก้`); return; }
    window.open(url, "_blank", "noopener,noreferrer");
  };
  /** เปลี่ยนรายชื่อร้าน = บันทึกลงบัญชี (พิมพ์ชื่อ/ลิงก์ รอหยุดพิมพ์ 0.6 วิ) · ส่วนเสริมใช้ค่าเดียวกัน */
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setShopList = (list: CoverShop[], typingNow = false) => {
    setDraft(list);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (typingNow) saveTimer.current = setTimeout(() => setPref(coverShopPrefOf(list)), 600);
    else setPref(coverShopPrefOf(list));
  };
  const removeShop = (i: number) => {
    const before = shops, gone = shops[i];
    setShopList(shops.filter((_, j) => j !== i));
    toast.undo(`ลบร้าน ${gone?.label ?? ""} แล้ว`, () => setShopList(before));
  };

  if (!book) return null;
  const savedKey = book.id ? saved[book.id] : undefined;
  const curKey = savedKey ?? book.cover_r2_key ?? null;
  const preview = cand?.preview ?? (curKey ? r2ImageUrl(curKey, 220) : null);
  const btn = "h-8 px-2.5 text-xs rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50";

  return (
    <ERPModal
      open={open}
      onClose={close}
      size="md"
      zIndex={zIndex}
      title={queue.length > 1 ? `🖼 เติมปก — ${book.series || book.title}` : `🖼 ${book.cover_r2_key ? "เปลี่ยนปก" : "เติมปก"} — ${book.volume ? `${book.series || book.title} เล่ม ${book.volume}` : book.title}`}
      description={queue.length > 1 ? `ไล่ทีละเล่ม · เหลือ ${left} จาก ${queue.length} เล่ม · Enter = บันทึก · ← → = เล่มก่อน/ถัดไป` : "หาในร้าน แล้วลากรูป · Ctrl+V · หรือวางลิงก์กลับมา (ไม่เสียค่า AI)"}
      hasUnsavedChanges={!!cand && !busy}
      footer={
        <>
          {queue.length > 1 && (
            <button onClick={skip} disabled={!!busy} className="mr-auto h-9 px-3 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50">ข้ามเล่มนี้</button>
          )}
          <button onClick={close} disabled={busy === "save"} className="h-9 px-4 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 disabled:opacity-50">
            {queue.length > 1 ? "เสร็จ" : "ยกเลิก"}
          </button>
          <button onClick={() => void save()} disabled={!cand || !!busy}
            className="h-9 px-4 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40">
            {busy === "save" ? "กำลังบันทึก…" : pickMode ? "ใช้ปกนี้" : nextUnsaved(idx, saved) >= 0 && queue.length > 1 ? "บันทึก แล้วไปเล่มถัดไป" : "บันทึกปก"}
          </button>
        </>
      }
    >
      <div {...drop.guard} {...zoneProps} className="relative space-y-3">
        <FileDropHint show={drop.over === "cover" || uriOver} label="วางปกตรงนี้" />

        {/* เล่มที่กำลังเติม + เลื่อนเล่ม */}
        {queue.length > 1 && (
          <div className="flex items-center gap-2">
            <button onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} aria-label="เล่มก่อน" className={`${btn} disabled:opacity-40`}>‹</button>
            <div className="flex-1 min-w-0 text-sm font-medium text-slate-700 truncate">
              {book.volume ? `เล่ม ${book.volume}` : book.title} <span className="text-xs font-normal text-slate-400">({idx + 1}/{queue.length})</span>
              {savedKey && <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">ใส่ปกแล้ว</span>}
            </div>
            <button onClick={() => setIdx((i) => Math.min(queue.length - 1, i + 1))} disabled={idx >= queue.length - 1} aria-label="เล่มถัดไป" className={`${btn} disabled:opacity-40`}>›</button>
          </div>
        )}

        <div className={`flex gap-4 ${phone ? "flex-col items-center" : ""}`}>
          {/* ปก */}
          <div className="shrink-0 text-center">
            <div className={`w-[110px] h-[156px] rounded-md overflow-hidden flex items-center justify-center ${preview ? "ring-1 ring-black/10 bg-slate-100" : "border border-dashed border-slate-300 text-slate-400 text-xs"}`}>
              {preview ? <img src={preview} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : "ยังไม่มีปก"}
            </div>
            {cand && <div className="text-[10px] text-blue-600 mt-1">ปกใหม่ (ยังไม่บันทึก)</div>}
            {cand && <button onClick={() => setCand(null)} className="text-[10px] text-slate-400 hover:text-rose-600 hover:underline">เอาออก</button>}
          </div>

          <div className="flex-1 min-w-0 w-full">
            {/* 1. เปิดร้าน */}
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs text-slate-500">1. เปิดค้นในร้าน (แท็บใหม่ · ชื่อเล่มใส่ให้แล้ว)</span>
              <button onClick={() => { setEditShops((v) => !v); setDraft(null); }} className="text-[11px] text-slate-400 hover:text-blue-600 hover:underline">{editShops ? "ปิด" : "ตั้งร้าน"}</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {onShops.length === 0 && <span className="text-xs text-slate-400">ปิดทุกร้านไว้ — กด "ตั้งร้าน" เพื่อเปิด</span>}
              {onShops.map((s) => (
                <button key={s.id} onClick={() => openShop(s)} title={`ค้น "${q}" ใน ${s.label}`} className={btn}>{s.label} ↗</button>
              ))}
            </div>
            {editShops && (
              <div className="mt-2 p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="text-[11px] text-slate-500">เรียง ↑↓ = หาร้านไหนก่อน · ปิดสวิตช์ = ไม่ต้องหา · ลิงก์ใส่ <code className="px-1 bg-white rounded">{"{q}"}</code> ตรงชื่อเล่ม · ใช้ได้ทุกเครื่อง + ส่วนเสริม Chrome</div>
                {shops.map((s, i) => (
                  <div key={s.id} className={`flex items-center gap-1 ${s.off ? "opacity-50" : ""}`}>
                    <span className="w-4 text-center text-[10px] text-slate-400">{s.off ? "–" : shops.slice(0, i + 1).filter((x) => !x.off).length}</span>
                    <button onClick={() => setShopList(moveShop(shops, i, -1))} disabled={i === 0} aria-label="เลื่อนขึ้น" className="w-6 h-7 rounded text-slate-500 hover:bg-white disabled:opacity-30">↑</button>
                    <button onClick={() => setShopList(moveShop(shops, i, 1))} disabled={i === shops.length - 1} aria-label="เลื่อนลง" className="w-6 h-7 rounded text-slate-500 hover:bg-white disabled:opacity-30">↓</button>
                    <button role="switch" aria-checked={!s.off} title={s.off ? "ปิดอยู่ — ไม่หาร้านนี้" : "เปิดอยู่"}
                      onClick={() => setShopList(shops.map((x, j) => (j === i ? { ...x, off: !x.off } : x)))}
                      className={`relative w-8 h-[18px] shrink-0 rounded-full transition-colors ${s.off ? "bg-slate-300" : "bg-blue-500"}`}>
                      <span className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all ${s.off ? "left-[2px]" : "left-[16px]"}`} />
                    </button>
                    <input value={s.label} onChange={(e) => setShopList(shops.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)), true)}
                      className="h-7 w-24 px-1.5 text-xs border border-slate-200 rounded" placeholder="ชื่อร้าน" />
                    <input value={s.url} onChange={(e) => setShopList(shops.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)), true)}
                      className="h-7 flex-1 min-w-0 px-1.5 text-xs border border-slate-200 rounded" placeholder="https://.../search?q={q}" />
                    <button onClick={() => removeShop(i)} title="ลบร้านนี้" className="w-7 h-7 rounded text-slate-400 hover:bg-white hover:text-rose-600">✕</button>
                  </div>
                ))}
                <div className="flex gap-3">
                  <button onClick={() => setShopList([...shops, { id: `c${Date.now().toString(36)}`, label: "ร้านใหม่", url: "https://" }])} className="text-[11px] text-blue-600 hover:underline">+ เพิ่มร้าน</button>
                  <button onClick={() => { const before = shops; setShopList(DEFAULT_COVER_SHOPS); toast.undo("คืนรายชื่อร้านค่าเริ่มต้นแล้ว", () => setShopList(before)); }} className="text-[11px] text-slate-400 hover:underline">คืนค่าเริ่มต้น</button>
                </div>
              </div>
            )}

            {/* 2. เอาปกกลับมา */}
            <div className="text-xs text-slate-500 mt-3 mb-1.5">2. เอาปกกลับมา — วิธีไหนก็ได้</div>
            <button type="button" onClick={() => fileRef.current?.click()}
              className="w-full rounded-lg border-2 border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/30 px-3 py-3 text-center text-xs text-slate-600">
              {phone ? "แตะเพื่อเลือกรูปปกที่บันทึกไว้ (หรือถ่ายรูปปก)" : "ลากรูปปกจากเว็บร้านมาวาง · คลิกขวาที่รูป > คัดลอกรูปภาพ แล้ว Ctrl+V · หรือกดเลือกไฟล์"}
            </button>
            <input ref={fileRef} type="file" accept="image/*" hidden
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void takeFile(f); }} />
            <div className="flex gap-1.5 mt-1.5">
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="หรือวางลิงก์หน้าสินค้า / ลิงก์รูป https://…"
                onPaste={(e) => { const t = e.clipboardData.getData("text/plain").trim(); if (isUrl(t)) { e.preventDefault(); setLink(t); void takeLink(t); } }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void takeLink(link); } }}
                className="h-8 flex-1 min-w-0 px-2 text-xs border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-300" />
              <button onClick={() => void takeLink(link)} disabled={!link.trim() || busy === "read"} className={`${btn} disabled:opacity-40`}>
                {busy === "read" ? "กำลังอ่าน…" : "อ่านลิงก์"}
              </button>
            </div>

            {/* ผลตรวจ */}
            <div className="mt-2 min-h-[22px] text-[11px]">
              {msg ? <span className="text-rose-600">{msg}</span>
                : cand?.matched === true ? <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">ชื่อตรง: {cand.pageTitle}</span>
                : cand?.matched === false ? <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">ชื่อหน้าไม่ตรงกับเล่มนี้ ({cand.pageTitle}) — เช็กเลขเล่มก่อนบันทึก</span>
                : cand && readMatched === true ? <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">ตรงกับเล่มนี้ (จาก{read.from}): {read.text}</span>
                : cand && readTop && readIdx >= 0 ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5">
                    <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">ดูเหมือนเป็น{readTop.volume ? `เล่ม ${readTop.volume}` : readTop.title} (จาก{read.from})</span>
                    <button onClick={() => moveCandTo(readIdx)} className="text-blue-600 hover:underline">ใส่ให้{readTop.volume ? `เล่ม ${readTop.volume}` : "เล่มนั้น"}แทน</button>
                  </span>)
                : cand ? (
                  <span className="inline-flex flex-wrap items-center gap-1.5 text-slate-500">
                    {hint ? <>ชื่อที่ติดมา: “{hint}” — ไม่ตรงเล่มในรายการ</>
                      : <>รูปนี้ไม่มีชื่อติดมา — ดูให้แน่ใจว่าเป็นเล่ม {book.volume || "นี้"}</>}
                  </span>)
                : <span className="text-slate-400">{phone ? "แอปร้าน: กดแชร์ > คัดลอกลิงก์ แล้ววางในช่องด้านบน" : "ยังไม่มีปกใหม่"}</span>}
            </div>
          </div>
        </div>
      </div>
    </ERPModal>
  );
}
