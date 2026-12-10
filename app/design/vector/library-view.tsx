"use client";
/**
 * คลังไฟล์ Vector Editor (แบบใหม่ RedesignLibrary + RedesignMobile · 2026-12-09)
 *   เมนูซ้ายกลาง VectorNav (มือถือ = แถบล่าง) · ค้นหา · ชิปกรอง (ชนิดไฟล์ / ไม่ผูกออเดอร์ / แบรนด์)
 *   สลับ การ์ด / รายการ (จำต่อคน) · การ์ด = CardGrid กลาง · รายการ = DataTable กลาง (ส่งออก/คอลัมน์ได้เหมือนเดิม)
 *   มุมมอง ?view=recent (ไฟล์ที่ฉันเปิด/แก้ล่าสุด) · ?view=pinned (ปักหมุดของฉัน — เก็บต่อคนใน user_ui_prefs ย้อนกลับได้)
 *   ลากไฟล์มาวางตรงไหนก็ได้ในหน้า = อัปเป็นต้นฉบับ (ผูกใบสั่งขาย/แบรนด์ที่กรองอยู่) · ?so=<id> = กรองเฉพาะใบสั่งขายนั้น
 *   อัปไฟล์ (ป๊อปอัป) · สร้างไฟล์เปล่า · แก้ข้อมูล · ย้ายไปถังขยะ (มีปุ่มย้อนกลับ)
 * ข้อมูลผ่าน /api/vector-files เท่านั้น (lib/vector-editor/client)
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { DataTable } from "@/components/data-table";
import { ERPModal } from "@/components/modal";
import { BrandSelect } from "@/components/brand-select";
import { BrandStrip } from "@/components/brand-strip";
import { SoOrderPicker, type SoOrderPickerValue } from "@/components/pickers/master";
import { BgJobsDock } from "@/components/bg-jobs-dock";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { CardGrid, GALLERY_LABEL, useGalleryColumns } from "@/components/gallery-columns";
import { LayoutSwitch, type MiniLayout } from "@/components/mini-table/layout-switch";
import { useFileDrop, FileDropHint } from "@/components/file-drop";
import { UploadProgress } from "@/components/upload-progress";
import { useUserPref } from "@/lib/use-user-pref";
import { formatDate } from "@/lib/date";
import { fmtBytes, VECTOR_KIND_LABEL, type VectorFileRow, type VectorKind } from "@/lib/vector-editor/shared";
import {
  createBlankVectorFile, deleteVectorFile, fileSha256, finishVectorUpload, listVectorFiles, loadVectorBrands,
  prepareVectorFiles, restoreVectorFile, startVectorUpload,
} from "@/lib/vector-editor/client";
import { VectorUploadBox } from "@/components/vector-editor/upload-box";
import { VectorEditModal } from "@/components/vector-editor/edit-modal";
import { VectorImage, thumbSrcs } from "@/components/vector-editor/vector-image";
import { VectorPageLayout, type VectorNavKey } from "@/components/vector-editor/vector-nav";

type Row = VectorFileRow & { tags_text: string } & Record<string, unknown>;
type LibView = "library" | "recent" | "pinned";
type Recent = { id: string; at: string };

const KIND_ORDER: VectorKind[] = ["ai", "pdf", "eps", "svg", "dxf", "plt", "psd", "png", "jpg"];
const KIND_SHORT: Record<VectorKind, string> = { svg: "SVG", pdf: "PDF", ai: "AI", eps: "EPS", dxf: "DXF", png: "PNG", jpg: "JPG", psd: "PSD", plt: "PLT" };
const VIEW_TITLE: Record<LibView, string> = { library: "คลังไฟล์", recent: "ล่าสุดของฉัน", pinned: "ปักหมุด" };
const RECENT_MAX = 40;

const parseIds = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 500) : null);
const parseRecent = (v: unknown) => (Array.isArray(v)
  ? v.filter((x): x is Recent => !!x && typeof (x as Recent).id === "string" && typeof (x as Recent).at === "string").slice(0, RECENT_MAX)
  : null);
const parseLayout = (v: unknown): MiniLayout | null => (v === "cards" || v === "table" ? v : null);
const readView = (): LibView => {
  if (typeof window === "undefined") return "library";
  const v = new URLSearchParams(window.location.search).get("view");
  return v === "recent" || v === "pinned" ? v : "library";
};

/** ป้ายผลตรวจไฟล์ (จากตัวนำเข้าตอนเปิดล่าสุด): มีเส้นตัด · ฟอนต์ขาด N — ยังไม่เคยเปิดตรวจ = empty */
function CheckBadges({ r, empty = null }: { r: VectorFileRow; empty?: ReactNode }) {
  const miss = r.missing_fonts ?? [];
  if (r.has_cut_line == null && r.missing_fonts == null) return <>{empty}</>;
  if (!r.has_cut_line && !miss.length) return <>{empty && <span className="text-xs text-slate-400">ปกติ</span>}</>;
  return (
    <>
      {r.has_cut_line && (
        <span title="ไฟล์มีเส้นตัด" className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200">
          <Icon value="i:scissors" size={12} /> เส้นตัด
        </span>
      )}
      {miss.length > 0 && (
        <span title={`ฟอนต์ที่เครื่องไม่มี: ${miss.join(", ")}`} className="inline-flex items-center gap-1 rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-800 ring-1 ring-red-200">
          <Icon value="i:alert-triangle" size={12} /> ฟอนต์ขาด{miss.length > 1 ? ` ${miss.length}` : ""}
        </span>
      )}
    </>
  );
}

function Chip({ on, onClick, children, dot }: { on: boolean; onClick: () => void; children: ReactNode; dot?: string | null }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] ${on ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
      {dot !== undefined && <span className="h-2 w-2 rounded-full" style={{ background: dot || "#9A9A94" }} />}
      {children}
    </button>
  );
}

export function VectorLibraryView() {
  const { can, permsReady, user } = useAuth();
  const toast = useToast();
  const canEdit = can("vector.edit");
  const [rows, setRows] = useState<VectorFileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [soFilter, setSoFilter] = useState<SoOrderPickerValue | null>(null);
  const [brands, setBrands] = useState<{ id: string; name: string; color: string | null }[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [upSo, setUpSo] = useState<SoOrderPickerValue | null>(null);
  const [upBrand, setUpBrand] = useState("");
  const [upCount, setUpCount] = useState(0);
  const [editRow, setEditRow] = useState<VectorFileRow | null>(null);
  const [blankBusy, setBlankBusy] = useState(false);
  const [view, setViewState] = useState<LibView>("library");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<VectorKind | "">("");
  const [noOrder, setNoOrder] = useState(false);
  // ตรวจจากตัวนำเข้าตอนเปิดไฟล์ล่าสุด (has_cut_line / missing_fonts) · null = ยังไม่เคยเปิดตรวจ → ไม่นับ
  const [cutOnly, setCutOnly] = useState(false);
  const [fontMissOnly, setFontMissOnly] = useState(false);
  const [brandF, setBrandF] = useState<string>(""); // "" = ทุกแบรนด์ · "none" = ไม่ระบุแบรนด์
  const [drop, setDrop] = useState<{ name: string; size: number; pct: number | null; i: number; n: number } | null>(null);
  const [layout, setLayout] = useUserPref<MiniLayout>("vector_library_layout", "cards", parseLayout);
  const [pins, setPins] = useUserPref<string[]>("vector_library_pins", [], parseIds);
  const [recent, setRecent] = useUserPref<Recent[]>("vector_library_recent", [], parseRecent);
  const gallery = useGalleryColumns("vector-library", 5);

  // ?so=<id> จากปุ่ม "เปิดใน Vector Editor" ในใบสั่งขาย · ?view=recent|pinned จากเมนูซ้าย
  useEffect(() => {
    const so = new URLSearchParams(window.location.search).get("so");
    if (so) setSoFilter({ id: so, code: null, name: "" });
    setViewState(readView());
    const onPop = () => setViewState(readView());
    window.addEventListener("popstate", onPop);
    void loadVectorBrands().then(setBrands);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try { setRows(await listVectorFiles({ soOrderId: soFilter?.id })); }
    catch (e) { setErr((e as Error).message); }
    finally { setLoading(false); }
  }, [soFilter?.id]);
  useEffect(() => { if (permsReady && can("vector.view")) void load(); }, [load, permsReady, can]);

  // ชื่อใบสั่งขายของตัวกรอง (มาจากลิงก์ ?so= ยังไม่มีเลข) → เติมจากแถวที่โหลดมา
  useEffect(() => {
    if (soFilter && !soFilter.code && rows[0]?.so_order_id === soFilter.id) setSoFilter({ ...soFilter, code: rows[0].order_no, name: rows[0].customer_name ?? "" });
  }, [rows, soFilter]);

  const setUrlParam = (k: string, v: string | null, push = false) => {
    const u = new URL(window.location.href);
    if (v) u.searchParams.set(k, v); else u.searchParams.delete(k);
    if (push) window.history.pushState(null, "", u.toString());
    else window.history.replaceState(null, "", u.toString());
  };
  const setSo = (v: SoOrderPickerValue | null) => { setSoFilter(v); setUrlParam("so", v?.id ?? null); };
  const onNav = (k: VectorNavKey) => {
    if (k !== "library" && k !== "recent" && k !== "pinned") return false;
    setViewState(k);
    setUrlParam("view", k === "library" ? null : k, true);
    return true;
  };

  // ── ปักหมุด / ล่าสุด (เก็บต่อคน ตามไปทุกเครื่อง) ──
  const pinSet = useMemo(() => new Set(pins), [pins]);
  const togglePin = useCallback((r: VectorFileRow) => {
    const before = pins;
    const on = pinSet.has(r.id);
    setPins(on ? pins.filter((x) => x !== r.id) : [r.id, ...pins]);
    toast.undo(on ? `เอาหมุด "${r.name}" ออกแล้ว` : `ปักหมุด "${r.name}" แล้ว`, () => setPins(before));
  }, [pins, pinSet, setPins, toast]);

  const openFile = useCallback((r: VectorFileRow) => {
    setRecent([{ id: r.id, at: new Date().toISOString() }, ...recent.filter((x) => x.id !== r.id)].slice(0, RECENT_MAX));
    window.location.href = `/design/vector/${r.id}`;
  }, [recent, setRecent]);

  // ล่าสุดของฉัน = ไฟล์ที่ฉันเปิดจากคลัง + ไฟล์ที่ฉันสร้าง/แก้ล่าสุด
  const recentAt = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of recent) m.set(x.id, Date.parse(x.at) || 0);
    const me = user?.name?.trim();
    if (me) for (const r of rows) {
      if (r.updated_by_name === me || r.created_by_name === me) m.set(r.id, Math.max(m.get(r.id) ?? 0, Date.parse(r.updated_at) || 0));
    }
    return m;
  }, [recent, rows, user?.name]);

  // ── กรอง ──
  const scoped = useMemo(() => {
    if (view === "pinned") return rows.filter((r) => pinSet.has(r.id));
    if (view === "recent") return rows.filter((r) => recentAt.has(r.id)).sort((a, b) => (recentAt.get(b.id) ?? 0) - (recentAt.get(a.id) ?? 0)).slice(0, RECENT_MAX);
    return rows;
  }, [rows, view, pinSet, recentAt]);

  const kinds = useMemo(() => KIND_ORDER.filter((k) => scoped.some((r) => r.file_kind === k)), [scoped]);
  const brandColor = useCallback((id: string | null) => (id ? brands.find((b) => b.id === id)?.color ?? null : null), [brands]);
  const brandList = useMemo(() => {
    const m = new Map<string, { id: string; name: string; color: string | null; n: number }>();
    let none = 0;
    for (const r of rows) {
      if (!r.brand_id) { none++; continue; }
      const x = m.get(r.brand_id) ?? { id: r.brand_id, name: r.brand_name ?? "—", color: brandColor(r.brand_id), n: 0 };
      x.n++; m.set(r.brand_id, x);
    }
    return { list: Array.from(m.values()).sort((a, b) => a.name.localeCompare(b.name, "th")), none };
  }, [rows, brandColor]);

  // ช่องค้นช่องเดียวทั้งโหมดการ์ด/รายการ — หน้ากรองเอง (ค้นทีละคำ) · ตารางซ่อนช่องค้นของตัวเอง (search="")
  const cardQ = q;
  const filtered = useMemo(() => {
    const words = cardQ.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return scoped.filter((r) => {
      if (kind && r.file_kind !== kind) return false;
      if (noOrder && r.so_order_id) return false;
      if (cutOnly && r.has_cut_line !== true) return false;
      if (fontMissOnly && !(r.missing_fonts?.length)) return false;
      if (brandF === "none" ? !!r.brand_id : brandF && r.brand_id !== brandF) return false;
      if (!words.length) return true;
      const hay = [r.name, r.order_no, r.customer_name, r.brand_name, ...(r.tags ?? [])].filter(Boolean).join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [scoped, cardQ, kind, noOrder, cutOnly, fontMissOnly, brandF]);
  const anyFilter = !!(cardQ || kind || noOrder || cutOnly || fontMissOnly || brandF);
  const clearFilters = () => { setQ(""); setKind(""); setNoOrder(false); setCutOnly(false); setFontMissOnly(false); setBrandF(""); };
  const checkFilter = cutOnly || fontMissOnly;
  const uncheckedN = useMemo(() => scoped.filter((r) => r.has_cut_line == null).length, [scoped]);

  const data: Row[] = useMemo(() => filtered.map((r) => ({ ...r, tags_text: (r.tags ?? []).join(" ") }) as Row), [filtered]);

  const remove = useCallback(async (r: VectorFileRow) => {
    try {
      await deleteVectorFile(r.id);
      setRows((xs) => xs.filter((x) => x.id !== r.id));
      toast.undo(`ย้าย "${r.name}" ไปถังขยะแล้ว (กู้คืนได้ 30 วัน)`, async () => {
        try { await restoreVectorFile(r.id); void load(); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  }, [toast, load]);

  // ── ลากไฟล์มาวางทั้งหน้า → อัปเป็นต้นฉบับ (ผูกใบสั่งขาย/แบรนด์ที่กรองอยู่) ──
  const uploadDropped = useCallback(async (files: File[]) => {
    const ok = await prepareVectorFiles(files, {
      existing: rows,
      onProblem: (msg, level) => (level === "error" ? toast.error(msg) : toast.warning(msg)),
    });
    if (!ok.length) return;
    const target = {
      kind: "original" as const, soOrderId: soFilter?.id ?? null,
      brandId: brandF && brandF !== "none" ? brandF : null,
      customerId: soFilter?.customer_id ? String(soFilter.customer_id) : null,
    };
    const { uploadFileToDrive } = await import("@/lib/drive-chunk-upload");
    let done = 0;
    for (let i = 0; i < ok.length; i++) {
      const f = ok[i];
      setDrop({ name: f.name, size: f.size, pct: 0, i: i + 1, n: ok.length });
      try {
        const s = await startVectorUpload(f, target);
        const driveId = await uploadFileToDrive(f, s.upload_url, (sent: number, total: number) =>
          setDrop((d) => (d ? { ...d, pct: total ? Math.round((sent / total) * 100) : null } : d)));
        const row = await finishVectorUpload(f, driveId, target, fileSha256(f));
        setRows((xs) => [row, ...xs.filter((x) => x.id !== row.id)]);
        done++;
      } catch (e) { toast.error(`อัป "${f.name}" ไม่สำเร็จ: ${(e as Error).message}`); }
    }
    setDrop(null);
    if (done) toast.success(`อัปไฟล์ต้นฉบับแล้ว ${done} ไฟล์`);
  }, [rows, soFilter, brandF, toast]);
  const dropper = useFileDrop((files) => void uploadDropped(files), {
    disabled: !canEdit || !!drop,
    paste: false,
    onBusy: () => toast.info(canEdit ? "รออัปไฟล์ก่อนหน้าให้เสร็จก่อน" : "คุณไม่มีสิทธิ์อัปไฟล์ (vector.edit)"),
  });
  useEffect(() => {
    if (!drop) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [drop]);

  const columns: ColumnDef<Row>[] = useMemo(() => [
    { id: "thumb", header: "", size: 72, enableSorting: false,
      cell: ({ row }) => (
        <div className="flex h-12 w-14 items-center justify-center overflow-hidden rounded bg-slate-50">
          <VectorImage srcs={thumbSrcs(row.original, 160)} className="max-h-full max-w-full object-contain" fallback={<span className="text-[10px] text-slate-400">ไม่มีภาพ</span>} />
        </div>
      ) },
    { accessorKey: "name", header: "ชื่อไฟล์",
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="flex items-center gap-1 font-medium text-slate-800">
            {pinSet.has(row.original.id) && <Icon value="i:pin" className="shrink-0 text-blue-700" title="ปักหมุด" />}
            <span className="truncate">{row.original.name}</span>
          </div>
          <div className="text-[11px] text-slate-500">{VECTOR_KIND_LABEL[row.original.file_kind]}</div>
        </div>
      ) },
    { accessorKey: "order_no", header: "ใบสั่งขาย", cell: ({ getValue }) => (getValue() as string) || <span className="text-slate-400">—</span> },
    { accessorKey: "customer_name", header: "ลูกค้า", meta: { filterable: true } },
    { accessorKey: "brand_name", header: "แบรนด์", meta: { filterable: true, filterType: "select" },
      cell: ({ row }) => row.original.brand_name
        ? <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: brandColor(row.original.brand_id) || "#9A9A94" }} />{row.original.brand_name}</span>
        : <span className="text-slate-400">—</span> },
    { accessorKey: "tags_text", header: "แท็ก", enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {(row.original.tags ?? []).map((t) => <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{t}</span>)}
        </div>
      ) },
    { id: "check", header: "ตรวจไฟล์", enableSorting: false,
      cell: ({ row }) => <CheckBadges r={row.original} empty={<span className="text-xs text-slate-400">ยังไม่เปิดตรวจ</span>} /> },
    { accessorKey: "version_count", header: "เวอร์ชัน", cell: ({ getValue }) => <span className="tabular-nums">v{getValue() as number}</span> },
    { accessorKey: "size_bytes", header: "ขนาด", cell: ({ getValue }) => <span className="tabular-nums text-slate-600">{fmtBytes(getValue() as number)}</span> },
    { accessorKey: "updated_at", header: "แก้ล่าสุด", cell: ({ row }) => <span className="text-slate-600">{formatDate(row.original.updated_at)}{row.original.updated_by_name ? ` · ${row.original.updated_by_name}` : ""}</span> },
  ], [pinSet, brandColor]);

  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <ErrorState title="คุณไม่มีสิทธิ์ดูคลังไฟล์ Vector" hint="ขอสิทธิ์ vector.view จากผู้ดูแลระบบ" />;

  const makeBlank = async () => {
    if (blankBusy) return;
    setBlankBusy(true);
    try {
      const row = await createBlankVectorFile({ kind: "original", soOrderId: soFilter?.id ?? null });
      window.location.href = `/design/vector/${row.id}`;
    } catch (e) { toast.error((e as Error).message); setBlankBusy(false); }
  };

  const closeUpload = () => { setUploadOpen(false); if (upCount) void load(); setUpCount(0); };

  const brandBtn = (on: boolean) => `flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left ${on ? "bg-slate-100 font-medium text-slate-900" : "text-slate-700 hover:bg-slate-50"}`;
  const brandNav = (brandList.list.length > 0 || brandList.none > 0) ? (
    <>
      <div className="px-2.5 pb-1.5 pt-5 text-xs text-slate-500">แบรนด์</div>
      {brandList.list.map((b) => (
        <button key={b.id} type="button" onClick={() => setBrandF(brandF === b.id ? "" : b.id)} aria-pressed={brandF === b.id} className={brandBtn(brandF === b.id)}>
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: b.color || "#9A9A94" }} />
          <span className="min-w-0 flex-1 truncate">{b.name}</span>
          <span className="text-xs tabular-nums text-slate-400">{b.n}</span>
        </button>
      ))}
      {brandList.none > 0 && (
        <button type="button" onClick={() => setBrandF(brandF === "none" ? "" : "none")} aria-pressed={brandF === "none"} className={brandBtn(brandF === "none")}>
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#9A9A94]" />
          <span className="min-w-0 flex-1 truncate">ไม่ระบุแบรนด์</span>
          <span className="text-xs tabular-nums text-slate-400">{brandList.none}</span>
        </button>
      )}
    </>
  ) : null;

  const emptyText = view === "pinned" ? "ยังไม่ได้ปักหมุดไฟล์ — กดไอคอนหมุดบนการ์ดเพื่อเก็บไฟล์ที่ใช้บ่อยไว้ที่นี่"
    : view === "recent" ? "ยังไม่มีไฟล์ที่คุณเปิดหรือแก้ล่าสุด"
    : soFilter ? "ใบสั่งขายนี้ยังไม่มีไฟล์ — กด อัปไฟล์ เพื่อเพิ่ม"
    : "ยังไม่มีไฟล์ในคลัง — กด อัปไฟล์ หรือ ไฟล์เปล่า เพื่อเริ่ม";
  // ชิปตรวจไฟล์ดูจากผลตอนเปิดไฟล์ → ไฟล์ที่ยังไม่เคยเปิดจะไม่ถูกนับ บอกให้รู้
  const filterEmptyHint = checkFilter && uncheckedN > 0
    ? `ลองเปลี่ยนคำค้นหรือกด ทั้งหมด · มี ${uncheckedN.toLocaleString()} ไฟล์ที่ยังไม่เคยเปิด ระบบจะรู้ว่ามีเส้นตัด/ฟอนต์ขาดหลังเปิดไฟล์นั้นครั้งแรก`
    : "ลองเปลี่ยนคำค้นหรือกด ทั้งหมด";

  const iconBtn = "inline-flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800";
  const pinCount = rows.filter((r) => pinSet.has(r.id)).length;
  const dropBrandName = brandF && brandF !== "none" ? brandList.list.find((b) => b.id === brandF)?.name ?? "" : "";

  return (
    <VectorPageLayout active={view} onSelect={onNav} extra={brandNav}
      counts={{ library: rows.length || null, pinned: pinCount || null }}>
      <div {...dropper.zone("page")} className="relative flex min-h-full flex-col gap-3 p-3 md:gap-4 md:px-7 md:py-6">
        <FileDropHint show={!!dropper.over} label={dropper.count > 1 ? `วางเพื่ออัป ${dropper.count} ไฟล์เป็นต้นฉบับ` : "วางเพื่ออัปเป็นต้นฉบับ"} />

        {/* หัวหน้า */}
        <div className="flex flex-wrap items-center gap-2 md:gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold text-slate-900 md:text-2xl">{VIEW_TITLE[view]}</h1>
            <p className="text-xs text-slate-500 md:text-sm">ต้นฉบับเก็บใน Google Drive แบบล็อก ไม่ถูกแก้ทับ · ทุกการแก้เป็นเวอร์ชันใหม่</p>
          </div>
          <span className="md:hidden"><LayoutSwitch value={layout} onChange={setLayout} /></span>
          {canEdit && (
            <>
              <button type="button" onClick={() => void makeBlank()} disabled={blankBusy}
                className="hidden h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-sm hover:bg-slate-50 disabled:opacity-50 md:inline-flex">
                <Icon value="i:file-plus" /> {blankBusy ? "กำลังสร้าง…" : "ไฟล์เปล่า"}
              </button>
              <button type="button" onClick={() => { setUpSo(soFilter); setUpBrand(brandF && brandF !== "none" ? brandF : ""); setUploadOpen(true); }}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800">
                <Icon value="i:upload" /> <span className="md:hidden">อัปไฟล์</span><span className="hidden md:inline">อัปไฟล์งานลูกค้า</span>
              </button>
              {/* มือถือ: ไฟล์เปล่าอยู่ในเมนู ⋯ ข้างปุ่มอัป (จอแคบ ปุ่มเรียงไม่พอ) */}
              <span className="md:hidden">
                <Popover align="right" panelClassName="w-48 py-1"
                  trigger={(toggle, open) => (
                    <button type="button" onClick={toggle} aria-label="ตัวเลือกเพิ่ม" aria-expanded={open}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700">
                      <Icon value="i:dots-vertical" />
                    </button>
                  )}>
                  {(close) => (
                    <button type="button" disabled={blankBusy} onClick={() => { close(); void makeBlank(); }}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm text-slate-800 hover:bg-slate-50 disabled:opacity-50">
                      <Icon value="i:file-plus" /> {blankBusy ? "กำลังสร้าง…" : "ไฟล์เปล่า"}
                    </button>
                  )}
                </Popover>
              </span>
            </>
          )}
        </div>

        {/* ค้นหา (ช่องเดียวทั้งการ์ด/รายการ) + ชิป + สลับมุมมอง */}
        <div className="flex flex-wrap items-center gap-2.5">
          {(
            <label className="flex h-10 min-w-0 flex-[1_1_280px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-slate-500">
              <Icon value="i:search" size={16} />
              <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="ค้นหา" placeholder="ค้นชื่อไฟล์ · เลขออเดอร์ · ลูกค้า · แท็ก · แบรนด์"
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none" />
              {q && <button type="button" onClick={() => setQ("")} aria-label="ล้างคำค้น" className="text-slate-400 hover:text-slate-700"><Icon value="i:x" size={14} /></button>}
            </label>
          )}
          <div className="-mx-3 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-3 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
            <Chip on={!anyFilter} onClick={clearFilters}>ทั้งหมด</Chip>
            {kinds.map((k) => <Chip key={k} on={kind === k} onClick={() => setKind(kind === k ? "" : k)}>{KIND_SHORT[k]}</Chip>)}
            <Chip on={noOrder} onClick={() => setNoOrder(!noOrder)}>ไม่ผูกออเดอร์</Chip>
            <Chip on={cutOnly} onClick={() => setCutOnly(!cutOnly)}>มีเส้นตัด</Chip>
            <Chip on={fontMissOnly} onClick={() => setFontMissOnly(!fontMissOnly)}>ฟอนต์ขาด</Chip>
            {/* มือถือไม่มีเมนูแบรนด์ด้านซ้าย → ชิปแบรนด์แทน */}
            <span className="contents md:hidden">
              {brandList.list.map((b) => <Chip key={b.id} dot={b.color} on={brandF === b.id} onClick={() => setBrandF(brandF === b.id ? "" : b.id)}>{b.name}</Chip>)}
            </span>
          </div>
          <span className="hidden md:block"><LayoutSwitch value={layout} onChange={setLayout} /></span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">ใบสั่งขาย:</span>
          <div className="w-72 max-w-full"><SoOrderPicker value={soFilter} onChange={setSo} disableCreate placeholder="ทุกใบ" /></div>
          {soFilter && <button type="button" onClick={() => setSo(null)} className="text-xs text-slate-500 hover:text-slate-800">ล้างตัวกรอง</button>}
          {!loading && <span className="ml-auto text-xs text-slate-500">{filtered.length.toLocaleString()} ไฟล์</span>}
        </div>

        {drop && (
          <div className="rounded-xl border border-slate-200 bg-white p-3">
            <UploadProgress name={drop.name} size={drop.size} pct={drop.pct} label="กำลังอัปต้นฉบับ" count={{ current: drop.i, total: drop.n }} />
          </div>
        )}

        {layout === "cards" ? (
          <CardGrid gallery={gallery} loading={loading} error={err} onRetry={() => void load()} isEmpty={filtered.length === 0}
            empty={<EmptyState title={anyFilter ? "ไม่พบไฟล์ตามตัวกรอง" : "ไม่มีไฟล์"} hint={anyFilter ? filterEmptyHint : emptyText} />}>
            {filtered.map((r) => {
              const pinned = pinSet.has(r.id);
              const meta = [r.customer_name, r.order_no || "ไม่ผูกออเดอร์", formatDate(r.updated_at)].filter(Boolean).join(" · ");
              const tags = r.tags ?? [];
              return (
                <div key={r.id} role="link" tabIndex={0} onClick={() => openFile(r)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) openFile(r); }}
                  className="group relative cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 transition hover:border-slate-300 hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500">
                  <BrandStrip color={brandColor(r.brand_id)} fallback={null} title={r.brand_name ?? undefined} />
                  <div className="relative flex aspect-[10/7] items-center justify-center bg-[#F1EFEA] p-3">
                    <VectorImage srcs={thumbSrcs(r, gallery.thumbW(400))} className="max-h-full max-w-full object-contain"
                      fallback={<span className="font-serif text-3xl tracking-widest text-slate-400">{KIND_SHORT[r.file_kind]}</span>} />
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700">{KIND_SHORT[r.file_kind]}</span>
                    <div className="absolute bottom-2 left-2.5 right-2.5 flex flex-wrap gap-1"><CheckBadges r={r} /></div>
                    <div className="absolute right-2.5 top-2.5 flex gap-1">
                      <button type="button" onClick={(e) => { e.stopPropagation(); togglePin(r); }} aria-pressed={pinned}
                        title={pinned ? "เอาหมุดออก" : "ปักหมุด"} aria-label={pinned ? "เอาหมุดออก" : "ปักหมุด"}
                        className={`flex h-[26px] w-[26px] items-center justify-center rounded-md ${pinned ? "bg-blue-700 text-white" : "bg-white text-slate-500 hover:text-slate-900 md:opacity-0 md:focus:opacity-100 md:group-hover:opacity-100"}`}>
                        <Icon value="i:pin" size={14} />
                      </button>
                    </div>
                  </div>
                  <div className={`p-2.5 md:p-3 ${GALLERY_LABEL}`}>
                    <div className="truncate text-[13px] font-medium md:text-sm" title={r.name}>{r.name}</div>
                    <div className="truncate text-[11px] text-slate-500 md:text-xs">{meta}</div>
                    <div className="mt-2 flex min-w-0 items-center gap-1">
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">v{r.version_count}</span>
                      {tags.slice(0, 2).map((t) => <span key={t} className="truncate rounded bg-blue-50 px-1.5 py-0.5 text-[11px] text-blue-800">{t}</span>)}
                      {tags.length > 2 && <span className="shrink-0 text-[11px] text-slate-400">+{tags.length - 2}</span>}
                      {canEdit && (
                        <span className="ml-auto flex shrink-0 md:opacity-0 md:focus-within:opacity-100 md:group-hover:opacity-100">
                          <button type="button" className={iconBtn} title="แก้ข้อมูล" aria-label="แก้ข้อมูล" onClick={(e) => { e.stopPropagation(); setEditRow(r); }}><Icon value="i:pencil" size={15} /></button>
                          <button type="button" className={`${iconBtn} hover:text-red-700`} title="ย้ายไปถังขยะ" aria-label="ย้ายไปถังขยะ" onClick={(e) => { e.stopPropagation(); void remove(r); }}><Icon value="i:trash" size={15} /></button>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </CardGrid>
        ) : (
          <DataTable<Row>
            tableId="vector-files"
            data={data}
            columns={columns}
            loading={loading}
            error={err ?? undefined}
            onRetry={() => void load()}
            search=""
            onSearchChange={setQ}
            emptyMessage={anyFilter ? `ไม่พบไฟล์ตามตัวกรอง — ${filterEmptyHint}` : emptyText}
            onRowClick={(r) => openFile(r)}
            exportFilename="vector-files"
            rowActions={[
              { id: "open", label: "เปิด", onClick: (r) => openFile(r) },
              { id: "pin", label: "ปักหมุด / เอาหมุดออก", onClick: (r) => togglePin(r) },
              ...(canEdit ? [
                { id: "edit", label: "แก้ข้อมูล", onClick: (r: Row) => setEditRow(r) },
                { id: "trash", label: "ย้ายไปถังขยะ", variant: "danger" as const, onClick: (r: Row) => void remove(r) },
              ] : []),
            ]}
          />
        )}

        {canEdit && (
          <div className="mt-auto hidden rounded-xl border-[1.5px] border-dashed border-slate-300 bg-[#FAFAF8] p-4 text-center text-sm text-slate-600 md:block">
            ลากไฟล์ AI · PDF · EPS · SVG · DXF มาวางตรงไหนก็ได้ในหน้านี้เพื่ออัปเป็นต้นฉบับ
            {(soFilter || dropBrandName) && (
              <span className="text-slate-500"> (ผูกกับ{soFilter ? ` ${soFilter.code ?? "ใบสั่งขายที่กรอง"}` : ""}{dropBrandName ? ` แบรนด์ ${dropBrandName}` : ""})</span>
            )}
          </div>
        )}
      </div>

      <ERPModal open={uploadOpen} onClose={closeUpload} title="อัปไฟล์งานลูกค้า" size="lg"
        description="ไฟล์ที่อัปจะเป็น “ต้นฉบับ” ล็อกอ่านอย่างเดียวใน Google Drive — แก้แล้วจะเก็บเป็นเวอร์ชันใหม่เสมอ">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm"><span className="mb-1 block text-xs font-medium text-slate-600">ผูกกับใบสั่งขาย (แนะนำ)</span>
              <SoOrderPicker value={upSo} onChange={setUpSo} disableCreate placeholder="ไม่ผูกออเดอร์" /></label>
            <label className="block text-sm"><span className="mb-1 block text-xs font-medium text-slate-600">แบรนด์ (โฟลเดอร์ใน Drive)</span>
              <BrandSelect brands={brands} value={upBrand} onChange={setUpBrand} emptyLabel="— ไม่ระบุ —"
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" /></label>
          </div>
          <VectorUploadBox
            key={`${upSo?.id ?? "none"}:${upBrand}`}
            target={{ kind: "original", soOrderId: upSo?.id ?? null, brandId: upBrand || null, customerId: upSo?.customer_id ? String(upSo.customer_id) : null }}
            existing={rows}
            onUploaded={(r) => { setUpCount((n) => n + 1); setRows((xs) => [r, ...xs]); }}
          />
          {upCount > 0 && <p className="text-sm text-green-700">อัปเสร็จแล้ว {upCount} ไฟล์</p>}
        </div>
      </ERPModal>

      <VectorEditModal row={editRow} open={!!editRow} onClose={() => setEditRow(null)}
        onSaved={(r) => setRows((xs) => xs.map((x) => (x.id === r.id ? { ...x, ...r } : x)))} />
      <BgJobsDock />
    </VectorPageLayout>
  );
}
