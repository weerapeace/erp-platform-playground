"use client";
/**
 * Vector Editor — แผงประวัติการแก้ (เซสชัน 5 · สเปก 8 / 19.2 / 22.3) บนแกน Undo เดิม (CommandHistory)
 *   ทุกก้าวเรียงจากเก่าไปใหม่ · คลิกก้าวไหน = ย้อน/ทำซ้ำไปถึงก้าวนั้น · ก้าวที่ย้อนแล้วเป็นสีจาง (ทำซ้ำได้จนกว่าจะแก้ใหม่)
 *   "บันทึกจุดนี้เป็นเวอร์ชัน" = ตั้งชื่อ (เช่น "ส่งลูกค้ารอบ 2") แล้วบันทึกลง Drive เป็นเวอร์ชันใหม่ (ต้นฉบับไม่ถูกแตะ)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx (แผงขวา "ประวัติ")
 */
import { useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icon";
import type { CommandHistory } from "@/lib/vector-editor/command-history";

const hhmm = (t: number) => new Date(t).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function HistoryPanel({ history, canSave, saving, onSaveVersion, marks }: { history: CommandHistory; canSave: boolean; saving: boolean; onSaveVersion: (note: string) => void; /** รหัสก้าว → "บันทึกเป็นเวอร์ชัน N ตรงนี้" */ marks?: Map<number, string> }) {
  useSyncExternalStore((cb) => history.subscribe(cb), () => history.depth + history.undoneEntries().length * 10000, () => 0);
  const done = history.entries(), undone = history.undoneEntries();
  const [note, setNote] = useState("");
  const row = (label: string, at: number | null, depth: number, state: "start" | "done" | "current" | "undone") => (
    <button key={`${depth}-${label}`} type="button" onClick={() => history.jumpTo(depth)} disabled={state === "current"}
      className={`flex min-h-7 w-full items-center gap-2 px-3 py-1 text-left text-[12px] ${state === "current" ? "bg-[#EEF2FC] font-medium text-[#1C1C1B]" : state === "undone" ? "text-[#B5B4AE] hover:bg-[#FAFAF8]" : "text-[#4A4A46] hover:bg-[#FAFAF8]"}`}
      title={state === "current" ? "อยู่ที่ก้าวนี้" : "คลิกเพื่อกลับไปที่ก้าวนี้"}>
      <span className="w-4 shrink-0 text-center text-[11px] text-[#A8A7A1]">{state === "current" ? <Icon name="circle-dot" /> : state === "start" ? <Icon name="file" /> : depth}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {at && <span className="shrink-0 text-[10px] tabular-nums text-[#A8A7A1]">{hhmm(at)}</span>}
    </button>
  );
  const mark = (id: number) => {
    const m = marks?.get(id);
    return m ? <div key={`m${id}`} className="mx-3 my-0.5 flex items-center gap-2 text-[10px] font-medium text-[#3C8A4A]"><span className="h-px flex-1 bg-[#BFDCC3]" /><Icon name="device-floppy" />{m}<span className="h-px flex-1 bg-[#BFDCC3]" /></div> : null;
  };
  return (
    <div className="pb-2">
      <div className="max-h-[40vh] overflow-y-auto">
        {row("เปิดไฟล์", null, 0, done.length === 0 ? "current" : "start")}
        {done.map((e, i) => [row(e.label, e.at, i + 1, i === done.length - 1 ? "current" : "done"), mark(e.id)])}
        {undone.map((e, i) => [row(e.label, e.at, done.length + i + 1, "undone"), mark(e.id)])}
      </div>
      {!done.length && !undone.length && <p className="px-3 pt-1 text-[11px] text-[#8A8984]">ยังไม่ได้แก้อะไร — ทุกการแก้จะขึ้นที่นี่ (ย้อนได้สูงสุด 300 ก้าว)</p>}
      {canSave && (
        <div className="mt-2 flex items-center gap-1.5 border-t border-[#F1F0EC] px-3 pt-2">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="ตั้งชื่อเวอร์ชัน เช่น ส่งลูกค้ารอบ 2"
            className="h-7 min-w-0 flex-1 rounded-md border border-[#E6E5E1] px-2 text-[12px] focus:border-[#1C1C1B] focus:outline-none" />
          <button type="button" disabled={saving || !done.length} onClick={() => { onSaveVersion(note); setNote(""); }}
            className="h-7 shrink-0 rounded-md bg-[#1C1C1B] px-2.5 text-[12px] font-medium text-white hover:bg-black disabled:opacity-40">{saving ? "กำลังบันทึก…" : "บันทึกเป็นเวอร์ชัน"}</button>
        </div>
      )}
    </div>
  );
}
