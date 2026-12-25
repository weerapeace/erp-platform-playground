"use client";

/** พนักงานประจำขั้น (Workflow รอบ 2) — ค้นเลือกหลายคน · 1 คนอยู่ได้ขั้นเดียว · ดึงทั้งแผนก · เอาชื่อออก = ที่นั่งยังอยู่ */
import { AvatarView } from "@/components/avatar-maker";
import { SearchableMultiSelect } from "@/components/searchable-select";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { FlowDept, FlowPerson, FlowStep } from "@/lib/warehouse-flow";

export function PeopleField({ step, steps, people, departments, canEdit, onChange, onDept }: {
  step: FlowStep; steps: FlowStep[]; people: Map<string, FlowPerson>; departments: FlowDept[]; canEdit: boolean;
  onChange: (ids: string[]) => void; onDept: () => void;
}) {
  const t = useT(), empty = step.workers - step.employee_ids.length;
  const deptName = (id: string | null) => { const d = departments.find((x) => x.id === id); return d ? t(d.name, d.name_en || d.name) : ""; };
  const at = (id: string) => steps.findIndex((s) => s.id !== step.id && s.employee_ids.includes(id));
  const options = [...people.values()].map((p) => { const i = at(p.id); return { value: p.id, label: p.nickname || p.name, sub: [p.nickname ? p.name : "", deptName(p.department_id), i >= 0 ? t(`อยู่ขั้น ${i + 1} เลือก = ย้ายมา`, `In step ${i + 1}, picking moves them`) : ""].filter(Boolean).join(" · "), searchText: `${p.name} ${p.nickname ?? ""} ${p.code ?? ""} ${deptName(p.department_id)}` }; });
  for (const id of step.employee_ids) if (!people.has(id)) options.push({ value: id, label: t("ไม่พบ (อาจลาออกแล้ว)", "Not found (may have left)"), sub: "", searchText: "" });
  return (
    <div>
      <div className="flex flex-wrap items-start gap-2">
        <SearchableMultiSelect className="min-w-[12rem] flex-1" values={step.employee_ids} options={options} disabled={!canEdit} placeholder={t("เลือกพนักงาน", "Choose people")} onChange={onChange} />
        {canEdit && <button type="button" onClick={onDept} disabled={!step.department_ids.length} title={step.department_ids.length ? undefined : t("เลือกแผนกของขั้นนี้ก่อน", "Pick this step's department first")}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"><Icon value="i:users" />{t("ดึงคนทั้งแผนกมาใส่", "Add whole department")}</button>}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {step.employee_ids.map((id) => {
          const p = people.get(id), label = p ? p.nickname || p.name : t("ไม่พบ (อาจลาออกแล้ว)", "Not found (may have left)");
          return (
            <div key={id} className="relative flex w-20 flex-col items-center rounded-lg border border-slate-200 bg-slate-50 px-1 pb-1 pt-2" title={p?.name}>
              {p?.chibi ? <AvatarView config={p.chibi.cfg} extra={p.chibi.extra} img3d={p.chibi.img3d} renderWidth={88} className="w-11" title={p.name} /> : <Icon value="i:user" className="my-5 text-2xl text-slate-400" />}
              <span className="mt-1 w-full truncate text-center text-xs text-slate-700">{label}</span>
              {canEdit && <button type="button" onClick={() => onChange(step.employee_ids.filter((x) => x !== id))} aria-label={t(`เอา ${label} ออก`, `Remove ${label}`)} className="absolute right-0 top-0 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:text-red-600"><Icon value="i:x" /></button>}
            </div>
          );
        })}
        {empty > 0 && <div className="flex min-h-[3rem] items-center rounded-lg border border-dashed border-slate-300 px-3 text-xs text-slate-500">{t(`ยังว่าง ${empty} ที่`, `${empty} open ${empty === 1 ? "seat" : "seats"}`)}</div>}
      </div>
    </div>
  );
}
