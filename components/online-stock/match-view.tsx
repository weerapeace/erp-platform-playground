"use client";

/**
 * แท็บ "จับคู่รหัสร้าน" ในหน้าสต็อกขายออนไลน์ (ข้อเสนอ 1 รอบซิงก์ · 2026-11-30)
 *   รหัสตัวเลือกบนร้านที่หา SKU ไม่เจอ + ตัวเดา (มั่นใจ / น่าจะใช่ / เดา) → ยืนยันทีละแถว / ติ๊กหลายแถว / เลือก SKU เอง / ไม่ต้องจับคู่
 *   แท็บย่อย "จับคู่แล้ว" = ดู/เปลี่ยน/ยกเลิกคู่ · ทุกการบันทึกย้อนกลับได้จากแจ้งผลมุมจอ
 *   2026-12-01: ป๊อปจับคู่ = ของกลาง SkuMatchDialog (ยืนยัน / สร้าง SKU ใหม่ / สร้างครบทุกไซซ์ / เลือกเอง / ไม่ต้องจับคู่)
 *     + ติ๊กหลายแถว "สร้าง SKU ไซซ์ตามที่เดา" (ตัวสร้าง SKU กลาง /api/skus/variant-matrix) แล้วจับคู่ให้
 * ของกลาง: DataTable · ERPModal · SkuPicker · SkuMatchDialog · useToast · ข้อมูล /api/online-stock/match · กติกา lib/online-stock-match
 *   2026-12-18 (เจ้าของเลือก): รหัสชุด A+B / ชุด(A,B) = ของหลายชิ้นขายรวม → ตัวกรอง "เป็นชุด" · ป้ายชิ้นในชุด · ปุ่มสร้างชุด (SetCreateModal)
 *     ไม่เดาเป็นชิ้นเดียว (ยืนยันทั้งหมดไม่รวมชุด) · ร่างชุด = /api/sku-sets/drafts?scope=match · คู่ที่เคยผูกชุดเป็นชิ้นเดียว → ตัวกรอง "ชุดที่ผูกผิด" แก้เป็นชุด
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
import { SetCreateModal } from "@/components/online-stock/set-create-modal";
import { parseAnySetCode } from "@/lib/sku-set";
import type { SetDraftOut } from "@/app/api/sku-sets/drafts/route";
import { sizeOfCode, sizeSiblings, nameWithSize } from "@/lib/sku-matcher";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { tr } from "@/lib/lang";
import { ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL, type StockShop } from "@/lib/online-stock";
import { CONFIDENCE_LABEL, CONFIDENCE_LABEL_EN, HIGH_SCORE, DEFAULT_ENGRAVE_RULES, type MatchConfidence, type EngraveRules } from "@/lib/online-stock-match";
import { listingState, notSelling } from "@/lib/sku-auto-match";
import type { MatchQueue, MatchQueueItem, MatchedItem, MatchPrev } from "@/lib/online-stock-match-server";

type Row = MatchQueueItem & Record<string, unknown> & { shop_label: string; sug_code: string; sug_conf: string; sale_text: string; not_selling: boolean; is_set: boolean };
type MRow = MatchedItem & Record<string, unknown> & { shop_label: string; status: string; wrong_set: boolean };
/** คีย์หาร่างชุดของรหัสร้าน (ร้าน|รหัสตัวพิมพ์ใหญ่) */
const setKey = (shop: string, code: string) => `${shop}|${code.trim().toUpperCase()}`;
const isSetCode = (code: string) => !!parseAnySetCode(code, { plus: true });
/** แถวที่เป็นชุด = รหัสแบบชุด และไม่มี SKU รหัสตรงตัว (มี SKU ชื่อ "A+B" อยู่แล้ว เช่น วัตถุดิบ ZH-…+P-01 = ชิ้นเดียว ตัวเดาเจอเอง) */
const isSetRow = (x: { code: string; suggestion: unknown }) => !x.suggestion && isSetCode(x.code);
type Save = { shop: StockShop; code: string; brand_id: string | null; sku_id: string | null; ignore?: boolean };
type BatchMeta = { id: string; at: string; by: string | null; label: string; count: number; undone_at: string | null };
const whenTh = (iso: string) => new Date(iso).toLocaleString(tr("th-TH", "en-GB"), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const n0 = (n: number) => n.toLocaleString("th-TH");
const CONF_CLS: Record<MatchConfidence, string> = { high: toneClass("success"), medium: toneClass("warning"), low: toneClass("neutral") };   // ของกลาง lib/tone

export function OnlineStockMatchView({ onChanged }: { onChanged: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const t = useT();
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
  // ชุดสินค้าจากรหัสร้าน (2026-12-18)
  const canCreateSet = canEdit && can("sku_sets.edit");
  const [setDrafts, setSetDrafts] = useState<SetDraftOut[] | null>(null);
  const [setErr, setSetErr] = useState(false);
  const [onlySets, setOnlySets] = useState(false);
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [setAsk, setSetAsk] = useState<SetDraftOut[] | null>(null);
  const BULK_MAX = 2000;

  const load = useCallback(async (fresh = false) => {
    setLoading(true); setError(null);
    try {
      const r = await apiFetch(`/api/online-stock/match?shop=${shop}${fresh ? "&fresh=1" : ""}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Couldn't load"));
      const titles = (j.titles ?? {}) as Record<string, string | null>;
      setData({ ...(j as MatchQueue), items: (j.items as MatchQueueItem[]).map((x) => ({ ...x, title: titles[x.listing_id] ?? null })) });
    } catch (e) { setError(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ กรุณาลองใหม่", "Couldn't load. Please try again.")); }
    finally { setLoading(false); }
  }, [shop, t]);
  useEffect(() => { void load(); }, [load]);
  const loadSets = useCallback(async () => {
    setSetErr(false);
    try {
      const r = await apiFetch("/api/sku-sets/drafts?scope=match"); const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error);
      setSetDrafts((j.drafts ?? []) as SetDraftOut[]);
    } catch { setSetErr(true); }
  }, []);
  useEffect(() => { void loadSets(); }, [loadSets]);
  const draftOf = useMemo(() => {
    const m = new Map<string, SetDraftOut>();
    for (const d of setDrafts ?? []) for (const c of d.shop_codes) m.set(setKey(c.shop, c.code), d);
    return m;
  }, [setDrafts]);
  /** ติ๊กหลายแถว → ร่างชุดไม่ซ้ำ (ชุดเดียวกันหลายร้าน = ร่างเดียว) */
  const openSets = (rows: { shop: string; code: string }[]) => {
    const seen = new Set<string>(); const out: SetDraftOut[] = [];
    for (const r of rows) { const d = draftOf.get(setKey(r.shop, r.code)); if (d && !seen.has(d.set_code)) { seen.add(d.set_code); out.push(d); } }
    if (!out.length) { toast.error(setDrafts ? t("แถวที่เลือกไม่ใช่รหัสชุด", "The selected rows aren't set codes") : t("กำลังอ่านชิ้นในชุด ลองอีกครั้ง", "Still reading set pieces — try again")); return; }
    setSetAsk(out.slice(0, 100));
  };

  const post = async (items: Save[], opts: { undo?: boolean; msg?: string; batchLabel?: string } = {}): Promise<boolean> => {
    if (!items.length) return false;
    setSaving(true);
    try {
      const r = await apiFetch("/api/online-stock/match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items, batch_label: opts.batchLabel }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
      const prev = (j.previous ?? []) as MatchPrev[];
      const skipped = (j.skipped ?? []) as string[];
      if (opts.undo) toast.success(t("ย้อนกลับแล้ว", "Undone"));
      else if (j.batch_id) toast.undo(t(`${opts.msg ?? "บันทึกแล้ว"} ${n0(j.saved)} รายการ · เก็บเป็นชุดในประวัติแล้ว (ย้อนทั้งชุดได้ภายหลัง)`, `${opts.msg ?? "Saved"} ${n0(j.saved)} items · saved as a batch in history (you can undo the batch later)`),
        async () => { await undoBatch(String(j.batch_id)); }, { ms: 15000 });
      else toast.undo(t(`${opts.msg ?? "บันทึกแล้ว"} ${n0(j.saved)} รายการ${skipped.length ? ` · ข้าม ${skipped.length}` : ""}`, `${opts.msg ?? "Saved"} ${n0(j.saved)} items${skipped.length ? ` · skipped ${skipped.length}` : ""}`),
        async () => { await post(prev.map((p) => ({ shop: p.shop, code: p.code, brand_id: p.brand_id, sku_id: p.sku_id, ignore: p.ignore })), { undo: true }); }, { ms: 10000 });
      setResetKey((k) => k + 1);
      await load(true); onChanged();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); return false; }
    finally { setSaving(false); }
  };
  const loadBatches = async () => {
    try { const r = await apiFetch("/api/online-stock/match?batches=1"); const j = await r.json(); setBatches((j.batches ?? []) as BatchMeta[]); }
    catch { toast.error(t("โหลดประวัติชุดไม่สำเร็จ", "Couldn't load batch history")); }
  };
  const undoBatch = async (id: string) => {
    setSaving(true);
    try {
      const r = await apiFetch("/api/online-stock/match", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ undo_batch: id }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("ย้อนไม่สำเร็จ", "Couldn't undo"));
      toast.success(t(`ย้อนทั้งชุดแล้ว ${n0(j.undone)} รหัส`, `Batch undone: ${n0(j.undone)} codes`));
      setResetKey((k) => k + 1); await load(true); onChanged();
      if (batches) await loadBatches();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Couldn't undo")); }
    finally { setSaving(false); }
  };
  const saveEngrave = async (next: { letters: string; maxDigits: number; enabled: boolean }) => {
    setSaving(true);
    try {
      const body = { engrave: { enabled: next.enabled, maxDigits: next.maxDigits, letters: next.letters.split(/[\s,]+/).filter(Boolean) } };
      const r = await apiFetch("/api/online-stock/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
      const prev = j.previous as EngraveRules;
      setEngraveEdit(null);
      toast.undo(t("บันทึกกฎรหัสสลักชื่อแล้ว", "Engraved-code rule saved"), async () => {
        await apiFetch("/api/online-stock/rules", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ engrave: prev }) });
        await load(true);
      }, { ms: 10000 });
      await load(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setSaving(false); }
  };
  const mustPost = async (items: Save[], msg: string) => { if (!(await post(items, { msg }))) throw new Error(t("บันทึกการจับคู่ไม่สำเร็จ", "Couldn't save the match")); };

  /** ติ๊กหลายแถว → สร้าง SKU ไซซ์ตามที่ระบบเดา (ตัดไซซ์ท้ายรหัส) ใต้รุ่นเดียวกับสีที่เดา แล้วจับคู่ให้ */
  const createSizes = async (rows: Row[]) => {
    const groups = new Map<string, Row[]>();
    for (const r of rows) {
      if (!r.suggestion || !sizeOfCode(r.code, r.suggestion.code, r.label)) continue;
      if (r.code.toUpperCase() === r.suggestion.code.toUpperCase()) continue;
      (groups.get(r.suggestion.sku_id) ?? groups.set(r.suggestion.sku_id, []).get(r.suggestion.sku_id)!).push(r);
    }
    if (!groups.size) { toast.error(t("ไม่มีแถวที่เดาจากการตัดไซซ์ — สร้างทีละตัวในป๊อปจับคู่แทน", "No rows guessed from a size suffix — create them one at a time in the match popup instead")); return; }
    setSaving(true);
    const pairs: Save[] = []; const fails: string[] = [];
    try {
      for (const [baseId, list] of [...groups].slice(0, 60)) {
        const b = await apiFetch(`/api/master-v2/skus/${baseId}`).then((x) => x.json()).catch(() => null);
        const d = (b?.data ?? null) as Record<string, unknown> | null;
        if (!d) { fails.push(t(`${list[0].suggestion?.code}: ไม่พบ SKU ต้นแบบ`, `${list[0].suggestion?.code}: base SKU not found`)); continue; }
        const rowsIn = list.map((r) => { const sz = sizeOfCode(r.code, String(d.code), r.label); return { code: r.code, color: (d.color_th as string) ?? (d.color as string) ?? "", dim2_value: sz ?? "", dim2_code: sz ?? "", list_price: d.list_price ?? null, name_th: nameWithSize((d.name_th as string) ?? String(d.code), sz) }; });
        const res = await apiFetch("/api/skus/variant-matrix", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent_sku_id: d.parent_sku_id ?? null, base_sku_id: baseId, dimension2_name: "ไซซ์", rows: rowsIn }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) { fails.push(`${String(d.code)}: ${j.error ?? t("สร้างไม่สำเร็จ", "Couldn't create")}`); continue; }
        for (const s of (j.skus ?? []) as { id: string; code: string }[]) { const r = list.find((x) => x.code === s.code); if (r) pairs.push({ shop: r.shop, code: r.code, brand_id: r.brand_id, sku_id: s.id }); }
      }
    } finally { setSaving(false); }
    if (fails.length) toast.error(t(`สร้างไม่ได้ ${fails.length} สี: ${fails.slice(0, 3).join(" · ")}`, `Couldn't create ${fails.length} colours: ${fails.slice(0, 3).join(" · ")}`));
    if (pairs.length) await post(pairs, { msg: t(`สร้าง SKU ไซซ์ + จับคู่แล้ว`, `Size SKUs created + matched`) });
  };

  const saleOf = (x: MatchQueueItem) => { const state = listingState(x.listing_status); return { state, not: notSelling({ listing_state: state, sold_365: x.sold_365 ?? 0 }) }; };
  const notSellingCount = useMemo(() => (data?.items ?? []).filter((x) => x.shop === shop && saleOf(x).not).length, [data, shop]);
  const queue: Row[] = useMemo(() => (data?.items ?? [])
    .filter((x) => { const set = isSetRow(x); return x.shop === shop && (!onlySets || set) && (!conf || (conf === "none" ? !x.suggestion && !set : x.suggestion?.confidence === conf)) && (!onlyNotSelling || saleOf(x).not); })
    .map((x) => { const s = saleOf(x); const set = isSetRow(x); const d = set ? draftOf.get(setKey(x.shop, x.code)) : undefined; return { ...x, shop_label: STOCK_SHOP_LABEL[x.shop], is_set: set,
      sug_code: d ? d.parts.map((p) => p.sku_code ?? p.code).join(" + ") : x.suggestion?.code ?? "", sug_conf: set ? t("ชุด", "Set") : x.suggestion ? t(CONFIDENCE_LABEL[x.suggestion.confidence], CONFIDENCE_LABEL_EN[x.suggestion.confidence]) : "",
      not_selling: s.not, sale_text: `${s.state === "closed" ? t("ปิดขาย", "Closed") : s.state === "open" ? t("เปิดขาย", "On sale") : t("ร้านไม่บอกสถานะ", "No status from shop")} · ${x.sold_365 ? t(`ขาย 1 ปี ${x.sold_365} ชิ้น`, `Sold ${x.sold_365} in 1 yr`) : t("ไม่มีขายใน 1 ปี", "No sales in 1 yr")}` }; }), [data, shop, conf, onlyNotSelling, onlySets, draftOf, t]);
  const setCount = useMemo(() => (data?.items ?? []).filter((x) => x.shop === shop && isSetRow(x)).length, [data, shop]);
  // คู่ที่ผูกรหัสชุดไว้กับ SKU ของชิ้นใดชิ้นหนึ่งในชุด (เช่น ยืนยัน "น่าจะใช่" ไปเป็นชิ้นแรก) = ผูกผิด (ข้อ 4)
  const wrongSet = useCallback((x: MatchedItem) => { if (x.ignored || !x.sku_id || !isSetCode(x.code)) return false; const d = draftOf.get(setKey(x.shop, x.code)); return !!d && d.set_sku?.id !== x.sku_id && d.parts.some((p) => p.sku_id === x.sku_id); }, [draftOf]);
  const matched: MRow[] = useMemo(() => (data?.matched ?? []).filter((x) => (!mShop || x.shop === mShop) && (!onlyWrong || wrongSet(x)))
    .map((x) => ({ ...x, shop_label: STOCK_SHOP_LABEL[x.shop], wrong_set: wrongSet(x), status: x.ignored ? t("ไม่ต้องจับคู่", "Don't match") : x.sku_code ?? "—" })), [data, mShop, onlyWrong, wrongSet, t]);
  const wrongCount = useMemo(() => (data?.matched ?? []).filter(wrongSet).length, [data, wrongSet]);

  // รหัสไซซ์ (เดาจากการตัดไซซ์) ไม่รวมเข้า SKU สี — ไซซ์ต้องมี SKU ของตัวเอง (เจ้าของสั่ง 2026-12-01) → ใช้ "สร้าง SKU ไซซ์" / "จับคู่อัตโนมัติ"
  const isSizeGuess = (r: Row) => !!r.suggestion?.why.startsWith("ตัดไซซ์");
  const accept = async (rows: Row[]) => {
    const sized = rows.filter(isSizeGuess).length;
    const ok = rows.filter((r) => r.suggestion && !isSizeGuess(r) && !r.is_set);   // รหัสชุดไม่ยืนยันเป็นชิ้นเดียว (ข้อ 1)
    if (sized) toast.info(t(`ข้าม ${n0(sized)} รหัสที่เป็นไซซ์ — ไซซ์ต้องมี SKU ของตัวเอง ใช้ "สร้าง SKU ไซซ์" หรือ "จับคู่อัตโนมัติ" แทน`, `Skipped ${n0(sized)} size codes — each size needs its own SKU. Use "Create size SKUs" or "Auto match" instead`));
    if (ok.length) await post(ok.map((r) => ({ shop: r.shop, code: r.code, brand_id: r.brand_id, sku_id: r.suggestion!.sku_id })), { msg: t("จับคู่แล้ว", "Matched") });
  };
  const ignore = (rows: (Row | MRow)[]) => post(rows.map((r) => ({ shop: r.shop, code: r.code, brand_id: (r as Row).brand_id ?? null, sku_id: null, ignore: true })), { msg: t("ตั้งเป็นไม่ต้องจับคู่", "Marked as don't match") });
  const unlink = (rows: MRow[]) => post(rows.map((r) => ({ shop: r.shop, code: r.code, brand_id: null, sku_id: null })), { msg: t("ยกเลิกคู่แล้ว", "Unmatched") });

  const qCols: ColumnDef<Row>[] = [
    { id: "shop_label", accessorKey: "shop_label", header: t("ร้าน", "Shop"), size: 70 },
    { id: "code", accessorKey: "code", header: t("รหัสบนร้าน", "Shop code"), size: 170, cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span> },
    { id: "label", accessorKey: "label", header: t("ตัวเลือก / รายการ", "Option / listing"), size: 300, cell: ({ row }) => (
      <div className="min-w-0"><div className="truncate text-xs text-slate-700">{row.original.label}</div><div className="truncate text-[11px] text-slate-400">{row.original.title ?? "—"}</div></div>
    ) },
    { id: "sale_text", accessorKey: "sale_text", header: t("ขายอยู่ไหม", "Selling?"), size: 150, cell: ({ row }) => {
      const r = row.original; const st = listingState(r.listing_status);
      return <div className="text-[11px] leading-snug"><span className={`rounded px-1.5 py-px ${st === "closed" ? "bg-red-50 text-red-700" : st === "open" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`} title={r.listing_status ?? ""}>{st === "closed" ? t("ปิดขาย", "Closed") : st === "open" ? t("เปิดขาย", "On sale") : t("ไม่บอกสถานะ", "No status")}</span>{r.not_selling && <span className="ml-1 rounded bg-amber-50 px-1.5 py-px text-amber-800">{t("ไม่ได้ขาย", "Not selling")}</span>}<div className="mt-0.5 text-slate-500">{r.sold_365 ? t(`ขาย 1 ปี ${n0(r.sold_365)} ชิ้น`, `Sold ${n0(r.sold_365)} in 1 yr`) : t("ไม่มีขายใน 1 ปี", "No sales in 1 yr")}</div></div>;
    } },
    { id: "sold_30", accessorKey: "sold_30", header: t("ขาย 30 วัน", "Sold 30d"), size: 80, meta: { help: t("ขายได้กี่ชิ้นใน 30 วันล่าสุดด้วยรหัสนี้ — ตัวขายดีขึ้นก่อน ทำก่อนได้ผลกับยอดสต๊อกมากสุด", "Units sold with this code in the last 30 days — best sellers first; doing these first helps stock accuracy most") }, cell: ({ row }) => row.original.sold_30 ? <span className="tabular-nums font-medium text-slate-800">{n0(row.original.sold_30)}</span> : <span className="text-slate-300">0</span> },
    { id: "stock", accessorKey: "stock", header: t("ยอดบนร้าน", "Shop stock"), size: 80, cell: ({ row }) => <span className="tabular-nums">{row.original.stock == null ? "?" : n0(row.original.stock)}</span> },
    { id: "sug_code", accessorKey: "sug_code", header: t("ระบบเดาว่าเป็น", "System guess"), size: 230, cell: ({ row }) => {
      if (row.original.is_set) {
        const d = draftOf.get(setKey(row.original.shop, row.original.code));
        if (!d) return <span className="text-xs text-slate-400">{setErr ? t("ชุด · อ่านชิ้นไม่สำเร็จ", "Set · couldn't read pieces") : t("ชุด · กำลังหาชิ้น…", "Set · finding pieces…")}</span>;
        const miss = d.parts.filter((p) => !p.sku_id).length;
        return <div className="min-w-0 text-[11px] leading-snug">
          <span className={`rounded px-1.5 py-px ${d.exists_set_id ? toneClass("info") : miss ? toneClass("warning") : toneClass("success")}`}>{d.exists_set_id ? t("มีชุดนี้แล้ว — จับคู่ได้เลย", "Set exists — just match") : miss ? t(`ชุด · ขาด ${miss} ชิ้น`, `Set · ${miss} missing`) : t(`ชุด ${d.parts.reduce((a, p) => a + p.qty, 0)} ชิ้น`, `Set of ${d.parts.reduce((a, p) => a + p.qty, 0)}`)}</span>
          {d.parts.map((p) => <div key={p.code} className="truncate"><span className={p.sku_id ? "text-emerald-600" : "text-rose-600"}><Icon value={p.sku_id ? "i:check" : "i:x"} /></span> <span className="font-mono text-slate-800">{p.sku_code ?? p.code}</span>{p.qty > 1 && <span className="text-slate-500"> ×{p.qty}</span>} <span className="text-slate-500">{p.sku_id ? p.sku_name ?? "" : t("ไม่พบในระบบ", "Not in system")}</span></div>)}
          {d.shop_codes.length > 1 && <div className="text-slate-400">{t("ขายที่", "Sold on")} {[...new Set(d.shop_codes.map((c) => STOCK_SHOP_LABEL[c.shop as StockShop] ?? c.shop))].join(", ")}</div>}
        </div>;
      }
      const s = row.original.suggestion;
      if (!s) return <span className="text-xs text-slate-400">{t("เดาไม่ได้ — เลือกเอง", "No guess — pick manually")}</span>;
      return <div className="min-w-0"><span className="font-mono text-xs text-slate-800">{s.code}</span>{s.color && <span className="ml-1 text-[11px] text-slate-500">{s.color}</span>}
        <div><span className={`rounded px-1.5 py-px text-[11px] ${CONF_CLS[s.confidence]}`}>{t(CONFIDENCE_LABEL[s.confidence], CONFIDENCE_LABEL_EN[s.confidence])} {s.score}%</span> <span className="text-[11px] text-slate-400">{t(s.why, s.why_en || s.why)}</span></div></div>;
    } },
    { id: "sug_conf", accessorKey: "sug_conf", header: t("ความมั่นใจ", "Confidence"), size: 80 },
  ];
  const qActions: RowAction<Row>[] = canEdit ? [
    ...(canCreateSet ? [{ id: "set", label: t("สร้างชุด", "Create set"), variant: "success" as const, showLabel: true, defaultPlacement: "inline" as const, onClick: (r: Row) => openSets([r]), show: (r: Row) => r.is_set }] : []),
    { id: "accept", label: t("ยืนยันตามที่เดา", "Accept suggestion"), variant: "success", showLabel: true, defaultPlacement: "inline", onClick: (r) => isSizeGuess(r) ? setMatchFor(r) : void accept([r]), show: (r) => !!r.suggestion },
    { id: "pick", label: t("จับคู่ / สร้าง SKU ใหม่", "Match / create new SKU"), showLabel: true, onClick: (r) => setMatchFor(r) },
    { id: "ignore", label: t("ไม่ต้องจับคู่ (ไม่มีในระบบ)", "Don't match (not in system)"), onClick: (r) => void ignore([r]) },
  ] : [];
  const qBulk: BulkAction<Row>[] = canEdit ? [
    ...(canCreateSet ? [{ label: t("สร้างชุดที่เลือก", "Create selected sets"), keepSelection: true, onClick: (rows: Row[]) => openSets(rows.filter((r) => r.is_set)) }] : []),
    { label: t("ยืนยันตามที่เดา", "Accept suggestion"), onClick: (rows) => void accept(rows) },
    { label: t("เลือก SKU เดียวกันให้ทั้งหมด", "Pick one SKU for all"), keepSelection: true, onClick: (rows) => setPick({ rows, value: null }) },
    ...(can("products.create") ? [{ label: t("สร้าง SKU ไซซ์ตามที่เดา + จับคู่", "Create guessed size SKUs + match"), keepSelection: true, onClick: (rows: Row[]) => setSizeAsk(rows) }] : []),
    { label: t("ไม่ต้องจับคู่", "Don't match"), onClick: (rows) => void ignore(rows) },
  ] : [];

  const mCols: ColumnDef<MRow>[] = [
    { id: "shop_label", accessorKey: "shop_label", header: t("ร้าน", "Shop"), size: 70 },
    { id: "code", accessorKey: "code", header: t("รหัสบนร้าน", "Shop code"), size: 200, cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span> },
    { id: "status", accessorKey: "status", header: t("SKU ในระบบ", "System SKU"), size: 200, cell: ({ row }) => row.original.ignored ? <span className="rounded bg-slate-100 px-1.5 py-px text-[11px] text-slate-600">{t("ไม่ต้องจับคู่", "Don't match")}</span> : <span><span className="font-mono text-xs">{row.original.sku_code ?? "—"}</span>{row.original.wrong_set && <span className={`ml-1 rounded px-1.5 py-px text-[11px] ${toneClass("warning")}`} title={t("รหัสนี้เป็นชุดหลายชิ้น แต่ผูกไว้กับ SKU ชิ้นเดียว — ขายแล้วตัดสต๊อกไม่ครบ", "This code is a multi-piece set but is matched to a single SKU — sales won't deduct every piece")}>{t("ชุดผูกเป็นชิ้นเดียว", "Set matched as one piece")}</span>}</span> },
    { id: "updated_at", accessorKey: "updated_at", header: t("แก้ล่าสุด", "Last edited"), size: 120, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.updated_at ? whenTh(row.original.updated_at) : "—"}</span> },
  ];
  const mActions: RowAction<MRow>[] = canEdit ? [
    ...(canCreateSet ? [{ id: "fixset", label: t("แก้เป็นชุด", "Fix as set"), variant: "success" as const, showLabel: true, defaultPlacement: "inline" as const, onClick: (r: MRow) => openSets([r]), show: (r: MRow) => r.wrong_set }] : []),
    { id: "change", label: t("เปลี่ยน SKU / สร้าง SKU ใหม่", "Change SKU / create new SKU"), onClick: (r) => setMatchFor(r) },
    { id: "unlink", label: t("ยกเลิกคู่", "Unmatch"), variant: "danger", onClick: (r) => void unlink([r]) },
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
    .map((x) => ({ ...x, shop_label: STOCK_SHOP_LABEL[x.shop], sug_code: x.suggestion?.code ?? "", sug_conf: "", sale_text: "", not_selling: false, is_set: false })), [data, shop]);
  const total = (k: keyof NonNullable<typeof st>[StockShop], only?: StockShop) => ONLINE_STOCK_SHOPS.reduce((a, s) => a + (!only || only === s ? st?.[s][k] ?? 0 : 0), 0);
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs ${on ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
        {t("รหัสตัวเลือกบนร้านต้องรู้ว่าเป็น SKU ไหนในระบบ ก่อนระบบจะส่งยอดสต็อกขึ้นร้านเองได้ · ยืนยันแล้วใช้ทุกหน้า (สต็อก / ซิงก์) · ไม่แตะอะไรบนร้าน", "Each shop option code must be linked to a system SKU before stock can be pushed to the shop automatically · Once confirmed it applies everywhere (stock / sync) · Nothing on the shop is changed")}
        {!canEdit && <span className="ml-1 text-amber-700">{t("(ดูได้อย่างเดียว — ต้องมีสิทธิ์แก้สินค้าบนแพลตฟอร์ม)", "(View only — needs permission to edit platform products)")}</span>}
      </div>
      {st && (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-semibold text-slate-800">{t(`จับคู่แล้ว ${n0(all.done)} จาก ${n0(all.total)}`, `Matched ${n0(all.done)} of ${n0(all.total)}`)} <span className="font-normal text-slate-500">({all.pct}%)</span></span>
            <span className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void loadBatches()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs hover:bg-slate-50"><Icon value="i:history" />{t("ประวัติชุด", "Batch history")}</button>
              <button type="button" onClick={() => setEngraveEdit({ letters: engrave.letters.join(", "), maxDigits: engrave.maxDigits, enabled: engrave.enabled })} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs hover:bg-slate-50"><Icon value="i:settings" />{t("กฎรหัสสลักชื่อ", "Engraved-code rule")}</button>
            </span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded bg-slate-100"><div className="h-full bg-emerald-500" style={{ width: `${all.pct}%` }} /></div>
          <div className="mt-1 text-[11px] text-slate-500">{ONLINE_STOCK_SHOPS.map((x) => { const p = prog(x); return `${STOCK_SHOP_LABEL[x]} ${n0(p.done)}/${n0(p.total)}`; }).join(" · ")} · {t("บันทึกทันทีทุกครั้งที่กด ออกแล้วกลับมาทำต่อได้", "Saved on every click — you can leave and continue later")}</div>
        </div>
      )}
      {canEdit && sub === "queue" && highRows.length > 0 && (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${toneClass("success")}`}>
          <span><b>{t(`ชุดมั่นใจสูง ≥ ${HIGH_SCORE}% ของ ${STOCK_SHOP_LABEL[shop]}: ${n0(highRows.length)} รหัส`, `High-confidence set ≥ ${HIGH_SCORE}% for ${STOCK_SHOP_LABEL[shop]}: ${n0(highRows.length)} codes`)}</b> — {t("รหัสตรงเมื่อไม่สนตัวพิมพ์/ช่องว่าง · รหัสสลักชื่อ → ตัวฐาน · ในระบบมี /เลข", "codes match ignoring case/spaces · engraved codes → base code · system code has /number")}</span>
          <span className="flex gap-2">
            <button type="button" onClick={() => setConf("high")} className="h-8 rounded-lg border border-emerald-300 bg-white px-3 text-emerald-800 hover:bg-emerald-50">{t("ดูรายการ", "View list")}</button>
            <button type="button" disabled={saving} onClick={() => setHighAsk(highRows.slice(0, BULK_MAX))} className="h-8 rounded-lg bg-emerald-600 px-3 font-medium text-white hover:bg-emerald-700 disabled:opacity-50">{t("ยืนยันทั้งชุด", "Confirm whole set")}</button>
          </span>
        </div>
      )}
      {canCreateSet && wrongCount > 0 && !(sub === "matched" && onlyWrong) && (
        <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${toneClass("warning")}`}>
          <span><Icon value="i:alert-triangle" /> <b>{t(`รหัสชุด ${n0(wrongCount)} รหัสผูกไว้กับ SKU ชิ้นเดียว`, `${n0(wrongCount)} set codes are matched to a single SKU`)}</b> — {t("ขายชุดแล้วจะตัดสต๊อกแค่ชิ้นเดียว ควรแก้เป็นชุด", "selling the set only deducts one piece — fix them as sets")}</span>
          <button type="button" onClick={() => { setSub("matched"); setMShop(""); setOnlyWrong(true); setResetKey((k) => k + 1); }} className="h-8 rounded-lg border border-amber-300 bg-white px-3 text-amber-800 hover:bg-amber-50">{t("ดูรายการ", "View list")}</button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={chip(sub === "queue")} onClick={() => setSub("queue")}>{t("ยังไม่จับคู่", "Unmatched")} {st ? n0(total("unmatched")) : "…"}</button>
        <button type="button" className={chip(sub === "matched")} onClick={() => setSub("matched")}>{t("จับคู่แล้ว/ไม่ต้องจับคู่", "Matched / don't match")} {data ? n0(matched.length) : "…"}</button>
        <span className="mx-1 h-5 w-px bg-slate-200" />
        {sub === "matched" && <button type="button" className={chip(!mShop)} onClick={() => setMShop("")}>{t("ทุกร้าน", "All shops")}</button>}
        {ONLINE_STOCK_SHOPS.map((s) => sub === "queue"
          ? <button key={s} type="button" className={chip(shop === s)} onClick={() => { setShop(s); setResetKey((k) => k + 1); }}>{STOCK_SHOP_LABEL[s]}{st ? ` ${n0(st[s].unmatched)}` : ""}</button>
          : <button key={s} type="button" className={chip(mShop === s)} onClick={() => setMShop(mShop === s ? "" : s)}>{STOCK_SHOP_LABEL[s]}</button>)}
        {sub === "matched" && wrongCount > 0 && <button type="button" className={chip(onlyWrong)} onClick={() => { setOnlyWrong((v) => !v); setResetKey((k) => k + 1); }}>{t("ชุดที่ผูกผิด", "Wrongly matched sets")} {n0(wrongCount)}</button>}
        <span className="ml-auto flex flex-wrap gap-2"><NewColourButton canEdit={canEdit} canCreate={can("products.create")} onDone={() => { void load(true); onChanged(); }} /><SkuAutoMatchButton canEdit={canEdit} canCreate={can("products.create")} onDone={() => { void load(true); onChanged(); }} /></span>
      </div>
      {sub === "queue" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-500">{t("ตัวเดา:", "Guess:")}</span>
          {(["", "high", "medium", "low", "none"] as const).map((c) => (
            <button key={c || "all"} type="button" className={chip(conf === c)} onClick={() => setConf(c)}>
              {c === "" ? t("ทั้งหมด", "All") : c === "none" ? t("เดาไม่ได้", "No guess") : t(CONFIDENCE_LABEL[c], CONFIDENCE_LABEL_EN[c])}{st && c ? ` ${n0(c === "none" ? Math.max(0, total(c, shop) - setCount) : total(c, shop))}` : ""}
            </button>
          ))}
          <span className="mx-1 h-5 w-px bg-slate-200" />
          <button type="button" className={chip(onlySets)} onClick={() => { setOnlySets((v) => !v); setResetKey((k) => k + 1); }} title={t("รหัสแบบ A+B หรือ ชุด(A,B) = ของหลายชิ้นขายรวมกัน → สร้างเป็นชุดสินค้า", "Codes like A+B or SET(A,B) = several items sold together → create a product set")}>{t("เป็นชุด", "Sets")} {data ? n0(setCount) : "…"}</button>
          <button type="button" className={chip(onlyNotSelling)} onClick={() => { setOnlyNotSelling((v) => !v); setResetKey((k) => k + 1); }} title={t("รายการบนร้านปิดขาย + ไม่มีขายใน 1 ปี — มักเป็นตัวโปร/ลงซ้ำชั่วคราว ติ๊กแล้วกด ไม่ต้องจับคู่ ได้", "Listing closed on the shop + no sales in 1 year — usually a promo or temporary duplicate; tick and press Don't match")}>{t("ไม่ได้ขาย", "Not selling")} {data ? n0(notSellingCount) : "…"}</button>
          {canEdit && (conf === "high" || conf === "medium") && queue.length > 0 && (
            <button type="button" disabled={saving} onClick={() => setBulkAsk(queue.slice(0, BULK_MAX))} className="ml-auto h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50">
              {t(`ยืนยัน "${CONFIDENCE_LABEL[conf]}" ทั้งหมดที่เห็น (${n0(Math.min(queue.length, BULK_MAX))})`, `Accept all "${CONFIDENCE_LABEL_EN[conf]}" shown (${n0(Math.min(queue.length, BULK_MAX))})`)}
            </button>
          )}
        </div>
      )}

      {sub === "queue" ? (
        <DataTable<Row> data={queue} columns={qCols} loading={loading} error={error ?? undefined} onRetry={() => void load(true)}
          emptyMessage={t("ไม่มีรายการที่ต้องจับคู่ในกลุ่มนี้", "Nothing to match in this group")} searchPlaceholder={t("ค้นรหัสบนร้าน / ชื่อตัวเลือก / รายการ", "Search shop code / option / listing")} searchableKeys={["code", "label", "title", "sug_code"]}
          rowActions={qActions} selectable={canEdit} selectionResetKey={resetKey} bulkActions={qBulk} bulkUnit={t("รหัส", "codes")} bulkRowLabel={(r) => r.code}
          tableId="online-stock-match" exportFilename="online-stock-match" exportEntityType="online_stock_match" canCheck={(p) => can(p as Parameters<typeof can>[0])} pageSize={50}
          enableCards cardConfig={{ primary: "code", subtitle: "label", metrics: ["stock"], lines: ["shop_label", "sale_text", "sug_code", "sug_conf"] }} />
      ) : (
        <DataTable<MRow> data={matched} columns={mCols} loading={loading && !data} error={error ?? undefined} onRetry={() => void load(true)}
          emptyMessage={t("ยังไม่มีคู่ที่บันทึกไว้", "No saved matches yet")} searchPlaceholder={t("ค้นรหัสบนร้าน / SKU", "Search shop code / SKU")} searchableKeys={["code", "status"]}
          rowActions={mActions} selectable={canEdit} selectionResetKey={resetKey} bulkActions={canEdit ? [{ label: t("ยกเลิกคู่", "Unmatch"), variant: "danger", onClick: (rows: MRow[]) => void unlink(rows) }] : []}
          bulkUnit={t("รหัส", "codes")} tableId="online-stock-matched" pageSize={50} enableCards cardConfig={{ primary: "code", subtitle: "status", lines: ["shop_label"] }} />
      )}
      <p className="text-[11px] text-slate-400">{t("\"ตัดไซซ์ท้ายรหัส\" = ระบบเห็นว่าเป็นไซซ์ของสีนั้น — ไซซ์ต้องมี SKU ของตัวเอง กด \"จับคู่อัตโนมัติ\" หรือติ๊กแล้ว \"สร้าง SKU ไซซ์\" (ยืนยันตามที่เดาจะข้ามแถวไซซ์) · สินค้าที่ยังไม่มีในระบบ (เช่น IG-P001) ต้องสร้าง SKU ก่อนที่ ", "\"ตัดไซซ์ท้ายรหัส\" (size cut from code) = the system thinks it's a size of that colour — each size needs its own SKU. Press \"Auto match\" or tick rows and \"Create size SKUs\" (Accept suggestion skips size rows) · Products not yet in the system (e.g. IG-P001) need an SKU first on the ")}<Link href="/master/skus" className="underline">{t("หน้า SKU", "SKU page")}</Link>{t(" แล้วกลับมาจับคู่ · หรือกด \"ไม่ต้องจับคู่\" ถ้าไม่ต้องการซิงก์ตัวนั้น", ", then come back to match · or press \"Don't match\" if you don't want to sync it")}</p>

      <ConfirmDialog open={!!bulkAsk} onClose={() => setBulkAsk(null)} title={t(`ยืนยันจับคู่ ${n0(bulkAsk?.length ?? 0)} รหัสตามที่ระบบเดา`, `Match ${n0(bulkAsk?.length ?? 0)} codes as guessed?`)}
        message={t(`ระบบจะจับคู่ตามคอลัมน์ "ระบบเดาว่าเป็น" ทุกแถวของร้านและกลุ่มตัวเดาที่เลือกอยู่ (ไม่ขึ้นกับช่องค้นหา — ดูจำนวนบนปุ่ม) · ย้อนกลับได้ทันทีจากแจ้งผลมุมจอ หรือยกเลิกทีละคู่ในแท็บ "จับคู่แล้ว" · ไม่แตะอะไรบนร้าน`, `Every row of the selected shop and guess group is matched using the "System guess" column (the search box doesn't limit it — see the count on the button) · Undo right away from the corner notice, or unmatch one by one in the "Matched" tab · Nothing on the shop is changed`)}
        confirmText={t("ยืนยันจับคู่", "Confirm match")} loading={saving} onConfirm={() => { const rows = bulkAsk ?? []; setBulkAsk(null); void accept(rows); }} />

      <ConfirmDialog open={!!sizeAsk} onClose={() => setSizeAsk(null)} loading={saving} title={t(`สร้าง SKU ไซซ์ให้ ${n0(sizeAsk?.length ?? 0)} รหัส?`, `Create size SKUs for ${n0(sizeAsk?.length ?? 0)} codes?`)}
        message={t("ระบบจะสร้าง SKU ใหม่ตามรหัสบนร้าน (เช่น MGN188-03L) ใต้รุ่นเดียวกับสีที่เดา คัดลอกสี/ราคา ใส่ไซซ์ในชื่อ แล้วจับคู่ให้ · เฉพาะแถวที่เดาจากการตัดไซซ์ · รหัสที่มีอยู่แล้วไม่สร้างซ้ำ · SKU ใหม่ต้องนับสต็อกแยก · แก้/ปิด SKU ภายหลังได้ที่หน้า SKU", "New SKUs are created from the shop codes (e.g. MGN188-03L) under the same model as the guessed colour, copying colour/price and adding the size to the name, then matched · Only rows guessed from a size suffix · Existing codes aren't created again · New SKUs need their own stock count · Edit/close SKUs later on the SKU page")}
        confirmText={t("สร้าง + จับคู่", "Create + match")} onConfirm={() => { const rows = sizeAsk ?? []; setSizeAsk(null); void createSizes(rows); }} />

      <SetCreateModal drafts={setAsk} onClose={() => setSetAsk(null)} onDone={() => { setSetAsk(null); setResetKey((k) => k + 1); void load(true); void loadSets(); onChanged(); }} />

      <SkuMatchDialog item={matchFor ? {
          code: matchFor.code, label: (matchFor as Row).label ?? null, source: `${STOCK_SHOP_LABEL[matchFor.shop]}`,
          suggestion: (matchFor as Row).suggestion ? { sku_id: (matchFor as Row).suggestion!.sku_id, code: (matchFor as Row).suggestion!.code, color: (matchFor as Row).suggestion!.color, confidence: t(CONFIDENCE_LABEL[(matchFor as Row).suggestion!.confidence], CONFIDENCE_LABEL_EN[(matchFor as Row).suggestion!.confidence]), why: t((matchFor as Row).suggestion!.why, (matchFor as Row).suggestion!.why_en || (matchFor as Row).suggestion!.why) } : null,
          current: (matchFor as MRow).sku_id ? { sku_id: (matchFor as MRow).sku_id!, code: (matchFor as MRow).sku_code ?? "" } : null,
        } : null}
        siblings={matchFor && (matchFor as Row).suggestion ? sizeSiblings(matchFor.code, queue).filter((x) => x.suggestion?.sku_id === (matchFor as Row).suggestion!.sku_id).map((x) => ({ code: x.code, label: x.label })) : []}
        onClose={() => setMatchFor(null)}
        onMatch={(skuId, skuCode) => mustPost([{ shop: matchFor!.shop, code: matchFor!.code, brand_id: (matchFor as Row).brand_id ?? null, sku_id: skuId }], t(`จับคู่กับ ${skuCode} แล้ว`, `Matched to ${skuCode}`))}
        onMatchMany={(pairs) => mustPost(pairs.map((p) => { const r = queue.find((x) => x.code === p.code); return { shop: r?.shop ?? matchFor!.shop, code: p.code, brand_id: r?.brand_id ?? (matchFor as Row).brand_id ?? null, sku_id: p.sku_id }; }), t("สร้าง SKU + จับคู่แล้ว", "SKU created + matched"))}
        onIgnore={() => mustPost([{ shop: matchFor!.shop, code: matchFor!.code, brand_id: (matchFor as Row).brand_id ?? null, sku_id: null, ignore: true }], t("ตั้งเป็นไม่ต้องจับคู่", "Marked as don't match"))} />

      <ConfirmDialog open={!!highAsk} onClose={() => setHighAsk(null)} loading={saving} title={t(`ยืนยันชุดมั่นใจสูง ${n0(highAsk?.length ?? 0)} รหัส (${STOCK_SHOP_LABEL[shop]})`, `Confirm high-confidence set: ${n0(highAsk?.length ?? 0)} codes (${STOCK_SHOP_LABEL[shop]})`)}
        message={`${t("ตัวอย่าง", "Example")}: ${(highAsk ?? []).slice(0, 8).map((r) => `${r.code} → ${r.suggestion?.code}`).join(" · ")}${(highAsk?.length ?? 0) > 8 ? " …" : ""} · ${t(`บันทึกเป็น 1 ชุดในประวัติ ย้อนทั้งชุดได้ตลอด (ปุ่ม "ประวัติชุด") · ไม่แตะอะไรบนร้าน`, `Saved as 1 batch in history — undo the whole batch anytime ("Batch history" button) · Nothing on the shop is changed`)}`}
        confirmText={t("ยืนยันทั้งชุด", "Confirm whole set")} onConfirm={() => { const rows = highAsk ?? []; setHighAsk(null); void post(rows.map((r) => ({ shop: r.shop, code: r.code, brand_id: r.brand_id, sku_id: r.suggestion!.sku_id })), { msg: t("ยืนยันชุดมั่นใจสูงแล้ว", "High-confidence set confirmed"), batchLabel: `ชุดมั่นใจสูง ${STOCK_SHOP_LABEL[shop]} ${rows.length} รหัส` }); }} />

      <ConfirmDialog open={!!undoAsk} onClose={() => setUndoAsk(null)} loading={saving} variant="danger" title={t(`ย้อนทั้งชุด "${undoAsk?.label ?? ""}"?`, `Undo batch "${undoAsk?.label ?? ""}"?`)}
        message={t(`คืนค่าก่อนยืนยันให้ทั้ง ${n0(undoAsk?.count ?? 0)} รหัสในชุดนี้ (รหัสที่แก้ทีหลังด้วยมือจะถูกคืนค่าด้วย) · ไม่แตะอะไรบนร้าน`, `Restores the pre-confirm values for all ${n0(undoAsk?.count ?? 0)} codes in this batch (codes edited by hand later are restored too) · Nothing on the shop is changed`)}
        confirmText={t("ย้อนทั้งชุด", "Undo batch")} onConfirm={() => { const b = undoAsk; setUndoAsk(null); if (b) void undoBatch(b.id); }} />

      {batches && (
        <ERPModal open onClose={() => setBatches(null)} title={t("ประวัติชุดการจับคู่", "Match batch history")} size="md" description={t("ชุดที่ยืนยันทีละมาก ๆ · ย้อนทั้งชุดได้ · เก็บ 50 ชุดล่าสุด", "Bulk-confirmed batches · undo a whole batch · last 50 kept")}>
          {batches.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t("ยังไม่มีชุด — กด \"ยืนยันทั้งชุด\" ที่กล่องชุดมั่นใจสูงเพื่อเริ่ม", "No batches yet — press \"Confirm whole set\" in the high-confidence box to start")}</p> : (
            <div className="divide-y divide-slate-100">
              {batches.map((b) => (
                <div key={b.id} className="flex items-center gap-3 py-2 text-sm">
                  <div className="min-w-0 flex-1"><div className="truncate font-medium text-slate-800">{b.label}</div><div className="text-[11px] text-slate-500">{whenTh(b.at)}{b.by ? ` · ${b.by}` : ""} · {n0(b.count)} {t("รหัส", "codes")}</div></div>
                  {b.undone_at ? <span className={`rounded px-1.5 py-px text-[11px] ${toneClass("neutral")}`}>{t("ย้อนแล้ว", "Undone")} {whenTh(b.undone_at)}</span>
                    : canEdit && <button type="button" disabled={saving} onClick={() => setUndoAsk(b)} className="h-8 rounded-lg border border-rose-200 px-3 text-xs text-rose-700 hover:bg-rose-50 disabled:opacity-50">{t("ย้อนทั้งชุด", "Undo batch")}</button>}
                </div>
              ))}
            </div>
          )}
        </ERPModal>
      )}

      {engraveEdit && (
        <ERPModal open onClose={() => !saving && setEngraveEdit(null)} title={t("กฎรหัสสลักชื่อ", "Engraved-code rule")} size="sm"
          description={t("รหัสที่ต่างจากตัวฐานแค่ส่วนต่อท้ายสลัก ถือเป็นสินค้าตัวเดียวกัน (จับคู่ + นับสต๊อกรวมที่ตัวฐาน) · ใช้เฉพาะเมื่อมี SKU ตัวฐานจริงในระบบ", "Codes that differ from the base only by an engraving suffix count as the same product (matched + stock counted on the base) · Only applies when the base SKU exists in the system")}
          footer={<div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEngraveEdit(null)} disabled={saving} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            {canEdit && <button type="button" disabled={saving} onClick={() => void saveEngrave(engraveEdit)} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("บันทึก", "Save")}</button>}
          </div>}>
          <div className="space-y-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={engraveEdit.enabled} onChange={(e) => setEngraveEdit({ ...engraveEdit, enabled: e.target.checked })} />{t("ใช้กฎนี้", "Use this rule")}</label>
            <label className="block"><span className="text-xs text-slate-500">{t("ตัวอักษรแบบสลัก (คั่นด้วยจุลภาค)", "Engraving letters (comma-separated)")}</span>
              <input value={engraveEdit.letters} onChange={(e) => setEngraveEdit({ ...engraveEdit, letters: e.target.value.toUpperCase() })} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-3 font-mono" placeholder="D, G, N" /></label>
            <label className="block"><span className="text-xs text-slate-500">{t("เลขหลัง / ยาวได้ไม่เกิน", "Digits after / max length")}</span>
              <select value={engraveEdit.maxDigits} onChange={(e) => setEngraveEdit({ ...engraveEdit, maxDigits: Number(e.target.value) })} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2">
                <option value={1}>{t("1 หลัก (แนะนำ)", "1 digit (recommended)")}</option><option value={2}>{t("2 หลัก", "2 digits")}</option><option value={3}>{t("3 หลัก", "3 digits")}</option>
              </select></label>
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              {t("ตัวอย่าง", "Example")}: TTM131-03<b>D/1</b> → TTM131-03 · WK45-01<b>N/2</b> → WK45-01 · MGN236-01<b>/1</b>M → MGN236-01M<br />
              {t("⚠️ ไม่ควรตั้งเกิน 1 หลัก: LJRG27-01/55 คือไซซ์แหวน และ BPU03-02/120 คือความยาวเข็มขัด ไม่ใช่สลัก", "⚠️ Don't set more than 1 digit: LJRG27-01/55 is a ring size and BPU03-02/120 is a belt length, not engraving")}
            </div>
          </div>
        </ERPModal>
      )}

      {pick && (
        <ERPModal open onClose={() => !saving && setPick(null)} title={t(`เลือก SKU ให้ ${pick.rows.length} รหัส`, `Pick SKU for ${pick.rows.length} codes`)} size="sm"
          description={pick.rows.slice(0, 4).map((r) => `${STOCK_SHOP_LABEL[r.shop]} ${r.code}`).join(" · ") + (pick.rows.length > 4 ? t(` และอีก ${pick.rows.length - 4}`, ` and ${pick.rows.length - 4} more`) : "")}
          footer={<div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPick(null)} disabled={saving} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" disabled={!pick.value || saving} onClick={() => {
              const v = pick.value!; const rows = pick.rows;
              setPick(null);
              void post(rows.map((r) => ({ shop: r.shop, code: r.code, brand_id: (r as Row).brand_id ?? null, sku_id: v.id })), { msg: t(`จับคู่กับ ${v.code} แล้ว`, `Matched to ${v.code}`) });
            }} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{t("บันทึก", "Save")}</button>
          </div>}>
          <SkuPicker value={pick.value} onChange={(v) => setPick((p) => p && { ...p, value: v })} placeholder={t("ค้นรหัส / ชื่อ / บาร์โค้ด", "Search code / name / barcode")} />
          {pick.rows[0] && "suggestion" in pick.rows[0] && (pick.rows[0] as Row).suggestion && (
            <p className="mt-2 text-xs text-slate-500">{t("ระบบเดา", "Guess")}: <span className="font-mono">{(pick.rows[0] as Row).suggestion!.code}</span> ({t((pick.rows[0] as Row).suggestion!.why, (pick.rows[0] as Row).suggestion!.why_en || (pick.rows[0] as Row).suggestion!.why)})</p>
          )}
        </ERPModal>
      )}
    </div>
  );
}
