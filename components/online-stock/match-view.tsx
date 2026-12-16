"use client";

/**
 * แท็บ "จับคู่รหัสร้าน" ในหน้าสต็อกขายออนไลน์ (ข้อเสนอ 1 รอบซิงก์ · 2026-11-30)
 *   รหัสตัวเลือกบนร้านที่หา SKU ไม่เจอ + ตัวเดา (มั่นใจ / น่าจะใช่ / เดา) → ยืนยันทีละแถว / ติ๊กหลายแถว / เลือก SKU เอง / ไม่ต้องจับคู่
 *   แท็บย่อย "จับคู่แล้ว" = ดู/เปลี่ยน/ยกเลิกคู่ · ทุกการบันทึกย้อนกลับได้จากแจ้งผลมุมจอ
 *   2026-12-01: ป๊อปจับคู่ = ของกลาง SkuMatchDialog (ยืนยัน / สร้าง SKU ใหม่ / สร้างครบทุกไซซ์ / เลือกเอง / ไม่ต้องจับคู่)
 *     + ติ๊กหลายแถว "สร้าง SKU ไซซ์ตามที่เดา" (ตัวสร้าง SKU กลาง /api/skus/variant-matrix) แล้วจับคู่ให้
 * ของกลาง: DataTable · ERPModal · SkuPicker · SkuMatchDialog · useToast · ข้อมูล /api/online-stock/match · กติกา lib/online-stock-match
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toneClass } from "@/lib/tone";
import Link from "next/link";
import { Icon } from "@/components/icon";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type BulkAction, type RowAction } from "@/components/data-table";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { SkuPicker, type SkuPickerValue } from "@/components/pickers";
import { SkuMatchDialog } from "@/components/sku-matcher";
import { SkuAutoMatchButton } from "@/components/sku-matcher/auto-match";
import { NewColourButton } from "@/components/sku-matcher/new-colour";
import { sizeOfCode, sizeSiblings, nameWithSize } from "@/lib/sku-matcher";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL, type StockShop } from "@/lib/online-stock";
import { CONFIDENCE_LABEL, HIGH_SCORE, DEFAULT_ENGRAVE_RULES, type MatchConfidence, type EngraveRules } from "@/lib/online-stock-match";
import { listingState, notSelling } from "@/lib/sku-auto-match";
import type { MatchQueue, MatchQueueItem, MatchedItem, MatchPrev } from "@/lib/online-stock-match-server";

type Row = MatchQueueItem & Record<string, unknown> & { shop_label: string; sug_code: string; sug_conf: string; sale_text: string; not_selling: boolean };
type MRow = MatchedItem & Record<string, unknown> & { shop_label: string; status: string };
type Save = { shop: StockShop; code: string; brand_id: string | null; sku_id: string | null; ignore?: boolean };
type BatchMeta = { id: string; at: string; by: string | null; label: string; count: number; undone_at: string | null };
const whenTh = (iso: string) => new Date(iso).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const n0 = (n: number) => n.toLocaleString("th-TH");
const CONF_CLS: Record<MatchConfidence, string> = { high: toneClass("success"), medium: toneClass("warning"), low: toneClass("neutral") };   // ของกลาง lib/tone

export function OnlineStockMatchView({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const canEdit = can("products.platforms.edit");
  const [data, setData] = useState<MatchQueue | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sub, setSub] = useState<"queue" | "matched">("queue");
  const [shop, setShop] = useState<StockShop>("shopee");   // คิวโหลดทีละร้าน (ทุกร้านพร้อมกันใหญ่เกิน)
  const [mShop, setMShop] = useState<StockShop | "">("");
  const [conf, setConf] = useState<MatchConfidence | "none" | "">("");
  const [onlyNotSelling, setOnlyNotSelling] = useState(false);   // ขายอยู่ไหม (2026-12-02): กรองตัวที่ปิดขาย + ไม่มีขาย 1 ปี
  const [pick, setPick] = useState<{ rows: Row[] | MRow[]; value: SkuPickerValue | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [bulkAsk, setBulkAsk] = useState<Row[] | null>(null);
  const [matchFor, setMatchFor] = useState<Row | MRow | null>(null);
  const [sizeAsk, setSizeAsk] = useState<Row[] | null>(null);
  // ชุดมั่นใจสูง ≥ 95% (สเปก 6 ธ.ค. ข้อ 4.2) · ประวัติชุด + ย้อนทั้งชุด · กฎรหัสสลักชื่อ (ข้อ 5)
  const [highAsk, setHighAsk] = useState<Row[] | null>(null);
  const [batches, setBatches] = useState<BatchMeta[] | null>(null);
  const [undoAsk, setUndoAsk] = useState<BatchMeta | null>(null);
  const [engraveEdit, setEngraveEdit] = useState<{ letters: string; maxDigits: number; enabled: boolean } | null>(null);
  const engrave: EngraveRules = data?.engrave ?? DEFAULT_ENGRAVE_RULES;
  const BULK_MAX = 2000;

  const load = useCallback(async (fresh = false) => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`/api/online-stock/match?shop=${shop}${fresh ? "&fresh=1" : ""}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      const titles = (j.titles ?? {}) as Record<string, string | null>;
      setData({ ...(j as MatchQueue), items: (j.items as MatchQueueItem[]).map((x) => ({ ...x, title: titles[x.listing_id] ?? null })) });
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่"); }
    finally { setLoading(false); }
  }, [shop]);
  useEffect(() => { void load(); }, [load]);

  const post = async (items: Save[], opts: { undo?: boolean; msg?: string; batchLabel?: string } = {}): Promise<boolean> => {
    if (!items.length) return false;
    setSaving(true);
    try {
      const r = await apiFetch("/api/online-stock/match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items, batch_label: opts.batchLabel }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      const prev = (j.previous ?? []) as MatchPrev[];
      const skipped = (j.skipped ?? []) as string[];
      if (opts.undo) toast.success("ย้อนกลับแล้ว");
      else if (j.batch_id) toast.undo(`${opts.msg ?? "บันทึกแล้ว"} ${n0(j.saved)} รายการ · เก็บเป็นชุดในประวัติแล้ว (ย้อนทั้งชุดได้ภายหลัง)`,
        async () => { await undoBatch(String(j.batch_id)); }, { ms: 15000 });
      else toast.undo(`${opts.msg ?? "บันทึกแล้ว"} ${n0(j.saved)} รายการ${skipped.length ? ` · ข้าม ${skipped.length}` : ""}`,
        async () => { await post(prev.map((p) => ({ shop: p.shop, code: p.code, brand_id: p.brand_id, sku_id: p.sku_id, ignore: p.ignore })), { undo: true }); }, { ms: 10000 });
      setResetKey((k) => k + 1);
      await load(true); onChanged();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); return false; }
    finally { setSaving(false); }
  };
  const loadBatches = async () => {
    try { const r = await apiFetch("/api/online-stock/match?batches=1"); const j = await r.json(); setBatches((j.batches ?? []) as BatchMeta[]); }
    catch { toast.error("โหลดประวัติชุดไม่สำเร็จ"); }
  };
  const undoBatch = async (id: string) => {
    setSaving(true);
    try {
      const r = await apiFetch("/api/online-stock/match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo_batch: id }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "ย้อนไม่สำเร็จ");
      toast.success(`ย้อนทั้งชุดแล้ว ${n0(j.undone)} รหัส`);
      setResetKey((k) => k + 1); await load(true); onChanged();
      if (batches) await loadBatches();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนไม่สำเร็จ"); }
    finally { setSaving(false); }
  };
  const saveEngrave = async (next: { letters: string; maxDigits: number; enabled: boolean }) => {
    setSaving(true);
    try {
      const body = { engrave: { enabled: next.enabled, maxDigits: next.maxDigits, letters: next.letters.split(/[\s,]+/).filter(Boolean) } };
      const r = await apiFetch("/api/online-stock/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      const prev = j.previous as EngraveRules;
      setEngraveEdit(null);
      toast.undo("บันทึกกฎรหัสสลักชื่อแล้ว", async () => {
        await apiFetch("/api/online-stock/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ engrave: prev }) });
        await load(true);
      }, { ms: 10000 });
      await load(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };
  const mustPost = async (items: Save[], msg: string) => { if (!(await post(items, { msg }))) throw new Error("บันทึกการจับคู่ไม่สำเร็จ"); };

  /** ติ๊กหลายแถว → สร้าง SKU ไซซ์ตามที่ระบบเดา (ตัดไซซ์ท้ายรหัส) ใต้รุ่นเดียวกับสีที่เดา แล้วจับคู่ให้ */
  const createSizes = async (rows: Row[]) => {
    const groups = new Map<string, Row[]>();
    for (const r of rows) {
      if (!r.suggestion || !sizeOfCode(r.code, r.suggestion.code, r.label)) continue;
      if (r.code.toUpperCase() === r.suggestion.code.toUpperCase()) continue;
      (groups.get(r.suggestion.sku_id) ?? groups.set(r.suggestion.sku_id, []).get(r.suggestion.sku_id)!).push(r);
    }
    if (!groups.size) { toast.error("ไม่มีแถวที่เดาจากการตัดไซซ์ — สร้างทีละตัวในป๊อปจับคู่แทน"); return; }
    setSaving(true);
    const pairs: Save[] = []; const fails: string[] = [];
    try {
      for (const [baseId, list] of [...groups].slice(0, 60)) {
        const b = await apiFetch(`/api/master-v2/skus/${baseId}`).then((x) => x.json()).catch(() => null);
        const d = (b?.data ?? null) as Record<string, unknown> | null;
        if (!d) { fails.push(`${list[0].suggestion?.code}: ไม่พบ SKU ต้นแบบ`); continue; }
        const rowsIn = list.map((r) => { const sz = sizeOfCode(r.code, String(d.code), r.label); return { code: r.code, color: (d.color_th as string) ?? (d.color as string) ?? "", dim2_value: sz ?? "", dim2_code: sz ?? "", list_price: d.list_price ?? null, name_th: nameWithSize((d.name_th as string) ?? String(d.code), sz) }; });
        const res = await apiFetch("/api/skus/variant-matrix", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_sku_id: d.parent_sku_id ?? null, base_sku_id: baseId, dimension2_name: "ไซซ์", rows: rowsIn }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) { fails.push(`${String(d.code)}: ${j.error ?? "สร้างไม่สำเร็จ"}`); continue; }
        for (const s of (j.skus ?? []) as { id: string; code: string }[]) { const r = list.find((x) => x.code === s.code); if (r) pairs.push({ shop: r.shop, code: r.code, brand_id: r.brand_id, sku_id: s.id }); }
      }
    } finally { setSaving(false); }
    if (fails.length) toast.error(`สร้างไม่ได้ ${fails.length} สี: ${fails.slice(0, 3).join(" · ")}`);
    if (pairs.length) await post(pairs, { msg: `สร้าง SKU ไซซ์ + จับคู่แล้ว` });
  };

  const saleOf = (x: MatchQueueItem) => { const state = listingState(x.listing_status); return { state, not: notSelling({ listing_state: state, sold_365: x.sold_365 ?? 0 }) }; };
  const notSellingCount = useMemo(() => (data?.items ?? []).filter((x) => x.shop === shop && saleOf(x).not).length, [data, shop]);
  const queue: Row[] = useMemo(() => (data?.items ?? [])
    .filter((x) => x.shop === shop && (!conf || (conf === "none" ? !x.suggestion : x.suggestion?.confidence === conf)) && (!onlyNotSelling || saleOf(x).not))
    .map((x) => { const s = saleOf(x); return { ...x, shop_label: STOCK_SHOP_LABEL[x.shop], sug_code: x.suggestion?.code ?? "", sug_conf: x.suggestion ? CONFIDENCE_LABEL[x.suggestion.confidence] : "",
      not_selling: s.not, sale_text: `${s.state === "closed" ? "ปิดขาย" : s.state === "open" ? "เปิดขาย" : "ร้านไม่บอกสถานะ"} · ${x.sold_365 ? `ขาย 1 ปี ${x.sold_365} ชิ้น` : "ไม่มีขายใน 1 ปี"}` }; }), [data, shop, conf, onlyNotSelling]);
  const matched: MRow[] = useMemo(() => (data?.matched ?? []).filter((x) => !mShop || x.shop === mShop)
    .map((x) => ({ ...x, shop_label: STOCK_SHOP_LABEL[x.shop], status: x.ignored ? "ไม่ต้องจับคู่" : x.sku_code ?? "—" })), [data, mShop]);

  // รหัสไซซ์ (เดาจากการตัดไซซ์) ไม่รวมเข้า SKU สี — ไซซ์ต้องมี SKU ของตัวเอง (เจ้าของสั่ง 2026-12-01) → ใช้ "สร้าง SKU ไซซ์" / "จับคู่อัตโนมัติ"
  const isSizeGuess = (r: Row) => !!r.suggestion?.why.startsWith("ตัดไซซ์");
  const accept = async (rows: Row[]) => {
    const sized = rows.filter(isSizeGuess).length;
    const ok = rows.filter((r) => r.suggestion && !isSizeGuess(r));
    if (sized) toast.info(`ข้าม ${n0(sized)} รหัสที่เป็นไซซ์ — ไซซ์ต้องมี SKU ของตัวเอง ใช้ "สร้าง SKU ไซซ์" หรือ "จับคู่อัตโนมัติ" แทน`);
    if (ok.length) await post(ok.map((r) => ({ shop: r.shop, code: r.code, brand_id: r.brand_id, sku_id: r.suggestion!.sku_id })), { msg: "จับคู่แล้ว" });
  };
  const ignore = (rows: (Row | MRow)[]) => post(rows.map((r) => ({ shop: r.shop, code: r.code, brand_id: (r as Row).brand_id ?? null, sku_id: null, ignore: true })), { msg: "ตั้งเป็นไม่ต้องจับคู่" });
  const unlink = (rows: MRow[]) => post(rows.map((r) => ({ shop: r.shop, code: r.code, brand_id: null, sku_id: null })), { msg: "ยกเลิกคู่แล้ว" });

  const qCols: ColumnDef<Row>[] = [
    { id: "shop_label", accessorKey: "shop_label", header: "ร้าน", size: 70 },
    { id: "code", accessorKey: "code", header: "รหัสบนร้าน", size: 170, cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span> },
    { id: "label", accessorKey: "label", header: "ตัวเลือก / รายการ", size: 300, cell: ({ row }) => (
      <div className="min-w-0"><div className="truncate text-xs text-slate-700">{row.original.label}</div><div className="truncate text-[11px] text-slate-400">{row.original.title ?? "—"}</div></div>
    ) },
    { id: "sale_text", accessorKey: "sale_text", header: "ขายอยู่ไหม", size: 150, cell: ({ row }) => {
      const r = row.original; const st = listingState(r.listing_status);
      return <div className="text-[11px] leading-snug"><span className={`rounded px-1.5 py-px ${st === "closed" ? "bg-red-50 text-red-700" : st === "open" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`} title={r.listing_status ?? ""}>{st === "closed" ? "ปิดขาย" : st === "open" ? "เปิดขาย" : "ไม่บอกสถานะ"}</span>{r.not_selling && <span className="ml-1 rounded bg-amber-50 px-1.5 py-px text-amber-800">ไม่ได้ขาย</span>}<div className="mt-0.5 text-slate-500">{r.sold_365 ? `ขาย 1 ปี ${n0(r.sold_365)} ชิ้น` : "ไม่มีขายใน 1 ปี"}</div></div>;
    } },
    { id: "sold_30", accessorKey: "sold_30", header: "ขาย 30 วัน", size: 80, meta: { help: "ขายได้กี่ชิ้นใน 30 วันล่าสุดด้วยรหัสนี้ — ตัวขายดีขึ้นก่อน ทำก่อนได้ผลกับยอดสต๊อกมากสุด" }, cell: ({ row }) => row.original.sold_30 ? <span className="tabular-nums font-medium text-slate-800">{n0(row.original.sold_30)}</span> : <span className="text-slate-300">0</span> },
    { id: "stock", accessorKey: "stock", header: "ยอดบนร้าน", size: 80, cell: ({ row }) => <span className="tabular-nums">{row.original.stock == null ? "?" : n0(row.original.stock)}</span> },
    { id: "sug_code", accessorKey: "sug_code", header: "ระบบเดาว่าเป็น", size: 230, cell: ({ row }) => {
      const s = row.original.suggestion;
      if (!s) return <span className="text-xs text-slate-400">เดาไม่ได้ — เลือกเอง</span>;
      return <div className="min-w-0"><span className="font-mono text-xs text-slate-800">{s.code}</span>{s.color && <span className="ml-1 text-[11px] text-slate-500">{s.color}</span>}
        <div><span className={`rounded px-1.5 py-px text-[11px] ${CONF_CLS[s.confidence]}`}>{CONFIDENCE_LABEL[s.confidence]} {s.score}%</span> <span className="text-[11px] text-slate-400">{s.why}</span></div></div>;
    } },
    { id: "sug_conf", accessorKey: "sug_conf", header: "ความมั่นใจ", size: 80 },
  ];
  const qActions: RowAction<Row>[] = canEdit ? [
    { id: "accept", label: "ยืนยันตามที่เดา", variant: "success", showLabel: true, defaultPlacement: "inline", onClick: (r) => isSizeGuess(r) ? setMatchFor(r) : void accept([r]), show: (r) => !!r.suggestion },
    { id: "pick", label: "จับคู่ / สร้าง SKU ใหม่", showLabel: true, onClick: (r) => setMatchFor(r) },
    { id: "ignore", label: "ไม่ต้องจับคู่ (ไม่มีในระบบ)", onClick: (r) => void ignore([r]) },
  ] : [];
  const qBulk: BulkAction<Row>[] = canEdit ? [
    { label: "ยืนยันตามที่เดา", onClick: (rows) => void accept(rows) },
    { label: "เลือก SKU เดียวกันให้ทั้งหมด", keepSelection: true, onClick: (rows) => setPick({ rows, value: null }) },
    ...(can("products.create") ? [{ label: "สร้าง SKU ไซซ์ตามที่เดา + จับคู่", keepSelection: true, onClick: (rows: Row[]) => setSizeAsk(rows) }] : []),
    { label: "ไม่ต้องจับคู่", onClick: (rows) => void ignore(rows) },
  ] : [];

  const mCols: ColumnDef<MRow>[] = [
    { id: "shop_label", accessorKey: "shop_label", header: "ร้าน", size: 70 },
    { id: "code", accessorKey: "code", header: "รหัสบนร้าน", size: 200, cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span> },
    { id: "status", accessorKey: "status", header: "SKU ในระบบ", size: 200, cell: ({ row }) => row.original.ignored ? <span className="rounded bg-slate-100 px-1.5 py-px text-[11px] text-slate-600">ไม่ต้องจับคู่</span> : <span className="font-mono text-xs">{row.original.sku_code ?? "—"}</span> },
    { id: "updated_at", accessorKey: "updated_at", header: "แก้ล่าสุด", size: 120, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.updated_at ? new Date(row.original.updated_at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "—"}</span> },
  ];
  const mActions: RowAction<MRow>[] = canEdit ? [
    { id: "change", label: "เปลี่ยน SKU / สร้าง SKU ใหม่", onClick: (r) => setMatchFor(r) },
    { id: "unlink", label: "ยกเลิกคู่", variant: "danger", onClick: (r) => void unlink([r]) },
  ] : [];

  const st = data?.stats;
  // ตัวนับความคืบหน้า (สเปก 6 ธ.ค. ข้อ 4.7): จับคู่แล้ว+ไม่ต้องจับคู่ เทียบกับทั้งหมดที่หา SKU ด้วยรหัสตรงไม่เจอ
  const prog = (only?: StockShop) => {
    const sum = (k: "unmatched" | "ignored" | "matched") => ONLINE_STOCK_SHOPS.reduce((a, x) => a + (!only || only === x ? st?.[x][k] ?? 0 : 0), 0);
    const left = sum("unmatched"); const done = sum("ignored") + (data?.matched ?? []).filter((m) => !m.ignored && (!only || m.shop === only)).length;
    return { left, done, total: left + done, pct: left + done ? Math.round((done / (left + done)) * 100) : 100 };
  };
  const all = prog();
  const highRows: Row[] = useMemo(() => (data?.items ?? [])
    .filter((x) => x.shop === shop && x.suggestion && x.suggestion.score >= HIGH_SCORE && !x.suggestion.why.startsWith("ตัดไซซ์"))
    .map((x) => ({ ...x, shop_label: STOCK_SHOP_LABEL[x.shop], sug_code: x.suggestion?.code ?? "", sug_conf: "", sale_text: "", not_selling: false })), [data, shop]);
  const total = (k: keyof NonNullable<typeof st>[StockShop], only?: StockShop) => ONLINE_STOCK_SHOPS.reduce((a, s) => a + (!only || only === s ? st?.[s][k] ?? 0 : 0), 0);
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
        รหัสตัวเลือกบนร้านต้องรู้ว่าเป็น SKU ไหนในระบบ ก่อนระบบจะส่งยอดสต็อกขึ้นร้านเองได้ · ยืนยันแล้วใช้ทุกหน้า (สต็อก / ซิงก์) · ไม่แตะอะไรบนร้าน
        {!canEdit && <span className="ml-1 text-amber-700">(ดูได้อย่างเดียว — ต้องมีสิทธิ์แก้สินค้าบนแพลตฟอร์ม)</span>}
      </div>
      {st && (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-slate-800">จับคู่แล้ว {n0(all.done)} จาก {n0(all.total)} <span className="font-normal text-slate-500">({all.pct}%)</span></span>
            <span className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void loadBatches()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs hover:bg-slate-50"><Icon value="i:history" />ประวัติชุด</button>
              <button type="button" onClick={() => setEngraveEdit({ letters: engrave.letters.join(", "), maxDigits: engrave.maxDigits, enabled: engrave.enabled })} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs hover:bg-slate-50"><Icon value="i:settings" />กฎรหัสสลักชื่อ</button>
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded bg-slate-100"><div className="h-full bg-emerald-500" style={{ width: `${all.pct}%` }} /></div>
          <div className="mt-1 text-[11px] text-slate-500">{ONLINE_STOCK_SHOPS.map((x) => { const p = prog(x); return `${STOCK_SHOP_LABEL[x]} ${n0(p.done)}/${n0(p.total)}`; }).join(" · ")} · บันทึกทันทีทุกครั้งที่กด ออกแล้วกลับมาทำต่อได้</div>
        </div>
      )}
      {canEdit && sub === "queue" && highRows.length > 0 && (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${toneClass("success")}`}>
          <span><b>ชุดมั่นใจสูง ≥ {HIGH_SCORE}% ของ {STOCK_SHOP_LABEL[shop]}: {n0(highRows.length)} รหัส</b> — รหัสตรงเมื่อไม่สนตัวพิมพ์/ช่องว่าง · รหัสสลักชื่อ → ตัวฐาน · ในระบบมี /เลข</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setConf("high")} className="h-8 rounded-lg border border-emerald-300 bg-white px-3 text-emerald-800 hover:bg-emerald-50">ดูรายการ</button>
            <button type="button" disabled={saving} onClick={() => setHighAsk(highRows.slice(0, BULK_MAX))} className="h-8 rounded-lg bg-emerald-600 px-3 font-medium text-white hover:bg-emerald-700 disabled:opacity-50">ยืนยันทั้งชุด</button>
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={chip(sub === "queue")} onClick={() => setSub("queue")}>ยังไม่จับคู่ {st ? n0(total("unmatched")) : "…"}</button>
        <button type="button" className={chip(sub === "matched")} onClick={() => setSub("matched")}>จับคู่แล้ว/ไม่ต้องจับคู่ {data ? n0(matched.length) : "…"}</button>
        <span className="mx-1 h-5 w-px bg-slate-200" />
        {sub === "matched" && <button type="button" className={chip(!mShop)} onClick={() => setMShop("")}>ทุกร้าน</button>}
        {ONLINE_STOCK_SHOPS.map((s) => sub === "queue"
          ? <button key={s} type="button" className={chip(shop === s)} onClick={() => { setShop(s); setResetKey((k) => k + 1); }}>{STOCK_SHOP_LABEL[s]}{st ? ` ${n0(st[s].unmatched)}` : ""}</button>
          : <button key={s} type="button" className={chip(mShop === s)} onClick={() => setMShop(mShop === s ? "" : s)}>{STOCK_SHOP_LABEL[s]}</button>)}
        <span className="ml-auto flex flex-wrap gap-2"><NewColourButton canEdit={canEdit} canCreate={can("products.create")} onDone={() => { void load(true); onChanged(); }} /><SkuAutoMatchButton canEdit={canEdit} canCreate={can("products.create")} onDone={() => { void load(true); onChanged(); }} /></span>
      </div>
      {sub === "queue" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">ตัวเดา:</span>
          {(["", "high", "medium", "low", "none"] as const).map((c) => (
            <button key={c || "all"} type="button" className={chip(conf === c)} onClick={() => setConf(c)}>
              {c === "" ? "ทั้งหมด" : c === "none" ? "เดาไม่ได้" : CONFIDENCE_LABEL[c]}{st && c ? ` ${n0(total(c, shop))}` : ""}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-slate-200" />
          <button type="button" className={chip(onlyNotSelling)} onClick={() => { setOnlyNotSelling((v) => !v); setResetKey((k) => k + 1); }} title="รายการบนร้านปิดขาย + ไม่มีขายใน 1 ปี — มักเป็นตัวโปร/ลงซ้ำชั่วคราว ติ๊กแล้วกด ไม่ต้องจับคู่ ได้">ไม่ได้ขาย {data ? n0(notSellingCount) : "…"}</button>
          {canEdit && (conf === "high" || conf === "medium") && queue.length > 0 && (
            <button type="button" disabled={saving} onClick={() => setBulkAsk(queue.slice(0, BULK_MAX))} className="ml-auto h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
              ยืนยัน &quot;{CONFIDENCE_LABEL[conf]}&quot; ทั้งหมดที่เห็น ({n0(Math.min(queue.length, BULK_MAX))})
            </button>
          )}
        </div>
      )}

      {sub === "queue" ? (
        <DataTable<Row> data={queue} columns={qCols} loading={loading} error={error ?? undefined} onRetry={() => void load(true)}
          emptyMessage="ไม่มีรายการที่ต้องจับคู่ในกลุ่มนี้" searchPlaceholder="ค้นรหัสบนร้าน / ชื่อตัวเลือก / รายการ" searchableKeys={["code", "label", "title", "sug_code"]}
          rowActions={qActions} selectable={canEdit} selectionResetKey={resetKey} bulkActions={qBulk} bulkUnit="รหัส" bulkRowLabel={(r) => r.code}
          tableId="online-stock-match" exportFilename="online-stock-match" exportEntityType="online_stock_match" canCheck={(p) => can(p as Parameters<typeof can>[0])} pageSize={50}
          enableCards cardConfig={{ primary: "code", subtitle: "label", metrics: ["stock"], lines: ["shop_label", "sale_text", "sug_code", "sug_conf"] }} />
      ) : (
        <DataTable<MRow> data={matched} columns={mCols} loading={loading && !data} error={error ?? undefined} onRetry={() => void load(true)}
          emptyMessage="ยังไม่มีคู่ที่บันทึกไว้" searchPlaceholder="ค้นรหัสบนร้าน / SKU" searchableKeys={["code", "status"]}
          rowActions={mActions} selectable={canEdit} selectionResetKey={resetKey} bulkActions={canEdit ? [{ label: "ยกเลิกคู่", variant: "danger", onClick: (rows: MRow[]) => void unlink(rows) }] : []}
          bulkUnit="รหัส" tableId="online-stock-matched" pageSize={50} enableCards cardConfig={{ primary: "code", subtitle: "status", lines: ["shop_label"] }} />
      )}
      <p className="text-[11px] text-slate-400">&quot;ตัดไซซ์ท้ายรหัส&quot; = ระบบเห็นว่าเป็นไซซ์ของสีนั้น — ไซซ์ต้องมี SKU ของตัวเอง กด &quot;จับคู่อัตโนมัติ&quot; หรือติ๊กแล้ว &quot;สร้าง SKU ไซซ์&quot; (ยืนยันตามที่เดาจะข้ามแถวไซซ์) · สินค้าที่ยังไม่มีในระบบ (เช่น IG-P001) ต้องสร้าง SKU ก่อนที่ <Link href="/master/skus" className="underline">หน้า SKU</Link> แล้วกลับมาจับคู่ · หรือกด &quot;ไม่ต้องจับคู่&quot; ถ้าไม่ต้องการซิงก์ตัวนั้น</p>

      <ConfirmDialog open={!!bulkAsk} onClose={() => setBulkAsk(null)} title={`ยืนยันจับคู่ ${n0(bulkAsk?.length ?? 0)} รหัสตามที่ระบบเดา`}
        message={`ระบบจะจับคู่ตามคอลัมน์ "ระบบเดาว่าเป็น" ทุกแถวของร้านและกลุ่มตัวเดาที่เลือกอยู่ (ไม่ขึ้นกับช่องค้นหา — ดูจำนวนบนปุ่ม) · ย้อนกลับได้ทันทีจากแจ้งผลมุมจอ หรือยกเลิกทีละคู่ในแท็บ "จับคู่แล้ว" · ไม่แตะอะไรบนร้าน`}
        confirmText="ยืนยันจับคู่" loading={saving} onConfirm={() => { const rows = bulkAsk ?? []; setBulkAsk(null); void accept(rows); }} />

      <ConfirmDialog open={!!sizeAsk} onClose={() => setSizeAsk(null)} loading={saving} title={`สร้าง SKU ไซซ์ให้ ${n0(sizeAsk?.length ?? 0)} รหัส?`}
        message="ระบบจะสร้าง SKU ใหม่ตามรหัสบนร้าน (เช่น MGN188-03L) ใต้รุ่นเดียวกับสีที่เดา คัดลอกสี/ราคา ใส่ไซซ์ในชื่อ แล้วจับคู่ให้ · เฉพาะแถวที่เดาจากการตัดไซซ์ · รหัสที่มีอยู่แล้วไม่สร้างซ้ำ · SKU ใหม่ต้องนับสต็อกแยก · แก้/ปิด SKU ภายหลังได้ที่หน้า SKU"
        confirmText="สร้าง + จับคู่" onConfirm={() => { const rows = sizeAsk ?? []; setSizeAsk(null); void createSizes(rows); }} />

      <SkuMatchDialog item={matchFor ? {
          code: matchFor.code, label: (matchFor as Row).label ?? null, source: `${STOCK_SHOP_LABEL[matchFor.shop]}`,
          suggestion: (matchFor as Row).suggestion ? { sku_id: (matchFor as Row).suggestion!.sku_id, code: (matchFor as Row).suggestion!.code, color: (matchFor as Row).suggestion!.color, confidence: CONFIDENCE_LABEL[(matchFor as Row).suggestion!.confidence], why: (matchFor as Row).suggestion!.why } : null,
          current: (matchFor as MRow).sku_id ? { sku_id: (matchFor as MRow).sku_id!, code: (matchFor as MRow).sku_code ?? "" } : null,
        } : null}
        siblings={matchFor && (matchFor as Row).suggestion ? sizeSiblings(matchFor.code, queue).filter((x) => x.suggestion?.sku_id === (matchFor as Row).suggestion!.sku_id).map((x) => ({ code: x.code, label: x.label })) : []}
        onClose={() => setMatchFor(null)}
        onMatch={(skuId, skuCode) => mustPost([{ shop: matchFor!.shop, code: matchFor!.code, brand_id: (matchFor as Row).brand_id ?? null, sku_id: skuId }], `จับคู่กับ ${skuCode} แล้ว`)}
        onMatchMany={(pairs) => mustPost(pairs.map((p) => { const r = queue.find((x) => x.code === p.code); return { shop: r?.shop ?? matchFor!.shop, code: p.code, brand_id: r?.brand_id ?? (matchFor as Row).brand_id ?? null, sku_id: p.sku_id }; }), "สร้าง SKU + จับคู่แล้ว")}
        onIgnore={() => mustPost([{ shop: matchFor!.shop, code: matchFor!.code, brand_id: (matchFor as Row).brand_id ?? null, sku_id: null, ignore: true }], "ตั้งเป็นไม่ต้องจับคู่")} />

      <ConfirmDialog open={!!highAsk} onClose={() => setHighAsk(null)} loading={saving} title={`ยืนยันชุดมั่นใจสูง ${n0(highAsk?.length ?? 0)} รหัส (${STOCK_SHOP_LABEL[shop]})`}
        message={`ตัวอย่าง: ${(highAsk ?? []).slice(0, 8).map((r) => `${r.code} → ${r.suggestion?.code}`).join(" · ")}${(highAsk?.length ?? 0) > 8 ? " …" : ""} · บันทึกเป็น 1 ชุดในประวัติ ย้อนทั้งชุดได้ตลอด (ปุ่ม "ประวัติชุด") · ไม่แตะอะไรบนร้าน`}
        confirmText="ยืนยันทั้งชุด" onConfirm={() => { const rows = highAsk ?? []; setHighAsk(null); void post(rows.map((r) => ({ shop: r.shop, code: r.code, brand_id: r.brand_id, sku_id: r.suggestion!.sku_id })), { msg: "ยืนยันชุดมั่นใจสูงแล้ว", batchLabel: `ชุดมั่นใจสูง ${STOCK_SHOP_LABEL[shop]} ${rows.length} รหัส` }); }} />

      <ConfirmDialog open={!!undoAsk} onClose={() => setUndoAsk(null)} loading={saving} variant="danger" title={`ย้อนทั้งชุด "${undoAsk?.label ?? ""}"?`}
        message={`คืนค่าก่อนยืนยันให้ทั้ง ${n0(undoAsk?.count ?? 0)} รหัสในชุดนี้ (รหัสที่แก้ทีหลังด้วยมือจะถูกคืนค่าด้วย) · ไม่แตะอะไรบนร้าน`}
        confirmText="ย้อนทั้งชุด" onConfirm={() => { const b = undoAsk; setUndoAsk(null); if (b) void undoBatch(b.id); }} />

      {batches && (
        <ERPModal open onClose={() => setBatches(null)} title="ประวัติชุดการจับคู่" size="md" description="ชุดที่ยืนยันทีละมาก ๆ · ย้อนทั้งชุดได้ · เก็บ 50 ชุดล่าสุด">
          {batches.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">ยังไม่มีชุด — กด &quot;ยืนยันทั้งชุด&quot; ที่กล่องชุดมั่นใจสูงเพื่อเริ่ม</p> : (
            <div className="divide-y divide-slate-100">
              {batches.map((b) => (
                <div key={b.id} className="flex items-center gap-3 py-2 text-sm">
                  <div className="min-w-0 flex-1"><div className="truncate font-medium text-slate-800">{b.label}</div><div className="text-[11px] text-slate-500">{whenTh(b.at)}{b.by ? ` · ${b.by}` : ""} · {n0(b.count)} รหัส</div></div>
                  {b.undone_at ? <span className={`rounded px-1.5 py-px text-[11px] ${toneClass("neutral")}`}>ย้อนแล้ว {whenTh(b.undone_at)}</span>
                    : canEdit && <button type="button" disabled={saving} onClick={() => setUndoAsk(b)} className="h-8 rounded-lg border border-rose-200 px-3 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50">ย้อนทั้งชุด</button>}
                </div>
              ))}
            </div>
          )}
        </ERPModal>
      )}

      {engraveEdit && (
        <ERPModal open onClose={() => !saving && setEngraveEdit(null)} title="กฎรหัสสลักชื่อ" size="sm"
          description="รหัสที่ต่างจากตัวฐานแค่ส่วนต่อท้ายสลัก ถือเป็นสินค้าตัวเดียวกัน (จับคู่ + นับสต๊อกรวมที่ตัวฐาน) · ใช้เฉพาะเมื่อมี SKU ตัวฐานจริงในระบบ"
          footer={<div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEngraveEdit(null)} disabled={saving} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">ยกเลิก</button>
            {canEdit && <button type="button" disabled={saving} onClick={() => void saveEngrave(engraveEdit)} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">บันทึก</button>}
          </div>}>
          <div className="space-y-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={engraveEdit.enabled} onChange={(e) => setEngraveEdit({ ...engraveEdit, enabled: e.target.checked })} />ใช้กฎนี้</label>
            <label className="block"><span className="text-xs text-slate-500">ตัวอักษรแบบสลัก (คั่นด้วยจุลภาค)</span>
              <input value={engraveEdit.letters} onChange={(e) => setEngraveEdit({ ...engraveEdit, letters: e.target.value.toUpperCase() })} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono" placeholder="D, G, N" /></label>
            <label className="block"><span className="text-xs text-slate-500">เลขหลัง / ยาวได้ไม่เกิน</span>
              <select value={engraveEdit.maxDigits} onChange={(e) => setEngraveEdit({ ...engraveEdit, maxDigits: Number(e.target.value) })} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2">
                <option value={1}>1 หลัก (แนะนำ)</option><option value={2}>2 หลัก</option><option value={3}>3 หลัก</option>
              </select></label>
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              ตัวอย่าง: TTM131-03<b>D/1</b> → TTM131-03 · WK45-01<b>N/2</b> → WK45-01 · MGN236-01<b>/1</b>M → MGN236-01M<br />
              ⚠️ ไม่ควรตั้งเกิน 1 หลัก: LJRG27-01/55 คือไซซ์แหวน และ BPU03-02/120 คือความยาวเข็มขัด ไม่ใช่สลัก
            </div>
          </div>
        </ERPModal>
      )}

      {pick && (
        <ERPModal open onClose={() => !saving && setPick(null)} title={`เลือก SKU ให้ ${pick.rows.length} รหัส`} size="sm"
          description={pick.rows.slice(0, 4).map((r) => `${STOCK_SHOP_LABEL[r.shop]} ${r.code}`).join(" · ") + (pick.rows.length > 4 ? ` และอีก ${pick.rows.length - 4}` : "")}
          footer={<div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPick(null)} disabled={saving} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">ยกเลิก</button>
            <button type="button" disabled={!pick.value || saving} onClick={() => {
              const v = pick.value!; const rows = pick.rows;
              setPick(null);
              void post(rows.map((r) => ({ shop: r.shop, code: r.code, brand_id: (r as Row).brand_id ?? null, sku_id: v.id })), { msg: `จับคู่กับ ${v.code} แล้ว` });
            }} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">บันทึก</button>
          </div>}>
          <SkuPicker value={pick.value} onChange={(v) => setPick((p) => p && { ...p, value: v })} placeholder="ค้นรหัส / ชื่อ / บาร์โค้ด" />
          {pick.rows[0] && "suggestion" in pick.rows[0] && (pick.rows[0] as Row).suggestion && (
            <p className="mt-2 text-xs text-slate-500">ระบบเดา: <span className="font-mono">{(pick.rows[0] as Row).suggestion!.code}</span> ({(pick.rows[0] as Row).suggestion!.why})</p>
          )}
        </ERPModal>
      )}
    </div>
  );
}
