"use client";

/**
 * ป๊อปตั้งค่ารายรุ่นของหน้าแนะนำสั่งซื้อ/สั่งผลิต — ข้อ 1 (ระยะรอของ/กันเหลือ) · 2 (ผลิตเอง/ซื้อ) · 6 (จำนวนขั้นต่ำ)
 *   บันทึก/ล้างค่า → PATCH /api/reorder/rules (audit) · ผู้เรียกทำปุ่ม "ย้อนกลับ" จาก previous ที่ได้กลับมา
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { DAYS_MAX, MOQ_MAX, type ParentRule, type ReorderDefaults, type SupplyMode } from "@/lib/reorder";

const numOrEmpty = (v: number | undefined) => (v == null ? "" : String(v));

export function ReorderRuleModal({ title, current, defaults, autoMode, onSave, onClose }: {
  title: string;
  current: ParentRule | null;
  defaults: ReorderDefaults;
  /** ผลิต/ซื้อ ที่ระบบเดาจากสูตร/ร้าน (ไว้บอกในตัวเลือก "อัตโนมัติ") */
  autoMode: SupplyMode | null;
  onSave: (rule: ParentRule | null) => Promise<void>;
  onClose: () => void;
}) {
  const [lead, setLead] = useState(numOrEmpty(current?.lead));
  const [safety, setSafety] = useState(numOrEmpty(current?.safety));
  const [moq, setMoq] = useState(numOrEmpty(current?.moq));
  const [mode, setMode] = useState<"" | SupplyMode>(current?.mode ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dirty = lead !== numOrEmpty(current?.lead) || safety !== numOrEmpty(current?.safety) || moq !== numOrEmpty(current?.moq) || mode !== (current?.mode ?? "");

  const check = (v: string, lo: number, hi: number) => v === "" || (/^\d+$/.test(v) && Number(v) >= lo && Number(v) <= hi);
  const save = async (clear = false) => {
    if (!clear) {
      if (!check(lead, 1, DAYS_MAX) || !check(safety, 0, DAYS_MAX)) { setErr(`วันต้องเป็นตัวเลข 0–${DAYS_MAX}`); return; }
      if (!check(moq, 1, MOQ_MAX)) { setErr(`จำนวนขั้นต่ำต้องเป็นตัวเลข 1–${MOQ_MAX.toLocaleString("th-TH")}`); return; }
    }
    setBusy(true); setErr(null);
    try {
      const rule: ParentRule = {};
      if (lead) rule.lead = Number(lead);
      if (safety) rule.safety = Number(safety);
      if (moq && Number(moq) > 1) rule.moq = Number(moq);
      if (mode) rule.mode = mode;
      await onSave(clear || Object.keys(rule).length === 0 ? null : rule);
      onClose();
    } catch (e) { setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const inp = "h-9 w-24 rounded-lg border border-slate-300 px-2 text-right text-sm";
  return (
    <ERPModal open onClose={onClose} size="sm" title={title} hasUnsavedChanges={dirty}
      description="ใช้กับทุกสี/ทุกไซซ์ของรุ่นนี้ · เว้นว่าง = ใช้ค่าเริ่มของหน้า"
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          {current ? <button type="button" onClick={() => void save(true)} disabled={busy} className="h-9 rounded-lg px-3 text-sm text-rose-600 hover:bg-rose-50 disabled:opacity-50">ล้างค่าที่ตั้ง</button> : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">ยกเลิก</button>
            <button type="button" onClick={() => void save()} disabled={busy || !dirty} className="h-9 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
          </div>
        </div>
      )}>
      <div className="space-y-3 text-sm">
        <div>
          <div className="mb-1 text-slate-700">ผลิตเอง หรือ ซื้อ</div>
          <div className="flex flex-wrap gap-1.5">
            {([["", `อัตโนมัติ${autoMode ? ` (${autoMode === "make" ? "ผลิต" : "ซื้อ"})` : " (ยังไม่รู้)"}`], ["make", "ผลิตเอง"], ["buy", "ซื้อ"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setMode(k)} className={`h-8 rounded-full border px-3 text-xs ${mode === k ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
            ))}
          </div>
        </div>
        <label className="flex items-center justify-between gap-2"><span className="text-slate-700">ระยะรอของ (วัน)</span><input className={inp} inputMode="numeric" value={lead} onChange={(e) => setLead(e.target.value.trim())} placeholder={String(defaults.lead)} /></label>
        <label className="flex items-center justify-between gap-2"><span className="text-slate-700">กันเหลือ (วัน)</span><input className={inp} inputMode="numeric" value={safety} onChange={(e) => setSafety(e.target.value.trim())} placeholder={String(defaults.safety)} /></label>
        <label className="flex items-center justify-between gap-2"><span className="text-slate-700">สั่งขั้นต่ำ / ทีละ (ชิ้น)</span><input className={inp} inputMode="numeric" value={moq} onChange={(e) => setMoq(e.target.value.trim())} placeholder="ไม่ปัด" /></label>
        <p className="text-[11px] text-slate-400">สั่งขั้นต่ำ = ปัดจำนวนที่ควรสั่งขึ้นเป็นทวีคูณ เช่น ผลิตทีละ 50 · ระยะรอของของร้าน (ถ้าตั้งไว้ในหน้าตั้งค่าร้าน) ใช้กับสินค้าที่ซื้อโดยอัตโนมัติ</p>
        {err && <p className="text-xs text-rose-600">{err}</p>}
      </div>
    </ERPModal>
  );
}
