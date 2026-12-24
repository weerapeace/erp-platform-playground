"use client";

/**
 * คอลัมน์ตาราง "บันทึกในรอบนี้" + "ต้องเติม" ของหน้านับสต๊อก (ตารางกลาง MiniTable · สเปก E4 · เจ้าของเลือก 2026-12-09)
 *   คอลัมน์: รูป · SKU · ชื่อ · ชั้น · ประเภท · ร้านค้า · ราคาซื้อ (เฉพาะสิทธิ์ products.cost.view) · หน่วย · นับ · ผลต่าง (+ ต้องเติม: ขาดอะไร)
 *   เลือกโชว์คอลัมน์ได้ จำต่อผู้ใช้ (useColumnPrefs) · ปุ่มแถวเป็นไอคอน (พิมพ์ฉลาก · แก้ไข · นับซ้ำเมื่อต่างเกินเกณฑ์)
 */
import { Icon } from "@/components/icon";
import { isGroupCode } from "@/lib/warehouse-layout";
import { tr } from "@/lib/lang";
import type { MiniColumn } from "@/components/mini-table";
import type { CountLine } from "@/app/api/inventory/count/route";
import { FILL_FIELD_LABEL, type FillField } from "@/lib/stock-count-fill-rules";
import { binLabel } from "./count-helpers";
import { fmtQty, r2img } from "./count-edit-api";

export type CountTableRow = {
  id: string;
  itemKey: string;
  line: CountLine | null;
  kind: "sku" | "new";
  code: string; name: string; imageKey: string | null;
  bins: string[];
  type: string; supplier: string; buyPrice: number | null; buyCur: string | null; uom: string;
  /** ของดี (counted_qty) · เสีย · ตัวอย่าง — นับทั้งหมด = 3 ตัวรวมกัน */
  counted: number; damaged: number; sample: number; diff: number | null; big: boolean;
  gaps: { required: FillField[]; recommended: FillField[] };
  parentCode: string | null; parentWaiting: boolean; pendingMaster: boolean;
  noteTags: string[]; noteText: string;
  labelReady: boolean; productId: string | null;
};

const iconBtn = "grid h-9 w-9 shrink-0 place-items-center sm:h-7 sm:w-7 rounded-md text-slate-500 hover:bg-slate-100 hover:text-blue-700 disabled:opacity-40";

export function countColumns(o: {
  mode: "saved" | "fill";
  canCost: boolean;
  locked: boolean;
  onPrint: (r: CountTableRow) => void;
  onEdit: (r: CountTableRow) => void;
  onRecount?: (r: CountTableRow) => void;
  onFix?: (r: CountTableRow) => void;
  /** ลบยอดนับ (ถามก่อน · ย้อนได้) */
  onDelete?: (r: CountTableRow) => void;
}): MiniColumn<CountTableRow>[] {
  const cols: MiniColumn<CountTableRow>[] = [
    { key: "img", header: "", label: "รูป", width: "2.75rem", locked: true, noExport: true,
      cell: (r) => <span className="block h-9 w-9 overflow-hidden rounded bg-slate-100">{r.imageKey && <img src={r2img(r.imageKey, 80)} alt="" className="h-full w-full object-cover" loading="lazy" />}</span> },
    { key: "code", header: "SKU", width: "8.5rem", locked: true, sortValue: (r) => r.code, exportValue: (r) => r.code,
      cell: (r) => <span className="font-mono text-xs text-slate-700">{r.code}{r.kind === "new" && <span className="ml-1 rounded bg-amber-50 px-1 font-sans text-[10px] text-amber-700">ใหม่</span>}</span> },
    { key: "name", header: "ชื่อ", width: "minmax(10rem,2fr)", sortValue: (r) => r.name, exportValue: (r) => r.name,
      cell: (r) => (
        <div className="min-w-0">
          <div className="truncate text-sm text-slate-800">{r.name || "—"}</div>
          {(r.noteTags.length > 0 || r.parentCode || r.pendingMaster || r.noteText) && (
            <div className="mt-0.5 flex flex-wrap gap-1 text-[10px]">
              {r.noteTags.map((t) => <span key={t} className="rounded bg-amber-50 px-1 text-amber-800">{t}</span>)}
              {r.parentCode && <span className="rounded bg-violet-50 px-1 text-violet-700" title={r.parentWaiting ? "จำไว้ ผูกตอนได้ SKU จริง" : "Parent SKU"}>{r.parentCode}{r.parentWaiting ? " (รอ)" : ""}</span>}
              {r.pendingMaster && <span className="rounded bg-blue-50 px-1 text-blue-700">แก้ในรอบ · รออัปเดต SKU หลัก</span>}
              {r.noteText && <span className="truncate text-slate-400">{r.noteText}</span>}
            </div>
          )}
        </div>
      ) },
    { key: "bin", header: "ชั้น", width: "8rem", sortValue: (r) => r.bins.join(","), exportValue: (r) => r.bins.map(binLabel).join(", "),
      cell: (r) => <span className="flex min-w-0 items-center gap-1" title={r.bins.map(binLabel).join(", ")}>
        <span className="truncate font-mono text-xs text-slate-600">{r.bins.length > 1 ? `${binLabel(r.bins[0])} +${r.bins.length - 1}` : binLabel(r.bins[0])}</span>
        {r.bins.some(isGroupCode) && <span className="shrink-0 rounded bg-amber-50 px-1 text-[10px] text-amber-800">{tr("ยังไม่ระบุช่อง", "No bin yet")}</span>}
      </span> },
    { key: "type", header: "ประเภท", width: "7rem", defaultHidden: true, sortValue: (r) => r.type, exportValue: (r) => r.type, cell: (r) => <span className="truncate text-xs text-slate-600">{r.type || "—"}</span> },
    { key: "supplier", header: "ร้านค้า", width: "8rem", defaultHidden: true, sortValue: (r) => r.supplier, exportValue: (r) => r.supplier, cell: (r) => <span className="truncate text-xs text-slate-600">{r.supplier || "—"}</span> },
    ...(o.canCost ? [{ key: "buy", header: "ราคาซื้อ", width: "6rem", align: "right" as const, defaultHidden: true, exportPermission: "products.cost.view",
      sortValue: (r: CountTableRow) => r.buyPrice ?? -1, exportValue: (r: CountTableRow) => r.buyPrice,
      cell: (r: CountTableRow) => <span className="text-xs tabular-nums text-slate-600">{r.buyPrice == null ? "—" : `${r.buyCur === "CNY" ? "¥" : "฿"}${fmtQty(r.buyPrice)}`}</span> }] : []),
    { key: "uom", header: "หน่วย", width: "4.5rem", defaultHidden: true, sortValue: (r) => r.uom, exportValue: (r) => r.uom, cell: (r) => <span className="text-xs text-slate-600">{r.uom || "—"}</span> },
    { key: "counted", header: tr("นับทั้งหมด", "Total counted"), width: "6.5rem", align: "right", sortValue: (r) => r.counted + r.damaged + r.sample, exportValue: (r) => r.counted + r.damaged + r.sample,
      cell: (r) => (
        <span className="inline-flex flex-col items-end leading-tight">
          <span className="text-base font-semibold tabular-nums text-slate-800">{fmtQty(r.counted + r.damaged + r.sample)}</span>
          {r.damaged + r.sample > 0 && <span className="whitespace-nowrap text-[10px] text-slate-500">{tr("ดี", "good")} {fmtQty(r.counted)}{r.damaged > 0 ? ` · ${tr("เสีย", "dmg")} ${fmtQty(r.damaged)}` : ""}{r.sample > 0 ? ` · ${tr("ตย.", "smp")} ${fmtQty(r.sample)}` : ""}</span>}
        </span>
      ) },
    { key: "good", header: tr("ของดี", "Good"), width: "4.5rem", align: "right", defaultHidden: true, sortValue: (r) => r.counted, exportValue: (r) => r.counted,
      cell: (r) => <span className="text-xs tabular-nums text-slate-600">{fmtQty(r.counted)}</span> },
    { key: "damaged", header: tr("ของเสีย", "Damaged"), width: "4.5rem", align: "right", defaultHidden: true, sortValue: (r) => r.damaged, exportValue: (r) => r.damaged,
      cell: (r) => <span className="text-xs tabular-nums text-slate-600">{r.damaged ? fmtQty(r.damaged) : "—"}</span> },
    { key: "sample", header: tr("ตัวอย่าง", "Samples"), width: "4.5rem", align: "right", defaultHidden: true, sortValue: (r) => r.sample, exportValue: (r) => r.sample,
      cell: (r) => <span className="text-xs tabular-nums text-slate-600">{r.sample ? fmtQty(r.sample) : "—"}</span> },
    { key: "diff", header: "ผลต่าง", width: "5.5rem", align: "right", sortValue: (r) => r.diff ?? 0, exportValue: (r) => r.diff,
      cell: (r) => r.diff == null ? <span className="text-xs text-slate-300">—</span> : (
        <span className="inline-flex flex-col items-end leading-tight">
          <span className={`text-xs tabular-nums ${r.diff === 0 ? "text-slate-400" : r.diff > 0 ? "text-emerald-600" : "text-red-600"}`}>{r.diff > 0 ? `+${fmtQty(r.diff)}` : fmtQty(r.diff)}</span>
          {r.big && <span className="rounded border border-amber-300 bg-amber-50 px-1 text-[9px] text-amber-800" title="ต่างเกินเกณฑ์ — นับซ้ำได้ ไม่บังคับ">เกินเกณฑ์</span>}
        </span>
      ) },
  ];
  if (o.mode === "fill") {
    cols.push({ key: "gaps", header: "ขาดอะไร", width: "minmax(8rem,1.2fr)", locked: true, sortValue: (r) => r.gaps.required.length * 10 + r.gaps.recommended.length,
      exportValue: (r) => [...r.gaps.required, ...r.gaps.recommended].map((f) => FILL_FIELD_LABEL[f]).join(", "),
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          {r.gaps.required.map((f) => <span key={f} className="rounded border border-red-200 bg-red-50 px-1.5 text-[11px] text-red-700">{FILL_FIELD_LABEL[f]}</span>)}
          {r.gaps.recommended.map((f) => <span key={f} className="rounded border border-amber-200 bg-amber-50 px-1.5 text-[11px] text-amber-800">{FILL_FIELD_LABEL[f]}</span>)}
        </div>
      ) });
  }
  cols.push({ key: "act", header: "", label: "ปุ่ม", width: o.mode === "fill" ? "6.5rem" : "9.5rem", locked: true, align: "right", noExport: true,
    cell: (r) => (
      <div className="flex items-center justify-end gap-0.5" onClick={(e) => e.stopPropagation()}>
        {o.mode === "fill" && o.onFix && !o.locked && (
          <button type="button" onClick={() => o.onFix?.(r)} className="h-7 rounded-md border border-blue-200 bg-blue-50 px-2 text-xs font-medium text-blue-700 hover:bg-blue-100">เติม</button>
        )}
        {o.mode === "saved" && r.big && o.onRecount && !o.locked && (
          <button type="button" onClick={() => o.onRecount?.(r)} title="นับซ้ำ (ไม่บังคับ) — เปิดช่องนี้ให้นับใหม่" aria-label="นับซ้ำ" className={iconBtn}><Icon name="repeat" /></button>
        )}
        <button type="button" onClick={() => o.onPrint(r)} title={r.labelReady ? tr("พิมพ์ฉลาก (จำนวนดวงตามตัวเลือกด้านบน · แก้ได้บนหน้าพิมพ์)", "Print label (count per the option above · editable on the print page)") : tr("พิมพ์ป้ายรหัสชั่วคราว (ยังไม่มี SKU จริง)", "Print temp-code label (no real SKU yet)")} aria-label={tr("พิมพ์ฉลาก", "Print label")} className={iconBtn}><Icon name="printer" /></button>
        {o.mode === "saved" && <button type="button" onClick={() => o.onEdit(r)} title={o.locked ? "ดู" : "แก้ไข"} aria-label={o.locked ? "ดู" : "แก้ไข"} className={iconBtn}><Icon name={o.locked ? "eye" : "pencil"} /></button>}
        {o.mode === "saved" && o.onDelete && !o.locked && (
          <button type="button" onClick={() => o.onDelete?.(r)} title={tr("ลบยอดนับ (ย้อนกลับได้)", "Delete count (can be undone)")} aria-label={tr("ลบยอดนับ", "Delete count")} className={`${iconBtn} hover:!text-red-600`}><Icon name="trash" /></button>
        )}
      </div>
    ) });
  return cols;
}
