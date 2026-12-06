"use client";

/**
 * ชั้นหนังสือ (Bookshelf view) — มุมมองรูปปกของ /book-library
 *
 * จัดเล่มเป็น "ชั้น" ตามชุด/ซีรีส์ เรียงตามเล่มที่ · กดที่ปกเพื่อเปิดรายละเอียด/แก้ไข
 * ข้อมูลมาจาก API กลาง /api/master-v2/book_library (ไม่ยิง Supabase ตรง)
 * รายละเอียด/ฟอร์มใช้ของกลาง MasterRecordDrawer ตัวเดียวกับหน้าตาราง — แก้ที่เดียวเหมือนกันทั้งสองมุมมอง
 *   หน้าดู = components/book-library/book-detail-view (ปกใหญ่ ไม่มีแท็บ) · ◀ ▶ = navIds ตามลำดับชั้น · ลำดับ/เปิดเล่มฝากไว้ที่ lib/book-nav-store
 * 🗑 โหมดลบปก: ปุ่มบนหัว → ติ๊กปก (Shift = เป็นช่วง · "เลือกทั้งชุด") → ลบทีเดียว (รูปใน R2 ยังเก็บ · ย้อนกลับได้ทั้งรอบ · audit ทุกเล่ม)
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/modal";
import { useSelectMode } from "@/components/select-mode";
import { clearBookNav, onBooksChanged, setBookNav } from "@/lib/book-nav-store";
import dynamic from "next/dynamic";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { getStatusStyle } from "@/lib/status-config";
import { useViewPref } from "@/lib/use-view-pref";
import { ImportMailModal } from "./import-mail-modal";
import { SeriesWizardModal } from "./series-wizard-modal";
import { SeriesEditModal } from "./series-edit-modal";
import { BookSeriesListView } from "./series-list-view";
import { PhotoImportModal } from "./photo-import-modal";
import { CoverFillModal, type FillBook } from "./cover-fill-modal";
import { ExtensionModal } from "./extension-modal";
import { useBookExt } from "./use-book-ext";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { SeriesLocationBadge, useSeriesLocations } from "@/components/book-library/book-location";

const MasterRecordDrawer = dynamic(
  () => import("@/components/master-crud").then((m) => m.MasterRecordDrawer),
  { ssr: false },
);

type Book = {
  id: string;
  title: string;
  title_en: string;
  author: string;
  series: string;
  volume: string;
  category: string;
  status: string;
  series_status: string;   // "" | ongoing | ended — ชุดจบหรือยัง (ทั้งชุดค่าเดียวกัน)
  store_id: string | null;
  rating: number | null;
  cover_r2_key: string | null;
};

const STATUSES = ["owned", "wishlist", "upcoming", "skipped"] as const;
const NO_SERIES = "__no_series__";   // ชั้น "ไม่ได้จัดชุด" — เรียงไว้ท้ายสุดเสมอ

/** ป้าย "จบแล้ว / ยังไม่จบ" บนหัวชั้น — บอกว่ายังต้องตามเก็บเล่มใหม่อีกไหม */
const SERIES_BADGE: Record<string, { label: string; cls: string }> = {
  ended:   { label: "จบแล้ว",   cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  ongoing: { label: "ยังไม่จบ", cls: "bg-amber-50 text-amber-700 border-amber-200" },
};

/** เลขเล่มเรียงแล้ว → ช่วงสั้น ๆ: [1,2,3,5,6,9] → "1-3, 5-6, 9" */
function toRangeText(nums: number[]): string {
  if (nums.length === 0) return "";
  const out: string[] = [];
  let start = nums[0], prev = nums[0];
  for (let i = 1; i <= nums.length; i++) {
    const cur = nums[i];
    if (cur !== prev + 1) { out.push(start === prev ? String(start) : `${start}-${prev}`); start = cur; }
    prev = cur;
  }
  return out.join(", ");
}

/** เลขเล่มจากช่อง "เล่มที่" (ไม่ใช่ตัวเลข = null) */
const volumeNum = (v: string) => {
  const n = parseFloat(String(v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : null;
};

/**
 * สรุปชุดหนึ่งชั้น — "มีเล่มอะไรบ้าง ถึงเล่มไหน ขาดเล่มไหน"
 * ขาด = เลขที่อยู่ระหว่างเล่มแรกถึงเล่มสุดท้ายแต่ไม่มีในคลังเลย (เช่น มี 1-33 แต่ไม่มี 20)
 */
function seriesSummary(list: Book[]) {
  const nums: number[] = [];
  let specials = 0;     // เล่มพิเศษที่เป็นข้อความ เช่น "Official Book"
  let unnumbered = 0;   // ไม่ได้กรอกเล่มที่เลย
  for (const b of list) {
    const raw = String(b.volume ?? "").trim();
    const n = volumeNum(raw);
    if (n !== null) nums.push(n);
    else if (raw) specials++;
    else unnumbered++;
  }
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  if (sorted.length === 0) return { sorted, min: null, max: null, missing: [] as number[], specials, unnumbered };
  const min = sorted[0], max = sorted[sorted.length - 1];
  const have = new Set(sorted);
  const missing: number[] = [];
  // เล่ม .5 (เช่น 25.5) ไม่นับเป็นช่องว่าง — ไล่เฉพาะจำนวนเต็มในช่วง
  for (let i = Math.ceil(min); i <= Math.floor(max); i++) if (!have.has(i)) missing.push(i);
  return { sorted, min, max, missing, specials, unnumbered };
}

/** ข้อความสรุปหน้าชั้น เช่น "เล่ม 1-33 · ขาด 20" หรือ "เล่ม 1-23 · ครบ" */
function summaryText(s: ReturnType<typeof seriesSummary>): string {
  if (s.min === null) {
    const bits = [s.specials > 0 ? `พิเศษ ${s.specials}` : "", s.unnumbered > 0 ? `ไม่ระบุเล่มที่ ${s.unnumbered}` : ""].filter(Boolean);
    return bits.join(" · ");
  }
  const range = s.min === s.max ? `เล่ม ${s.min}` : `เล่ม ${s.min}-${s.max}`;
  const tail = s.missing.length > 0 ? `ขาด ${toRangeText(s.missing)}` : "ครบ";
  return `${range} · ${tail}`;
}

const DISPLAYS = ["covers", "list", "series"] as const;   // series = รวมเป็นเรื่อง (หนึ่งแถวต่อเรื่อง · series-list-view)
type Display = (typeof DISPLAYS)[number];

/** เรียงเล่มที่แบบเข้าใจตัวเลข (เล่ม 2 มาก่อนเล่ม 10) */
const volumeOrder = (v: string) => {
  const n = parseFloat(String(v).replace(/[^\d.]/g, ""));
  return isFinite(n) ? n : Number.MAX_SAFE_INTEGER;
};

/**
 * ghostKey = ปกชั่วคราว: เล่มที่ยังไม่มีปก โชว์ปกเล่มแรกของชุดแบบจาง ๆ + เลขเล่ม (แค่โชว์ ไม่บันทึก)
 * onChangeCover = ปุ่ม "เปลี่ยนปก" มุมขวาบน (ชี้เมาส์ถึงเห็น · มือถือเห็นตลอด)
 */
function Cover({ book, ghostKey, onChangeCover, picking, picked }: { book: Book; ghostKey?: string | null; onChangeCover?: () => void; picking?: boolean; picked?: boolean }) {
  const src = r2ImageUrl(book.cover_r2_key, 220);
  const ghost = !src && ghostKey ? r2ImageUrl(ghostKey, 220) : null;
  const st = getStatusStyle(book.status, "book_library");
  return (
    <div className="w-[104px] shrink-0 group cursor-pointer">
      <div className="relative w-[104px] h-[150px] rounded-md overflow-hidden shadow-md ring-1 ring-black/10
                      transition-transform duration-150 group-hover:-translate-y-1 group-hover:shadow-xl bg-slate-100">
        {src ? (
          <img src={src} alt="" loading="lazy" className="w-full h-full object-cover" />
        ) : ghost ? (
          <>
            <img src={ghost} alt="" loading="lazy" className="w-full h-full object-cover opacity-35 grayscale" />
            <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[10px] text-slate-700 font-medium px-1">ยังไม่มีปก</span>
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-slate-200 to-slate-300 px-1.5">
            <span className="text-2xl">📕</span>
            <span className="text-[10px] text-slate-600 text-center leading-tight line-clamp-3">{book.title}</span>
          </div>
        )}
        {/* สันหนังสือจาง ๆ ให้ดูเป็นเล่มจริง */}
        <div className="absolute inset-y-0 left-0 w-1.5 bg-black/15" />
        <span className={`absolute top-1 left-2.5 w-2 h-2 rounded-full ${st.dot} ring-1 ring-white`} title={st.label} />
        {picking && book.cover_r2_key && (
          <span className={`absolute inset-0 ${picked ? "ring-4 ring-inset ring-rose-500 bg-rose-500/20" : ""}`}>
            <span className={`absolute top-1 right-1 w-5 h-5 rounded border flex items-center justify-center text-xs font-bold ${picked ? "bg-rose-600 border-rose-600 text-white" : "bg-white/90 border-slate-300 text-transparent"}`}>✓</span>
          </span>
        )}
        {onChangeCover && !picking && (
          <button type="button" onClick={(e) => { e.stopPropagation(); onChangeCover(); }}
            title={book.cover_r2_key ? "เปลี่ยนปก — หาเองจากร้าน แล้วลากรูป / วางลิงก์" : "เติมปก — หาเองจากร้าน แล้วลากรูป / วางลิงก์"}
            className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-white/90 text-[10px] text-slate-700 shadow ring-1 ring-black/10 hover:bg-white sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100">
            🖼 {book.cover_r2_key ? "เปลี่ยนปก" : "เติมปก"}
          </button>
        )}
        {book.volume && (
          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/60 text-white text-[10px] font-medium tabular-nums">
            เล่ม {book.volume}
          </span>
        )}
      </div>
      <div className="mt-1.5 px-0.5">
        <div className="text-[11px] leading-tight text-slate-700 line-clamp-2" title={book.title}>{book.title}</div>
        {book.author && <div className="text-[10px] text-slate-400 truncate">{book.author}</div>}
      </div>
    </div>
  );
}

export function BookShelfView({ onSwitchToTable }: { onSwitchToTable: () => void }) {
  const canView = usePermission("books.view");
  const canEdit = usePermission("books.edit");
  const seriesLoc = useSeriesLocations();   // ที่เก็บของแต่ละชุด (ชั้นหนังสือ 3D)
  const toast = useToast();

  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [seriesOpen, setSeriesOpen] = useState(false);
  const [coverJob, setCoverJob] = useState<{ done: number; total: number; label: string } | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoFiles, setPhotoFiles] = useState<File[] | null>(null);
  const [fill, setFill] = useState<{ queue: FillBook[]; start: number } | null>(null);   // เติมปกเอง (snapshot รายการตอนเปิด)
  // ลากรูปมาวางที่ไหนก็ได้บนหน้า = เปิด "โยนรูปให้ AI" แล้วอ่านต่อทันที
  const pageDrop = useFileDrop((files) => { setPhotoFiles(files); setPhotoOpen(true); }, {
    accept: "image/", disabled: !canEdit || photoOpen || !!fill, paste: false,
    onReject: () => toast.error("ลากมาได้เฉพาะรูป"),
  });
  const [extOpen, setExtOpen] = useState(false);
  const [extJob, setExtJob] = useState<{ series: string; done: number; total: number } | null>(null);   // ส่วนเสริมกำลังหาชุดไหน
  const [editSeries, setEditSeries] = useState<string | null>(null);   // ชื่อชุดที่กำลังกด "จัดการชุด"
  // โชว์เป็นรูปปก หรือเป็นรายชื่อ/เลขเล่มแบบย่อ (จำไว้ต่อคน)
  const { view: display, setView: setDisplay, saveDefault: saveDisplay } = useViewPref<Display>("book_library_shelf_display", DISPLAYS, "covers");
  const goDisplay = useCallback((d: Display) => { setDisplay(d); void saveDisplay(d); }, [setDisplay, saveDisplay]);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/master-v2/book_library?limit=2000");
      const j = await res.json();
      if (j.error) { setError(String(j.error)); setBooks([]); }
      else setBooks((j.data ?? []) as Book[]);
    } catch (e) {
      setError((e as Error).message ?? "โหลดข้อมูลไม่สำเร็จ");
    }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  // หน้าดูหนังสือเปลี่ยน/ลบปก หรือแก้ช่อง → โหลดชั้นใหม่แบบเงียบ (ไม่กระพริบ)
  useEffect(() => onBooksChanged(() => void load({ silent: true })), [load]);

  /**
   * หารูปปกให้เล่มที่ยังไม่มีปก — ยิงทีละเล่ม (ไม่ยิงรัวพร้อมกัน กันโดนจำกัดจาก Google
   * และไม่ให้เซิร์ฟเวอร์ทำงานเกินเวลา) · โชว์ความคืบหน้า · หยุดทันทีถ้าติดปัญหาการตั้งค่า
   */
  /** ยิง find-cover ทีละเล่ม · web = ค้นร้านหนังสือไทยต่อเมื่อ Google ไม่เจอ (เสียเงิน) · คืนรายการเล่มที่ยังไม่เจอ */
  const runCoverPass = useCallback(async (targets: Book[], web: boolean, label: string): Promise<Book[] | null> => {
    const miss: Book[] = [];
    setCoverJob({ done: 0, total: targets.length, label });
    for (let i = 0; i < targets.length; i++) {
      try {
        const res = await apiFetch("/api/book-library/find-cover", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: targets[i].id, web }),
        });
        const j = await res.json();
        if (j.error) { toast.error(String(j.error)); setCoverJob(null); return null; }   // ตั้งค่าไม่ครบ/งบหมด → หยุดทั้งรอบ
        if (!j.found) miss.push(targets[i]);
      } catch { miss.push(targets[i]); }
      setCoverJob({ done: i + 1, total: targets.length, label });
    }
    setCoverJob(null);
    return miss;
  }, [toast]);

  /**
   * หารูปปก — Google Books (ฟรี) อย่างเดียว · ไม่ใช้ AI ค้นร้าน (เจ้าของสั่งเอาออก 2026-12-06)
   *   ที่ยังไม่เจอ → บอกให้ใช้ "เติมปกเอง" / ส่วนเสริม Chrome (ฟรี)
   * all = หาใหม่ทุกเล่ม ทับปกเดิม (ใช้แก้ปกผิด) · series = เฉพาะชุดนั้น
   */
  const findCovers = useCallback(async (opts: { all?: boolean; series?: string } = {}) => {
    const pool = opts.series ? books.filter((b) => (b.series ?? "").trim() === opts.series) : books;
    const targets = opts.all ? pool : pool.filter((b) => !b.cover_r2_key);
    if (targets.length === 0) { toast.info(opts.series ? "ชุดนี้มีปกครบแล้ว" : "ทุกเล่มมีรูปปกแล้ว"); return; }
    if (opts.all && !confirm(`หาปกใหม่ทั้งหมด ${targets.length} เล่ม — ปกเดิมที่ผิดจะถูกทับ (เล่มที่หาไม่เจอจะคงปกเดิมไว้)\n\nยืนยัน?`)) return;
    const miss = await runCoverPass(targets, false, "Google");
    if (miss === null) { await load(); return; }
    const got = targets.length - miss.length;
    await load();
    toast.success(`หาปกเสร็จ — เจอ ${got} จาก ${targets.length} เล่ม${miss.length ? ` · ที่เหลือ ${miss.length} เล่ม ใช้ "เติมปกเอง" หรือส่วนเสริม Chrome (ฟรี)` : ""}`);
  }, [books, toast, load, runCoverPass]);

  /** เล่มที่ขาดในชุด → เพิ่มเป็น "อยากได้" (ย้อนกลับได้จากแจ้งผล) */
  const addMissing = useCallback(async (series: string, nums: number[]) => {
    if (nums.length === 0) return;
    if (!confirm(`เพิ่ม "${series}" เล่ม ${toRangeText(nums)} (${nums.length} เล่ม) เป็น "อยากได้"?`)) return;
    try {
      const res = await apiFetch("/api/book-library/drafts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "save", rows: nums.map((n) => ({ title: `${series} เล่ม ${n}`, series, volume: String(n), status: "wishlist" })) }),
      });
      const j = await res.json();
      if (j.error) { toast.error(String(j.error)); return; }
      const created = (j.created ?? []) as { id: string }[];
      await load();
      toast.undo(`เพิ่มเป็นอยากได้ ${created.length} เล่ม`, async () => {
        await apiFetch("/api/book-library/drafts", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op: "undo", created: created.map((c) => c.id), updated: [] }),
        });
        await load();
      }, { ms: 10000 });
    } catch (e) { toast.error((e as Error).message ?? "เพิ่มไม่สำเร็จ"); }
  }, [toast, load]);

  // 🧩 ส่วนเสริม Chrome: สั่งหาทั้งชุดจากหัวชุด + ฟังความคืบหน้า (เสร็จแล้วโหลดชั้นใหม่)
  const ext = useBookExt((e) => {
    if (e.type === "ack") { if (!e.ok) toast.error(e.error ?? "ส่วนเสริมเริ่มไม่ได้"); else toast.info("ส่วนเสริมเริ่มหาแล้ว — ดูความคืบหน้าที่หัวชุด หรือไอคอนส่วนเสริม"); }
    else if (e.type === "run-start") setExtJob({ series: e.series, done: 0, total: e.total });
    else if (e.type === "run-progress") { setExtJob({ series: e.series, done: e.done, total: e.total }); if (e.done % 5 === 0) void load(); }
    else if (e.type === "run-error") { setExtJob(null); toast.error(e.error); }
    else if (e.type === "run-done") {
      setExtJob(null); void load();
      if (e.undone != null) toast.success(`ย้อนกลับปกที่ส่วนเสริมใส่ ${e.undone} เล่ม`);
      else toast.success(`ส่วนเสริมหาปก "${e.series}" เสร็จ — เจอ ${e.found} จาก ${e.total} เล่ม (ย้อนกลับได้ในส่วนเสริม)`);
    }
  });

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const b of books) c[b.status] = (c[b.status] ?? 0) + 1;
    return c;
  }, [books]);

  /** กรอง → จัดกลุ่มตามชุด → เรียงเล่ม */
  const shelves = useMemo(() => {
    const kw = q.trim().toLowerCase();
    const rows = books.filter((b) => {
      if (status && b.status !== status) return false;
      if (!kw) return true;
      return [b.title, b.title_en, b.author, b.series, b.volume, b.category].some((v) => String(v ?? "").toLowerCase().includes(kw));
    });
    const groups = new Map<string, Book[]>();
    for (const b of rows) {
      const key = (b.series ?? "").trim() || NO_SERIES;
      const g = groups.get(key); if (g) g.push(b); else groups.set(key, [b]);
    }
    return [...groups.entries()]
      .sort((a, b) =>
        (a[0] === NO_SERIES ? 1 : 0) - (b[0] === NO_SERIES ? 1 : 0) ||   // ชั้น "ไม่ได้จัดชุด" อยู่ท้ายสุด
        a[0].localeCompare(b[0], "th"))
      .map(([key, list]) => ({
        key,
        label: key === NO_SERIES ? "ไม่ได้จัดชุด" : key,
        // ทั้งชุดค่าเดียวกันอยู่แล้ว (ฐานข้อมูลคุมให้) — หยิบตัวแรกที่ระบุไว้มาโชว์
        seriesStatus: key === NO_SERIES ? "" : (list.find((b) => b.series_status)?.series_status ?? ""),
        // "มีเล่มอะไร ถึงเล่มไหน ขาดเล่มไหน" — ชั้น "ไม่ได้จัดชุด" ไม่ต้องสรุป (คนละเรื่องกันทั้งชั้น)
        summary: key === NO_SERIES ? null : seriesSummary(list),
        // ความคืบหน้าทั้งชุด — นับจากทุกเล่มของชุด (ไม่ขึ้นกับตัวกรองสถานะ/คำค้นบนหน้าจอ)
        progress: key === NO_SERIES ? null : (() => {
          const all = books.filter((b) => (b.series ?? "").trim() === key);
          const missing = seriesSummary(all).missing;
          const withCover = all.filter((b) => b.cover_r2_key).sort((x, y) => volumeOrder(x.volume) - volumeOrder(y.volume));
          return { owned: all.filter((b) => b.status === "owned").length, total: all.length + missing.length, covers: withCover.length, missing, ghostKey: withCover[0]?.cover_r2_key ?? null };
        })(),
        // ชื่อชุดภาษาอังกฤษ — ถอดจากชื่อเล่ม (ตัด " Vol. 23" ท้ายออก)
        labelEn: key === NO_SERIES ? "" : (list.find((b) => (b.title_en ?? "").trim())?.title_en ?? "").replace(/\s*Vol\.?\s*[\d.]+\s*$/i, "").trim(),
        books: list.sort((x, y) => volumeOrder(x.volume) - volumeOrder(y.volume) || x.title.localeCompare(y.title, "th")),
      }));
  }, [books, q, status]);

  const shown = shelves.reduce((n, s) => n + s.books.length, 0);

  // ◀ ▶ ในรายละเอียด = ตามลำดับที่เห็นบนชั้น (ชุด → เลขเล่ม)
  const navOrder = useMemo(() => shelves.flatMap((sh) => sh.books.map((b) => b.id)), [shelves]);
  // เปิดเล่มอื่นจากหน้าดู (แถวปกในชุด / ปัดที่ปก) — drawer กลางอ่านเล่มที่เปิดครั้งเดียวตอนเริ่ม → เปลี่ยน key ให้เปิดใหม่ที่เล่มนั้น
  const [drawerKey, setDrawerKey] = useState(0);
  useEffect(() => {
    setBookNav({ books, order: navOrder, open: (id: string) => { setCreating(false); setOpenId(id); setDrawerKey((k) => k + 1); } });
  }, [books, navOrder]);
  useEffect(() => () => clearBookNav(), []);

  // 🗑 โหมดลบปก
  const [coverDel, setCoverDel] = useState(false);
  const [delSel, setDelSel] = useState<Set<string>>(new Set());
  const [delAsk, setDelAsk] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  const delOrder = useMemo(() => shelves.flatMap((sh) => sh.books.filter((b) => b.cover_r2_key).map((b) => b.id)), [shelves]);
  const delSm = useSelectMode({ order: delOrder, selected: delSel, onChange: setDelSel, enabled: coverDel });
  const leaveDel = useCallback(() => { setCoverDel(false); setDelSel(new Set()); }, []);
  const coverPost = useCallback(async (body: unknown) => {
    const res = await apiFetch("/api/book-library/set-cover", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return (await res.json().catch(() => ({ error: `HTTP ${res.status}` }))) as { error?: string | null; removed?: { id: string; before: { cover_r2_key: string } }[]; restored?: number };
  }, []);
  const doRemoveCovers = useCallback(async () => {
    const ids = [...delSel];
    if (ids.length === 0) return;
    setDelBusy(true);
    const j = await coverPost({ op: "remove", ids });
    setDelBusy(false); setDelAsk(false);
    if (j.error) { toast.error(j.error); return; }
    const items = j.removed ?? [];
    leaveDel();
    await load({ silent: true });
    toast.undo(`ลบปก ${items.length} เล่มแล้ว`, async () => {
      const u = await coverPost({ op: "undo_many", items });
      if (u.error) toast.error(u.error); else toast.success(`คืนปก ${u.restored ?? items.length} เล่มแล้ว`);
      await load({ silent: true });
    }, { ms: 15000 });
  }, [delSel, coverPost, toast, leaveDel, load]);
  const disp: Display = coverDel ? "covers" : display;

  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  return (
    <PlaygroundShell>
      <div {...pageDrop.guard} {...pageDrop.zone("page")} className="relative p-4 md:p-6 max-w-[1400px] mx-auto min-h-[70vh]">
        <FileDropHint show={pageDrop.over === "page"} label="วางรูปปก/สันหนังสือ ให้ AI อ่านและลงคลังให้" />
        {/* หัวหน้า + สลับมุมมอง */}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">📚 คลังหนังสือ</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              ชั้นหนังสือ — จัดเรียงตามชุด/ซีรีส์ · กดที่ปกเพื่อดูหรือแก้ไข
            </p>
          </div>
          <div className="flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            <button onClick={onSwitchToTable}
              className="h-8 px-3 text-sm rounded-md text-slate-500 hover:bg-slate-50">📋 ตาราง</button>
            <button className="h-8 px-3 text-sm rounded-md bg-slate-800 text-white font-medium">📚 ชั้นหนังสือ</button>
          </div>
          <a href="/book-library/shelves" title="ผังตู้/กล่องหนังสือแบบ 3D — ดูว่าเรื่องไหนอยู่ตรงไหน" className="h-9 px-3 text-sm rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center">🗄 ชั้นหนังสือ 3D</a>
          {canEdit && (
            <>
              <button onClick={() => { setPhotoFiles(null); setPhotoOpen(true); }}
                title="ลาก/ถ่ายรูปปกหรือสันหนังสือ — AI อ่านชื่อ ชุด เล่มที่ แล้วหาปกให้ (ตรวจก่อนบันทึก)"
                className="h-9 px-4 text-sm font-medium rounded-lg bg-slate-800 text-white hover:bg-slate-700">📷 โยนรูปให้ AI</button>
              {books.some((b) => !b.cover_r2_key) && (
                <button onClick={() => findCovers()} disabled={!!coverJob}
                  title="หาปกให้เล่มที่ยังไม่มี — Google ก่อน (ฟรี) แล้วถามก่อนค้นร้านหนังสือไทย (เสียเงิน)"
                  className="h-9 px-4 text-sm font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50">
                  {coverJob ? `🖼 ${coverJob.label} ${coverJob.done}/${coverJob.total}…` : `🖼 หาปกที่ขาด (${books.filter((b) => !b.cover_r2_key).length})`}
                </button>
              )}
              {books.some((b) => b.cover_r2_key) && (
                <button onClick={() => findCovers({ all: true })} disabled={!!coverJob}
                  title="ค้นใหม่ทุกเล่ม ทับปกเดิม (ใช้เมื่อปกที่ได้มาผิด)"
                  className="h-9 px-4 text-sm font-medium rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-50">
                  🔄 หาปกใหม่ทั้งหมด
                </button>
              )}
              {books.some((b) => b.cover_r2_key) && (
                <button onClick={() => (coverDel ? leaveDel() : setCoverDel(true))}
                  title="เลือกปกที่จะลบ — ติ๊กทีละเล่ม / Shift = เป็นช่วง / เลือกทั้งชุด (ย้อนกลับได้)"
                  className={`h-9 px-4 text-sm font-medium rounded-lg border ${coverDel ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>🗑 ลบปก</button>
              )}
              <button onClick={() => setSeriesOpen(true)}
                className="h-9 px-4 text-sm font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">📚 เพิ่มทั้งชุด</button>
              <button onClick={() => setExtOpen(true)}
                title="ส่วนเสริม Chrome — ส่งปกจากหน้าร้านเข้าคลังกดเดียว / หาให้ทั้งชุด (ฟรี)"
                className="h-9 px-4 text-sm font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">🧩 ส่วนเสริม Chrome</button>
              <button onClick={() => setMailOpen(true)}
                className="h-9 px-4 text-sm font-medium rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">📧 จากอีเมล</button>
              <button onClick={() => setCreating(true)}
                className="h-9 px-4 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700">+ เพิ่มเล่ม</button>
            </>
          )}
        </div>

        {/* ค้นหา + กรองสถานะ */}
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา ชื่อเรื่อง / ผู้แต่ง / ชุด…"
            className="h-9 w-full sm:w-72 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-200" />
          <button onClick={() => setStatus(null)}
            className={`h-8 px-3 text-xs rounded-full border ${status === null ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
            ทั้งหมด ({books.length})
          </button>
          {STATUSES.map((s) => {
            const st = getStatusStyle(s, "book_library");
            const on = status === s;
            return (
              <button key={s} onClick={() => setStatus(on ? null : s)}
                className={`h-8 px-3 text-xs rounded-full border inline-flex items-center gap-1.5
                  ${on ? `${st.bg} ${st.text} ${st.border} ring-2 ${st.ring}` : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
                <span className={`w-2 h-2 rounded-full ${st.dot}`} />{st.label} ({counts[s] ?? 0})
              </button>
            );
          })}

          {/* โชว์เป็นปก หรือเป็นรายชื่อ/เลขเล่มย่อ (เห็นทั้งชุดจบในบรรทัดเดียว) */}
          <div className="ml-auto flex items-center rounded-lg border border-slate-200 bg-white p-0.5">
            <button onClick={() => goDisplay("covers")} title="โชว์รูปปก"
              className={`h-7 px-2.5 text-xs rounded-md ${display === "covers" ? "bg-slate-800 text-white font-medium" : "text-slate-500 hover:bg-slate-50"}`}>🖼 ปก</button>
            <button onClick={() => goDisplay("list")} title="โชว์เป็นรายชื่อ + เลขเล่ม (เห็นว่าขาดเล่มไหน)"
              className={`h-7 px-2.5 text-xs rounded-md ${display === "list" ? "bg-slate-800 text-white font-medium" : "text-slate-500 hover:bg-slate-50"}`}>📇 รายชื่อ</button>
            <button onClick={() => goDisplay("series")} title="รวมเป็นเรื่อง — หนึ่งแถวต่อเรื่อง แก้ชื่อเรื่องทีเดียวทุกเล่มเปลี่ยนตาม"
              className={`h-7 px-2.5 text-xs rounded-md ${display === "series" ? "bg-slate-800 text-white font-medium" : "text-slate-500 hover:bg-slate-50"}`}>📋 เรื่อง</button>
          </div>
        </div>

        {coverDel && (
          <div className="sticky top-2 z-20 mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 shadow-sm">
            <b className="font-semibold">🗑 โหมดลบปก</b>
            <span className="flex-1 min-w-[12rem] text-xs">{delSel.size ? `เลือกแล้ว ${delSel.size} เล่ม` : "กดที่ปกเพื่อติ๊ก · Shift+กด = เลือกเป็นช่วง · \"เลือกทั้งชุด\" ที่หัวชุด"} · ลบแล้วย้อนกลับได้</span>
            <button onClick={() => setDelSel(new Set(delOrder))} className="h-8 px-3 text-xs rounded-md border border-rose-200 bg-white hover:bg-rose-100">เลือกทั้งหมด ({delOrder.length})</button>
            {delSel.size > 0 && <button onClick={() => setDelSel(new Set())} className="h-8 px-3 text-xs rounded-md border border-rose-200 bg-white hover:bg-rose-100">ล้าง</button>}
            <button onClick={() => setDelAsk(true)} disabled={delSel.size === 0} className="h-8 px-3 text-xs font-medium rounded-md bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-40">ลบปก {delSel.size} เล่ม</button>
            <button onClick={leaveDel} className="h-8 px-3 text-xs rounded-md border border-rose-200 bg-white hover:bg-rose-100">ออก</button>
          </div>
        )}

        {/* ชั้นหนังสือ */}
        {loading ? (
          <div className="py-20 text-center text-slate-400">กำลังโหลด…</div>
        ) : error ? (
          <div className="py-16 text-center">
            <div className="text-4xl mb-2">⚠️</div>
            <div className="text-slate-700 font-medium">โหลดข้อมูลไม่สำเร็จ</div>
            <div className="text-sm text-slate-400 mt-1">{error}</div>
            <button onClick={() => void load()} className="mt-4 h-9 px-4 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">ลองใหม่</button>
          </div>
        ) : shown === 0 ? (
          <div className="py-16 text-center">
            <div className="text-5xl mb-3">📚</div>
            <div className="text-slate-700 font-medium">
              {books.length === 0 ? "ชั้นหนังสือยังว่างอยู่" : "ไม่พบเล่มที่ตรงกับที่ค้นหา"}
            </div>
            <div className="text-sm text-slate-400 mt-1">
              {books.length === 0 ? "กด \"+ เพิ่มเล่ม\" เพื่อเริ่มบันทึกเล่มแรก" : "ลองเปลี่ยนคำค้นหรือล้างตัวกรองสถานะ"}
            </div>
          </div>
        ) : disp === "series" ? (
          <BookSeriesListView books={books} q={q} status={status} canEdit={canEdit}
            onOpenBook={(id) => setOpenId(id)} onEditSeries={(s) => setEditSeries(s)}
            onAddMissing={(s, nums) => void addMissing(s, nums)} onChanged={() => void load({ silent: true })} />
        ) : (
          <div className={disp === "list" ? "space-y-1.5" : "space-y-8"}>
            {shelves.map((sh) => (
              <div key={sh.key} className={disp === "list" ? "rounded-lg border border-slate-200 bg-white px-2.5 py-2" : undefined}>
                <div className={`flex flex-wrap items-baseline gap-x-2 ${disp === "list" ? "gap-y-0.5 mb-1.5" : "gap-y-1 mb-2"}`}>
                  {/* กดชื่อชุด = จัดการทั้งชุด (เปลี่ยนชื่อ / จบหรือยัง / เพิ่ม-ลดจำนวนเล่ม / เล่มพิเศษ) */}
                  {canEdit && sh.key !== NO_SERIES ? (
                    <button onClick={() => setEditSeries(sh.key)} title="จัดการทั้งชุด — เปลี่ยนชื่อ / จบหรือยัง / เพิ่ม-ลดจำนวนเล่ม"
                      className="group text-sm font-semibold text-slate-700 hover:text-blue-700 inline-flex items-center gap-1">
                      {sh.label}
                      <span className="text-[10px] text-slate-300 group-hover:text-blue-500">⚙</span>
                    </button>
                  ) : (
                    <h2 className="text-sm font-semibold text-slate-700">{sh.label}</h2>
                  )}
                  {sh.labelEn && <span className="text-xs text-slate-400 italic">({sh.labelEn})</span>}
                  {sh.key !== NO_SERIES && <SeriesLocationBadge where={seriesLoc[sh.key]} />}
                  {coverDel && sh.books.some((b) => b.cover_r2_key) && (() => {
                    const ids = sh.books.filter((b) => b.cover_r2_key).map((b) => b.id);
                    const all = ids.every((id) => delSel.has(id));
                    return (
                      <button onClick={() => setDelSel((cur) => { const n = new Set(cur); for (const id of ids) { if (all) n.delete(id); else n.add(id); } return n; })}
                        className="text-[11px] px-2 py-0.5 rounded border border-rose-200 text-rose-700 bg-white hover:bg-rose-50">{all ? "เอาออกทั้งชุด" : `เลือกทั้งชุด (${ids.length})`}</button>
                    );
                  })()}
                  <span className="text-xs text-slate-400">{sh.books.length} เล่ม</span>
                  {SERIES_BADGE[sh.seriesStatus] && (
                    <span className={`text-[10px] px-1.5 py-0.5 rounded border ${SERIES_BADGE[sh.seriesStatus].cls}`}>
                      {SERIES_BADGE[sh.seriesStatus].label}
                    </span>
                  )}
                  {/* "เล่ม 1-33 · ขาด 20" — เห็นทั้งชุดจบในบรรทัดเดียว ไม่ต้องไล่นับปก */}
                  {sh.summary && summaryText(sh.summary) && (
                    <span className="text-xs text-slate-500">
                      {sh.summary.min === null ? summaryText(sh.summary) : (
                        <>
                          เล่ม {sh.summary.min === sh.summary.max ? sh.summary.min : `${sh.summary.min}-${sh.summary.max}`}
                          {" · "}
                          {sh.summary.missing.length > 0
                            ? <span className="text-rose-600 font-medium">ขาด {toRangeText(sh.summary.missing)}</span>
                            : <span className="text-emerald-600">ครบ</span>}
                          {sh.summary.specials > 0 && <span className="text-violet-600"> · พิเศษ {sh.summary.specials}</span>}
                          {sh.summary.unnumbered > 0 && <span className="text-slate-400"> · ไม่ระบุเล่มที่ {sh.summary.unnumbered}</span>}
                        </>
                      )}
                    </span>
                  )}
                  {sh.progress && (
                    <span className="ml-auto inline-flex flex-wrap items-center gap-1.5">
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border ${sh.progress.covers === sh.books.length ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-amber-50 text-amber-700 border-amber-200"}`}
                        title="เล่มที่มีรูปปกแล้ว">
                        ปก {sh.progress.covers}/{sh.books.length}
                      </span>
                      {canEdit && sh.progress.covers < sh.books.length && (
                        <button onClick={() => findCovers({ series: sh.key })} disabled={!!coverJob}
                          title="หาปกให้เล่มที่ยังไม่มีในชุดนี้ — Google ก่อน (ฟรี) แล้วถามก่อนค้นร้านหนังสือไทย"
                          className="text-[10px] px-1.5 py-0.5 rounded border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 disabled:opacity-50">หาปกชุดนี้</button>
                      )}
                      {canEdit && sh.progress.covers < sh.books.length && (
                        <button onClick={() => { const q = sh.books.filter((b) => !b.cover_r2_key); setFill({ queue: q, start: 0 }); }}
                          title="ไล่เติมปกทีละเล่มเอง — เปิดร้านในแท็บใหม่ แล้วลากรูป / Ctrl+V / วางลิงก์ (ฟรี)"
                          className="text-[10px] px-1.5 py-0.5 rounded border border-violet-200 text-violet-700 bg-violet-50 hover:bg-violet-100">เติมปกเอง ({sh.books.length - sh.books.filter((b) => b.cover_r2_key).length})</button>
                      )}
                      {canEdit && ext.installed && sh.progress.covers < sh.books.length && (
                        extJob?.series === sh.key
                          ? <span className="text-[10px] px-1.5 py-0.5 rounded border border-sky-200 text-sky-700 bg-sky-50">ส่วนเสริมกำลังหา {extJob.done}/{extJob.total}…</span>
                          : <button onClick={() => ext.findSeries(sh.key)} disabled={!!extJob}
                              title="ให้ส่วนเสริม Chrome เปิดร้านหาปกเล่มที่ขาดทีละเล่มเอง (ฟรี · ย้อนกลับได้ในส่วนเสริม)"
                              className="text-[10px] px-1.5 py-0.5 rounded border border-sky-200 text-sky-700 bg-sky-50 hover:bg-sky-100 disabled:opacity-50">🧩 หาด้วยส่วนเสริม</button>
                      )}
                      {canEdit && sh.progress.missing.length > 0 && (
                        <button onClick={() => addMissing(sh.key, sh.progress!.missing)}
                          title="เพิ่มเล่มที่ขาดเป็น อยากได้ (ย้อนกลับได้)"
                          className="text-[10px] px-1.5 py-0.5 rounded border border-rose-200 text-rose-600 bg-rose-50 hover:bg-rose-100">+ เล่มที่ขาดเป็นอยากได้</button>
                      )}
                    </span>
                  )}
                </div>
                {/* แถบความคืบหน้าชุด: มีแล้ว / ทั้งหมด (รวมเล่มที่ขาด) */}
                {sh.progress && (
                  <div className="flex items-center gap-2 -mt-1 mb-2" title={`มีแล้ว ${sh.progress.owned} จาก ${sh.progress.total} เล่ม (นับเล่มที่ขาดด้วย)`}>
                    <div className="h-1.5 flex-1 max-w-[320px] rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.round((sh.progress.owned / Math.max(1, sh.progress.total)) * 100)}%` }} />
                    </div>
                    <span className="text-[10px] text-slate-500 tabular-nums">มีแล้ว {sh.progress.owned}/{sh.progress.total}</span>
                  </div>
                )}

                {disp === "list" ? (
                  /* รายชื่อแบบย่อ — เลขเล่มที่มี (สีตามสถานะ) + เล่มที่ขาด (กรอบประ) กดที่เลขเพื่อเปิด/แก้เล่มนั้น */
                  <div className="flex flex-wrap gap-[3px]">
                    {sh.books.map((b) => {
                      const st = getStatusStyle(b.status, "book_library");
                      const num = volumeNum(b.volume);
                      const text = num ?? (b.volume.trim() || b.title);
                      return (
                        <button key={b.id} onClick={() => setOpenId(b.id)}
                          title={`${b.title} — ${st.label} (กดเพื่อแก้)`}
                          className={`h-6 min-w-[24px] px-1 text-[11px] leading-none rounded border tabular-nums max-w-[150px] truncate
                            ${st.bg} ${st.text} ${st.border} hover:brightness-95`}>
                          {text}
                        </button>
                      );
                    })}
                    {sh.summary?.missing.map((n) => (
                      <button key={`miss-${n}`} type="button" disabled={!canEdit}
                        onClick={() => addMissing(sh.key, [n])}
                        title={canEdit ? `เล่ม ${n} — ยังไม่มีในคลัง (กดเพื่อเพิ่มเป็น อยากได้)` : `เล่ม ${n} — ยังไม่มีในคลัง`}
                        className="h-6 min-w-[24px] px-1 text-[11px] leading-none rounded border border-dashed border-rose-300 text-rose-500 bg-rose-50/40 hover:bg-rose-100 tabular-nums inline-flex items-center justify-center disabled:hover:bg-rose-50/40">
                        {n}
                      </button>
                    ))}
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-x-4 gap-y-3 items-end pb-3">
                      {sh.books.map((b) => (
                        <div key={b.id} className={coverDel && !b.cover_r2_key ? "opacity-40" : undefined}
                          onClick={(e) => { if (coverDel) { if (b.cover_r2_key) delSm.pick(b.id, e); } else setOpenId(b.id); }}>
                          <Cover book={b} ghostKey={sh.progress?.ghostKey} picking={coverDel} picked={delSel.has(b.id)}
                            onChangeCover={canEdit ? () => setFill({ queue: [b], start: 0 }) : undefined} />
                        </div>
                      ))}
                    </div>
                    {/* แผ่นชั้นวาง */}
                    <div className="h-2.5 rounded-sm bg-gradient-to-b from-amber-700/80 to-amber-900/80 shadow-[0_6px_10px_-6px_rgba(0,0,0,0.55)]" />
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <PhotoImportModal open={photoOpen} initialFiles={photoFiles} books={books}
        onClose={() => { setPhotoOpen(false); setPhotoFiles(null); }} onSaved={load} />
      {fill && (
        <CoverFillModal open queue={fill.queue} start={fill.start} onClose={() => setFill(null)} onSaved={load} />
      )}
      <ExtensionModal open={extOpen} onClose={() => setExtOpen(false)} installed={ext.installed} version={ext.version} />
      <ImportMailModal open={mailOpen} onClose={() => setMailOpen(false)} onImported={load} />
      <SeriesWizardModal open={seriesOpen} onClose={() => setSeriesOpen(false)} onCreated={load} />

      {/* จัดการทั้งชุด — ใช้เล่มทั้งหมดของชุดนั้น (ไม่ใช่เฉพาะที่ผ่านตัวกรองบนหน้าจอ) */}
      {editSeries && (
        <SeriesEditModal
          open
          seriesName={editSeries}
          books={books.filter((b) => (b.series ?? "").trim() === editSeries)}
          onClose={() => setEditSeries(null)}
          onSaved={load}
          onOpenBook={(id) => { setEditSeries(null); setOpenId(id); }}
        />
      )}

      <ConfirmDialog open={delAsk} onClose={() => !delBusy && setDelAsk(false)} onConfirm={() => void doRemoveCovers()} loading={delBusy}
        variant="danger" title={`ลบปก ${delSel.size} เล่ม?`}
        message="เอารูปปกออกจากเล่มที่เลือก (รูปเดิมยังเก็บไว้ · กด ย้อนกลับ ในแจ้งเตือนเพื่อคืนทั้งหมดได้)"
        confirmText={`ลบปก ${delSel.size} เล่ม`} />

      {(openId || creating) && (
        <MasterRecordDrawer
          key={drawerKey}
          moduleKey="book_library"
          apiPath="book_library"
          title="คลังหนังสือ"
          icon="📚"
          recordId={creating ? null : openId}
          navIds={navOrder}
          createTitle="เพิ่มหนังสือ"
          permissions={{ view: "books.view", create: "books.edit", edit: "books.edit" }}
          onClose={() => { setOpenId(null); setCreating(false); }}
          onChanged={load}
        />
      )}
    </PlaygroundShell>
  );
}
