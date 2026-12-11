"use client";

/**
 * 🖱️ เมนูคลิกขวาการ์ดงาน Design Dashboard (เจ้าของเลือก 2026-12-10) — รายการคำสั่งสำหรับของกลาง components/context-menu
 *
 * ใบเดียว: เปิดใบงาน · เปลี่ยนสถานะ › · เลื่อนกำหนดส่ง › · เปิดตั๋วงานช่าง · ส่งขึ้นกระดาน · สร้าง SKU · คัดลอกลิงก์ · เปิดในแท็บใหม่ · เพิ่มโน้ต · เลือกหลายใบ · ย้ายไปถังขยะ
 * หลายใบ (โหมดเลือก): เปลี่ยนสถานะ › · เลื่อนกำหนดส่ง › · ส่งขึ้นกระดาน · ย้ายไปถังขยะ
 *
 * - ไม่เขียน logic ซ้ำ: ใบเดียวเรียกฟังก์ชันเดิมของหน้า (moveSheetToStatus / moveSheetDeadline / openDetail / ส่งขึ้นกระดานกลาง)
 * - บันทึกผ่าน API ใบงานเดิม (/api/design-sheets/[id]) → ลงประวัติ audit (จากอะไรเป็นอะไร) ให้เอง
 * - ทุกคำสั่งที่เปลี่ยนข้อมูลมี "ย้อนกลับ" ในแถบแจ้งผล (MoveTicker ของหน้า) · ถังขยะ = เก็บเข้ากรุ (is_active=false) กู้ได้
 * - สถานะ: ใบแบรนด์ตัวเอง ไม่โชว์สถานะเฉพาะงานลูกค้า (statusOptsFor) · หลายใบ = เฉพาะสถานะที่ใช้ได้ทุกใบ
 * - สิทธิ์: เหมือนปุ่มเดิม (แก้ = products.edit · ส่งกระดาน = useCanSendToBoard · สร้าง SKU = products.create)
 */
import { useState } from "react";
import type { DesignSheetListItem } from "@/app/api/design-sheets/route";
import type { ContextMenuItem } from "@/components/context-menu";
import { DateInput } from "@/components/date-input";
import { apiFetch } from "@/lib/api";
import { absoluteUrl } from "@/lib/app-url";
import { addDaysYmd, endOfMonthYmd, todayBangkok } from "@/lib/date";
import { statusOptsFor, type StatusMeta } from "@/lib/design-sheets-meta";
import { sheetIsOwn } from "./dashboard-helpers";

type T = (th: string, en: string) => string;
type Say = (type: "success" | "error", text: string, undo?: () => void) => void;
type Field = "status" | "deadline" | "note";

export type CardMenuDeps = {
  t: T;
  sheets: DesignSheetListItem[];
  setSheets: (fn: (items: DesignSheetListItem[]) => DesignSheetListItem[]) => void;
  statusMeta: StatusMeta;
  canEdit: boolean;
  canTasks: boolean;
  canCreate: boolean;
  isDesktop: boolean;
  say: Say;
  moveStatus: (id: string, status: string) => void;
  moveDeadline: (id: string, day: string | null) => void;
  openDetail: (id: string) => void;
  openSku: (id: string) => void;
  openQuickStatus: (sheet: DesignSheetListItem) => void;
  sendToBoard: (ids: string[]) => void;
  startSelect: (id: string) => void;
  silentRefresh: () => void;
  /** 🔀 รวมใบงานซ้ำ (components/design-sheet-merge) — 1 id = เลือกอีกใบ · 2 id = เทียบเลย */
  openMerge?: (ids: string[]) => void;
};

export const sheetLink = (id: string) => absoluteUrl(`/master/design-dashboard?open=${encodeURIComponent(id)}`) ?? `/master/design-dashboard?open=${encodeURIComponent(id)}`;

async function patchSheet(id: string, body: Record<string, unknown>): Promise<boolean> {
  try {
    const r = await apiFetch(`/api/design-sheets/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})) as { error?: string | null };
    return r.ok && !j.error;
  } catch { return false; }
}
async function archiveSheet(id: string): Promise<boolean> {
  try {
    const r = await apiFetch(`/api/design-sheets/${encodeURIComponent(id)}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({})) as { error?: string | null };
    return r.ok && !j.error;
  } catch { return false; }
}

const dayLabel = (day: string | null, t: T) => (day ? new Date(`${day}T00:00:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short" }) : t("ไม่มีกำหนด", "no deadline"));

export function useSheetCardMenu(d: CardMenuDeps) {
  const { t } = d;

  /** แก้ช่องเดียวหลายใบพร้อมกัน (ค่าแต่ละใบต่างกันได้ — ใช้ตอนย้อนกลับ) · ย้อนกลับได้ */
  async function setFieldMany(field: Field, values: Map<string, string | null>, doneText: (n: number) => string, isUndo = false) {
    const prev = new Map<string, string | null>();
    for (const s of d.sheets) if (values.has(s.id)) prev.set(s.id, field === "deadline" ? (s.deadline ? String(s.deadline).slice(0, 10) : null) : ((s[field] as string | null) ?? null));
    const ids = Array.from(prev.keys()).filter((id) => prev.get(id) !== values.get(id));
    if (!ids.length) return;
    d.setSheets((items) => items.map((it) => (values.has(it.id) && ids.includes(it.id) ? { ...it, [field]: values.get(it.id) ?? null } : it)));
    const results = await Promise.all(ids.map((id) => patchSheet(id, { [field]: values.get(id) ?? null })));
    const failed = ids.filter((_, i) => !results[i]);
    if (failed.length) d.setSheets((items) => items.map((it) => (failed.includes(it.id) ? { ...it, [field]: prev.get(it.id) ?? null } : it)));
    const ok = ids.filter((id) => !failed.includes(id));
    if (!ok.length) { d.say("error", t("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save, please try again")); return; }
    const failNote = failed.length ? t(` · ไม่สำเร็จ ${failed.length} ใบ`, ` · ${failed.length} failed`) : "";
    if (isUndo) { d.say("success", t(`ย้อนกลับแล้ว ${ok.length} ใบ`, `Undone ${ok.length}`) + failNote); return; }
    const back = new Map(ok.map((id) => [id, prev.get(id) ?? null] as const));
    d.say(failed.length ? "error" : "success", doneText(ok.length) + failNote, () => void setFieldMany(field, back, doneText, true));
  }

  /** ย้ายไปถังขยะ (เก็บเข้ากรุ — กู้ได้) · ย้อนกลับ = กู้คืนทุกใบ */
  async function trashMany(ids: string[]) {
    const removed = d.sheets.filter((s) => ids.includes(s.id));
    if (!removed.length) return;
    d.setSheets((items) => items.filter((it) => !ids.includes(it.id)));
    const results = await Promise.all(removed.map((s) => archiveSheet(s.id)));
    const failed = removed.filter((_, i) => !results[i]);
    if (failed.length) d.setSheets((items) => [...failed, ...items]);
    const ok = removed.filter((s) => !failed.includes(s));
    if (!ok.length) { d.say("error", t("ย้ายไปถังขยะไม่สำเร็จ", "Couldn't move to trash")); return; }
    const label = ok.length === 1 ? ok[0].code : t(`${ok.length} ใบ`, `${ok.length} sheets`);
    d.say(failed.length ? "error" : "success", t(`ย้าย ${label} ไปถังขยะแล้ว (กู้ได้ที่กรุ)`, `Moved ${label} to trash (restorable)`) + (failed.length ? t(` · ไม่สำเร็จ ${failed.length} ใบ`, ` · ${failed.length} failed`) : ""), async () => {
      const back = await Promise.all(ok.map((s) => patchSheet(s.id, { is_active: true })));
      const n = back.filter(Boolean).length;
      d.silentRefresh();
      d.say(n ? "success" : "error", n ? t(`กู้คืนแล้ว ${n} ใบ`, `Restored ${n}`) : t("กู้คืนไม่สำเร็จ", "Couldn't restore"));
    });
  }

  const today = todayBangkok();
  const deadlineChoices = (onPick: (day: string | null) => void, current: string | null): ContextMenuItem[] => [
    ...([["today", t("วันนี้", "Today"), today], ["tomorrow", t("พรุ่งนี้", "Tomorrow"), addDaysYmd(today, 1)], ["p3", t("+3 วัน", "+3 days"), addDaysYmd(today, 3)],
      ["p7", t("+7 วัน", "+7 days"), addDaysYmd(today, 7)], ["eom", t("สิ้นเดือน", "End of month"), endOfMonthYmd(today)]] as const)
      .map(([key, label, day]) => ({ type: "radio" as const, key, label, hint: dayLabel(day, t), checked: current === day, onSelect: () => onPick(day) })),
    { type: "submenu", key: "pick", icon: "calendar", label: t("เลือกวัน…", "Pick a date…"), width: 260, render: (close) => <DayPick initial={current} t={t} onPick={(day) => { onPick(day); close(); }} /> },
    { type: "divider", key: "d" },
    { key: "none", icon: "circle-x", label: t("ไม่มีกำหนดส่ง", "No deadline"), disabled: current === null, onSelect: () => onPick(null) },
  ];

  function itemsForSheet(s: DesignSheetListItem): ContextMenuItem[] {
    const own = sheetIsOwn(s);
    const curDay = s.deadline ? String(s.deadline).slice(0, 10) : null;
    const link = sheetLink(s.id);
    const items: ContextMenuItem[] = [
      { key: "open", icon: "eye", label: t("เปิดใบงาน", "Open sheet"), shortcut: "Enter", onSelect: () => d.openDetail(s.id) },
    ];
    if (d.canEdit) {
      items.push(d.isDesktop
        ? { type: "submenu", key: "status", icon: "arrows-exchange", label: t("เปลี่ยนสถานะ", "Change status"), shortcut: "S",
            items: statusOptsFor(d.statusMeta, own, s.status).map(([k, label]) => ({ type: "radio" as const, key: k, label, checked: s.status === k, onSelect: () => d.moveStatus(s.id, k) })) }
        : { key: "status", icon: "arrows-exchange", label: t("เปลี่ยนสถานะ", "Change status"), hint: d.statusMeta.map[s.status]?.label, onSelect: () => d.openQuickStatus(s) });
      items.push({ type: "submenu", key: "deadline", icon: "calendar-event", label: t("เลื่อนกำหนดส่ง", "Change deadline"), shortcut: "D", items: deadlineChoices((day) => d.moveDeadline(s.id, day), curDay) });
    }
    items.push({ type: "divider", key: "d1" });
    items.push({ key: "ticket", icon: "tool", label: t("เปิดตั๋วงานช่าง", "Open pattern ticket"), shortcut: "T", onSelect: () => { window.location.href = `/design/pattern-tickets?ds=${encodeURIComponent(s.id)}`; } });
    if (d.canTasks) items.push({ key: "board", icon: "presentation", label: t("ส่งขึ้นกระดาน", "Send to board"), shortcut: "B", onSelect: () => d.sendToBoard([s.id]) });
    if (d.canCreate) items.push({ key: "sku", icon: "tag", label: t("สร้าง SKU", "Create SKU"), shortcut: "K", onSelect: () => d.openSku(s.id) });
    items.push({ type: "divider", key: "d2" });
    items.push({ key: "copy", icon: "link", label: t("คัดลอกลิงก์", "Copy link"), shortcut: "L", onSelect: () => {
      void navigator.clipboard?.writeText(link).then(() => d.say("success", t(`คัดลอกลิงก์ ${s.code} แล้ว`, `Copied link to ${s.code}`)), () => d.say("error", t("คัดลอกไม่ได้", "Couldn't copy")));
    } });
    items.push({ key: "tab", icon: "external-link", label: t("เปิดในแท็บใหม่", "Open in new tab"), shortcut: "O", onSelect: () => { window.open(link, "_blank", "noopener"); } });
    if (d.canEdit) {
      items.push({ type: "submenu", key: "note", icon: "note", label: s.note ? t("แก้โน้ต", "Edit note") : t("เพิ่มโน้ต", "Add note"), shortcut: "N", width: 300,
        render: (close) => <NoteEdit initial={s.note ?? ""} t={t} onCancel={close} onSave={(v) => { close(); void setFieldMany("note", new Map([[s.id, v.trim() || null]]), () => t(`บันทึกโน้ต ${s.code} แล้ว`, `Saved note on ${s.code}`)); }} /> });
      items.push({ key: "select", icon: "square-check", label: t("เลือกหลายใบ…", "Select multiple…"), shortcut: "M", onSelect: () => d.startSelect(s.id) });
      if (d.openMerge) items.push({ key: "merge", icon: "stack", label: t("รวมกับใบอื่น…", "Merge with another…"), onSelect: () => d.openMerge?.([s.id]) });
      items.push({ key: "trash", icon: "trash", label: t("ย้ายไปถังขยะ", "Move to trash"), danger: true, onSelect: () => void trashMany([s.id]) });
    }
    return items;
  }

  function itemsForBatch(ids: string[]): ContextMenuItem[] {
    const picked = d.sheets.filter((s) => ids.includes(s.id));
    const n = picked.length;
    if (!n) return [];
    const items: ContextMenuItem[] = [{ type: "section", key: "h", label: t(`ทำกับ ${n} ใบที่เลือก`, `Apply to ${n} selected`) }];
    if (d.canEdit) {
      // เฉพาะสถานะที่ใช้ได้ทุกใบ (ใบแบรนด์ตัวเองไม่มีสถานะเฉพาะงานลูกค้า)
      const allowed = picked.map((s) => new Set(statusOptsFor(d.statusMeta, sheetIsOwn(s), null).map(([k]) => k)));
      const opts = d.statusMeta.opts.filter(([k]) => allowed.every((set) => set.has(k)));
      items.push({ type: "submenu", key: "status", icon: "arrows-exchange", label: t("เปลี่ยนสถานะ", "Change status"), shortcut: "S",
        items: opts.map(([k, label]) => ({ key: k, label, onSelect: () => void setFieldMany("status", new Map(picked.map((s) => [s.id, k])), (c) => t(`ย้าย ${c} ใบไป ${label} แล้ว`, `Moved ${c} to ${label}`)) })) });
      items.push({ type: "submenu", key: "deadline", icon: "calendar-event", label: t("เลื่อนกำหนดส่ง", "Change deadline"), shortcut: "D",
        items: deadlineChoices((day) => void setFieldMany("deadline", new Map(picked.map((s) => [s.id, day])), (c) => t(`เลื่อนกำหนดส่ง ${c} ใบเป็น ${dayLabel(day, t)} แล้ว`, `${c} now due ${dayLabel(day, t)}`)), null) });
    }
    if (d.canTasks) items.push({ key: "board", icon: "presentation", label: t("ส่งขึ้นกระดาน", "Send to board"), shortcut: "B", onSelect: () => d.sendToBoard(picked.map((s) => s.id)) });
    if (d.canEdit && d.openMerge && n === 2) items.push({ key: "merge", icon: "stack", label: t("รวม 2 ใบนี้เป็นใบเดียว…", "Merge these 2 into one…"), onSelect: () => d.openMerge?.(picked.map((s) => s.id)) });
    if (d.canEdit) items.push({ key: "trash", icon: "trash", label: t(`ย้าย ${n} ใบไปถังขยะ`, `Move ${n} to trash`), danger: true, onSelect: () => void trashMany(picked.map((s) => s.id)) });
    return items;
  }

  return { itemsForSheet, itemsForBatch, setFieldMany, trashMany };
}

function DayPick({ initial, t, onPick }: { initial: string | null; t: T; onPick: (day: string) => void }) {
  const [v, setV] = useState(initial ?? "");
  return (
    <div className="space-y-2 p-2">
      <DateInput value={v} onChange={setV} quick={false} />
      <button type="button" disabled={!v} onClick={() => onPick(v)}
        className="h-9 w-full rounded-lg bg-blue-600 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40">{t("ตั้งกำหนดส่ง", "Set deadline")}</button>
    </div>
  );
}

function NoteEdit({ initial, t, onSave, onCancel }: { initial: string; t: T; onSave: (v: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(initial);
  return (
    <div className="space-y-2 p-2">
      <textarea autoFocus value={v} onChange={(e) => setV(e.target.value)} rows={4}
        onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); onSave(v); } }}
        placeholder={t("พิมพ์โน้ตของงานนี้…", "Write a note…")}
        className="w-full resize-y rounded-lg border border-slate-200 p-2 text-sm outline-none focus:border-blue-400" />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => onSave(v)} disabled={v === initial}
          className="h-8 rounded-lg bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40">{t("บันทึก", "Save")} <span className="opacity-70">Ctrl+Enter</span></button>
      </div>
    </div>
  );
}
