"use client";

/** นั่ง/ยืน + สีของจุดงาน (Workflow รอบ 3) — แยกโต๊ะ · ตัวเครื่อง · เก้าอี้ · ใช้สีเดียวกันกับทั้งแผนก/เครื่องแบบเดียวกัน */
import { useState } from "react";
import { Choice } from "@/components/choice";
import { ColorFamilyPicker } from "@/components/color-picker/family-picker";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { SeatChoice } from "../machine-fields";
import { darkHead, HEAD_COLOR, seatColor, WH_CAT_BY_KEY, type SeatKind } from "@/lib/warehouse-catalog";
import { BODY_COLOR, colorParts, isSit, machineOf, seatFixed, SIT_ZONE, STAND_ZONE, type FlowColors } from "@/lib/warehouse-flow-station";
import type { FlowStep } from "@/lib/warehouse-flow";

type Part = keyof FlowColors;
export function LookField({ step, steps, canEdit, onSeat, onColors, onSpread }: {
  step: FlowStep; steps: FlowStep[]; canEdit: boolean; onSeat: (v: SeatKind) => void; onColors: (c: FlowColors | null) => void;
  /** ใช้สีชุดนี้กับขั้นอื่นด้วย */ onSpread: (ids: string[]) => void;
}) {
  const t = useT(), key = machineOf(step).key, sit = isSit(step), linked = !!step.item_id;
  const parts: Part[] = [...(linked ? [] : colorParts(key)), ...(sit ? (["chair"] as const) : [])];
  const [open, setOpen] = useState<Part>("top"), part = parts.includes(open) ? open : parts[0];
  const base: Record<Part, string> = { top: WH_CAT_BY_KEY[key].color, body: colorParts(key).includes("top") ? (darkHead(WH_CAT_BY_KEY[key].shape) ? HEAD_COLOR : BODY_COLOR) : WH_CAT_BY_KEY[key].color, chair: seatColor(step.seat) };
  const label: Record<Part, [string, string]> = { top: ["โต๊ะ", "Table"], body: ["ตัวเครื่อง", "Machine"], chair: ["เก้าอี้", "Chair"] };
  const now = part ? step.colors?.[part] ?? null : null;
  const set = (hex: string | null) => { if (!part) return; const n = { ...step.colors }; if (hex) n[part] = hex; else delete n[part]; onColors(Object.keys(n).length ? n : null); };
  const alike = steps.filter((s) => s.id !== step.id && machineOf(s).key === key).map((s) => s.id), dept = steps.filter((s) => s.id !== step.id && s.department_ids.some((d) => step.department_ids.includes(d))).map((s) => s.id);
  const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="space-y-3">
      <SeatChoice disabled={!canEdit || seatFixed(step)} label={t("ท่าทำงาน", "Working position")} note={t(`เผื่อที่ข้างหลัง ${sit ? SIT_ZONE : STAND_ZONE} ม.`, `${sit ? SIT_ZONE : STAND_ZONE} m kept clear behind`)}
        value={!sit ? "none" : !step.seat || step.seat === "none" ? "back" : step.seat} onChange={onSeat} />
      {seatFixed(step) && <p className="text-xs text-slate-500">{t("เก้าอี้ตามเครื่องในผังจริง เปลี่ยนที่โหมดจัดผัง", "The chair follows the linked machine. Change it in layout mode.")}</p>}
      {linked && <p className="text-xs text-slate-500">{t("สีโต๊ะ/เครื่องมาจากของในผังจริง เปลี่ยนที่โหมดจัดผัง", "Table and machine colours come from the linked layout item. Change them in layout mode.")}</p>}
      {part && (
        <div className="space-y-2">
          <Choice use="one" fill label={t("สี", "Colour")} options={parts.map((p) => ({ key: p, label: label[p][0], label_en: label[p][1] }))} value={part} onChange={setOpen} />
          <div className="flex items-center gap-2 text-xs text-slate-600"><span className="h-6 w-6 rounded-full border border-slate-300" style={{ background: now ?? base[part] }} />{now ?? t("สีเดิมของเครื่อง", "Default colour")}
            {canEdit && now && <button type="button" className="ml-auto h-9 px-2 text-blue-700 hover:underline" onClick={() => set(null)}>{t("กลับสีเดิม", "Use default")}</button>}</div>
          <ColorFamilyPicker key={part} set="general" ro={!canEdit} value={now ? { color: now, th: now, en: now } : null} onChange={(c) => set(c?.color ?? null)} />
        </div>
      )}
      {canEdit && parts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={btn} disabled={!alike.length} onClick={() => onSpread(alike)}><Icon value="i:palette" />{t(`ใช้กับเครื่องแบบเดียวกัน (${alike.length})`, `Apply to same machines (${alike.length})`)}</button>
          <button type="button" className={btn} disabled={!dept.length} title={step.department_ids.length ? undefined : t("เลือกแผนกของขั้นนี้ก่อน", "Pick this step's department first")} onClick={() => onSpread(dept)}><Icon value="i:users" />{t(`ใช้กับทั้งแผนก (${dept.length})`, `Apply to department (${dept.length})`)}</button>
        </div>
      )}
    </div>
  );
}
