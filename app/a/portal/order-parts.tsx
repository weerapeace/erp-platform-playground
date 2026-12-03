"use client";
// พอร์ทัลลูกค้า — ส่วน "สั่งของ" · ชิ้นส่วนหน้าจอ (ตารางสินค้า · การ์ดมือถือ · ปุ่มจำนวน · ตะกร้า · ใบที่ส่งแล้ว · สั่งซ้ำ)
// หน้าหลัก ./order.tsx · กติกา lib/customer-portal/order-rules.ts
import { useState } from "react";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { DateInput } from "@/components/date-input";
import type { OrderCatalogItem } from "@/lib/customer-portal/order-catalog";
import type { PortalOrderView, ReorderSource } from "@/lib/customer-portal/order-server";
import { PORTAL_ORDER_STATUS_TONE, QTY_STEP_DOWN, QTY_STEP_UP, cartTotal, sortCatalog, stepQty, typedQty, type SortKey } from "@/lib/customer-portal/order-rules";

export const baht = (v: number | null | undefined) => (v == null ? "สอบถามราคา" : `฿${Number(v).toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);
const fmtDay = (iso: string | null) => {
  if (!iso) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return y ? new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "";
};

/* ── รูปย่อ ── */
export function Thumb({ url, size = 44 }: { url: string | null; size?: number }) {
  return url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={url} alt="" loading="lazy" style={{ width: size, height: size }} className="shrink-0 rounded-lg bg-slate-100 object-cover" />
    : <div style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-300"><Icon name="image" size={18} /></div>;
}

/* ── ปุ่มจำนวน: + ทีละ 20 · − ทีละ 10 · พิมพ์เองได้ ── */
export function QtyStepper({ value, onChange }: { value: number; onChange: (q: number) => void }) {
  if (!value) {
    return (
      <button type="button" onClick={() => onChange(stepQty(0, 1))}
        className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-700 active:scale-95">
        <Icon name="add" size={14} /> ใส่ตะกร้า
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <button type="button" aria-label={`ลด ${QTY_STEP_DOWN}`} onClick={() => onChange(stepQty(value, -1))}
        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 active:scale-95">−{QTY_STEP_DOWN}</button>
      <input inputMode="numeric" aria-label="จำนวน" value={value} onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => onChange(typedQty(e.target.value.replace(/[^\d]/g, "")))}
        className="h-8 w-14 rounded-lg border border-slate-200 text-center text-sm font-semibold text-slate-800" />
      <button type="button" aria-label={`เพิ่ม ${QTY_STEP_UP}`} onClick={() => onChange(stepQty(value, 1))}
        className="h-8 rounded-lg border border-emerald-300 bg-emerald-50 px-2 text-xs font-medium text-emerald-700 active:scale-95">+{QTY_STEP_UP}</button>
    </span>
  );
}

/* ── รหัสของคุณ (โชว์แทน SKU · แตะดินสอแก้ได้) ── */
export function CodeCell({ item, readOnly, onSave }: { item: OrderCatalogItem; readOnly: boolean; onSave: (code: string) => Promise<void> }) {
  const [edit, setEdit] = useState(false);
  const [text, setText] = useState(item.my_code ?? "");
  const [busy, setBusy] = useState(false);
  if (edit) {
    return (
      <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); setBusy(true); void onSave(text).finally(() => { setBusy(false); setEdit(false); }); }}>
        <input autoFocus value={text} maxLength={60} onChange={(e) => setText(e.target.value)} placeholder="รหัสของคุณ" className="h-7 w-24 min-w-0 rounded-md border border-slate-300 px-1.5 text-xs" />
        <button type="submit" disabled={busy} aria-label="บันทึกรหัส" className="h-7 rounded-md bg-emerald-600 px-1.5 text-white"><Icon name="done" size={13} /></button>
        <button type="button" aria-label="ยกเลิก" onClick={() => { setText(item.my_code ?? ""); setEdit(false); }} className="h-7 rounded-md border border-slate-200 px-1.5 text-slate-500"><Icon name="cancel" size={13} /></button>
      </form>
    );
  }
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1 font-semibold text-slate-800">
        <span className="truncate">{item.code}</span>
        {!readOnly && (
          <button type="button" onClick={() => setEdit(true)} aria-label="แก้รหัสของคุณ" title="ตั้ง/แก้รหัสของคุณ" className="shrink-0 text-slate-400 hover:text-emerald-600">
            <Icon name="edit" size={13} />
          </button>
        )}
      </div>
      <div className="truncate text-[11px] text-slate-400">{item.my_code ? item.sku : "ยังไม่ตั้งรหัสของคุณ"}</div>
    </div>
  );
}

type Cart = Record<string, number>;

/* ── ตารางสินค้า (PC) ── */
export function CatalogTable({ rows, cart, setQty, readOnly, showPrice, sort, setSort, onSaveCode }: {
  rows: OrderCatalogItem[]; cart: Cart; setQty: (id: string, q: number) => void; readOnly: boolean; showPrice: boolean;
  sort: { key: SortKey; dir: 1 | -1 }; setSort: (s: { key: SortKey; dir: 1 | -1 }) => void; onSaveCode: (item: OrderCatalogItem, code: string) => Promise<void>;
}) {
  const head = (key: SortKey, label: string, cls = "") => (
    <th className={`px-2 py-2 text-left text-xs font-medium text-slate-500 ${cls}`}>
      <button type="button" onClick={() => setSort({ key, dir: sort.key === key ? (sort.dir === 1 ? -1 : 1) : 1 })} className="inline-flex items-center gap-0.5 hover:text-slate-800">
        {label}{sort.key === key && <Icon name={sort.dir === 1 ? "chevron-up" : "chevron-down"} size={12} />}
      </button>
    </th>
  );
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <table className="w-full table-fixed text-sm">
        <colgroup><col style={{ width: 56 }} /><col style={{ width: "24%" }} /><col /><col style={{ width: 88 }} />{!readOnly && <col style={{ width: 150 }} />}</colgroup>
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr><th />{head("code", "รหัสของคุณ")}{head("name", "ชื่อสินค้า")}{showPrice ? head("price", "ราคา") : <th />}{!readOnly && head("new", "จำนวน")}</tr>
        </thead>
        <tbody>
          {rows.map((it) => (
            <tr key={it.id} className={`border-b border-slate-100 last:border-0 ${cart[it.id] ? "bg-emerald-50/40" : ""}`}>
              <td className="px-2 py-1.5"><Thumb url={it.image_url} size={40} /></td>
              <td className="px-2 py-1.5"><CodeCell item={it} readOnly={readOnly} onSave={(c) => onSaveCode(it, c)} /></td>
              <td className="px-2 py-1.5">
                <div className="truncate text-slate-800">{it.name}</div>
                <div className="flex items-center gap-1 text-[11px] text-slate-400">{it.color}{it.is_new && <ToneChip tone="success" size="xs">ใหม่</ToneChip>}</div>
              </td>
              <td className="px-2 py-1.5 text-xs text-slate-700">{showPrice ? <span className={it.price == null ? "text-slate-400" : ""}>{baht(it.price)}</span> : null}</td>
              {!readOnly && <td className="px-2 py-1.5"><QtyStepper value={cart[it.id] ?? 0} onChange={(q) => setQty(it.id, q)} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ── การ์ดสินค้า (มือถือ) ── */
export function CatalogCards({ rows, cart, setQty, readOnly, showPrice, onSaveCode }: {
  rows: OrderCatalogItem[]; cart: Cart; setQty: (id: string, q: number) => void; readOnly: boolean; showPrice: boolean; onSaveCode: (item: OrderCatalogItem, code: string) => Promise<void>;
}) {
  return (
    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
      {rows.map((it) => (
        <div key={it.id} className={`flex gap-2.5 p-2.5 ${cart[it.id] ? "bg-emerald-50/40" : ""}`}>
          <Thumb url={it.image_url} size={56} />
          <div className="min-w-0 flex-1 text-sm">
            <CodeCell item={it} readOnly={readOnly} onSave={(c) => onSaveCode(it, c)} />
            <div className="flex items-center gap-1 truncate text-slate-700">{it.name}{it.is_new && <ToneChip tone="success" size="xs">ใหม่</ToneChip>}</div>
            <div className="mt-1 flex flex-wrap items-center justify-between gap-1">
              <span className={`text-xs ${it.price == null ? "text-slate-400" : "text-slate-700"}`}>{showPrice ? baht(it.price) : ""}</span>
              {!readOnly && <QtyStepper value={cart[it.id] ?? 0} onChange={(q) => setQty(it.id, q)} />}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── ตะกร้า ── */
export function CartPanel({ items, cart, setQty, monthLabel, date, setDate, note, setNote, showPrice, busy, editingNo, onSubmit, onClose, onCancelEdit, onChangeMonth }: {
  items: OrderCatalogItem[]; cart: Cart; setQty: (id: string, q: number) => void; monthLabel: string;
  date: string; setDate: (v: string) => void; note: string; setNote: (v: string) => void; showPrice: boolean; busy: boolean;
  editingNo: string | null; onSubmit: () => void; onClose?: () => void; onCancelEdit: () => void; onChangeMonth: () => void;
}) {
  const lines = items.filter((i) => (cart[i.id] ?? 0) > 0);
  const total = cartTotal(lines.map((i) => ({ qty: cart[i.id], unit_price: i.price })));
  const noPrice = lines.some((i) => i.price == null);
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold text-slate-800">{editingNo ? `แก้ใบ ${editingNo}` : "ตะกร้า"} · {lines.length} รายการ</div>
        {onClose && <button type="button" onClick={onClose} aria-label="ปิดตะกร้า" className="rounded-md p-1 text-slate-400 hover:bg-slate-100"><Icon name="cancel" size={16} /></button>}
      </div>
      <button type="button" onClick={onChangeMonth} className="flex w-full items-center gap-1.5 rounded-lg bg-sky-50 px-2 py-1.5 text-xs text-sky-800">
        <Icon name="calendar" size={14} /> อยากได้ของเดือน <b>{monthLabel}</b> <Icon name="edit" size={12} className="ml-auto" />
      </button>
      {lines.length === 0 ? <p className="py-4 text-center text-xs text-slate-400">ยังไม่มีของในตะกร้า — กด "ใส่ตะกร้า" ที่สินค้า</p> : (
        <div className="max-h-[42vh] divide-y divide-slate-100 overflow-y-auto">
          {lines.map((i) => (
            <div key={i.id} className="flex items-start gap-2 py-1.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-slate-800">{i.code}</div>
                <div className="truncate text-[11px] text-slate-500">{i.name}</div>
                <div className="mt-1"><QtyStepper value={cart[i.id]} onChange={(q) => setQty(i.id, q)} /></div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <button type="button" onClick={() => setQty(i.id, 0)} aria-label="เอาออกจากตะกร้า" className="rounded p-1 text-rose-500 hover:bg-rose-50"><Icon name="delete" size={14} /></button>
                {showPrice && <span className="text-[11px] text-slate-500">{i.price == null ? "สอบถาม" : baht(i.price * cart[i.id])}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      <label className="block text-[11px] text-slate-500">ระบุวันเพิ่ม (ไม่บังคับ)
        <DateInput value={date} onChange={setDate} quick={false} className="mt-0.5 h-8 w-full text-sm" />
      </label>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder="โน้ตถึงพนักงาน (ไม่บังคับ)"
        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
      {showPrice && (
        <div className="flex items-baseline justify-between">
          <span className="text-slate-500">รวม{noPrice ? " (ไม่รวมตัวที่สอบถามราคา)" : ""}</span>
          <b className="text-base text-slate-900">{baht(total)}</b>
        </div>
      )}
      <button type="button" disabled={busy || lines.length === 0} onClick={onSubmit}
        className="h-10 w-full rounded-xl bg-emerald-600 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? "กำลังส่ง…" : editingNo ? "บันทึกการแก้ไข" : "ส่งให้พนักงานยืนยัน"}
      </button>
      {editingNo && <button type="button" onClick={onCancelEdit} className="h-8 w-full rounded-lg text-xs text-slate-500 hover:bg-slate-50">ยกเลิกการแก้ไข</button>}
      <p className="text-[11px] text-slate-400">ส่งแล้วยังแก้/ยกเลิกได้ จนกว่าพนักงานจะยืนยัน</p>
    </div>
  );
}

/* ── ใบที่ส่งแล้ว ── */
export function OrderCards({ orders, readOnly, showPrice, onEdit, onCancel, onRestore }: {
  orders: PortalOrderView[]; readOnly: boolean; showPrice: boolean;
  onEdit: (o: PortalOrderView) => void; onCancel: (o: PortalOrderView) => void; onRestore: (o: PortalOrderView) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (!orders.length) return <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-400">ยังไม่มีใบที่ส่ง — เลือกสินค้าแล้วกด "ส่งให้พนักงานยืนยัน"</p>;
  return (
    <div className="space-y-2">
      {orders.map((o) => {
        const pcs = o.lines.reduce((s, l) => s + l.qty, 0);
        return (
          <div key={o.id} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
            <button type="button" onClick={() => setOpen(open === o.id ? null : o.id)} className="flex w-full items-start justify-between gap-2 text-left">
              <div className="min-w-0">
                <div className="font-semibold text-slate-800">{o.order_no}</div>
                <div className="text-xs text-slate-500">อยากได้ {o.want_month_label}{o.want_date ? ` · ${fmtDay(o.want_date)}` : ""} · {o.lines.length} รายการ · {pcs.toLocaleString("th-TH")} ชิ้น{showPrice && o.total ? ` · ${baht(o.total)}` : ""}</div>
              </div>
              <ToneChip tone={PORTAL_ORDER_STATUS_TONE[o.status]} size="xs">{o.status === "confirmed" && o.so_order_no ? `ยืนยันแล้ว · ${o.so_order_no}` : o.status_text}</ToneChip>
            </button>
            {o.status === "rejected" && o.reject_reason && <p className="mt-1 rounded-md bg-rose-50 px-2 py-1 text-xs text-rose-700">เหตุผล: {o.reject_reason}</p>}
            {o.status === "confirmed" && <p className="mt-1 text-xs text-slate-500">ดูความคืบหน้าได้ที่แท็บ "สถานะ"</p>}
            {open === o.id && (
              <div className="mt-2 divide-y divide-slate-100 border-t border-slate-100 text-xs">
                {o.lines.map((l, i) => (
                  <div key={i} className="flex justify-between gap-2 py-1"><span className="min-w-0 truncate"><b className="text-slate-700">{l.code}</b> {l.name}</span><span className="shrink-0">{l.qty.toLocaleString("th-TH")}{showPrice && l.unit_price != null ? ` × ${baht(l.unit_price)}` : ""}</span></div>
                ))}
                {o.note && <div className="py-1 text-slate-500">โน้ต: {o.note}</div>}
              </div>
            )}
            {!readOnly && (o.can_edit || o.can_restore) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {o.can_edit && <button type="button" onClick={() => onEdit(o)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700"><Icon name="edit" size={13} /> แก้รายการ</button>}
                {o.can_edit && <button type="button" onClick={() => onCancel(o)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 px-2.5 text-xs text-rose-600"><Icon name="cancel" size={13} /> ยกเลิกใบ</button>}
                {o.can_restore && <button type="button" onClick={() => onRestore(o)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-700"><Icon name="back" size={13} /> เอากลับมา</button>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ── สั่งซ้ำจากใบสั่งขายเก่า ── */
export function ReorderList({ history, readOnly, onReorder }: { history: ReorderSource[]; readOnly: boolean; onReorder: (h: ReorderSource) => void }) {
  if (!history.length) return <p className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center text-sm text-slate-400">ยังไม่มีใบสั่งขายเก่าที่มีสินค้าแบรนด์ของร้าน</p>;
  return (
    <div className="space-y-2">
      {history.map((h) => (
        <div key={h.order_no} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <div className="min-w-0">
            <div className="font-semibold text-slate-800">{h.order_no}</div>
            <div className="truncate text-xs text-slate-500">{fmtDay(h.order_date)} · {h.lines.length} รายการ · {h.lines.slice(0, 3).map((l) => l.code).join(", ")}{h.lines.length > 3 ? " …" : ""}</div>
          </div>
          {!readOnly && <button type="button" onClick={() => onReorder(h)} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 text-xs font-medium text-emerald-700"><Icon name="refresh" size={14} /> สั่งซ้ำ</button>}
        </div>
      ))}
      <p className="text-[11px] text-slate-400">กด "สั่งซ้ำ" = ใส่ตะกร้าตามจำนวนเดิม แล้วแก้ได้ก่อนส่ง</p>
    </div>
  );
}

export { sortCatalog };
