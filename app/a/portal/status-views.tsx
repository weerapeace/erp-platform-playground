"use client";
// พอร์ทัลลูกค้า ส่วน "สถานะงาน" — 3 มุมมอง (การ์ด · ตาราง · ปฏิทิน) · กติกา lib/customer-portal/status-rules
// อ่านอย่างเดียว ไม่มีปุ่มทำรายการ · ไม่มีราคา
import { useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ToneChip } from "@/components/tone-chip";
import { DocCalendar, type CalDoc } from "@/components/doc-calendar";
import { STATUS_BUCKET_TONE, type PortalStatusLine } from "@/lib/customer-portal/status-rules";

export const fmtQty = (v: number) => v.toLocaleString("th-TH", { maximumFractionDigits: 2 });
export const fmtDate = (d: string | null, long = false) =>
  d ? new Date(`${d.slice(0, 10)}T00:00:00+07:00`).toLocaleDateString("th-TH", long ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "2-digit" }) : "-";
/** สีจุดในปฏิทิน (ตรงกับโทน lib/tone) */
const DOT: Record<PortalStatusLine["bucket"], string> = { producing: "#3b82f6", waiting_mat: "#e11d48", ready: "#f59e0b", shipped: "#10b981" };

function Thumb({ url, size = "h-12 w-12" }: { url: string | null; size?: string }) {
  return url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={url} alt="" loading="lazy" className={`${size} shrink-0 rounded-lg bg-slate-100 object-cover`} />
    : <div className={`${size} flex shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400`}><Icon name="package" /></div>;
}

export function StageChip({ l }: { l: PortalStatusLine }) {
  return <ToneChip tone={STATUS_BUCKET_TONE[l.bucket]}>{l.stage_text}</ToneChip>;
}

function ShipBar({ l }: { l: PortalStatusLine }) {
  const pct = l.qty > 0 ? Math.min(100, Math.round((l.shipped_qty / l.qty) * 100)) : 0;
  return (
    <div className="mt-1.5 flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
      <span className="shrink-0 text-[11px] text-slate-500">ส่งแล้ว {fmtQty(l.shipped_qty)}/{fmtQty(l.qty)}</span>
    </div>
  );
}

function DueText({ l }: { l: PortalStatusLine }) {
  if (!l.due_date) return <span className="text-slate-400">ยังไม่กำหนดวันนัด</span>;
  return (
    <span className={l.late ? "text-rose-600" : ""}>
      นัดส่ง {l.due_approx ? "~" : ""}{fmtDate(l.due_date)}
      {l.late && <ToneChip tone="danger" size="xs" className="ml-1">เลยนัด</ToneChip>}
    </span>
  );
}

function LineRow({ l, showOrder }: { l: PortalStatusLine; showOrder?: boolean }) {
  return (
    <div className="flex gap-2.5 py-2.5">
      <Thumb url={l.image_url} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 text-sm text-slate-800"><div className="line-clamp-2">{l.product}</div>{l.sku && <div className="text-[11px] text-slate-400">{l.sku}</div>}</div>
          <StageChip l={l} />
        </div>
        <div className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-xs text-slate-600">
          <span>{showOrder ? `${l.order_no} · ` : ""}สั่ง {fmtQty(l.qty)} {l.unit}</span>
          <DueText l={l} />
        </div>
        {l.material_eta && <div className="text-[11px] text-slate-500">คาดว่าวัตถุดิบเข้า {fmtDate(l.material_eta, true)}</div>}
        <ShipBar l={l} />
      </div>
    </div>
  );
}

/** การ์ด: จัดตามใบสั่งขาย (ใบละการ์ด · PC 2 คอลัมน์) */
export function StatusCards({ lines }: { lines: PortalStatusLine[] }) {
  const orders = useMemo(() => {
    const m = new Map<string, PortalStatusLine[]>();
    for (const l of lines) (m.get(l.order_id) ?? m.set(l.order_id, []).get(l.order_id)!).push(l);
    return [...m.values()];
  }, [lines]);
  return (
    <div className="grid gap-2 md:grid-cols-2">
      {orders.map((ls) => (
        <article key={ls[0].order_id} className="rounded-2xl border border-slate-200 bg-white px-3 pt-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <div className="min-w-0 truncate text-sm font-semibold text-slate-800">{ls[0].order_no}{ls[0].customer_po_no && <span className="font-normal text-slate-500"> · PO {ls[0].customer_po_no}</span>}</div>
            {ls[0].order_date && <span className="shrink-0 text-[11px] text-slate-400">สั่ง {fmtDate(ls[0].order_date)}</span>}
          </div>
          <div className="divide-y divide-slate-100">{ls.map((l) => <LineRow key={l.id} l={l} />)}</div>
        </article>
      ))}
    </div>
  );
}

/** ตาราง: PC 6 คอลัมน์ · มือถือ 3 คอลัมน์ (แตะแถวดูเลขใบ/วันนัด) */
export function StatusTable({ lines }: { lines: PortalStatusLine[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <table className="w-full table-fixed text-xs">
        <thead className="bg-slate-50 text-left text-slate-500">
          <tr>
            <th className="w-[46%] px-2 py-2 font-medium md:w-[32%]">สินค้า</th>
            <th className="hidden w-[16%] px-2 py-2 font-medium md:table-cell">ใบสั่ง</th>
            <th className="hidden w-[14%] px-2 py-2 font-medium md:table-cell">นัดส่ง</th>
            <th className="w-[22%] px-2 py-2 font-medium md:w-[13%]">ส่งแล้ว</th>
            <th className="w-[32%] px-2 py-2 font-medium md:w-[25%]">สถานะ</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lines.map((l) => (
            <tr key={l.id} onClick={() => setOpen(open === l.id ? null : l.id)} className="cursor-pointer align-top md:cursor-default">
              <td className="px-2 py-2">
                <div className="flex items-center gap-2">
                  <Thumb url={l.image_url} size="h-8 w-8" />
                  <div className="min-w-0"><div className="truncate text-slate-800">{l.product}</div>{l.sku && <div className="truncate text-[10px] text-slate-400">{l.sku}</div>}</div>
                </div>
                {open === l.id && (
                  <div className="mt-1 space-y-0.5 text-[11px] text-slate-500 md:hidden">
                    <div>{l.order_no}{l.customer_po_no ? ` · PO ${l.customer_po_no}` : ""}</div>
                    <div><DueText l={l} /></div>
                    {l.material_eta && <div>คาดว่าวัตถุดิบเข้า {fmtDate(l.material_eta, true)}</div>}
                  </div>
                )}
              </td>
              <td className="hidden truncate px-2 py-2 text-slate-600 md:table-cell">{l.order_no}{l.customer_po_no && <div className="truncate text-[10px] text-slate-400">PO {l.customer_po_no}</div>}</td>
              <td className="hidden px-2 py-2 text-slate-600 md:table-cell"><DueText l={l} /></td>
              <td className="px-2 py-2 text-slate-700">{fmtQty(l.shipped_qty)}/{fmtQty(l.qty)}</td>
              <td className="px-2 py-2"><StageChip l={l} />{l.material_eta && <div className="mt-0.5 hidden text-[10px] text-slate-500 md:block">ของเข้า {fmtDate(l.material_eta, true)}</div>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** ปฏิทินตามวันนัดส่ง (ปฏิทินกลาง DocCalendar) · แตะวัน = รายการของวันนั้น · งานไม่มีวันนัดแยกไว้ใต้ปฏิทิน */
export function StatusCalendar({ lines, today }: { lines: PortalStatusLine[]; today: string }) {
  const dated = lines.filter((l) => l.due_date);
  const noDue = lines.filter((l) => !l.due_date);
  const [cursor, setCursor] = useState(() => {
    const next = dated.map((l) => l.due_date!).filter((d) => d >= today).sort()[0] ?? today;
    return new Date(`${next.slice(0, 10)}T00:00:00`);
  });
  const [day, setDay] = useState<string | null>(null);
  const [showNoDue, setShowNoDue] = useState(false);
  const docs: CalDoc[] = useMemo(() => dated.map((l) => ({
    id: l.id, no: l.product, sub: l.order_no, date: l.due_date!.slice(0, 10), approx: l.due_approx,
    color: l.late ? "#e11d48" : DOT[l.bucket], title: `${l.product} · ${l.stage_text} · ส่งแล้ว ${fmtQty(l.shipped_qty)}/${fmtQty(l.qty)}`,
  })), [dated]);
  const shown = day ? dated.filter((l) => l.due_date!.slice(0, 10) === day) : [];
  return (
    <div className="space-y-2">
      <div className="rounded-2xl border border-slate-200 bg-white p-2">
        <DocCalendar docs={docs} cursor={cursor} onCursor={setCursor} unit="รายการ" onPickDay={(d) => setDay(d === day ? null : d)} selectedDay={day} />
      </div>
      {day ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-3 pt-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold text-slate-700">นัดส่ง {fmtDate(day, true)} · {shown.length} รายการ</span>
            <button type="button" onClick={() => setDay(null)} className="h-8 rounded-lg border border-slate-200 px-3">ปิด</button>
          </div>
          {shown.length ? <div className="divide-y divide-slate-100">{shown.map((l) => <LineRow key={l.id} l={l} showOrder />)}</div>
            : <p className="py-3 text-xs text-slate-500">ไม่มีงานนัดส่งวันนี้</p>}
        </div>
      ) : <p className="text-center text-xs text-slate-500">แตะวันในปฏิทินเพื่อดูรายการ</p>}
      {noDue.length > 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-3 py-2">
          <button type="button" onClick={() => setShowNoDue((v) => !v)} className="flex w-full items-center gap-1.5 text-left text-xs text-slate-600">
            <Icon name="calendar" /> ยังไม่กำหนดวันนัด {noDue.length} รายการ <span className="ml-auto text-slate-400">{showNoDue ? "ซ่อน" : "แตะเพื่อดู"}</span>
          </button>
          {showNoDue && <div className="divide-y divide-slate-100">{noDue.map((l) => <LineRow key={l.id} l={l} showOrder />)}</div>}
        </div>
      )}
    </div>
  );
}
