"use client";
/** ตัวเลือกรุ่น AI "เฉพาะครั้งที่กด" ของงานรายละเอียดสินค้า — ใช้ร่วมกันระหว่างปุ่มรายช่อง (./index) กับป๊อปคิดรวม (components/ai-product-detail) · คู่มือ docs/ai-field-draft.md */
import type React from "react";
import { useAiPrice } from "@/components/ai-price-tag";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";
import { ECONOMY_MODEL } from "@/lib/ai-caption-models";
import { formatAiThb, shortModelLabel } from "@/lib/ai-price";
import { useUserPref } from "@/lib/use-user-pref";

export const SERVICE = "ai.product_detail";
type Mode = "team" | "economy";
const parseMode = (v: unknown): Mode | null => (v === "team" || v === "economy" ? v : null);

/** รุ่นที่คนนี้เลือกไว้ (จำต่อคน · ปุ่ม "AI คิด" รายช่อง + ป๊อปคิดรวม ใช้ค่าเดียวกัน) — team = รุ่นที่ศูนย์ AI ตั้งไว้ · economy = Haiku เฉพาะครั้งที่กด ไม่เปลี่ยนค่าของทีม */
export function useAiMode() {
  const [saved, setMode] = useUserPref<Mode>("ai_field_model", "team", parseMode);
  const teamModel = useAiPrice(SERVICE)?.model ?? null;
  const canPick = teamModel !== ECONOMY_MODEL;   // ทีมตั้งเป็นรุ่นประหยัดอยู่แล้ว = ไม่มีอะไรให้เลือก
  const mode: Mode = canPick ? saved : "team";
  const model = mode === "economy" ? ECONOMY_MODEL : undefined;
  return { mode, setMode, canPick, model, name: shortModelLabel(model ?? teamModel).replace(/\s[\d.]+$/, "") };
}

function ModeMenu({ mode, pick }: { mode: Mode; pick: (m: Mode) => void }) {
  const t = useT();
  const team = useAiPrice(SERVICE);
  const eco = useAiPrice(SERVICE, null, ECONOMY_MODEL);
  const rows = [
    { m: "team" as const, name: shortModelLabel(team?.model) || t("รุ่นของทีม", "Team model"), note: t("รุ่นที่ทีมตั้งไว้ เขียนละเอียดกว่า", "Team default, richer writing"), cost: team?.cost },
    { m: "economy" as const, name: shortModelLabel(ECONOMY_MODEL), note: t("เร็ว ประหยัด", "Fast and cheap"), cost: eco?.cost },
  ];
  return (
    <div role="group" aria-label={t("เลือกรุ่น AI", "Choose AI model")}>
      {rows.map((r) => (
        <button key={r.m} type="button" aria-pressed={mode === r.m} onClick={() => pick(r.m)}
          className={`flex min-h-10 w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-slate-50 ${mode === r.m ? "bg-fuchsia-50 text-fuchsia-700" : "text-slate-700"}`}>
          <span><span className="block font-medium">{r.name}</span><span className="block text-[11px] text-slate-500">{r.note}</span></span>
          <span className="flex shrink-0 items-center gap-1 text-[11px] text-slate-500">{r.cost && `~${formatAiThb(r.cost.per_call_thb)}`}{mode === r.m && <Icon name="check" />}</span>
        </button>
      ))}
    </div>
  );
}

/** ลูกศรเลือกรุ่น ต่อท้ายปุ่ม — คลิกในเมนูไม่ไปถึง <label>/แถวของช่อง */
export function AiModePicker({ mode, setMode, disabled, className, label }: { label?: React.ReactNode; mode: Mode; setMode: (m: Mode) => void; disabled: boolean; className: string }) {
  const t = useT();
  return (
    <span className="inline-flex [&>div]:flex" onClick={(e) => e.stopPropagation()}>
      <Popover width={250} panelClassName="w-[250px] p-1" trigger={(toggle, open) => (
        <button type="button" disabled={disabled} aria-expanded={open} aria-label={t("เลือกรุ่น AI", "Choose AI model")} title={t("เลือกรุ่น AI", "Choose AI model")}
          onClick={(e) => { e.preventDefault(); toggle(); }} className={className}>{label}<Icon name="chevron-down" /></button>
      )}>
        {(close) => <ModeMenu mode={mode} pick={(m) => { setMode(m); close(); }} />}
      </Popover>
    </span>
  );
}
