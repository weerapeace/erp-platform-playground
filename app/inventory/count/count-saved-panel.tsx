"use client";

/**
 * ตาราง "บันทึกในรอบนี้" + "ต้องเติม" ของหน้านับสต๊อก (รอบ 9 ธ.ค. · สเปก B/E4/E10 · เดิม: สเปกข้อ 4 · 5 · ภาคผนวก D)
 *   - ตารางกลาง MiniTable กระชับ มีรูปย่อ · เลือกคอลัมน์ได้ จำต่อผู้ใช้ (ไอคอนคอลัมน์ข้างแท็บ) · ราคาซื้อเฉพาะสิทธิ์ products.cost.view
 *   - ปุ่มแถวเป็นไอคอน: พิมพ์ฉลาก · แก้ไข (ป๊อปแก้ count-item-editor) · นับซ้ำ (เมื่อต่างเกินเกณฑ์ของรอบ ไม่บังคับ · endpoint เดียวกับแผงรอบ)
 *   - ติ๊กหลายแถว → พิมพ์ฉลากที่เลือก · สร้าง/ใส่/เอาออก Parent · ติด/ถอดแท็ก
 *   - แท็บ "ต้องเติม" = ช่องที่ขาดตามตั้งค่า ต้องมี (แดง) / ควรมี (เหลือง) · ปุ่ม "เติม" · ไอคอนตั้งค่า (หัวหน้า stock.count_approve)
 *   - ปุ่มรวม "อัปเดต SKU หลักที่ค้าง (N)" (สิทธิ์แก้สินค้า) → หน้ายืนยัน เก่า → ใหม่ ทีเดียว
 * ข้อมูลเสริม (SKU หลัก/ร่าง/Parent) = GET /api/inventory/count/edit · โหลดใหม่ทุกครั้งที่ผลนับเปลี่ยน
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { MiniTable } from "@/components/mini-table";
import { ColumnChooser, useColumnPrefs } from "@/components/mini-table/column-chooser";
import { Popover } from "@/components/popover";
import { openLabelPrint } from "@/components/barcode-print/open";
import { LabelQtyModePicker, useLabelQtyMode } from "@/components/barcode-print/qty-mode";
import { useT } from "@/components/i18n";
import { ERPModal } from "@/components/modal";
import { apiFetch } from "@/lib/api";
import { isOverThreshold, lineCounted } from "@/lib/stock-count-round";
import type { CountLine, CountNewItem, CountSession, CountSkuSummary } from "@/app/api/inventory/count/route";
import { draftPending, masterValues, newItemPresenceOf, parseNote, skuPresenceOf } from "@/lib/count-item-edit";
import { FILL_FIELDS, FILL_FIELD_LABEL, FILL_LEVEL_LABEL, fillGaps, type FillLevel, type FillRules } from "@/lib/stock-count-fill-rules";
import { savedRows } from "./count-helpers";
import { getEditBundle, recountSku, useRoundThresholds, type EditBundle } from "./count-edit-api";
import { countColumns, type CountTableRow } from "./count-table-cols";
import { DeletedCounts, useCountDelete, useDeletedCounts } from "./count-delete";
import { loadFillRules, useFillRules } from "./count-info-strip";
import type { EditorTarget } from "./count-item-editor";
import type { SyncItem } from "./count-master-sync";
import type { ParentPick } from "./count-parent-tools";

// ส่วนที่ใช้ตอนกดเท่านั้น → โหลดทีหลัง (หน้านับเปิดเร็ว)
const CountItemEditor = dynamic(() => import("./count-item-editor").then((m) => m.CountItemEditor), { ssr: false });
const CountMasterSyncDialog = dynamic(() => import("./count-master-sync").then((m) => m.CountMasterSyncDialog), { ssr: false });
const CountParentActions = dynamic(() => import("./count-parent-tools").then((m) => m.CountParentActions), { ssr: false });
const BulkTagButtons = dynamic(() => import("./count-tag-tools").then((m) => m.BulkTagButtons), { ssr: false });
const CountTagBridge = dynamic(() => import("./count-tag-bridge"), { ssr: false, loading: () => <div className="h-9 max-w-sm rounded-lg border border-slate-200 bg-slate-50" /> });
/** ต้องมีแท็กครบทุกอันที่เลือก (กติกาเดียวกับ matchTags ของ count-tag-tools) */
const hasAllTags = (lineTags: string[] | undefined, filter: string[]) => !filter.length || filter.every((t) => (lineTags ?? []).includes(t));

const EMPTY: EditBundle = { masters: [], drafts: [], new_parents: {}, uom_names: {}, partner_names: {} };
const itemKey = (l: CountLine) => (l.product_id ? `sku:${l.product_id}` : `new:${l.new_item_id}`);
const extraOf = (l: CountLine) => { const x = l as CountLine & { damaged_qty?: number | null; sample_qty?: number | null }; return Number(x.damaged_qty ?? 0) + Number(x.sample_qty ?? 0); };
const dmgOf = (l: CountLine) => Number((l as CountLine & { damaged_qty?: number | null }).damaged_qty ?? 0);
const smpOf = (l: CountLine) => Number((l as CountLine & { sample_qty?: number | null }).sample_qty ?? 0);

export function CountSavedPanel({ session, lines, newItems, skus, reload, onOpenInStation }: {
  session: CountSession; lines: CountLine[]; newItems: CountNewItem[]; skus: CountSkuSummary[];
  reload: () => Promise<void>; onOpenInStation: (line: CountLine) => void;
}) {
  const toast = useToast();
  const t = useT();
  const qm = useLabelQtyMode();
  const canEditProduct = usePermission("products.edit");
  const canCost = usePermission("products.cost.view");
  const locked = session.status !== "counting";
  const [rules, canEditRules, refreshRules] = useFillRules();
  const th = useRoundThresholds(session.id);
  const [recount, setRecount] = useState<CountTableRow | null>(null);
  const [bundle, setBundle] = useState<EditBundle>(EMPTY);
  const [bundleErr, setBundleErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"saved" | "fill" | "deleted">("saved");
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [lineTags, setLineTags] = useState<Record<string, string[]>>({});
  const tagReloadRef = useRef<(() => Promise<void>) | null>(null);
  const reloadTags = useCallback(async () => { await tagReloadRef.current?.(); }, []);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editor, setEditor] = useState<EditorTarget | null>(null);
  const [syncAll, setSyncAll] = useState(false);

  const loadBundle = useCallback(async () => {
    try { setBundle(await getEditBundle(session.id)); setBundleErr(null); }
    catch (e) { setBundleErr(e instanceof Error ? e.message : "โหลดข้อมูลสินค้าไม่ได้"); }
  }, [session.id]);
  // โหลดใหม่เมื่อผลนับเปลี่ยน (บันทึก/ลบ/แก้)
  const linesSig = useMemo(() => lines.map((l) => `${l.id}:${l.counted_qty}:${l.location_code}`).join("|"), [lines]);
  useEffect(() => { void loadBundle(); }, [loadBundle, linesSig]);
  const reloadAll = useCallback(async () => { await reload(); await loadBundle(); }, [reload, loadBundle]);

  const del = useCountDelete({ countId: session.id, lines, reload: reloadAll });
  const deleted = useDeletedCounts(session.id);

  const masters = useMemo(() => new Map(bundle.masters.map((m) => [m.id, m])), [bundle.masters]);
  const drafts = useMemo(() => new Map(bundle.drafts.map((d) => [d.product_id, d])), [bundle.drafts]);
  const names = useMemo(() => ({ uoms: new Map(Object.entries(bundle.uom_names)), partners: new Map(Object.entries(bundle.partner_names)) }), [bundle]);
  const newById = useMemo(() => new Map(newItems.map((n) => [n.id, n])), [newItems]);

  // ── ร่างที่รออัปเดต SKU หลัก ──
  const pending: SyncItem[] = useMemo(() => bundle.drafts
    .filter((d) => draftPending(masters.get(d.product_id), d))
    .map((d) => ({ master: masters.get(d.product_id)!, draft: d })), [bundle.drafts, masters]);
  const pendingSet = useMemo(() => new Set(pending.map((p) => p.master.id)), [pending]);

  // ── ยอดรวมต่อสินค้า (ผลต่างคิดรวมทุกช่อง · นับ + เสีย + ตัวอย่าง − ยอดระบบ) ──
  const totals = useMemo(() => {
    const m = new Map<string, { counted: number; extra: number; damaged: number; sample: number; system: number; bins: string[] }>();
    for (const l of lines) {
      if (!lineCounted(l as CountLine & { damaged_qty?: number | null; sample_qty?: number | null })) continue;
      const k = itemKey(l);
      const t = m.get(k) ?? { counted: 0, extra: 0, damaged: 0, sample: 0, system: Number(l.system_qty ?? 0), bins: [] };
      t.counted += Number(l.counted_qty ?? 0); t.extra += extraOf(l); t.damaged += dmgOf(l); t.sample += smpOf(l); t.bins.push(l.location_code ?? "");
      m.set(k, t);
    }
    return m;
  }, [lines]);

  /** ข้อมูลแถวของสินค้าหนึ่งตัว (ใช้ร่วมทั้ง 2 แท็บ) */
  const itemInfo = useCallback((l: CountLine) => {
    const k = itemKey(l);
    const t = totals.get(k);
    if (l.product_id) {
      const m = masters.get(l.product_id), d = drafts.get(l.product_id);
      const dd = d?.synced_at ? null : d?.data ?? null;
      const v = m ? ({ ...masterValues(m), ...(dd ?? {}) } as Record<string, unknown>) : {};
      const diff = t ? t.counted + t.extra - t.system : null;
      return {
        type: m?.families?.join(", ") ?? "", supplier: v.buy_partner_id ? names.partners.get(String(v.buy_partner_id)) ?? "" : "",
        buyPrice: v.buy_price == null || v.buy_price === "" ? null : Number(v.buy_price), buyCur: (v.buy_currency as string | null) ?? null,
        uom: v.uom_id ? names.uoms.get(String(v.uom_id)) ?? "" : "",
        diff, big: t && diff != null ? isOverThreshold(t.system, t.counted + t.extra, th) : false,
        gaps: m ? fillGaps(skuPresenceOf(m, dd), rules) : { required: [], recommended: [] }, known: !!m,
        parentCode: m?.parent_code ?? null, parentWaiting: false, pendingMaster: pendingSet.has(l.product_id),
      };
    }
    const n = l.new_item_id ? newById.get(l.new_item_id) : undefined;
    const d = (n?.data ?? {}) as Record<string, unknown>;
    const np = l.new_item_id ? bundle.new_parents[l.new_item_id] : undefined;
    return {
      type: String(d.type_name ?? ""), supplier: String(d.supplier_name ?? ""),
      buyPrice: d.buy_price == null || d.buy_price === "" ? null : Number(d.buy_price), buyCur: (d.buy_currency as string | null) ?? null,
      uom: d.uom_id ? names.uoms.get(String(d.uom_id)) ?? "" : "",
      diff: null, big: false,
      gaps: n ? fillGaps(newItemPresenceOf(n, !!np), rules) : { required: [], recommended: [] }, known: !!n,
      parentCode: np?.code ?? null, parentWaiting: !!np, pendingMaster: false,
    };
  }, [totals, masters, drafts, names, newById, bundle.new_parents, rules, th, pendingSet]);

  // ── แท็บบันทึกในรอบนี้ (ต่อบรรทัดนับ) ──
  const rows = useMemo(() => savedRows(lines, skus, newItems), [lines, skus, newItems]);
  const allNoteTags = useMemo(() => [...new Set(rows.flatMap((r) => parseNote(r.line.note).tags))].sort(), [rows]);
  const savedAll: CountTableRow[] = useMemo(() => rows
    .filter((r) => !tagFilter || parseNote(r.line.note).tags.includes(tagFilter))
    .filter((r) => hasAllTags(lineTags[r.line.id], tagIds))
    .map((r) => {
      const inf = itemInfo(r.line);
      const note = parseNote(r.line.note);
      return {
        id: r.line.id, itemKey: itemKey(r.line), line: r.line, kind: r.kind, code: r.code, name: r.name, imageKey: r.imageKey,
        bins: [r.line.location_code ?? ""], type: inf.type, supplier: inf.supplier, buyPrice: inf.buyPrice, buyCur: inf.buyCur, uom: inf.uom,
        counted: Number(r.line.counted_qty ?? 0), damaged: dmgOf(r.line), sample: smpOf(r.line), diff: inf.diff, big: inf.big, gaps: inf.gaps,
        parentCode: inf.parentCode, parentWaiting: inf.parentWaiting, pendingMaster: inf.pendingMaster,
        noteTags: note.tags, noteText: note.text, labelReady: r.labelReady, productId: r.line.product_id,
      };
    }), [rows, tagFilter, lineTags, tagIds, itemInfo]);
  const savedTable = useMemo(() => savedAll.slice(0, 500), [savedAll]);

  // ── แท็บต้องเติม (ต่อสินค้า · รวมทุกช่อง) ──
  const fillTable: CountTableRow[] = useMemo(() => {
    const by = new Map<string, CountTableRow>();
    for (const r of rows) {
      const k = itemKey(r.line);
      const cur = by.get(k);
      if (cur) continue;
      const inf = itemInfo(r.line);
      if (!inf.known || inf.gaps.required.length + inf.gaps.recommended.length === 0) continue;
      const t = totals.get(k);
      by.set(k, {
        id: k, itemKey: k, line: r.line, kind: r.kind, code: r.code, name: r.name, imageKey: r.imageKey,
        bins: t?.bins ?? [r.line.location_code ?? ""], type: inf.type, supplier: inf.supplier, buyPrice: inf.buyPrice, buyCur: inf.buyCur, uom: inf.uom,
        counted: t?.counted ?? Number(r.line.counted_qty ?? 0), damaged: t?.damaged ?? dmgOf(r.line), sample: t?.sample ?? smpOf(r.line), diff: inf.diff, big: inf.big, gaps: inf.gaps,
        parentCode: inf.parentCode, parentWaiting: inf.parentWaiting, pendingMaster: inf.pendingMaster,
        noteTags: [], noteText: "", labelReady: r.labelReady, productId: r.line.product_id,
      });
    }
    return [...by.values()].sort((a, b) => (b.gaps.required.length - a.gaps.required.length) || (b.gaps.recommended.length - a.gaps.recommended.length) || a.code.localeCompare(b.code));
  }, [rows, itemInfo, totals]);
  const fillRequired = fillTable.filter((r) => r.gaps.required.length > 0).length;

  // ── ปุ่ม ──
  const openEditor = (r: CountTableRow, focus?: string) => {
    const k = r.itemKey;
    if (k.startsWith("sku:")) {
      if (!masters.get(k.slice(4))) { toast.info(bundleErr ?? "กำลังโหลดข้อมูลสินค้า ลองอีกครั้ง"); void loadBundle(); return; }
      setEditor({ kind: "sku", productId: k.slice(4), code: r.code, focus });
    } else setEditor({ kind: "new", newItemId: k.slice(4), code: r.code, focus });
  };
  const FOCUS: Record<string, string> = { photo: "photo", buy_price: "buy_price", supplier: "buy_partner_id", uom: "uom_id" };
  // พิมพ์ฉลาก: SKU จริง = ฉลากจริง · สินค้าใหม่ = ป้ายรหัสชั่วคราว NEW-xxxx · จำนวนดวงตามตัวเลือก (ตามนับ / 1 / ใส่เอง)
  const printRows = (rs: CountTableRow[]) => {
    const r0 = openLabelPrint(rs.map((r) => ({
      skuId: r.productId, code: r.productId ? null : r.code, name: r.name, qty: qm.qtyFor(r.counted),
      loc: r.bins.filter(Boolean).join(", ") || null, date: r.line?.counted_at ?? null,
    })));
    if (!r0.opened) { toast.info(t("ไม่มีรายการที่พิมพ์ฉลากได้", "Nothing printable")); return; }
    if (r0.skipped) toast.info(t(`ข้าม ${r0.skipped} รายการที่ยังไม่มีรหัส`, `Skipped ${r0.skipped} item(s) without a code`));
  };
  const allRows = tab === "saved" ? savedAll : tab === "fill" ? fillTable : [];

  // ── เลือกหลายรายการ (ติ๊กในตาราง) ──
  useEffect(() => { setSelected(new Set()); }, [tab]);
  const selRows = useMemo(() => (tab === "saved" ? savedTable : tab === "fill" ? fillTable : []).filter((r) => selected.has(r.id)), [tab, savedTable, fillTable, selected]);
  const selItemKeys = useMemo(() => [...new Set(selRows.map((r) => r.itemKey))], [selRows]);
  const picks: ParentPick[] = useMemo(() => selItemKeys.map((k): ParentPick | null => {
    if (k.startsWith("sku:")) {
      const m = masters.get(k.slice(4)); if (!m) return null;
      const d = drafts.get(m.id)?.data;
      return { key: k, id: m.id, kind: "sku", code: m.code, name: m.name_th ?? "", cover: m.cover_image_r2_key, families: m.families,
        uom_id: (d?.uom_id as string) ?? m.uom_id, partner_id: (d?.buy_partner_id as string) ?? m.seller_partner_id, parent_sku_id: m.parent_sku_id, parent_code: m.parent_code };
    }
    const n = newById.get(k.slice(4)); if (!n) return null;
    const p = bundle.new_parents[n.id];
    const dd = (n.data ?? {}) as Record<string, unknown>;
    return { key: k, id: n.id, kind: "new", code: n.temp_code, name: n.name ?? "", cover: n.images?.find((i) => i.primary)?.key ?? n.images?.[0]?.key ?? null,
      families: [], uom_id: (dd.uom_id as string) ?? null, partner_id: null, parent_sku_id: p?.id ?? null, parent_code: p?.code ?? null };
  }).filter((x): x is ParentPick => !!x), [selItemKeys, masters, drafts, newById, bundle.new_parents]);

  const colOpts = { canCost, locked, onPrint: (r: CountTableRow) => printRows([r]), onEdit: (r: CountTableRow) => openEditor(r),
    onRecount: (r: CountTableRow) => setRecount(r),
    onDelete: (r: CountTableRow) => del.ask([r.id]),
    onFix: (r: CountTableRow) => openEditor(r, FOCUS[r.gaps.required[0] ?? r.gaps.recommended[0] ?? ""]) };
  const savedCols = useColumnPrefs("stock_count_saved_cols", useMemo(() => countColumns({ mode: "saved", ...colOpts }), [canCost, locked, savedTable])); // eslint-disable-line react-hooks/exhaustive-deps
  const fillCols = useColumnPrefs("stock_count_fill_cols", useMemo(() => countColumns({ mode: "fill", ...colOpts }), [canCost, locked, fillTable])); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = tab === "saved" ? savedCols : fillCols;

  const tabCls = (on: boolean) => `h-10 border-b-2 px-3 text-sm ${on ? "border-blue-600 font-medium text-blue-700" : "border-transparent text-slate-500 hover:text-slate-700"}`;

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 px-2">
        <button type="button" onClick={() => setTab("saved")} className={tabCls(tab === "saved")}>บันทึกในรอบนี้ ({rows.length})</button>
        <button type="button" onClick={() => setTab("fill")} className={tabCls(tab === "fill")}>
          ต้องเติม {fillTable.length > 0 && <span className={`ml-1 rounded-full px-1.5 text-[11px] ${fillRequired ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{fillTable.length}</span>}
        </button>
        {(tab === "deleted" || !!deleted.items?.length) && (
          <button type="button" onClick={() => setTab("deleted")} className={tabCls(tab === "deleted")}>{t("ที่ลบไป", "Deleted")} ({deleted.items?.length ?? 0})</button>
        )}
        <span className="flex-1" />
        {canEditProduct && !locked && pending.length > 0 && (
          <button type="button" onClick={() => setSyncAll(true)} className="my-1 h-8 rounded-lg border border-blue-300 bg-blue-50 px-3 text-xs font-medium text-blue-700 hover:bg-blue-100">
            <Icon name="upload" /> อัปเดต SKU หลักที่ค้าง ({pending.length})
          </button>
        )}
        {allRows.length > 0 && <LabelQtyModePicker state={qm} className="my-1" />}
        {selRows.length > 0 && (
          <button type="button" onClick={() => printRows(selRows)} className="my-1 h-8 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-medium text-emerald-700 hover:bg-emerald-100">
            <Icon name="printer" /> {t(`พิมพ์ที่เลือก (${selRows.length})`, `Print selected (${selRows.length})`)}
          </button>
        )}
        {allRows.length > 0 && (
          <button type="button" onClick={() => printRows(allRows)} title={t("พิมพ์ฉลากทุกรายการในแท็บนี้ (ตามตัวกรองที่ใช้อยู่)", "Print labels for every row in this tab (current filters)")}
            className="my-1 h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700">
            <Icon name="printer" /> {t(`พิมพ์ทั้งหมด (${allRows.length})`, `Print all (${allRows.length})`)}
          </button>
        )}
        {tab !== "deleted" && <ColumnChooser state={cols} className="my-1" />}
        <FillRulesButton rules={rules} canEdit={canEditRules} onSaved={() => { void loadFillRules(true).then(refreshRules); }} />
      </div>
      {bundleErr && <div className="border-b border-red-100 bg-red-50 px-3 py-1.5 text-xs text-red-700">{bundleErr} <button type="button" onClick={() => void loadBundle()} className="underline">ลองใหม่</button></div>}

      {tab === "deleted" ? (
        <DeletedCounts countId={session.id} locked={locked} state={deleted} reload={reloadAll} />
      ) : rows.length === 0 ? (
        <div className="px-3 py-8 text-center text-sm text-slate-400">ยังไม่มีรายการที่นับ — เลือกช่องเก็บจากคลัง 3D แล้วสแกนสินค้า</div>
      ) : (
        <>
          <div className="space-y-2 px-3 pt-2">
            {tab === "saved" && <CountTagBridge lines={lines} newItems={newItems} value={tagIds} onChange={setTagIds} onLineTags={setLineTags} reloadRef={tagReloadRef} />}
            {tab === "saved" && allNoteTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1 text-xs">
                <span className="text-slate-500">โน้ต:</span>
                <button type="button" onClick={() => setTagFilter(null)} className={`rounded-full border px-2 py-0.5 ${tagFilter == null ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600"}`}>ทั้งหมด</button>
                {allNoteTags.map((t) => (
                  <button key={t} type="button" onClick={() => setTagFilter(tagFilter === t ? null : t)} className={`rounded-full border px-2 py-0.5 ${tagFilter === t ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 text-slate-600"}`}>{t}</button>
                ))}
              </div>
            )}
            {selRows.length > 0 && !locked && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-blue-50/60 px-2 py-1.5 text-xs">
                <span className="font-medium text-blue-800">เลือก {selItemKeys.length} สินค้า</span>
                <CountParentActions picks={picks} locked={locked} onDone={async () => { setSelected(new Set()); await reloadAll(); }} />
                <BulkTagButtons disabled={locked}
                  skuIds={selItemKeys.filter((k) => k.startsWith("sku:")).map((k) => k.slice(4))}
                  newItemIds={selItemKeys.filter((k) => k.startsWith("new:")).map((k) => k.slice(4))}
                  onDone={async () => { await reloadAll(); await reloadTags(); }} />
                {tab === "saved" && (
                  <button type="button" onClick={() => del.ask(selRows.map((r) => r.id), () => setSelected(new Set()))} className="inline-flex h-9 items-center gap-1 rounded-md border border-red-200 bg-white px-2 text-red-600 hover:bg-red-50 sm:h-7">
                    <Icon name="trash" /> {t(`ลบยอดนับที่เลือก (${selRows.length})`, `Delete selected counts (${selRows.length})`)}
                  </button>
                )}
                <button type="button" onClick={() => setSelected(new Set())} className="ml-auto text-slate-500 hover:text-slate-700">ยกเลิกเลือก</button>
              </div>
            )}
          </div>
          <MiniTable<CountTableRow> rows={tab === "saved" ? savedTable : fillTable} columns={cols.visible} rowKey={(r) => r.id} dense
            searchText={(r) => `${r.code} ${r.name} ${r.bins.join(" ")} ${r.supplier} ${r.type}`} searchPlaceholder="ค้นในตาราง…"
            selectable selected={selected} onSelectedChange={setSelected}
            onRowClick={tab === "saved" ? (r) => openEditor(r) : undefined}
            countUnit="รายการ"
            emptyText={tab === "fill" ? "ข้อมูลครบทุกรายการแล้ว" : "ไม่มีรายการตรงตัวกรอง"}
            className="px-1 pb-1" />
          {tab === "saved" && rows.length > savedTable.length && savedTable.length >= 500 && <div className="px-3 py-2 text-xs text-slate-400">แสดง {savedTable.length} รายการล่าสุด</div>}
        </>
      )}

      {del.dialog}
      {editor && (
        <CountItemEditor key={editor.kind === "sku" ? editor.productId : editor.newItemId} target={editor} countId={session.id} locked={locked} warehouseId={session.warehouse_id}
          lines={lines} newItems={newItems}
          master={editor.kind === "sku" ? masters.get(editor.productId) : undefined}
          draft={editor.kind === "sku" ? drafts.get(editor.productId) : undefined}
          newParent={editor.kind === "new" ? bundle.new_parents[editor.newItemId] ?? null : null}
          names={names} onClose={() => setEditor(null)} reloadAll={reloadAll} onOpenInStation={onOpenInStation} />
      )}
      {recount && recount.productId && (
        <RecountDialog countId={session.id} row={recount} th={th} firstShelf={totals.get(recount.itemKey)?.counted ?? recount.counted} bins={totals.get(recount.itemKey)?.bins.length ?? 1} onClose={() => setRecount(null)} onDone={reloadAll} />
      )}
      {syncAll && (
        <CountMasterSyncDialog open items={pending} countId={session.id} names={names}
          onClose={() => setSyncAll(false)} onDone={reloadAll} />
      )}
    </div>
  );
}

/** ไอคอนตั้งค่า: ช่องไหน "ต้องมี / ควรมี / ไม่บังคับ" (ใช้ร่วมทั้งบริษัท · แก้ได้เฉพาะ stock.count_approve · API ของ session ปิดรอบ) */
function FillRulesButton({ rules, canEdit, onSaved }: { rules: FillRules; canEdit: boolean; onSaved: () => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<FillRules>(rules);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(rules); }, [rules]);
  const levels: FillLevel[] = ["required", "recommended", "optional"];
  const tone: Record<FillLevel, string> = { required: "border-red-300 bg-red-50 text-red-700", recommended: "border-amber-300 bg-amber-50 text-amber-800", optional: "border-slate-300 bg-slate-50 text-slate-600" };
  const save = async (close: () => void) => {
    const before = rules;
    setBusy(true);
    try {
      const res = await apiFetch("/api/inventory/count/fill-rules", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: draft }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "บันทึกการตั้งค่าไม่สำเร็จ");
      onSaved(); close();
      toast.undo("บันทึกการตั้งค่าช่องแล้ว", async () => {
        await apiFetch("/api/inventory/count/fill-rules", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules: before }) });
        onSaved();
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกการตั้งค่าไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  return (
    <Popover align="right" panelClassName="w-72 p-3"
      trigger={(toggle) => (
        <button type="button" onClick={toggle} title="ตั้งค่าช่องต้องมี / ควรมี" aria-label="ตั้งค่าช่องต้องมี / ควรมี"
          className="my-1 grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><Icon name="settings" /></button>
      )}>
      {(close) => (
        <div className="space-y-2 text-sm">
          <div className="font-medium text-slate-700">ช่องที่ต้องมี / ควรมี</div>
          <p className="text-[11px] text-slate-500">ต้องมี = กรอบแดง · ควรมี = กรอบเหลือง · ใช้ร่วมทั้งบริษัท{canEdit ? "" : " (หัวหน้าเป็นคนตั้ง)"}</p>
          {FILL_FIELDS.map((f) => (
            <div key={f} className="flex items-center justify-between gap-2">
              <span className="text-slate-700">{FILL_FIELD_LABEL[f]}</span>
              <div className="flex gap-0.5">
                {levels.map((lv) => (
                  <button key={lv} type="button" disabled={!canEdit || busy} onClick={() => setDraft((d) => ({ ...d, [f]: lv }))}
                    className={`h-7 rounded-md border px-1.5 text-[11px] ${draft[f] === lv ? tone[lv] : "border-transparent text-slate-400 hover:bg-slate-50"} disabled:cursor-default`}>{FILL_LEVEL_LABEL[lv]}</button>
                ))}
              </div>
            </div>
          ))}
          {canEdit && (
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => { setDraft(rules); close(); }} className="h-8 rounded-lg px-3 text-xs text-slate-600 hover:bg-slate-100">ยกเลิก</button>
              <button type="button" disabled={busy || JSON.stringify(draft) === JSON.stringify(rules)} onClick={() => void save(close)} className="h-8 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white disabled:opacity-50">{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
            </div>
          )}
        </div>
      )}
    </Popover>
  );
}

/** นับซ้ำ (ไม่บังคับ) ต่อสินค้า — ใช้ endpoint เดียวกับแผงรอบ (POST /api/inventory/count/round recount) · เสีย/ตัวอย่างคงเดิม */
function RecountDialog({ countId, row, th, firstShelf, bins, onClose, onDone }: { countId: string; row: CountTableRow; th: { pct: number; abs: number }; firstShelf: number; bins: number; onClose: () => void; onDone: () => Promise<void> }) {
  const toast = useToast();
  const [qty, setQty] = useState("");
  const [busy, setBusy] = useState(false);
  const n = qty.trim() === "" ? NaN : Number(qty);
  const ok = isFinite(n) && n >= 0;
  const save = async () => {
    if (!ok || busy || !row.productId) return;
    setBusy(true);
    try {
      const r = await recountSku(countId, row.productId, n);
      onClose(); await onDone();
      if (r.sameCounter) toast.warning(`บันทึกยอดนับซ้ำ ${row.code} แล้ว — คนนับซ้ำเป็นคนเดียวกับครั้งแรก ควรให้อีกคนนับ`);
      else toast.success(`บันทึกยอดนับซ้ำ ${row.code} แล้ว — หัวหน้าตัดสินที่แผงรอบด้านล่าง`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกยอดนับซ้ำไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  return (
    <ERPModal open onClose={onClose} title={`นับซ้ำ · ${row.code}`} description={`ต่างเกินเกณฑ์ของรอบ (≥${th.pct}% หรือ ≥${th.abs} ชิ้น) · ไม่บังคับ`} size="sm"
      hasUnsavedChanges={qty.trim() !== ""}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">ยกเลิก</button>
        <button type="button" disabled={!ok || busy} onClick={() => void save()} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white disabled:opacity-50">{busy ? "กำลังบันทึก…" : "บันทึกยอดนับซ้ำ"}</button>
      </div>}>
      <div className="space-y-2 text-sm">
        <div className="text-slate-700">{row.name || row.code}</div>
        <div className="text-xs text-slate-500">นับครั้งแรก {firstShelf} ชิ้นบนชั้น{bins > 1 ? ` (รวม ${bins} ช่อง)` : ""}{row.diff != null ? ` · ผลต่างตอนนี้ ${row.diff > 0 ? "+" : ""}${row.diff}` : ""}</div>
        <label className="block text-xs text-slate-600">ยอดบนชั้นที่นับใหม่ รวมทุกช่อง (ไม่รวมของเสีย/ตัวอย่าง)
          <input autoFocus inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void save(); }}
            className={`mt-1 h-11 w-full rounded-lg border px-3 text-center text-lg tabular-nums ${qty.trim() === "" || ok ? "border-slate-300" : "border-red-400"}`} />
        </label>
      </div>
    </ERPModal>
  );
}
