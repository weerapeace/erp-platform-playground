"use client";
/**
 * Vector Editor — หน้าต่างตั้งค่างานโรงงานเครื่องหนัง (เซสชัน 9): เส้นเย็บ · เผื่อขอบ · บากรอย · เจาะรู
 *   ใช้กับเส้นที่เลือกบนผ้าใบ · ช่องค่าตั้งมาจากทะเบียน FACTORY_TOOL_ACTIONS (lib/vector-editor/leather) ที่เดียว
 *   กด "ใส่ลงผ้าใบ" → กลุ่มใหม่ ย้อนได้ (Ctrl+Z) · ค่าที่ตั้งจำไว้ในเครื่องต่อชนิดงาน
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { useEffect, useState } from "react";
import { BottomSheet, ERPModal } from "@/components/modal";
import { StepInput } from "@/components/step-input";
import { FACTORY_TOOL_ACTIONS, factoryDefaults, type FactoryParam, type FactoryToolAction } from "@/lib/vector-editor/leather";

type Values = Record<string, number | string | boolean>;
type Props = {
  open: boolean; phone: boolean; onClose: () => void;
  /** ชนิดที่เปิด (stitch / notch / punch / seam) */
  initial: FactoryToolAction["id"];
  /** จำนวนชิ้นที่เลือก (โชว์บอกผู้ใช้) */
  selectedCount: number;
  /** คืนจำนวนที่สร้าง (0 = ไม่ได้ผล → ไม่ปิดหน้าต่าง) */
  onRun: (a: FactoryToolAction, v: Values) => number;
};

const STORE = "ve-factory-values-v1";
const load = (): Record<string, Values> => { try { return JSON.parse(localStorage.getItem(STORE) ?? "{}") ?? {}; } catch { return {}; } };
const save = (id: string, v: Values) => { try { localStorage.setItem(STORE, JSON.stringify({ ...load(), [id]: v })); } catch { /* ไม่เป็นไร */ } };
const withDefaults = (a: FactoryToolAction): Values => ({ ...factoryDefaults(a), ...(load()[a.id] ?? {}) });

export function FactoryModal({ open, phone, onClose, initial, selectedCount, onRun }: Props) {
  const [id, setId] = useState<FactoryToolAction["id"]>(initial);
  const action = FACTORY_TOOL_ACTIONS.find((a) => a.id === id) ?? FACTORY_TOOL_ACTIONS[0];
  const [vals, setVals] = useState<Values>(() => withDefaults(action));
  useEffect(() => { if (open) setId(initial); }, [open, initial]);
  useEffect(() => { if (open) setVals(withDefaults(action)); }, [open, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: string, v: number | string | boolean) => setVals((o) => ({ ...o, [k]: v }));

  const field = (p: FactoryParam) => {
    const v = vals[p.key] ?? p.default;
    if (typeof p.default === "boolean") {
      return <label key={p.key} className="flex items-center gap-2 text-[13px] text-[#3E3E3A]"><input type="checkbox" checked={v === true} onChange={(e) => set(p.key, e.target.checked)} />{p.label}</label>;
    }
    if (p.options) {
      return (
        <div key={p.key}>
          <div className="mb-1 text-xs text-[#6B6B66]">{p.label}</div>
          <div className="flex flex-wrap gap-1">
            {p.options.map((o) => <button key={o.key} type="button" onClick={() => set(p.key, o.key)} className={`h-8 rounded-full px-3 text-xs ${v === o.key ? "bg-[#1C1C1B] text-white" : "bg-[#F0EFEB] text-[#3E3E3A]"}`}>{o.label}</button>)}
          </div>
        </div>
      );
    }
    if (typeof p.default === "string") {
      return (
        <label key={p.key} className="block text-xs text-[#6B6B66]">{p.label}
          <input value={String(v)} onChange={(e) => set(p.key, e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-[#DCDBD6] px-2 text-sm text-[#1C1C1B]" />
        </label>
      );
    }
    return (
      <label key={p.key} className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-[13px] text-[#3E3E3A]">{p.label}</span>
        <StepInput value={typeof v === "number" ? v : Number(p.default)} step={p.step ?? 1} min={p.min} max={p.max} unit={p.unit === "mm" ? "มม." : undefined}
          className="h-8 w-28 text-[12px]" ariaLabel={p.label} onChange={(n) => n != null && set(p.key, n)} />
      </label>
    );
  };

  const run = () => { const n = onRun(action, vals); if (n > 0) { save(action.id, vals); onClose(); } };
  const body = (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">
        {FACTORY_TOOL_ACTIONS.map((a) => <button key={a.id} type="button" onClick={() => setId(a.id)} className={`h-8 rounded-full px-3 text-xs ${id === a.id ? "bg-[#1C1C1B] text-white" : "bg-[#F0EFEB] text-[#3E3E3A]"}`}>{a.label.replace(/\s*\(.*\)$/, "")}</button>)}
      </div>
      <div className="text-xs text-[#6B6B66]">{selectedCount ? `ใช้กับเส้นที่เลือก ${selectedCount.toLocaleString()} ชิ้น` : "ยังไม่ได้เลือกเส้น — ปิดหน้าต่างแล้วเลือกเส้นขอบของชิ้นงานก่อน"}</div>
      <div className="space-y-2.5">{action.params.map(field)}</div>
      <div className="flex justify-between gap-2 pt-1">
        <button type="button" onClick={() => setVals(factoryDefaults(action))} className="h-10 rounded-lg border border-[#DCDBD6] bg-white px-3 text-sm">คืนค่าเริ่มต้น</button>
        <button type="button" onClick={run} disabled={!selectedCount} className="h-10 flex-1 rounded-lg bg-[#1C1C1B] text-sm font-medium text-white disabled:opacity-40">ใส่ลงผ้าใบ</button>
      </div>
      <div className="text-[11px] text-[#A8A7A1]">ผลเป็นกลุ่มใหม่ สีตามโปรไฟล์เครื่อง (เย็บ = เขียว · บาก = ม่วงแดง · เจาะ = ฟ้า) · ย้อนด้วย Ctrl+Z · ส่งออก DXF/PDF แยกเลเยอร์ได้จากเมนูส่งออก</div>
    </div>
  );
  const title = "งานโรงงานเครื่องหนัง";
  return phone
    ? <BottomSheet open={open} onClose={onClose} title={title}>{body}</BottomSheet>
    : <ERPModal open={open} onClose={onClose} title={title} size="sm">{body}</ERPModal>;
}
