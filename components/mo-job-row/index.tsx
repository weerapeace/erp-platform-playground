"use client";

/**
 * แถวงานผลิต (ของกลาง · 2026-12-11) — ชิ้นส่วนช่องเดียวกับแถว "รอจ่าย" ของบอร์ดจ่ายงาน
 *   ช่องย่อย (บอร์ดจ่ายงานใช้ตัวเดียวกันนี้ — หน้าตาเหมือนเดิม):
 *     MoDueText (วันกำหนด + เหลือ/เลยกี่วัน) · MoAgeCell (สร้างเมื่อ + กี่วันที่แล้ว) · MoRemainCell (เหลือ/ทั้งหมด + จ่ายแล้ว/ยังไม่จ่าย) · BuyText (ซื้อของแบบคำพูด)
 *     แถบวัตถุดิบ = MoProgressCell (components/mo-material-progress) ตัวเดิมของบอร์ด
 *   แถวเต็ม MoJobRow (แดชบอร์ดผลิต · ปฏิทิน + ตารางการ์ด): รูป · รหัส/ชื่อ/เลขใบ · ป้ายชนิดสี · จำนวน · อายุใบ · วัตถุดิบ · ช่าง/กำหนด · โน้ต
 *     มือถือ = 2 บรรทัด (รูป · รหัส · เลขใบ · กำหนด / ชื่อ · ยังไม่จ่าย · แถบวัตถุดิบ)
 *     ชนิด so = ลูกค้า + สั่ง/ส่งแล้ว · wo = ชื่อช่าง + รับไป/ส่งคืน (โครงเดียวกัน)
 *   ใช้เมื่อ: โชว์ใบสั่งผลิต/งานที่ช่าง/บรรทัดส่งลูกค้า เป็นแถวรายการนอกบอร์ด · ห้ามใช้เมื่อ: ตารางในบอร์ดเอง (ใช้ MiniTable + ช่องย่อยข้างบน)
 */
import type { ReactNode } from "react";
import { HoverImage } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { MoProgressCell } from "@/components/mo-material-progress";
import { ageDays, daysLeftClass, daysLeftText, dueDateText } from "@/lib/mo-due-text";
import { formatDateTime } from "@/lib/date";
import type { MoProgress } from "@/app/api/mo/material-progress/route";

const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH");

/** วันกำหนด + เหลือ/เลยกี่วัน (ว่าง = "— ยังไม่กำหนด —") */
export function MoDueText({ d }: { d: string | null | undefined }) {
  return d
    ? <><span className="tabular-nums">{dueDateText(d.slice(0, 10))}</span> <span className={daysLeftClass(d)}>{daysLeftText(d)}</span></>
    : <span className="text-slate-300">— ยังไม่กำหนด —</span>;
}

/** สร้างเมื่อ + กี่วันที่แล้ว (เกิน 60 วันแดง) */
export function MoAgeCell({ createdAt, historyHint = true }: { createdAt: string | null | undefined; historyHint?: boolean }) {
  if (!createdAt) return <span className="text-slate-300">—</span>;
  const d = ageDays(createdAt);
  return <div className="leading-tight"><div className="text-[12px] text-slate-600 tabular-nums">{formatDateTime(createdAt).slice(0, 10)}</div>
    <div className={`text-[10px] ${d > 60 ? "text-rose-500" : "text-slate-400"}`}>{d === 0 ? "วันนี้" : `${fmt(d)} วันที่แล้ว`}{historyHint && <> <span className="text-slate-400" title="กดดูประวัติ">🕘</span></>}</div></div>;
}

/** เหลือ / ทั้งหมด + จ่ายแล้ว/ยังไม่จ่าย */
export function MoRemainCell({ remaining, qty, dispatched, big = false }: { remaining: number; qty: number; dispatched: number; big?: boolean }) {
  return <div className="leading-tight">
    <div className="tabular-nums whitespace-nowrap"><b className={`text-rose-600 ${big ? "text-base" : ""}`}>{fmt(remaining)}</b><span className="text-[11px] text-slate-400"> / {fmt(qty)}</span></div>
    <div className="text-[10px] text-slate-400 whitespace-nowrap">{dispatched > 0 ? `จ่ายแล้ว ${fmt(dispatched)}` : "ยังไม่จ่าย"}</div>
  </div>;
}

/** ช่อง "ซื้อของ" แบบคำพูด */
export function BuyText({ p, loading }: { p: MoProgress | undefined; loading: boolean }) {
  if (loading) return <span className="text-[11px] text-slate-300">กำลังโหลด…</span>;
  if (!p || p.total === 0) return <span className="text-[12px] text-slate-400">— ยังไม่มีสูตร —</span>;
  if (p.skipped) return <span className="text-slate-500 font-medium whitespace-nowrap" title="แอดมินข้ามขั้นซื้อของแล้ว">⏭ ข้ามซื้อของ</span>;
  if (p.buy > 0) return <span className="text-rose-600 font-medium whitespace-nowrap">ต้องซื้อ {p.buy} อย่าง</span>;
  if (p.requested > 0) return <span className="text-amber-600 font-medium whitespace-nowrap">รออนุมัติ {p.requested} อย่าง</span>;
  if (p.ordered > 0) return <span className="text-blue-600 font-medium whitespace-nowrap">รอของ {p.ordered} อย่าง</span>;
  return <span className="text-emerald-700 font-medium whitespace-nowrap">✓ ของครบ</span>;
}

/** ข้อมูลแถวเต็ม (ไม่รู้จักหน้าแม่) */
export type MoJobRowData = {
  key: string;
  kind: "mo" | "so" | "wo";
  /** ป้ายชนิด (สีตามปฏิทิน) */
  tag?: { label: string; color: string } | null;
  sku: string; name: string; no: string; mo_no?: string | null; image_url?: string | null;
  qty: number;
  /** mo: ข้อมูลจากตัวคิดเดียวกับบอร์ด (/api/mo/job-rows) — undefined = กำลังโหลด */
  mo?: { remaining: number; dispatched: number; created_at: string | null; assignees: string[]; internal_due_date: string | null } | null;
  prog?: MoProgress | null;
  progLoading?: boolean;
  /** so: ลูกค้า + สั่ง/ส่งแล้ว · wo: ช่าง + รับไป/ส่งคืน */
  who?: string | null;
  done?: number | null;
  date: string | null;
  overdue?: boolean;
};

export function MoJobRow({ row, phone = false, selected, onToggle, onOpen, actions, note, rowProps }: {
  row: MoJobRowData; phone?: boolean;
  /** undefined = ไม่มีช่องติ๊ก */
  selected?: boolean; onToggle?: (e: React.MouseEvent) => void;
  /** กดแถว = เปิดรายละเอียด */
  onOpen?: () => void;
  /** ปุ่มท้ายแถว (เลื่อนวัน ฯลฯ) */
  actions?: ReactNode;
  /** ช่องโน้ต (MyNoteCell) */
  note?: ReactNode;
  /** props เพิ่มของแถว (กดค้างเข้าโหมดเลือก ฯลฯ) */
  rowProps?: React.HTMLAttributes<HTMLDivElement>;
}) {
  const t = useT();
  const r = row;
  const qtyBlock = r.kind === "mo"
    ? (r.mo ? <MoRemainCell remaining={r.mo.remaining} qty={r.qty} dispatched={r.mo.dispatched} /> : <span className="text-[11px] text-slate-300">…</span>)
    : <div className="leading-tight">
        <div className="tabular-nums whitespace-nowrap"><b className="text-slate-800">{fmt(r.done ?? 0)}</b><span className="text-[11px] text-slate-400"> / {fmt(r.qty)}</span></div>
        <div className="text-[10px] text-slate-400 whitespace-nowrap">{r.kind === "so" ? t("ส่งแล้ว / สั่ง", "Shipped / ordered") : t("ส่งคืน / รับไป", "Returned / taken")}</div>
      </div>;
  const who = r.kind === "mo" ? (r.mo?.assignees.length ? r.mo.assignees.join(", ") : null) : r.who;
  const whoBlock = <div className="leading-tight min-w-0">
    <div className={`truncate text-[12px] ${who ? "text-slate-700" : "text-slate-300"}`}>
      {r.kind === "so" && <Icon value="i:user" className="mr-0.5" />}{who ?? (r.kind === "mo" ? t("— ยังไม่จ่ายช่าง —", "— Not dispatched —") : "—")}
    </div>
    <div className="text-[12px] whitespace-nowrap"><MoDueText d={r.date} /></div>
  </div>;
  const tick = selected !== undefined && (
    <input type="checkbox" checked={selected} onChange={() => undefined} onClick={(e) => { e.stopPropagation(); onToggle?.(e); }} className="mt-1 shrink-0" aria-label={r.no} />
  );
  const tag = r.tag && <span className="inline-flex items-center rounded border px-1.5 text-[10px] leading-4 whitespace-nowrap" style={{ color: r.tag.color, borderColor: r.tag.color }}>{r.tag.label}</span>;

  if (phone) {
    return (
      <div {...rowProps} onClick={onOpen} className={`flex items-start gap-2 px-3 py-2 ${onOpen ? "cursor-pointer active:bg-slate-50" : ""} ${selected ? "bg-blue-50" : ""}`}>
        {tick}
        <HoverImage url={r.image_url ?? null} size={40} previewSize={240} caption={`${r.sku} · ${r.name}`} fallback={<Icon value="i:photo" className="text-slate-300" />} />
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5 text-[12px] min-w-0">
            <b className="truncate text-slate-800">{r.sku}</b><span className="font-mono text-[10px] text-slate-400 shrink-0">{r.no}</span>
            <span className="ml-auto shrink-0 whitespace-nowrap text-[11px]"><MoDueText d={r.date} /></span>
          </div>
          <div className="flex items-center gap-2 text-[11px] min-w-0">
            {tag}<span className="truncate text-slate-500">{r.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="shrink-0">{qtyBlock}</span>
            {r.kind === "mo" && <span className="min-w-0 flex-1"><MoProgressCell p={r.prog ?? undefined} loading={r.progLoading} /></span>}
            {r.kind !== "mo" && who && <span className="truncate text-[11px] text-slate-500">{who}</span>}
          </div>
        </div>
        {actions && <div className="shrink-0" onClick={(e) => e.stopPropagation()}>{actions}</div>}
      </div>
    );
  }
  return (
    <div {...rowProps} onClick={onOpen}
      className={`grid grid-cols-[auto_auto_minmax(11rem,1.6fr)_6rem_6rem_minmax(8.5rem,1fr)_minmax(9rem,1fr)_minmax(7rem,0.8fr)_auto] items-start gap-3 px-3 py-2 text-sm ${onOpen ? "cursor-pointer hover:bg-slate-50" : ""} ${selected ? "bg-blue-50" : ""}`}>
      <span className="w-4">{tick}</span>
      <HoverImage url={r.image_url ?? null} size={36} previewSize={256} caption={`${r.sku} · ${r.name}`} fallback={<Icon value="i:photo" className="text-slate-300" />} />
      <div className="min-w-0">
        <div className="font-semibold text-slate-800 truncate">{r.sku}</div>
        {r.name && r.name !== r.sku && <div className="text-[11px] text-slate-400 truncate">{r.name}</div>}
        <div className="flex flex-wrap items-center gap-1">
          <span className="font-mono text-[10px] text-slate-400">{r.no}</span>
          {r.mo_no && r.mo_no !== r.no && <span className="font-mono text-[10px] text-slate-400">· {r.mo_no}</span>}
          {tag}
        </div>
      </div>
      <div>{qtyBlock}</div>
      <div>{r.kind === "mo" ? (r.mo ? <MoAgeCell createdAt={r.mo.created_at} historyHint={false} /> : <span className="text-[11px] text-slate-300">…</span>) : <span className="text-slate-300">—</span>}</div>
      <div className="min-w-0">{r.kind === "mo" ? <MoProgressCell p={r.prog ?? undefined} loading={r.progLoading} /> : <span className="text-slate-300">—</span>}</div>
      {whoBlock}
      <div className="min-w-0" onClick={(e) => e.stopPropagation()}>{note ?? null}</div>
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>{actions}</div>
    </div>
  );
}

/** หัวตารางของ MoJobRow (จอคอม) */
export function MoJobRowHeader({ selectAll }: { selectAll?: ReactNode }) {
  const t = useT();
  return (
    <div className="grid grid-cols-[auto_auto_minmax(11rem,1.6fr)_6rem_6rem_minmax(8.5rem,1fr)_minmax(9rem,1fr)_minmax(7rem,0.8fr)_auto] gap-3 border-b bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-500">
      <span className="w-4">{selectAll}</span><span className="w-9" />
      <span>{t("สินค้า / เลขใบ", "Product / doc")}</span><span>{t("เหลือ / ทั้งหมด", "Left / total")}</span><span>{t("สร้างเมื่อ", "Created")}</span>
      <span>{t("วัตถุดิบ", "Materials")}</span><span>{t("ช่าง / กำหนด", "Worker / due")}</span><span>{t("โน้ตของฉัน", "My note")}</span><span />
    </div>
  );
}
