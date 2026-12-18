"use client";

/**
 * หน้าแนะนำสั่งซื้อ / สั่งผลิต (/master/reorder) — แบบ A หน้าใหม่ (เจ้าของเลือก 2026-12-01 · ข้อ 1, 2, 3, 4, 6)
 *   การ์ดด้านบน = ตัวกรองสถานะ (หมดแล้ว / หมดก่อนของมา / ควรสั่งวันนี้ / ไม่รู้สต๊อก / ยังพอ) · ตารางกลาง DataTable
 *   ข้อ 1 ค่าเริ่มทั้งหน้า (รอของ/กันเหลือ/สั่งให้พอขาย) + ตั้งรายรุ่นในป๊อป · ข้อ 2 ผลิตเอง/ซื้อ รายรุ่น (ติ๊กหลายแถวตั้งทีเดียวได้)
 *   ข้อ 3 ติ๊ก → "ขอซื้อ" (PrCreateModal กลาง) / "สั่งผลิต" (MoCreateModal กลาง โหมดหลายรายการ) · ข้อ 4 นับใบสั่งผลิตร่างเป็นของกำลังมา (สวิตช์)
 *   ข้อ 6 สั่งขั้นต่ำรายรุ่น · ทุกการตั้งค่า ย้อนกลับได้ (ปุ่มในแจ้งผลมุมจอ) + ลงประวัติ
 *   ➕ 2026-12-05 (แดชบอร์ด v2 ข้อเสนอ 2): ปุ่ม "ผลิต/ซื้อ ตามแบรนด์" (BrandModeModal) เดาตัวที่ยังไม่รู้ · ป้าย "(เดา)" · ของกำลังมานับใบสั่งซื้อตรง (PO)
 * ⚠️ หน้านี้ไม่สร้างเอกสารเอง — สร้างผ่านป๊อปกลางที่ผู้ใช้ตรวจ/แก้จำนวนก่อนกดบันทึกทุกครั้ง · กติกา lib/reorder · ข้อมูล GET /api/reorder
 */
import { tr } from "@/lib/lang";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toneClass } from "@/lib/tone";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction } from "@/components/data-table";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { ERPSelect } from "@/components/form";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { PrCreateModal, type PrCreateItem } from "@/components/pr-create-modal";
import { MoCreateModal } from "@/components/mo-create";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { coverLabel } from "@/lib/online-stock";
import {
  MODE_LABEL, MODE_FROM_LABEL, STATUS_META, countStatus, evaluateRow, urgencyCompare,
  type ParentRule, type ReorderDefaults, type ReorderRow, type ReorderRules, type ReorderStatus, type SupplyMode,
} from "@/lib/reorder";
import { ReorderRuleModal } from "./rule-modal";
import { BrandModeModal } from "./brand-mode-modal";

type ApiResult = { rows: ReorderRow[]; rules: ReorderRules; window_days: number; fresh: Record<string, string | null | undefined>; generated_at: string; error?: string };
type View = ReorderStatus | "need";
type TableRow = ReorderRow & ReturnType<typeof evaluateRow> & { name_text: string; status_text: string; mode_text: string; incoming_text: string } & Record<string, unknown>;

const n0 = (n: number) => Math.round(n).toLocaleString("th-TH");
const DRAFT_KEY = "reorder-count-draft-mo";
const TONE: Record<string, string> = { danger: toneClass("danger"), warning: toneClass("warning"), success: toneClass("success"), muted: toneClass("neutral") };   // ของกลาง lib/tone
const CARDS: { key: View; label: string }[] = [
  { key: "need", label: "ต้องสั่ง/ผลิต" }, { key: "out", label: "หมดแล้ว" }, { key: "before_arrival", label: "หมดก่อนของมา" },
  { key: "order_now", label: "ควรสั่งวันนี้" }, { key: "unknown", label: "ไม่รู้สต๊อก" }, { key: "ok", label: "ยังพอ" },
];
const isNeed = (s: ReorderStatus) => s === "out" || s === "before_arrival" || s === "order_now";

export function ReorderView() {
  const { can } = useAuth();
  const toast = useToast();
  const canEdit = can("products.platforms.edit");
  const [data, setData] = useState<ApiResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>("need");
  const [modeFilter, setModeFilter] = useState<"" | SupplyMode | "none">("");
  const [brandId, setBrandId] = useState("");
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [countDraft, setCountDraft] = useState(true);
  const [editRow, setEditRow] = useState<TableRow | null>(null);
  const [prItems, setPrItems] = useState<PrCreateItem[] | null>(null);
  const [moLines, setMoLines] = useState<{ code: string; qty: number; name?: string | null; image?: string | null; note?: string | null }[] | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [defDraft, setDefDraft] = useState<ReorderDefaults | null>(null);
  const [brandModeOpen, setBrandModeOpen] = useState(false);

  useEffect(() => { try { const v = localStorage.getItem(DRAFT_KEY); if (v === "0") setCountDraft(false); } catch { /* ไม่มีที่เก็บ = ค่าเริ่ม */ } }, []);
  const toggleDraft = (v: boolean) => { setCountDraft(v); try { localStorage.setItem(DRAFT_KEY, v ? "1" : "0"); } catch { /* ignore */ } };

  const load = useCallback(async (fresh = false) => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`/api/reorder${fresh ? "?fresh=1" : ""}`);
      const j = (await r.json()) as ApiResult;
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setData(j); setDefDraft(j.rules.default);
    } catch (e) { setError(e instanceof Error ? e.message : "เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    apiFetch("/api/platform-accounts").then((r) => r.json())
      .then((j) => setBrands(((j.brands ?? []) as { id: string; name: string }[]).map((b) => ({ id: b.id, name: b.name })))).catch(() => {});
  }, []);

  const evaluated: TableRow[] = useMemo(() => {
    if (!data) return [];
    return data.rows.filter((r) => !brandId || r.brand_id === brandId).map((r) => {
      const e = evaluateRow(r, data.rules, { windowDays: data.window_days, countDraftMo: countDraft });
      const inc = [r.incoming_pr ? `ขอซื้อ ${n0(r.incoming_pr)}` : "", r.incoming_po ? `สั่งซื้อ ${n0(r.incoming_po)}` : "", r.incoming_mo ? `ผลิต ${n0(r.incoming_mo)}` : "", r.incoming_mo_draft ? `ผลิต(ร่าง) ${n0(r.incoming_mo_draft)}${countDraft ? "" : " ไม่นับ"}` : ""].filter(Boolean).join(" · ");
      return { ...r, ...e, name_text: [r.name, r.color].filter(Boolean).join(" · "), status_text: STATUS_META[e.status].label, mode_text: e.mode ? `${MODE_LABEL[e.mode]}${e.modeFrom === "brand" ? " (เดา)" : ""}` : "ยังไม่รู้", incoming_text: inc };
    }).sort(urgencyCompare);
  }, [data, brandId, countDraft]);
  const byMode = useMemo(() => evaluated.filter((r) => !modeFilter || (modeFilter === "none" ? !r.mode : r.mode === modeFilter)), [evaluated, modeFilter]);
  const counts = useMemo(() => { const c = countStatus(byMode); return { ...c, need: c.out + c.before_arrival + c.order_now }; }, [byMode]);
  const rows = useMemo(() => byMode.filter((r) => (view === "need" ? isNeed(r.status) : r.status === view)), [byMode, view]);

  // ── บันทึกค่าตั้ง (คืน previous ไว้ย้อนกลับ) ──
  const patchRules = useCallback(async (body: Record<string, unknown>): Promise<{ rules: ReorderRules; previous: Record<string, unknown> }> => {
    const r = await apiFetch("/api/reorder/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
    setData((d) => d && { ...d, rules: j.rules });
    return j;
  }, []);
  const saveParent = async (parentId: string, label: string, rule: ParentRule | null) => {
    const j = await patchRules({ parent_id: parentId, rule });
    toast.undo(rule ? `ตั้งค่ารุ่น ${label} แล้ว` : `ล้างค่ารุ่น ${label} แล้ว`, async () => {
      try { await patchRules(j.previous); toast.info("ย้อนกลับแล้ว"); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
    }, { ms: 8000 });
  };
  const saveDefaults = async () => {
    if (!data || !defDraft) return;
    const d = data.rules.default;
    if (defDraft.lead === d.lead && defDraft.safety === d.safety && defDraft.cover === d.cover) return;
    try {
      const j = await patchRules({ default: defDraft });
      setDefDraft(j.rules.default);
      toast.undo("เปลี่ยนค่าเริ่มแล้ว", async () => {
        try { const k = await patchRules(j.previous); setDefDraft(k.rules.default); toast.info("ย้อนกลับแล้ว"); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 8000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); setDefDraft(d); }
  };
  /** ผลิตเอง/ซื้อ ตามแบรนด์ (ข้อเสนอ 2) · ย้อนกลับได้ */
  const saveBrandMode = async (brand: string, name: string, mode: SupplyMode | null) => {
    try {
      const j = await patchRules({ brand_id: brand, mode });
      toast.undo(mode ? `ตั้ง ${name} = เดาเป็น "${MODE_LABEL[mode]}" แล้ว` : `เลิกเดา ${name} แล้ว`, async () => {
        try { await patchRules(j.previous); toast.info("ย้อนกลับแล้ว"); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 8000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
  };
  /** ตั้งผลิตเอง/ซื้อ ให้หลายรุ่นทีเดียว (ข้อ 2) · ย้อนกลับได้ทั้งชุด */
  const bulkMode = async (sel: TableRow[], mode: SupplyMode) => {
    if (!data) return;
    const parents = [...new Set(sel.map((r) => r.parent_id).filter((x): x is string => !!x))];
    if (!parents.length) { toast.warning("รายการที่ติ๊กยังไม่มีรุ่นสินค้า"); return; }
    const prev: Record<string, unknown>[] = []; let failed = 0;
    for (const pid of parents) {
      const cur = data.rules.parents[pid] ?? null;
      try { const j = await patchRules({ parent_id: pid, rule: { ...(cur ?? {}), mode } }); prev.push(j.previous); } catch { failed++; }
    }
    if (failed) toast.error(`ตั้งไม่สำเร็จ ${failed} รุ่น`);
    toast.undo(`ตั้ง ${prev.length} รุ่นเป็น "${MODE_LABEL[mode]}" แล้ว`, async () => {
      for (const p of prev.reverse()) { try { await patchRules(p); } catch { /* ข้ามตัวที่พลาด */ } }
      toast.info("ย้อนกลับแล้ว");
    }, { ms: 10000 });
    setResetKey((k) => k + 1);
  };

  const columns: ColumnDef<TableRow>[] = [
    {
      id: "code", accessorKey: "code", header: "สินค้า", size: 280,
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="flex min-w-0 items-start gap-2">
            <HoverImage url={r2ImageUrl(r.image_key, 120)} size={36} />
            <div className="min-w-0">
              <div className="font-mono text-xs text-slate-800">{r.code}</div>
              <div className="truncate text-xs text-slate-500">{r.name_text || r.parent_code || "—"}</div>
            </div>
          </div>
        );
      },
    },
    { id: "perDay", accessorKey: "perDay", header: "ขาย/วัน", size: 76, cell: ({ row }) => <span className="tabular-nums" title={`ขาย ${n0(row.original.sold)} ชิ้นใน ${data?.window_days ?? 30} วัน`}>{row.original.perDay.toFixed(1)}</span> },
    { id: "available", accessorKey: "available", header: "เหลือ", size: 76, cell: ({ row }) => {
      const r = row.original;
      if (r.available == null) return <span className="text-slate-300">?</span>;
      const tip = [r.shops_text, r.pending ? `รอส่ง ${n0(r.pending)}` : ""].filter(Boolean).join(" · ");
      return <span className={`tabular-nums ${r.available <= 0 ? "font-semibold text-rose-600" : ""}`} title={tip || undefined}>{n0(r.available)}{r.mismatch && <span className="ml-1 text-[10px] font-normal text-amber-600" title={`ร้านโชว์ไม่ตรงกัน: ${r.shops_text}`}>ร้านไม่ตรง</span>}</span>;
    } },
    { id: "incoming", accessorKey: "incoming", header: "กำลังมา", size: 90, cell: ({ row }) => row.original.incoming_text ? <span className="text-xs text-slate-600" title={row.original.incoming_text}>{n0(row.original.incoming)}{row.original.incoming_mo_draft && !countDraft ? <span className="ml-1 text-slate-400">+ร่าง</span> : null}</span> : <span className="text-slate-300">–</span> },
    { id: "coverDays", accessorKey: "coverDays", header: "พอขายอีก", size: 86, cell: ({ row }) => <span className="tabular-nums text-slate-600">{row.original.available != null && row.original.available <= 0 ? "หมด" : coverLabel(row.original.coverDays)}</span> },
    { id: "suggest", accessorKey: "suggest", header: "ควรสั่ง", size: 110, cell: ({ row }) => {
      const r = row.original;
      if (!r.suggest) return <span className="text-slate-300">–</span>;
      return <span className="tabular-nums"><b className="font-semibold text-slate-900">{n0(r.suggest)}</b> <span className={`ml-1 rounded px-1 text-[10px] ${r.mode ? "bg-slate-100 text-slate-600" : "bg-amber-50 text-amber-700"}`}>{r.mode ? MODE_LABEL[r.mode] : "ผลิต/ซื้อ?"}</span></span>;
    } },
    { id: "status_text", accessorKey: "status_text", header: "สถานะ", size: 120, cell: ({ row }) => { const m = STATUS_META[row.original.status]; return <span className={`rounded-full px-2 py-0.5 text-[11px] ${TONE[m.tone]}`} title={m.hint}>{m.label}</span>; } },
    { id: "rule", accessorKey: "lead", header: "รอของ/กันเหลือ", size: 130, cell: ({ row }) => {
      const r = row.original;
      return (
        <button type="button" disabled={!canEdit || !r.parent_id} onClick={(e) => { e.stopPropagation(); setEditRow(r); }}
          className={`inline-flex items-center gap-1 text-xs ${r.custom ? "font-medium text-blue-700" : "text-slate-500"} ${canEdit && r.parent_id ? "hover:underline" : "cursor-default"}`}
          title={r.leadFrom === "shop" ? "ระยะรอของจากหน้าตั้งค่าร้าน" : r.custom ? "ตั้งเองรายรุ่น" : "ค่าเริ่มของหน้า"}>
          {r.lead}/{r.safety} วัน{r.moq ? ` · ทีละ ${n0(r.moq)}` : ""}{canEdit && r.parent_id && <Icon value="i:pencil" />}
        </button>
      );
    } },
    { id: "mode_text", accessorKey: "mode_text", header: "ผลิต/ซื้อ", size: 90, cell: ({ row }) => <span className={row.original.modeFrom === "brand" ? "text-slate-400" : ""} title={row.original.modeFrom ? MODE_FROM_LABEL[row.original.modeFrom] : "ไม่มีสูตรผลิต/ร้าน/แบรนด์ที่ตั้งไว้"}>{row.original.mode_text}</span> },
    { id: "shops_text", accessorKey: "shops_text", header: "ยอดแต่ละร้าน", size: 220, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.shops_text || "—"}</span> },
    { id: "parent_code", accessorKey: "parent_code", header: "รุ่น", size: 100 },
    { id: "name_text", accessorKey: "name_text", header: "ชื่อ/สี", size: 180 },
  ];

  const note = "จากหน้าแนะนำสั่งซื้อ/สั่งผลิต (ยอดขาย 30 วัน)";
  const bulkActions: BulkAction<TableRow>[] = [
    ...(can("pr.create") ? [{
      label: "ขอซื้อที่ติ๊ก",
      onClick: (sel: TableRow[]) => setPrItems(sel.map((r) => ({ sku_id: r.sku_id, code: r.code, name: r.name_text || r.code, image: r2ImageUrl(r.image_key, 120), image_key: r.image_key, qty: r.suggest || 1 }))),
    }] : []),
    ...(can("products.edit") ? [{
      label: "สั่งผลิตที่ติ๊ก",
      onClick: (sel: TableRow[]) => setMoLines(sel.map((r) => ({ code: r.code, qty: r.suggest || 1, name: r.name_text || null, image: r.image_key, note }))),
    }] : []),
    ...(canEdit ? [
      { label: "ตั้งเป็นผลิตเอง", keepSelection: true, onClick: (sel: TableRow[]) => void bulkMode(sel, "make") },
      { label: "ตั้งเป็นซื้อ", keepSelection: true, onClick: (sel: TableRow[]) => void bulkMode(sel, "buy") },
    ] : []),
  ];

  const unknownMode = evaluated.filter((r) => isNeed(r.status) && !r.mode).length;
  const setDef = (k: keyof ReorderDefaults, v: string) => setDefDraft((d) => d && { ...d, [k]: Math.max(0, Math.round(Number(v) || 0)) });
  const defInput = (k: keyof ReorderDefaults, label: string, min: number) => (
    <label className="flex items-center gap-1.5 text-sm text-slate-700">{label}
      <input type="number" min={min} max={365} step={1} value={defDraft?.[k] ?? ""} disabled={!canEdit} onChange={(e) => setDef(k, e.target.value)} onBlur={() => void saveDefaults()}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        className="h-8 w-16 rounded-lg border border-slate-300 px-2 text-right tabular-nums disabled:bg-slate-50" /> วัน
    </label>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-semibold text-slate-900">แนะนำสั่งซื้อ / สั่งผลิต</h1>
          <p className="text-xs text-slate-500">สินค้าที่ขายออนไลน์ใน {data?.window_days ?? 30} วัน · ของจะหมดเมื่อไหร่ ควรสั่ง/ผลิตเท่าไร · สต๊อกจากยอดที่ร้านโชว์ (Shopee ก่อน · ชี้ที่ตัวเลขเพื่อดูทุกร้าน)</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-36"><ERPSelect value={brandId} onChange={(e) => setBrandId(e.target.value)} options={[{ value: "", label: "ทุกแบรนด์" }, ...brands.map((b) => ({ value: b.id, label: b.name }))]} /></div>
          <div className="w-32"><ERPSelect value={modeFilter} onChange={(e) => setModeFilter(e.target.value as typeof modeFilter)} options={[{ value: "", label: "ผลิต + ซื้อ" }, { value: "make", label: "ผลิตเอง" }, { value: "buy", label: "ซื้อ" }, { value: "none", label: "ยังไม่รู้" }]} /></div>
          <button type="button" onClick={() => void load(true)} disabled={loading} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50 disabled:opacity-60"><Icon value="i:refresh" />โหลดใหม่</button>
          <Link href="/master/online-stock" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50"><Icon value="i:building-warehouse" />{tr("คลังสินค้าออนไลน์", "Online warehouse")}</Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
        {defInput("lead", "รอของ", 1)}
        {defInput("safety", "กันเหลือ", 0)}
        {defInput("cover", "สั่งให้พอขาย", 1)}
        <button type="button" onClick={() => setBrandModeOpen(true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50" title="เดาผลิตเอง/ซื้อ ของสินค้าที่ยังไม่รู้ จากแบรนด์">
          <Icon value="i:tag" />ผลิต/ซื้อ ตามแบรนด์{data && Object.keys(data.rules.brands ?? {}).length ? <span className="text-xs text-slate-400">({Object.keys(data.rules.brands).length})</span> : null}
        </button>
        <label className="flex items-center gap-1.5 text-sm text-slate-700"><input type="checkbox" checked={countDraft} onChange={(e) => toggleDraft(e.target.checked)} />นับใบสั่งผลิต &quot;ร่าง&quot; เป็นของกำลังมา</label>
        <span className="text-[11px] text-slate-400">{canEdit ? "ค่าเริ่มของทุกรุ่น — ตั้งรายรุ่นได้ที่คอลัมน์ รอของ/กันเหลือ" : "ค่าเริ่ม (แก้ได้เฉพาะผู้มีสิทธิ์แก้สินค้าบนแพลตฟอร์ม)"}</span>
      </div>

      <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-6 sm:overflow-visible sm:px-0">
        {CARDS.map((c) => {
          const on = view === c.key;
          return (
            <button key={c.key} type="button" onClick={() => { setView(c.key); setResetKey((k) => k + 1); }} title={c.key === "need" ? "หมดแล้ว + หมดก่อนของมา + ควรสั่งวันนี้" : STATUS_META[c.key as ReorderStatus].hint}
              className={`min-w-[108px] shrink-0 rounded-xl border px-3 py-2 text-left transition sm:min-w-0 ${on ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <div className={`text-lg font-semibold tabular-nums ${on ? "text-blue-800" : "text-slate-800"}`}>{data ? n0(counts[c.key]) : "…"}</div>
              <div className="text-[11px] leading-tight text-slate-500">{c.label}</div>
            </button>
          );
        })}
      </div>

      {data && (
        <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <div><Icon value="i:info-circle" className="mr-1" />ขาย/วัน = ขาย {data.window_days} วัน ÷ {data.window_days} · ควรสั่ง = ขาย/วัน × (รอของ + สั่งให้พอขาย) − (เหลือ + กำลังมา) · สต๊อกในระบบ (คลังออนไลน์) ยังว่าง จึงใช้ยอดบนร้าน (Shopee → TikTok → LINE → Lazada) · ร้านโชว์ไม่ตรงกัน {n0(byMode.filter((r) => r.mismatch).length)} ตัว (ป้าย &quot;ร้านไม่ตรง&quot;)</div>
          {unknownMode > 0 && <div><Icon value="i:alert-triangle" className="mr-1" />{n0(unknownMode)} ตัวที่ต้องสั่งยังไม่รู้ว่าผลิตเองหรือซื้อ (ไม่มีสูตรผลิต/ร้าน/แบรนด์) — ติ๊กแล้วกด &quot;ตั้งเป็นผลิตเอง&quot; หรือ &quot;ตั้งเป็นซื้อ&quot; ระบบจำรายรุ่น · หรือตั้งทั้งแบรนด์ที่ปุ่ม &quot;ผลิต/ซื้อ ตามแบรนด์&quot;</div>}
          {counts.unknown > 0 && view !== "unknown" && <div><Icon value="i:info-circle" className="mr-1" />{n0(counts.unknown)} ตัวขายอยู่แต่ไม่รู้สต๊อก (ร้านไม่ส่งตัวเลข/ไม่อยู่บนร้าน) — ดูในการ์ด &quot;ไม่รู้สต๊อก&quot;</div>}
        </div>
      )}

      <DataTable<TableRow>
        data={rows}
        columns={columns}
        loading={loading && !data}
        error={error ?? undefined}
        onRetry={() => void load(true)}
        emptyMessage={view === "need" ? "ยังไม่มีตัวที่ต้องสั่ง — ของพอขายทุกตัว" : "ไม่มีสินค้าในกลุ่มนี้"}
        searchPlaceholder="ค้นรหัส SKU / รุ่น / ชื่อ / สี"
        searchableKeys={["code", "parent_code", "name_text"]}
        selectable
        selectionResetKey={resetKey}
        bulkActions={bulkActions}
        bulkUnit="SKU"
        bulkRowLabel={(r) => r.code}
        tableId="reorder"
        exportFilename={`reorder-${view}`}
        exportEntityType="reorder"
        canCheck={(perm) => can(perm as Parameters<typeof can>[0])}
        pageSize={50}
        enableCards
        cardConfig={{ primary: "code", subtitle: "name_text", metrics: ["perDay", "available", "suggest"], lines: ["status_text", "incoming_text", "shops_text"] }}
      />

      {editRow && data && editRow.parent_id && (
        <ReorderRuleModal title={`ตั้งค่ารุ่น ${editRow.parent_code ?? editRow.code}`} current={data.rules.parents[editRow.parent_id] ?? null} defaults={data.rules.default}
          autoMode={editRow.has_bom ? "make" : editRow.has_supplier ? "buy" : null}
          onSave={(rule) => saveParent(editRow.parent_id!, editRow.parent_code ?? editRow.code, rule)} onClose={() => setEditRow(null)} />
      )}
      {brandModeOpen && data && (
        <BrandModeModal brands={brands} current={data.rules.brands ?? {}} canEdit={canEdit} onSet={saveBrandMode} onClose={() => setBrandModeOpen(false)} />
      )}
      {prItems && (
        <PrCreateModal items={prItems} sourceNote={note} onClose={() => setPrItems(null)}
          onCreated={() => { setPrItems(null); setResetKey((k) => k + 1); void load(true); }} />
      )}
      {moLines && (
        <MoCreateModal open defaultLines={moLines} onClose={() => setMoLines(null)}
          onCreated={() => { setResetKey((k) => k + 1); void load(true); }} />
      )}
    </div>
  );
}
