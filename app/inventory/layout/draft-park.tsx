"use client";

/**
 * คลัง 3D — โหมดทดลองวางผัง + ที่พักชั้นวาง (2026-12-04 · เจ้าของเลือก ร่างแบบ A · ที่พักแบบ A · ข้อเสนอ 1-5)
 *   FloorMenu  = ปุ่ม "ชั้นนี้": พิมพ์ผัง · ของทั้งชั้น · ทดลองวางผัง · เปิดร่างของทีม · ห้องตัวอย่าง
 *   DraftBar   = แถบเหลือง "กำลังทดลอง · ร่าง X" — สลับร่าง · ตั้งชื่อ · ทำสำเนา · พิมพ์ · เทียบกับผังจริง · ทิ้งร่าง · ใช้ผังนี้จริง · ออก
 *   ParkStrip  = แถบที่พัก (ลอยล่างภาพ · มือถือเลื่อนซ้ายขวาได้): ชิ้นที่พักอยู่ + "วางกลับ" (ถือแล้วแตะพื้น) · "ย้ายไปที่พัก" ของชิ้นที่เลือก
 * แผงนี้ไม่ยิง API เอง — ทุกปุ่มเรียกฟังก์ชันจาก warehouse-view.tsx (บันทึก/ย้อนกลับ/ยืนยันอยู่ที่นั่น) · คู่มือ docs/warehouse-layout-3d.md
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { Popover } from "@/components/popover";
import type { WhRoom } from "@/lib/warehouse-rooms";
import type { WhFloorVersion } from "@/lib/warehouse-layout";

const btn = "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40";

/** เมนู "ชั้นนี้" (2026-12-28 · รวมพิมพ์ผัง + ของทั้งชั้น + ร่าง ไว้ปุ่มเดียว) */
export function FloorMenu({ floorId, floorName, onList, draftOff, drafts, busy, onNew, onOpen, rooms = [], onRoom }: {
  floorId: string; floorName: string; onList: () => void;
  /** ทดลองวางผังตอนนี้ไม่ได้เพราะอะไร (ไม่ส่ง = ได้) · null = คนนี้ไม่มีสิทธิ์จัดผัง ไม่ต้องโชว์ */
  draftOff?: string | null;
  drafts: WhFloorVersion[] | null; busy: boolean; onNew: () => void; onOpen: (id: string) => void; /** ห้องตัวอย่างที่ใส่ชั้นนี้ได้ */ rooms?: WhRoom[]; onRoom?: (key: string) => void;
}) {
  const t = useT(), list = drafts ?? [];
  const row = "flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  const sec = "px-2.5 pb-0.5 pt-2 text-xs text-slate-500";
  return (
    <Popover panelClassName="w-64 overflow-y-auto p-1" trigger={(toggle, open) => (
      <button type="button" onClick={toggle} aria-expanded={open} aria-haspopup="menu" title={t("พิมพ์ผัง · ของทั้งชั้น · ทดลองวางผัง", "Print, contents and drafts for this floor")}
        className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs ${open ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon name="stack-2" />{t("ชั้นนี้", "This floor")}<Icon name="chevron-down" /></button>
    )}>
      {(close) => (
        <div role="menu" aria-label={t(`ชั้น ${floorName}`, `Floor ${floorName}`)}>
          <a role="menuitem" href={`/inventory/layout/print?f=${floorId}`} target="_blank" rel="noopener" onClick={close} className={row}><Icon name="printer" />{t("พิมพ์ผังชั้นนี้ (PDF)", "Print this floor (PDF)")}</a>
          <button role="menuitem" type="button" onClick={() => { close(); onList(); }} className={row}><Icon name="package" />{t("ของทั้งชั้น · ส่งออก Excel", "Everything on this floor · Excel")}</button>
          {draftOff !== null && (
            <>
              <div className="my-1 border-t border-slate-100" />
              <button role="menuitem" type="button" disabled={busy || !!draftOff} onClick={() => { close(); onNew(); }} className={row}><Icon name="flask" /><span className="min-w-0 flex-1">{t("ทดลองวางผัง (ร่างใหม่)", "Try a layout (new draft)")}<span className="block text-[11px] text-slate-500">{draftOff ?? t("ไม่กระทบผังจริง", "The real layout stays unchanged")}</span></span></button>
              {!draftOff && list.length > 0 && <div className={sec}>{t("เปิดร่างของทีม", "Open a team draft")}</div>}
              {!draftOff && list.map((d) => (
                <button key={d.id} role="menuitem" type="button" disabled={busy} onClick={() => { close(); onOpen(d.id); }} className={row}><Icon name="edit" /><span className="min-w-0 flex-1 truncate">{d.label || t("ร่าง", "Draft")}{d.created_by_name ? ` · ${d.created_by_name.split("@")[0]}` : ""}</span></button>
              ))}
              {!draftOff && onRoom && rooms.length > 0 && <div className={sec}>{t("ห้องตัวอย่าง (วางเป็นร่าง)", "Sample rooms (placed as a draft)")}</div>}
              {!draftOff && onRoom && rooms.map((r) => (
                <button key={r.key} role="menuitem" type="button" disabled={busy} onClick={() => { close(); onRoom(r.key); }} className={row}><Icon name="home" />{t(r.th, r.en)}<span className="ml-auto text-xs text-slate-400">{r.w}×{r.d} {t("ม.", "m")}</span></button>
              ))}
            </>
          )}
        </div>
      )}
    </Popover>
  );
}

/** แถบเหลือง "กำลังทดลอง" — อยู่เหนือภาพตลอดเวลาที่อยู่ในร่าง */
export function DraftBar({ draft, drafts, summary, changed, compareOn, busy, onCompare, onSwitch, onNew, onDuplicate, onRename, onPrint, onDiscard, onApply, onExit }: {
  draft: WhFloorVersion; drafts: WhFloorVersion[] | null; summary: string; changed: boolean; compareOn: boolean; busy: boolean;
  onCompare: (v: boolean) => void; onSwitch: (id: string) => void; onNew: () => void; onDuplicate: () => void; onRename: (label: string) => void;
  onPrint: () => void; onDiscard: () => void; onApply: () => void; onExit: () => void;
}) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(draft.label);
  useEffect(() => { setName(draft.label); setEditing(false); }, [draft.id, draft.label]);
  const list = drafts?.some((d) => d.id === draft.id) ? drafts : [draft, ...(drafts ?? [])];
  const commitName = () => { setEditing(false); if (name.trim() && name.trim() !== draft.label) onRename(name.trim()); else setName(draft.label); };
  return (
    <div className="mb-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold"><Icon name="flask" />{t("กำลังทดลอง", "Draft mode")} ·</span>
        {editing ? (
          <input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} onBlur={commitName}
            onKeyDown={(e) => { if (e.key === "Enter") commitName(); if (e.key === "Escape") { setName(draft.label); setEditing(false); } }}
            className="h-8 w-40 rounded-lg border border-amber-300 bg-white px-2 text-sm text-slate-800 focus:outline-none" aria-label={t("ชื่อร่าง", "Draft name")} />
        ) : (
          <select value={draft.id} disabled={busy} aria-label={t("เลือกร่าง", "Choose draft")}
            onChange={(e) => { const v = e.target.value; if (v === "__new") onNew(); else if (v !== draft.id) onSwitch(v); }}
            className="h-8 max-w-[11rem] rounded-lg border border-amber-300 bg-white px-1.5 text-sm font-medium text-slate-800">
            {(list ?? []).map((d) => <option key={d.id} value={d.id}>{d.label || t("ร่าง", "Draft")}</option>)}
            <option value="__new">+ {t("ร่างใหม่จากผังจริง", "New draft from the real layout")}</option>
          </select>
        )}
        <button type="button" className={`${btn} w-8 px-0`} onClick={() => setEditing(true)} disabled={busy} title={t("ตั้งชื่อร่าง", "Rename draft")} aria-label={t("ตั้งชื่อร่าง", "Rename draft")}><Icon name="pencil" /></button>
        <button type="button" className={`${btn} w-8 px-0`} onClick={onDuplicate} disabled={busy} title={t("ทำสำเนาร่างนี้ (ลองอีกแบบ)", "Duplicate this draft")} aria-label={t("ทำสำเนาร่าง", "Duplicate draft")}><Icon name="copy" /></button>
        <button type="button" className={`${btn} w-8 px-0`} onClick={onPrint} disabled={busy} title={t("พิมพ์ร่างนี้เป็น PDF", "Print this draft to PDF")} aria-label={t("พิมพ์ร่าง", "Print draft")}><Icon name="printer" /></button>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white/70 px-2 py-1 text-xs" title={t("เงาแดง = ตำแหน่งในผังจริง · กรอบส้ม = ชิ้นที่ย้าย/ฝากที่พัก/เพิ่ม", "Red shadow = position in the real layout · Orange frame = moved, parked or added")}>
          <input type="checkbox" className="h-4 w-4" checked={compareOn} onChange={(e) => onCompare(e.target.checked)} />{t("เทียบกับผังจริง", "Compare with real")}
        </label>
        <span className="text-xs font-medium text-amber-800">{summary}</span>
        <span className="ml-auto flex flex-wrap items-center gap-1.5">
          <button type="button" className={btn} onClick={onExit} disabled={busy} title={t("กลับไปดูผังจริง — ร่างเก็บไว้ เปิดต่อได้", "Back to the real layout. The draft is kept")}><Icon name="logout" />{t("ออก", "Exit")}</button>
          <button type="button" className={`${btn} border-red-200 text-red-600 hover:bg-red-50`} onClick={onDiscard} disabled={busy} title={t("ทิ้งร่างนี้ (คืนได้จากปุ่มย้อนกลับในแจ้งผล)", "Discard this draft (Undo in the notice brings it back)")}><Icon name="trash" />{t("ทิ้งร่าง", "Discard")}</button>
          <button type="button" onClick={onApply} disabled={busy || !changed} title={changed ? t("ใช้ร่างนี้เป็นผังจริง (ยืนยันก่อน · ย้อนได้)", "Make this the real layout (asks first · can be undone)") : t("ร่างยังเหมือนผังจริง", "The draft is still the same as the real layout")}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-40"><Icon name="check" />{t("ใช้ผังนี้จริง", "Use this layout")}</button>
        </span>
      </div>
      <p className="mt-1 text-xs text-amber-800/80">{t("แก้อะไรในร่างก็ไม่กระทบผังจริง ของในช่อง หรือสต็อก · ทีมเปิดดูร่างนี้ได้ · ใส่/ย้ายของได้ในผังจริงเท่านั้น", "Changes here never touch the real layout, bin contents or stock · Your team can open this draft · Goods can only be moved in the real layout")}</p>
    </div>
  );
}

export type ParkRow = { id: string; label: string; goods: number };
/** แถบที่พัก (ลอยล่างภาพ) — ชิ้นที่พักอยู่ + วางกลับ · ย้ายชิ้นที่เลือกไปที่พัก */
export function ParkStrip({ rows, selected, heldId, onPark, onUnpark, onSelect }: {
  rows: ParkRow[]; selected: { id: string; label: string } | null; heldId: string | null;
  onPark: (id: string) => void; onUnpark: (id: string) => void; onSelect: (id: string) => void;
}) {
  const t = useT();
  if (!rows.length && !selected) return null;
  return (
    <div className="flex max-w-full items-center gap-1.5 overflow-x-auto rounded-xl border border-slate-300 bg-white/95 px-2 py-1.5 text-xs text-slate-700 shadow-sm [scrollbar-width:thin]">
      <span className="inline-flex shrink-0 items-center gap-1 font-medium text-slate-600"><Icon name="parking" />{t("ที่พัก", "Parking")}{rows.length ? ` (${rows.length})` : ""}</span>
      {selected && (
        <button type="button" onClick={() => onPark(selected.id)} title={t("ยกไปพักข้างตึก — ไม่ลบ ของข้างในยังอยู่ครบ (หรือลากไปที่กรอบเส้นประก็ได้)", "Park it beside the building. Nothing is deleted and its contents stay (or drag it to the dashed box)")}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-dashed border-slate-400 bg-slate-50 px-2 text-slate-700 hover:bg-slate-100"><Icon name="arrow-back-up" />{t(`ย้าย ${selected.label} ไปที่พัก`, `Park ${selected.label}`)}</button>
      )}
      {rows.map((r) => (
        <span key={r.id} className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-1.5 py-0.5 ${heldId === r.id ? "border-blue-400 bg-blue-50" : "border-slate-200 bg-white"}`}>
          <button type="button" onClick={() => onSelect(r.id)} className="max-w-[9rem] truncate px-0.5 text-slate-800 hover:underline" title={t("เลือกชิ้นนี้", "Select this piece")}>{r.label}</button>
          {r.goods > 0 && <span className="rounded bg-emerald-50 px-1 text-[11px] text-emerald-700" title={t("ของในช่อง/กล่องที่ยังผูกอยู่", "Bin contents and boxes still attached")}>{t("ของ", "Goods")} {r.goods}</span>}
          <button type="button" onClick={() => onUnpark(r.id)} title={t("ถือไปวางบนพื้น — แตะ/คลิกพื้นตรงที่จะวาง (R หมุน)", "Pick it up, then tap the floor where it goes (R to rotate)")}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-blue-600 px-2 text-white hover:bg-blue-700">{t("วางกลับ", "Put back")}</button>
        </span>
      ))}
      {!rows.length && <span className="hidden shrink-0 text-slate-400 md:inline">{t("หรือลากชั้นวาง/ตู้ไปที่กรอบเส้นประข้างตึก", "or drag a rack or cabinet to the dashed box beside the building")}</span>}
    </div>
  );
}
