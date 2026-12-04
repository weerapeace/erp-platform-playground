"use client";

/**
 * คลัง 3D — โหมดทดลองวางผัง + ที่พักชั้นวาง (2026-12-04 · เจ้าของเลือก ร่างแบบ A · ที่พักแบบ A · ข้อเสนอ 1-5)
 *   DraftEntry = ปุ่ม "ทดลองวางผัง" + เปิดร่างของทีม (แถวที่อยู่ ตอนจัดผังชั้น)
 *   DraftBar   = แถบเหลือง "กำลังทดลอง · ร่าง X" — สลับร่าง · ตั้งชื่อ · ทำสำเนา · พิมพ์ · เทียบกับผังจริง · ทิ้งร่าง · ใช้ผังนี้จริง · ออก
 *   ParkStrip  = แถบที่พัก (ลอยล่างภาพ · มือถือเลื่อนซ้ายขวาได้): ชิ้นที่พักอยู่ + "วางกลับ" (ถือแล้วแตะพื้น) · "ย้ายไปที่พัก" ของชิ้นที่เลือก
 * แผงนี้ไม่ยิง API เอง — ทุกปุ่มเรียกฟังก์ชันจาก warehouse-view.tsx (บันทึก/ย้อนกลับ/ยืนยันอยู่ที่นั่น) · คู่มือ docs/warehouse-layout-3d.md
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import type { WhFloorVersion } from "@/lib/warehouse-layout";

const btn = "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";

/** ปุ่มเริ่มทดลอง + เปิดร่างที่ทีมทำไว้ (โชว์ตอนจัดผังชั้น และยังไม่ได้อยู่ในร่าง) */
export function DraftEntry({ drafts, busy, onNew, onOpen }: { drafts: WhFloorVersion[] | null; busy: boolean; onNew: () => void; onOpen: (id: string) => void }) {
  const list = drafts ?? [];
  return (
    <span className="inline-flex items-center gap-1">
      <button type="button" onClick={onNew} disabled={busy} title="คัดลอกผังชั้นนี้เป็นร่าง แล้วลองจัดใหม่ — ไม่กระทบผังจริง ของในช่อง หรือสต็อก"
        className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"><Icon name="flask" />ทดลองวางผัง</button>
      {list.length > 0 && (
        <select value="" disabled={busy} onChange={(e) => e.target.value && onOpen(e.target.value)} aria-label="เปิดร่างของทีม"
          className="h-7 rounded-md border border-amber-300 bg-white px-1.5 text-xs text-amber-800">
          <option value="">เปิดร่าง ({list.length})</option>
          {list.map((d) => <option key={d.id} value={d.id}>{d.label || "ร่าง"}{d.created_by_name ? ` · ${d.created_by_name.split("@")[0]}` : ""}</option>)}
        </select>
      )}
    </span>
  );
}

/** แถบเหลือง "กำลังทดลอง" — อยู่เหนือภาพตลอดเวลาที่อยู่ในร่าง */
export function DraftBar({ draft, drafts, summary, changed, compareOn, busy, onCompare, onSwitch, onNew, onDuplicate, onRename, onPrint, onDiscard, onApply, onExit }: {
  draft: WhFloorVersion; drafts: WhFloorVersion[] | null; summary: string; changed: boolean; compareOn: boolean; busy: boolean;
  onCompare: (v: boolean) => void; onSwitch: (id: string) => void; onNew: () => void; onDuplicate: () => void; onRename: (label: string) => void;
  onPrint: () => void; onDiscard: () => void; onApply: () => void; onExit: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(draft.label);
  useEffect(() => { setName(draft.label); setEditing(false); }, [draft.id, draft.label]);
  const list = drafts?.some((d) => d.id === draft.id) ? drafts : [draft, ...(drafts ?? [])];
  const commitName = () => { setEditing(false); if (name.trim() && name.trim() !== draft.label) onRename(name.trim()); else setName(draft.label); };
  return (
    <div className="mb-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="flask" />กำลังทดลอง ·</span>
        {editing ? (
          <input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={commitName}
            onKeyDown={(e) => { if (e.key === "Enter") commitName(); if (e.key === "Escape") { setName(draft.label); setEditing(false); } }}
            className="h-8 w-40 rounded-lg border border-amber-300 bg-white px-2 text-sm text-slate-800 focus:outline-none" aria-label="ชื่อร่าง" />
        ) : (
          <select value={draft.id} disabled={busy} aria-label="เลือกร่าง"
            onChange={(e) => { const v = e.target.value; if (v === "__new") onNew(); else if (v !== draft.id) onSwitch(v); }}
            className="h-8 max-w-[11rem] rounded-lg border border-amber-300 bg-white px-1.5 text-sm font-medium text-slate-800">
            {(list ?? []).map((d) => <option key={d.id} value={d.id}>{d.label || "ร่าง"}</option>)}
            <option value="__new">+ ร่างใหม่จากผังจริง</option>
          </select>
        )}
        <button type="button" className={`${btn} w-8 px-0`} onClick={() => setEditing(true)} disabled={busy} title="ตั้งชื่อร่าง" aria-label="ตั้งชื่อร่าง"><Icon name="pencil" /></button>
        <button type="button" className={`${btn} w-8 px-0`} onClick={onDuplicate} disabled={busy} title="ทำสำเนาร่างนี้ (ลองอีกแบบ)" aria-label="ทำสำเนาร่าง"><Icon name="copy" /></button>
        <button type="button" className={`${btn} w-8 px-0`} onClick={onPrint} disabled={busy} title="พิมพ์ร่างนี้เป็น PDF" aria-label="พิมพ์ร่าง"><Icon name="printer" /></button>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/70 px-2 py-1 text-xs" title="เงาแดง = ตำแหน่งในผังจริง · กรอบส้ม = ชิ้นที่ย้าย/ฝากที่พัก/เพิ่ม">
          <input type="checkbox" className="h-4 w-4" checked={compareOn} onChange={(e) => onCompare(e.target.checked)} />เทียบกับผังจริง
        </label>
        <span className="text-xs font-medium text-amber-800">{summary}</span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          <button type="button" className={btn} onClick={onExit} disabled={busy} title="กลับไปดูผังจริง — ร่างเก็บไว้ เปิดต่อได้"><Icon name="logout" />ออก</button>
          <button type="button" className={`${btn} border-red-200 text-red-600 hover:bg-red-50`} onClick={onDiscard} disabled={busy} title="ทิ้งร่างนี้ (คืนได้จากปุ่มย้อนกลับในแจ้งผล)"><Icon name="trash" />ทิ้งร่าง</button>
          <button type="button" onClick={onApply} disabled={busy || !changed} title={changed ? "ใช้ร่างนี้เป็นผังจริง (ยืนยันก่อน · ย้อนได้)" : "ร่างยังเหมือนผังจริง"}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-40"><Icon name="check" />ใช้ผังนี้จริง</button>
        </span>
      </div>
      <p className="mt-1 text-xs text-amber-800/80">แก้อะไรในร่างก็ไม่กระทบผังจริง ของในช่อง หรือสต็อก · ทีมเปิดดูร่างนี้ได้ · ใส่/ย้ายของได้ในผังจริงเท่านั้น</p>
    </div>
  );
}

export type ParkRow = { id: string; label: string; goods: number };
/** แถบที่พัก (ลอยล่างภาพ) — ชิ้นที่พักอยู่ + วางกลับ · ย้ายชิ้นที่เลือกไปที่พัก */
export function ParkStrip({ rows, selected, heldId, onPark, onUnpark, onSelect }: {
  rows: ParkRow[]; selected: { id: string; label: string } | null; heldId: string | null;
  onPark: (id: string) => void; onUnpark: (id: string) => void; onSelect: (id: string) => void;
}) {
  if (!rows.length && !selected) return null;
  return (
    <div className="flex max-w-full items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-300 bg-white/95 px-2 py-1.5 text-xs text-slate-700 shadow-sm [scrollbar-width:thin]">
      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-600"><Icon name="parking" />ที่พัก{rows.length ? ` (${rows.length})` : ""}</span>
      {selected && (
        <button type="button" onClick={() => onPark(selected.id)} title="ยกไปพักข้างตึก — ไม่ลบ ของข้างในยังอยู่ครบ (หรือลากไปที่กรอบเส้นประก็ได้)"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-dashed border-slate-400 bg-slate-50 px-2 text-slate-700 hover:bg-slate-100"><Icon name="arrow-back-up" />ย้าย {selected.label} ไปที่พัก</button>
      )}
      {rows.map((r) => (
        <span key={r.id} className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-1.5 py-0.5 ${heldId === r.id ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white"}`}>
          <button type="button" onClick={() => onSelect(r.id)} className="max-w-[9rem] truncate px-0.5 text-slate-800 hover:underline" title="เลือกชิ้นนี้">{r.label}</button>
          {r.goods > 0 && <span className="rounded bg-emerald-50 px-1 text-[11px] text-emerald-700" title="ของในช่อง/กล่องที่ยังผูกอยู่">ของ {r.goods}</span>}
          <button type="button" onClick={() => onUnpark(r.id)} title="ถือไปวางบนพื้น — แตะ/คลิกพื้นตรงที่จะวาง (R หมุน)"
            className="inline-flex h-7 items-center gap-1 rounded-md bg-blue-600 px-2 text-white hover:bg-blue-700">วางกลับ</button>
        </span>
      ))}
      {!rows.length && <span className="hidden shrink-0 text-slate-400 md:inline">หรือลากชั้นวาง/ตู้ไปที่กรอบเส้นประข้างตึก</span>}
    </div>
  );
}
