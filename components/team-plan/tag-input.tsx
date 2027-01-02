"use client";
/**
 * 🏷 แท็ก/โปรเจกต์ของงานในแผนงานทีม (PlanTagInput ใช้ร่วมกับหน้าเทรนด์ผ่าน words)
 *   PlanTagChip  = ป้ายแท็ก (สีคงที่ต่อชื่อ · lib/team-plan tagColor)
 *   PlanTagInput = พิมพ์แล้ว Enter / จุลภาค เพื่อเพิ่ม · × เอาออก · แนะนำแท็กที่ทีมใช้อยู่ (กดเพิ่มได้เลย)
 *     หน้าอื่นที่ต้องพิมพ์คำหลายคำ (เช่น คำค้น Pinterest ของหมวดเทรนด์) ส่ง words = กฎ/ข้อความของตัวเอง · ไม่ส่ง = แท็กแผนงานแบบเดิม
 * กฎแท็ก (ตัดซ้ำ/ยาวสุด/สูงสุด) = cleanPlanTags ใน lib/team-plan — ใช้ตัวเดียวกับ API
 */
import { useState, type ReactNode } from "react";
import { cleanPlanTags, PLAN_TAG_MAX, tagColor } from "@/lib/team-plan";

export function PlanTagChip({ tag, onRemove, onClick, active = false }: { tag: string; onRemove?: () => void; onClick?: () => void; active?: boolean }) {
  const c = tagColor(tag);
  const body = <><span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: c }} />{tag}</>;
  const cls = `inline-flex max-w-[12rem] items-center gap-1 truncate rounded px-1.5 py-0.5 text-[11px] whitespace-nowrap ${active ? "ring-1 ring-violet-400" : ""}`;
  const style = { background: `${c}14`, color: c };
  return (
    <span className={cls} style={style}>
      {onClick ? <button type="button" onClick={onClick} className="inline-flex items-center gap-1 truncate">{body}</button> : body}
      {onRemove && <button type="button" onClick={onRemove} aria-label={`เอาแท็ก ${tag} ออก`} className="ml-0.5 opacity-60 hover:opacity-100">×</button>}
    </span>
  );
}

/** กฎของช่องที่ไม่ใช่แท็กแผนงาน — icon ขึ้นต้นช่อง · chipClass = สีป้ายคำ */
export type WordInputRules = { clean: (v: string[]) => string[]; max: number; label: string; placeholder: string; fullText: string; removeLabel: (w: string) => string; chipClass: string; icon?: ReactNode };

export function PlanTagInput({ value, onChange, suggestions = [], disabled = false, words }: {
  value: string[]; onChange: (tags: string[]) => void; suggestions?: string[]; disabled?: boolean; words?: WordInputRules;
}) {
  const [text, setText] = useState("");
  const full = value.length >= (words?.max ?? PLAN_TAG_MAX);
  const add = (raw: string) => {
    const next = (words?.clean ?? cleanPlanTags)([...value, ...raw.split(",")]);
    if (next.length !== value.length) onChange(next);
    setText("");
  };
  const remaining = suggestions.filter((s) => !value.some((v) => v.toLowerCase() === s.toLowerCase()))
    .filter((s) => !text.trim() || s.toLowerCase().includes(text.trim().toLowerCase())).slice(0, 8);
  return (
    <div>
      <div className="flex min-h-9 flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1 focus-within:ring-2 focus-within:ring-violet-400">
        {words?.icon}
        {value.map((t) => words ? (
          <span key={t} className={`inline-flex max-w-full items-center gap-1 rounded px-2 py-0.5 text-xs ${words.chipClass}`}>
            <span className="min-w-0 break-words">{t}</span>
            {!disabled && <button type="button" onClick={() => onChange(value.filter((x) => x !== t))} aria-label={words.removeLabel(t)} className="-mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded opacity-60 hover:opacity-100">×</button>}
          </span>
        ) : <PlanTagChip key={t} tag={t} onRemove={disabled ? undefined : () => onChange(value.filter((x) => x !== t))} />)}
        {!disabled && !full && (
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={words ? 500 : 40} aria-label={words?.label ?? "เพิ่มแท็ก"}
            placeholder={words ? words.placeholder : value.length ? "" : "เช่น เว็บ ISG แล้วกด Enter"}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === ",") && text.trim()) { e.preventDefault(); add(text); }
              if (e.key === "Backspace" && !text && value.length) onChange(value.slice(0, -1));
            }}
            onBlur={() => { if (text.trim()) add(text); }}
            className="h-7 min-w-[8rem] flex-1 border-0 bg-transparent px-1 text-sm focus:outline-none" />
        )}
      </div>
      {!disabled && !full && remaining.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-1">
          <span className="text-[11px] text-slate-400">ที่ทีมใช้:</span>
          {remaining.map((s) => <PlanTagChip key={s} tag={s} onClick={() => add(s)} />)}
        </div>
      )}
      {full && !disabled && <p className="mt-1 text-[11px] text-slate-400">{words ? words.fullText : <>ใส่ได้สูงสุด {PLAN_TAG_MAX} แท็ก</>}</p>}
    </div>
  );
}
