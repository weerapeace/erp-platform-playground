"use client";

/**
 * ใบสั่งขาย — "หน้าสถานะ" อ่านอย่างเดียว (ของกลาง · เจ้าของเลือกจาก widget 2026-11-05 · ย้ายจาก app/sales/orders/order-read-view.tsx 2026-12-10)
 *   ใช้ที่: หน้าใบสั่งขาย /sales/orders (ในป๊อปใบ) · ลิ้นชักใบสั่งขาย components/so-order-drawer (แดชบอร์ดผลิต)
 *   • หัวใบเป็นตัวหนังสือ + ป้ายสถานะใบ · แก้ต้องกด "แก้ไขรายการ" (ฟอร์มแก้ = SOLineEditor layout compact ในหน้าแม่)
 *   • แถบความคืบหน้า 5 ขั้น (รอเปิดผลิต → เปิดผลิตแล้ว → กำลังผลิต → ทำเสร็จ รอส่ง → ส่งลูกค้าแล้ว) — กดขั้นเพื่อกรองตาราง
 *     ขั้นต่อรายการคิดที่ GET /api/so-orders/[id] ด้วย lib/so-order-stage (กติกาเดียวกับมุมมอง "ตามชุด")
 *   • ตารางมีรูป (รูปปก SKU ไม่มีใช้ของรุ่น · HoverImage ของกลาง) + คอลัมน์สถานะ: ขั้นงาน · ใบผลิต · เปิดผลิต x/y · ส่ง x/y
 *   • จัดกลุ่มตามรุ่นได้ (สวิตช์ — lib/so-order-view) · เตือนรายการยังไม่ผูก / เปิดผลิตขาด-เกิน / ใบผลิตไม่ตรงรายการ
 *   • วันนัดส่ง (แบบ B 2026-11-22): กดวันที่หัวใบ = ตั้งทั้งใบ · ติ๊กรายการ → "ตั้งวันนัดส่ง" = เฉพาะรายการ (ป๊อป due-editor ในหน้าแม่)
 *   • รายการที่ยังไม่มีใบผลิต: ปุ่ม "ผูกใบที่มี" (ตัวเลือกใบงานกลาง โหมดใบเดียว) · "เปิดใบใหม่" (open_mo เฉพาะรายการ)
 *   • hidePrices (คนไม่มีสิทธิ์ so.price.view — API ตัดราคามาแล้ว) = ซ่อนคอลัมน์ราคา/ยอด · ยอดรวม · แถบ "ยังไม่ใส่ราคา"
 * ยอดเงิน: SalesTotalsPreview (ของกลางตัวเดียวกับใบขาย) · ยอดต่อรายการ: lib/mo-so-rule · 2 ภาษา (useT)
 */
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { SalesTotalsPreview, type EditorLine } from "@/components/sales-line-items";
import { useT } from "@/components/i18n";
import type { DocumentResult } from "@/lib/tax";
import { format as formatMoney } from "@/lib/money";
import { groupByModel, majorityGroup } from "@/lib/so-order-view";
import { soLineQtyState, soLineQtyText, type SoLineMo, type SoLineProgress } from "@/lib/mo-so-rule";
import { SO_LINE_STAGES, soShipState, type SoLineStage } from "@/lib/so-order-stage";

/** group.id ว่าง = ชุดใหม่ที่ยังไม่บันทึก */
export type SoReadMeta = {
  mo_id: string | null; mo_no: string | null; quote_no?: string | null; group: { id: string | null; name: string } | null;
  progress?: SoLineProgress | null;
  /** ขั้นงานของรายการ 0-4 (จาก API) */
  stage?: SoLineStage | null;
  /** วันนัดส่งเฉพาะรายการ (ว่าง = ใช้ของหัวใบ) */
  due_date?: string | null;
};
type Tf = (th: string, en: string) => string;

const num = (n: number) => (Number(n) || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
const baht = (n: number) => (Number(n) || 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dayText = (s: string) => (s ? new Date(s + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" }) : "");
const lineAmount = (l: EditorLine) => {
  const sub = (Number(l.qty) || 0) * (Number(l.unit_price) || 0);
  const disc = l.discount_type === "percent" ? sub * ((Number(l.discount_value) || 0) / 100) : Number(l.discount_value) || 0;
  return Math.max(0, sub - disc);
};
const lineImage = (l: EditorLine) => l.image_url || (l.image_key ? `/api/r2-image?key=${encodeURIComponent(l.image_key)}&w=160` : null);
const stageLabel = (s: SoLineStage, t: Tf) => t(SO_LINE_STAGES[s].label, SO_LINE_STAGES[s].label_en);
const stageShort = (s: SoLineStage, t: Tf) => t(SO_LINE_STAGES[s].short, SO_LINE_STAGES[s].short_en);

/** สีของแต่ละขั้น (ป้าย · แถบ) */
const STAGE_TONE: Record<SoLineStage, { chip: string; bar: string }> = {
  0: { chip: "bg-rose-50 text-rose-700", bar: "bg-rose-400" },
  1: { chip: "bg-sky-50 text-sky-700", bar: "bg-sky-400" },
  2: { chip: "bg-amber-50 text-amber-800", bar: "bg-amber-400" },
  3: { chip: "bg-violet-50 text-violet-700", bar: "bg-violet-400" },
  4: { chip: "bg-emerald-50 text-emerald-700", bar: "bg-emerald-500" },
};
/** ป้ายสถานะใบสั่งขาย (หัวใบ · ลิ้นชัก) */
export function soOrderStatusChip(status: string, t: Tf): { label: string; cls: string } {
  if (status === "confirmed") return { label: t("ยืนยันแล้ว", "Confirmed"), cls: "bg-blue-50 text-blue-700" };
  if (status === "shipped") return { label: t("ส่งแล้ว", "Shipped"), cls: "bg-emerald-50 text-emerald-700" };
  if (status === "cancelled") return { label: t("ยกเลิก", "Cancelled"), cls: "bg-rose-50 text-rose-700" };
  return { label: status, cls: "bg-slate-100 text-slate-600" };
}

export function SoOrderReadView({ header, lines, meta, totals, canOpenMo, onOpenMo, orphanMos = [], onLinkMo, onOpenLineMo, onUnlinkMo, onBill, onFillPrices, mergedLines = 0, onUnmerge, onSetDue, hidePrices = false }: {
  header: {
    companyName: string; customerName: string; orderDate: string; dueDate: string;
    poNo: string; salePerson: string; note: string; status: string;
  };
  lines: EditorLine[];
  meta: Record<string, SoReadMeta>;
  totals: DocumentResult;
  canOpenMo: boolean;
  onOpenMo: () => void;
  /** ใบผลิตที่ผูกใบนี้แต่รหัสไม่ตรงรายการไหน */
  orphanMos?: SoLineMo[];
  /** ปุ่มต่อรายการที่ยังไม่มีใบผลิต: ผูกใบที่มีอยู่ / เปิดใบใหม่เฉพาะรายการนี้ (ไม่ส่ง = ไม่มีสิทธิ์ → ไม่โชว์ปุ่ม) */
  onLinkMo?: (l: EditorLine) => void;
  onOpenLineMo?: (l: EditorLine) => void;
  /** ปุ่ม "เลิกผูก" ใต้ใบผลิตของรายการ (หยิบผิด → ย้อนกลับ) · ไม่ส่ง = ไม่มีสิทธิ์ → ไม่โชว์ */
  onUnlinkMo?: (mo: { id: string; mo_no: string }) => void;
  /** "เปิดใบขาย (ส่งของ)" — เลือกรายการ + จำนวน (bill-modal) · ไม่ส่ง = ไม่มีสิทธิ์ */
  onBill?: () => void;
  /** เติมราคารายการที่ราคา 0 ด้วยราคาที่เคยขาย (/api/so-orders/tidy fill_prices) */
  onFillPrices?: () => void;
  /** จำนวนรายการที่รวมมาจากใบอื่น + ปุ่ม "แยกคืน" */
  mergedLines?: number;
  onUnmerge?: () => void;
  /** ตั้งวันนัดส่ง: ทั้งใบ (lineIds ว่าง) หรือเฉพาะรายการ · ไม่ส่ง = ไม่มีสิทธิ์ → อ่านอย่างเดียว */
  onSetDue?: (lineIds: string[]) => void;
  /** ไม่มีสิทธิ์ดูราคา → ซ่อนราคา/ยอดเงินทั้งหมด */
  hidePrices?: boolean;
}) {
  const t = useT();
  const items = useMemo(() => lines.filter((l) => l.product_name.trim() || l.sku), [lines]);
  const main = useMemo(() => majorityGroup(items.map((l) => meta[l.tempId]?.group ?? null)), [items, meta]);
  const cancelled = header.status === "cancelled";
  const indexOf = new Map(lines.map((l, i) => [l.tempId, i + 1]));

  const hasMo = (l: EditorLine) => !!meta[l.tempId]?.mo_no || (meta[l.tempId]?.progress?.mos.length ?? 0) > 0;
  const stageOf = (l: EditorLine): SoLineStage => meta[l.tempId]?.stage ?? (hasMo(l) ? 1 : 0);
  const shipOf = (l: EditorLine) => soShipState(Number(l.qty) || 0, meta[l.tempId]?.progress?.shipped ?? 0);
  const noMo = items.filter((l) => !hasMo(l));
  const qtyOff = items.filter((l) => { const p = meta[l.tempId]?.progress; const st = p ? soLineQtyState(p) : "none"; return st === "under" || st === "over"; });

  // ความคืบหน้า: นับรายการต่อขั้น + ส่งบางส่วน (ยังไม่ครบ = อยู่ขั้นการผลิต)
  const counts = useMemo(() => {
    const c = [0, 0, 0, 0, 0];
    for (const l of items) c[stageOf(l)]++;
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, meta]);
  const partShipped = items.filter((l) => stageOf(l) < 4 && shipOf(l) === "part").length;

  const [filter, setFilter] = useState<SoLineStage | null>(null);
  const [grouped, setGrouped] = useState(false);
  const shown = filter === null ? items : items.filter((l) => stageOf(l) === filter);
  const groups = useMemo(() => groupByModel(shown, lineAmount), [shown]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const canDue = !!onSetDue && !cancelled;
  const togglePick = (id: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const st = soOrderStatusChip(header.status, t);

  const row = (l: EditorLine, indent = false) => {
    const m = meta[l.tempId];
    const otherGroup = m?.group && main && m.group.id !== main.group.id;
    return (
      <tr key={l.tempId} className={picked.has(l.tempId) ? "bg-blue-50/60" : !hasMo(l) && !cancelled ? "bg-rose-50/40" : ""}>
        <td className={`py-1.5 pr-1 text-center font-mono text-[11px] text-slate-400 ${indent ? "pl-6" : "pl-3"}`}>
          {canDue ? <label className="flex cursor-pointer items-center justify-center gap-1"><input type="checkbox" checked={picked.has(l.tempId)} onChange={() => togglePick(l.tempId)} aria-label={t("เลือกรายการ", "Select line")} />{indexOf.get(l.tempId)}</label> : indexOf.get(l.tempId)}
        </td>
        <td className="px-1 py-1.5"><HoverImage url={lineImage(l)} size={36} previewSize={280} alt={l.product_name} rounded="rounded-md" /></td>
        <td className="min-w-0 px-2 py-1.5">
          <div className="truncate text-sm text-slate-800" title={l.product_name}>{l.product_name}</div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[11px] text-slate-400">
            {l.sku && <code className="font-mono text-orange-700">{l.sku}</code>}
            {l.note && <span className="truncate">· {l.note}</span>}
            {otherGroup && <span className="rounded-full bg-teal-50 px-1.5 text-teal-800">{t("ชุด", "Set")} {m?.group?.name}</span>}
          </div>
        </td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right text-sm tabular-nums text-slate-700">{num(l.qty)} <span className="text-[11px] text-slate-400">{l.unit}</span></td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right text-sm tabular-nums">
          {(() => {
            const sh = Math.min(m?.progress?.shipped ?? 0, Number(l.qty) || 0), left = Math.max(0, (Number(l.qty) || 0) - sh);
            if (!hasMo(l)) return <span className="text-[10px] text-slate-300" title={t("รายการที่ไม่มีใบสั่งผลิต ระบบนับส่งไม่ได้", "No production order — shipped can't be counted")}>—</span>;
            return <>
              <div className="text-slate-600">{num(sh)}</div>
              {left > 0 ? <div className="text-[11px] font-medium text-amber-700">{t("ค้าง", "Left")} {num(left)}</div> : <div className="text-[11px] font-medium text-emerald-600">{t("ครบ", "Done")}</div>}
            </>;
          })()}
        </td>
        {!hidePrices && <>
          <td className="whitespace-nowrap px-2 py-1.5 text-right text-sm tabular-nums text-slate-600">
            {baht(l.unit_price)}
            {!!l.discount_value && <div className="text-[10px] text-rose-600">{t("ลด", "Disc.")} {l.discount_type === "percent" ? `${l.discount_value}%` : baht(l.discount_value)}</div>}
          </td>
          <td className="whitespace-nowrap px-2 py-1.5 text-right text-sm font-medium tabular-nums text-slate-800">{baht(lineAmount(l))}</td>
        </>}
        <td className="whitespace-nowrap px-2 py-1.5 text-center text-xs">
          {m?.due_date
            ? <button type="button" disabled={!canDue} onClick={() => onSetDue?.([l.tempId])} className="font-medium text-indigo-700 enabled:hover:underline" title={t("วันนัดส่งเฉพาะรายการนี้", "Due date for this line")}>{dayText(m.due_date)}</button>
            : <span className="text-slate-400" title={t("ใช้วันนัดส่งของหัวใบ", "Uses the order due date")}>{header.dueDate ? t("ตามหัวใบ", "Per order") : "—"}</span>}
        </td>
        <td className="px-3 py-1.5">
          <StatusCell stage={stageOf(l)} moNo={m?.mo_no ?? null} p={m?.progress ?? null} qty={Number(l.qty) || 0} cancelled={cancelled} />
          {onUnlinkMo && hasMo(l) && !cancelled && (
            <div className="mt-1 flex flex-wrap gap-1">
              {(m?.progress?.mos.length ? m.progress.mos.map((x) => ({ id: x.id, mo_no: x.mo_no })) : m?.mo_id && m.mo_no ? [{ id: m.mo_id, mo_no: m.mo_no }] : []).map((x) => (
                <button key={x.id} type="button" onClick={() => onUnlinkMo(x)} title={t(`เลิกผูก ${x.mo_no} ออกจากรายการนี้ (ใบสั่งผลิตไม่ถูกลบ)`, `Unlink ${x.mo_no} from this line (the production order is kept)`)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700">
                  <Icon name="cancel" /> {t("เลิกผูก", "Unlink")}{(m?.progress?.mos.length ?? 0) > 1 ? ` ${x.mo_no}` : ""}
                </button>
              ))}
            </div>
          )}
          {!hasMo(l) && !cancelled && (onLinkMo || onOpenLineMo) && (
            <div className="mt-1 flex flex-wrap gap-1">
              {onLinkMo && <button type="button" onClick={() => onLinkMo(l)} className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-1.5 py-0.5 text-[10px] text-rose-700 hover:bg-rose-50"><Icon name="link" /> {t("ผูกใบที่มี", "Link existing")}</button>}
              {onOpenLineMo && l.sku && <button type="button" onClick={() => onOpenLineMo(l)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-slate-50"><Icon name="add" /> {t("เปิดใบใหม่", "Open new")}</button>}
            </div>
          )}
        </td>
      </tr>
    );
  };
  const cols = <colgroup><col className="w-10" /><col className="w-12" /><col /><col className="w-24" /><col className="w-24" />{!hidePrices && <><col className="w-24" /><col className="w-28" /></>}<col className="w-24" /><col className="w-44" /></colgroup>;
  const zeroPrice = hidePrices ? 0 : items.filter((l) => !(Number(l.unit_price) > 0)).length;
  const shippedQty = items.reduce((s, l) => s + Math.min(meta[l.tempId]?.progress?.shipped ?? 0, Number(l.qty) || 0), 0);
  const orderedQty = items.filter(hasMo).reduce((s, l) => s + (Number(l.qty) || 0), 0);
  const leftQty = Math.max(0, orderedQty - shippedQty);
  const unitOne = [...new Set(items.map((l) => l.unit || "ชิ้น"))].length === 1;

  return (
    <div className="space-y-3">
      {/* หัวใบ — ตัวหนังสือ ไม่ใช่ช่องกรอก */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${st.cls}`}>{st.label}</span>
          {main && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <Icon name="folders" /> {t("ชุด", "Set")} <b className="font-medium text-teal-800">{main.group.name}</b>
              {main.count < items.length && <span className="text-slate-400">({t(`ยกเว้น ${items.length - main.count} รายการ`, `except ${items.length - main.count} line(s)`)})</span>}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm md:grid-cols-6">
          <div className="col-span-2"><div className="text-[11px] text-slate-400">{t("ลูกค้า", "Customer")}</div><div className="font-medium text-slate-800">{header.customerName || "—"}</div></div>
          <div><div className="text-[11px] text-slate-400">{t("วันที่สั่ง", "Order date")}</div><div className="text-slate-700">{dayText(header.orderDate) || "—"}</div></div>
          <div><div className="text-[11px] text-slate-400">{t("กำหนดส่ง", "Due date")}</div>
            {canDue ? (
              <button type="button" onClick={() => onSetDue!([])} title={t("ตั้งวันนัดส่งทั้งใบ · ลูกค้าเห็นในไลน์", "Set the due date for the whole order · customer sees it in LINE")}
                className={header.dueDate ? "inline-flex items-center gap-1 font-medium text-indigo-700 hover:underline" : "inline-flex items-center gap-1 rounded-md border border-dashed border-amber-300 bg-amber-50 px-2 py-0.5 text-xs text-amber-700 hover:bg-amber-100"}>
                {header.dueDate ? <>{dayText(header.dueDate)} <Icon name="edit" /></> : <><Icon name="calendar" /> {t("ใส่วันนัดส่ง", "Set due date")}</>}</button>
            ) : header.dueDate ? <div className="font-medium text-indigo-700">{dayText(header.dueDate)}</div> : <div className="text-amber-600">{t("ยังไม่ระบุ", "Not set")}</div>}</div>
          <div><div className="text-[11px] text-slate-400">{t("เลข PO ลูกค้า", "Customer PO")}</div><div className="text-slate-700">{header.poNo || "—"}</div></div>
          {!hidePrices && <div><div className="text-[11px] text-slate-400">{t("ยอดรวมทั้งสิ้น", "Grand total")}</div><div className="font-semibold tabular-nums text-slate-800">{formatMoney(totals.grand_total)}</div></div>}
          <div className="col-span-2"><div className="text-[11px] text-slate-400">{t("บริษัท", "Company")}</div><div className="text-slate-700">{header.companyName || "—"}</div></div>
          <div className="col-span-2"><div className="text-[11px] text-slate-400">{t("ผู้ขาย", "Salesperson")}</div><div className="text-slate-700">{header.salePerson || "—"}</div></div>
          <div className="col-span-2"><div className="text-[11px] text-slate-400">{t("รายการ · จำนวนรวม", "Lines · total qty")}</div>
            <div className="text-slate-700">{items.length} {t("รายการ", "lines")} · {num(items.reduce((s, l) => s + (Number(l.qty) || 0), 0))} {unitOne ? (items[0]?.unit || t("ชิ้น", "pcs")) : t("หน่วย", "units")}</div></div>
        </div>
      </div>

      {/* ความคืบหน้า 5 ขั้น — กดเพื่อกรอง */}
      {items.length > 0 && !cancelled && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>{t(`ความคืบหน้า ${items.length} รายการ — กดขั้นเพื่อกรองตาราง`, `Progress of ${items.length} lines — tap a stage to filter`)}</span>
            {filter !== null && <button type="button" onClick={() => setFilter(null)} className="text-blue-600 hover:underline">{t("ดูทั้งหมด", "Show all")}</button>}
          </div>
          <div className="mb-2.5 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
            {SO_LINE_STAGES.map((s) => counts[s.key] > 0 && (
              <span key={s.key} className={STAGE_TONE[s.key].bar} style={{ width: `${(counts[s.key] / items.length) * 100}%` }} title={`${stageLabel(s.key, t)} ${counts[s.key]}`} />
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {SO_LINE_STAGES.map((s) => (
              <button key={s.key} type="button" onClick={() => setFilter(filter === s.key ? null : s.key)}
                className={`rounded-lg border px-2.5 py-1.5 text-left transition ${filter === s.key ? "border-blue-500 ring-1 ring-blue-500" : "border-slate-200 hover:border-slate-300"} ${counts[s.key] === 0 ? "opacity-60" : ""}`}>
                <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] ${STAGE_TONE[s.key].chip}`}>{stageLabel(s.key, t)}</span>
                <div className="mt-0.5 text-lg font-semibold tabular-nums text-slate-800">{counts[s.key]}</div>
                {s.key === 4 && partShipped > 0 && <div className="text-[10px] text-slate-500">{t(`+ ส่งบางส่วนอีก ${partShipped}`, `+ ${partShipped} partly shipped`)}</div>}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ส่งของ / ใบขาย · ราคาว่าง · รวมมาจากใบอื่น */}
      {!cancelled && items.length > 0 && (onBill || leftQty > 0 || shippedQty > 0) && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-sm">
          <Icon name="truck" />
          <span className="text-slate-700">{t("ส่งแล้ว", "Shipped")} <b className="font-medium tabular-nums">{num(shippedQty)}</b> / {num(orderedQty)} · <span className={leftQty > 0 ? "font-medium text-amber-700" : "font-medium text-emerald-700"}>{leftQty > 0 ? t(`ค้างส่ง ${num(leftQty)}`, `${num(leftQty)} left to ship`) : t("ส่งครบแล้ว", "Fully shipped")}</span></span>
          {onBill && leftQty > 0 && (
            <button type="button" onClick={onBill} className="ml-auto h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700">
              <Icon name="receipt" /> {t("เปิดใบขาย (ส่งของ)", "Create invoice (ship)")}</button>
          )}
        </div>
      )}
      {!cancelled && zeroPrice > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Icon name="money" /><span>{t(`${zeroPrice} รายการยังไม่ใส่ราคา (ยอดรวมเลยต่ำกว่าจริง)`, `${zeroPrice} line(s) have no price (total is understated)`)}</span>
          {onFillPrices && <button type="button" onClick={onFillPrices} className="ml-auto h-8 rounded-lg border border-amber-300 bg-white px-3 text-xs text-amber-800 hover:bg-amber-100">{t("เติมจากราคาที่เคยขาย", "Fill from past prices")}</button>}
        </div>
      )}
      {mergedLines > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
          <Icon name="documents" /><span>{t(`${mergedLines} รายการรวมมาจากใบอื่น`, `${mergedLines} line(s) merged from other orders`)}</span>
          {onUnmerge && <button type="button" onClick={onUnmerge} className="ml-auto h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-100">{t("แยกคืนเป็นใบเดิม", "Split back")}</button>}
        </div>
      )}

      {/* สิ่งที่ค้าง */}
      {noMo.length > 0 && !cancelled && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <Icon name="warning" />
          <span>{t(`${noMo.length} รายการยังไม่ผูกใบสั่งผลิต`, `${noMo.length} line(s) have no production order`)}: <span className="font-mono text-xs">{noMo.slice(0, 6).map((l) => l.sku || l.product_name).join(", ")}{noMo.length > 6 ? ` +${noMo.length - 6}` : ""}</span></span>
          {canOpenMo && (
            <button type="button" onClick={onOpenMo} className="ml-auto h-8 rounded-lg bg-rose-600 px-3 text-xs font-medium text-white hover:bg-rose-700">{t("เปิด/ผูกใบสั่งผลิตให้", "Open/link production orders")}</button>
          )}
        </div>
      )}
      {qtyOff.length > 0 && !cancelled && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Icon name="warning" />
          <span>{t(`${qtyOff.length} รายการเปิดผลิตไม่ตรงกับที่ลูกค้าสั่ง`, `${qtyOff.length} line(s) produced ≠ ordered`)}: <span className="text-xs">{qtyOff.slice(0, 4).map((l) => `${l.sku || l.product_name} (${soLineQtyText(meta[l.tempId]!.progress!)})`).join(" · ")}{qtyOff.length > 4 ? ` +${qtyOff.length - 4}` : ""}</span></span>
        </div>
      )}
      {orphanMos.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {t("ใบผลิตที่ผูกใบนี้แต่ไม่ตรงรายการไหน", "Production orders linked here but matching no line")}: <span className="font-mono">{orphanMos.map((m) => `${m.mo_no} (${num(m.qty)})`).join(", ")}</span> — {t("เพิ่มรายการสินค้านี้ในใบ หรือย้ายใบผลิตไปใบสั่งขายที่ถูก", "add this product as a line, or move the production order to the right sales order")}
        </div>
      )}

      {/* รายการ */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
          <h3 className="text-sm font-semibold text-slate-800">{t("รายการสินค้า", "Items")} <span className="text-xs font-normal text-slate-400">({filter === null ? items.length : t(`${shown.length} จาก ${items.length}`, `${shown.length} of ${items.length}`)})</span></h3>
          {filter !== null && (
            <span className={`rounded-full px-2 py-0.5 text-[11px] ${STAGE_TONE[filter].chip}`}>{t("กรอง", "Filter")}: {stageLabel(filter, t)}
              <button type="button" onClick={() => setFilter(null)} className="ml-1 opacity-70 hover:opacity-100" aria-label={t("ล้างตัวกรอง", "Clear filter")}>×</button></span>
          )}
          {canDue && picked.size > 0 && (
            <span className="flex items-center gap-1.5">
              <button type="button" onClick={() => onSetDue!([...picked])} className="inline-flex h-7 items-center gap-1 rounded-md bg-blue-600 px-2.5 text-[11px] font-medium text-white hover:bg-blue-700"><Icon name="calendar" /> {t("ตั้งวันนัดส่ง", "Set due date")} ({picked.size})</button>
              <button type="button" onClick={() => setPicked(new Set())} className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-500 hover:bg-slate-50">{t("ล้างที่เลือก", "Clear selection")}</button>
            </span>
          )}
          {canDue && picked.size === 0 && <span className="text-[11px] text-slate-400">{t("ติ๊กรายการเพื่อตั้งวันนัดส่งแยก", "Tick lines to set their own due date")}</span>}
          <span className="ml-auto flex items-center gap-1.5">
            <label className="flex cursor-pointer items-center gap-1 text-[11px] text-slate-600">
              <input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} /> {t("จัดกลุ่มตามรุ่น", "Group by model")}
            </label>
            {grouped && <>
              <button type="button" onClick={() => setOpen(Object.fromEntries(groups.map((g) => [g.key, true])))}
                className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-600 hover:bg-slate-50">{t("กางทั้งหมด", "Expand all")}</button>
              <button type="button" onClick={() => setOpen(Object.fromEntries(groups.map((g) => [g.key, false])))}
                className="h-7 rounded-md border border-slate-200 bg-white px-2 text-[11px] text-slate-600 hover:bg-slate-50">{t("พับทั้งหมด", "Collapse all")}</button>
            </>}
          </span>
        </div>
        {items.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-400">{t("ยังไม่มีรายการ — กด “แก้ไขรายการ” เพื่อเพิ่ม", "No lines yet — press “Edit lines” to add")}</div>
        ) : shown.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-slate-400">{t("ไม่มีรายการในขั้นนี้", "No lines at this stage")} — <button type="button" onClick={() => setFilter(null)} className="text-blue-600 hover:underline">{t("ดูทั้งหมด", "Show all")}</button></div>
        ) : (
          <div className="overflow-x-auto">
            <table className={`w-full table-fixed ${hidePrices ? "min-w-[720px]" : "min-w-[940px]"}`}>
              {cols}
              <thead className="bg-white text-[11px] text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="py-1.5 pl-3 pr-1 text-center font-medium">#</th><th className="px-1 py-1.5 text-left font-medium">{t("รูป", "Image")}</th>
                  <th className="px-2 py-1.5 text-left font-medium">{t("สินค้า", "Product")}</th><th className="px-2 py-1.5 text-right font-medium">{t("จำนวน", "Qty")}</th>
                  <th className="px-2 py-1.5 text-right font-medium">{t("ส่งแล้ว", "Shipped")}</th>
                  {!hidePrices && <><th className="px-2 py-1.5 text-right font-medium">{t("ราคา/หน่วย", "Unit price")}</th><th className="px-2 py-1.5 text-right font-medium">{t("รวมก่อนภาษี", "Amount (ex. VAT)")}</th></>}
                  <th className="px-2 py-1.5 text-center font-medium">{t("นัดส่ง", "Due")}</th>
                  <th className="px-3 py-1.5 text-left font-medium">{t("สถานะ", "Status")}</th>
                </tr>
              </thead>
              {!grouped ? (
                <tbody className="divide-y divide-slate-100">{shown.map((l) => row(l))}</tbody>
              ) : groups.map((g) => {
                const opened = open[g.key] ?? (groups.length <= 3 || g.items.some((l) => !hasMo(l)));
                const minStage = Math.min(...g.items.map(stageOf)) as SoLineStage;
                return (
                  <tbody key={g.key || "_none"} className="divide-y divide-slate-100 border-t border-slate-100">
                    <tr className={`cursor-pointer hover:bg-slate-50 ${opened ? "bg-slate-50/70" : ""}`} onClick={() => setOpen((o) => ({ ...o, [g.key]: !opened }))}>
                      <td className="py-2 pl-3 text-center text-slate-400"><span className={`inline-block transition-transform ${opened ? "rotate-90" : ""}`}>›</span></td>
                      <td className="px-1 py-2"><HoverImage url={lineImage(g.items[0])} size={28} previewSize={240} alt={g.label} rounded="rounded" /></td>
                      <td className="min-w-0 px-2 py-2"><code className="mr-1.5 font-mono text-xs text-orange-700">{g.key || "—"}</code><span className="truncate text-sm text-slate-800">{g.label}</span>
                        <span className="ml-1.5 text-[11px] text-slate-400">{g.items.length} {t("แบบ", "variants")}</span></td>
                      <td className="px-2 py-2 text-right text-xs tabular-nums text-slate-500">{num(g.qty)}</td>
                      <td className="px-2 py-2 text-right text-xs tabular-nums text-slate-500">{num(g.items.reduce((s, l) => s + Math.min(meta[l.tempId]?.progress?.shipped ?? 0, Number(l.qty) || 0), 0))}</td>
                      {!hidePrices && <><td /><td className="px-2 py-2 text-right text-sm font-medium tabular-nums text-slate-800">{baht(g.total)}</td></>}
                      <td />
                      <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-[10px] ${STAGE_TONE[minStage].chip}`}>{t("ช้าสุด", "Slowest")}: {stageShort(minStage, t)}</span></td>
                    </tr>
                    {opened && g.items.map((l) => row(l, true))}
                  </tbody>
                );
              })}
            </table>
          </div>
        )}
      </section>

      <div className={`grid grid-cols-1 gap-3 ${hidePrices ? "" : "md:grid-cols-2"}`}>
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
          <div className="text-[11px] text-slate-400">{t("หมายเหตุ", "Note")}</div>
          <div className="whitespace-pre-wrap text-slate-700">{header.note || "—"}</div>
        </div>
        {!hidePrices && <SalesTotalsPreview result={totals} />}
      </div>
    </div>
  );
}

/** ช่องสถานะของรายการ: ขั้นงาน · ใบผลิต (+ใบที่แตก/เปิดเพิ่ม) · เปิดผลิต x/y (ขาด/เกิน) · ส่ง x/y */
function StatusCell({ stage, moNo, p, qty, cancelled }: { stage: SoLineStage; moNo: string | null; p: SoLineProgress | null; qty: number; cancelled: boolean }) {
  const t = useT();
  const nos = p?.mos.map((m) => m.mo_no) ?? (moNo ? [moNo] : []);
  const first = moNo && nos.includes(moNo) ? moNo : nos[0];
  const qst = p ? soLineQtyState(p) : "ok";
  const shipped = p?.shipped ?? 0;
  const pct = qty > 0 ? Math.min(100, Math.round((shipped / qty) * 100)) : 0;
  return (
    <div className="leading-tight">
      {!cancelled && <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] ${STAGE_TONE[stage].chip}`}>{stageLabel(stage, t)}</span>}
      {first ? (
        <div className="mt-0.5 text-[10px] text-slate-500" title={nos.join(", ")}>
          <span className="font-mono text-emerald-700">{first}</span>
          {nos.length > 1 && <span className="ml-1 rounded bg-emerald-50 px-1 text-emerald-700">+{nos.length - 1} {t("ใบ", "more")}</span>}
          {p && (qst === "under" || qst === "over") && <span className={`ml-1 ${qst === "under" ? "text-amber-700" : "text-rose-700"}`}>{soLineQtyText(p)}</span>}
        </div>
      ) : !cancelled && <div className="mt-0.5 text-[10px] text-rose-600">{t("ยังไม่มีใบผลิต", "No production order")}</div>}
      {shipped > 0 && (
        <div className="mt-1">
          <div className="text-[10px] text-slate-500">{t("ส่ง", "Shipped")} {num(shipped)}/{num(qty)}</div>
          <div className="mt-0.5 h-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
        </div>
      )}
    </div>
  );
}
