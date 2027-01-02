"use client";
// ============================================================
// 🎯 ประเภทงาน (วัตถุประสงค์) ในป๊อปเพิ่มแผน — เจ้าของเลือก 2026-12-15
//   JobTypePicker = ชิปเลือก 1 ประเภท แบ่งกลุ่ม สินค้า / โปรโมท / แบรนด์ (กดซ้ำ = ล้าง)
//   ManageJobTypesModal = จัดการรายการ: เพิ่ม · แก้ (ชื่อ · ชื่ออังกฤษ · กลุ่ม · สี) · ลากเรียง · ลบแบบเก็บไว้ก่อน + ย้อนกลับ/กู้คืน
// ข้อมูล = lib/content-job-types (ui_config ใช้ร่วมทั้งทีม · audit ฝั่งเซิร์ฟเวอร์)
// ============================================================
import { useMemo, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { Icon } from "@/components/icon";
import { ColorInput } from "@/components/color-picker";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { tr } from "@/lib/lang";
import { useSWRLite, mutateSWR } from "@/lib/swr-lite";
import { useUserPref } from "@/lib/use-user-pref";
import { JOB_TYPE_GROUPS, activeJobTypes, jobTypeName, type JobType, type JobTypeGroup } from "@/lib/content-job-types";
import { listJobTypes, postJobTypes, JOB_TYPES_SWR_KEY } from "../../data";

export function useJobTypes() {
  const swr = useSWRLite(JOB_TYPES_SWR_KEY, listJobTypes, { revalidateOnFocus: false });
  const all = useMemo(() => swr.data ?? [], [swr.data]);   // อ้างอิงเดิมจนกว่าข้อมูลเปลี่ยน — ไม่งั้น effect ที่ผูกไว้วนไม่หยุด
  const active = useMemo(() => activeJobTypes(all), [all]);
  return { all, active, loading: swr.loading && !swr.data, set: (v: JobType[]) => mutateSWR(JOB_TYPES_SWR_KEY, v) };
}

/** นับว่าผู้ใช้เลือกประเภทงานไหนบ่อย (จำต่อผู้ใช้ทุกเครื่อง) → โชว์ 6 อันดับแรกก่อน · ใช้ร่วมป๊อปเพิ่มแผน + สร้างคอนเทนต์ */
const JOB_USAGE_PREF = "content_plan_job_type_usage";
export const JOB_TOP = 6;
const parseUsage = (v: unknown): Record<string, number> | null => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, n]) => typeof n === "number" && n > 0)) as Record<string, number>;
};
export function useJobUsage(): [Record<string, number>, (id: string) => void] {
  const [usage, setUsage] = useUserPref<Record<string, number>>(JOB_USAGE_PREF, {}, parseUsage);
  return [usage, (id) => setUsage({ ...usage, [id]: (usage[id] ?? 0) + 1 })];
}

/** จุดสี + ชื่อประเภทงาน (ใช้บนการ์ด/รายการ) */
export function JobTypeTag({ jt, size = "sm" }: { jt: JobType; size?: "xs" | "sm" }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border bg-white font-medium text-slate-700 ${size === "xs" ? "h-4 px-1.5 text-[9px]" : "h-5 px-2 text-[11px]"}`} style={{ borderColor: jt.color + "66" }}>
      <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: jt.color }} />{jobTypeName(jt)}
    </span>
  );
}

/** เรียงประเภทงานตามที่ผู้ใช้ใช้บ่อย (ครั้งมาก → น้อย) · เท่ากัน = ลำดับในรายการ (ค่าเริ่มต้นของคนที่ยังไม่เคยใช้) */
export function topJobTypes(list: JobType[], usage: Record<string, number>, n: number, keep?: string | null): JobType[] {
  const ranked = list.map((x, i) => ({ x, i, c: usage[x.id] ?? 0 })).sort((a, b) => b.c - a.c || a.i - b.i).map((r) => r.x);
  const top = ranked.slice(0, n);
  const kept = keep ? list.find((x) => x.id === keep) : null;
  return kept && !top.some((x) => x.id === kept.id) ? [...top, kept] : top;
}

/** ชิปเลือกประเภทงาน 1 อย่าง — value = id · กดตัวที่เลือกอยู่ = ล้าง
 *  usage + top = โหมดย่อ: โชว์ top ตัวที่ใช้บ่อย (ตัวที่เลือกอยู่โชว์เสมอ) + ชิป "+ ดูทั้งหมด (N)" กางรายการเต็มแบ่งกลุ่ม */
export function JobTypePicker({ value, onChange, list, loading, usage, top }: { value: string | null; onChange: (id: string | null) => void; list: JobType[]; loading?: boolean; usage?: Record<string, number>; top?: number }) {
  const t = useT();
  const [all, setAll] = useState(false);
  if (loading) return <div className="h-16 rounded-xl bg-slate-100 animate-pulse" />;
  const chipOf = (x: JobType) => {
    const on = value === x.id;
    return (
      <button key={x.id} type="button" onClick={() => onChange(on ? null : x.id)} aria-pressed={on}
        className={`h-7 px-2.5 rounded-full border text-xs inline-flex items-center gap-1.5 transition ${on ? "font-semibold text-slate-900" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
        style={on ? { borderColor: x.color, background: x.color + "1f", boxShadow: `inset 0 0 0 1px ${x.color}` } : undefined}>
        <span className="h-2 w-2 rounded-full" style={{ background: x.color }} />{jobTypeName(x)}
      </button>
    );
  };
  if (top && usage && !all && list.length > top) {
    const shown = topJobTypes(list, usage, top, value);
    return (
      <div className="flex flex-wrap gap-1.5">
        {shown.map(chipOf)}
        <button type="button" onClick={() => setAll(true)} className="h-7 px-2.5 rounded-full border border-dashed border-violet-300 text-xs font-medium text-violet-700 hover:bg-violet-50">
          {t(`+ ดูทั้งหมด (${list.length})`, `+ See all (${list.length})`)}
        </button>
      </div>
    );
  }
  const groups = JOB_TYPE_GROUPS.map((g) => ({ g, items: list.filter((x) => x.group === g.value) })).filter((x) => x.items.length);
  return (
    <div className="space-y-1">
      {groups.map(({ g, items }) => (
        <div key={g.value} className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-2">
          <span className="w-[86px] flex-shrink-0 pt-1 text-[11px] text-slate-400">{tr(g.label, g.label_en)}</span>
          <div className="flex flex-wrap gap-1.5">
            {items.map(chipOf)}
          </div>
        </div>
      ))}
      {top && usage && all && (
        <button type="button" onClick={() => setAll(false)} className="text-[11px] text-violet-700 hover:underline">{t("ย่อเหลือที่ใช้บ่อย", "Show frequent only")}</button>
      )}
    </div>
  );
}

type Draft = { name: string; name_en: string; group: JobTypeGroup; color: string };

function JobTypeEditModal({ open, onClose, item }: { open: boolean; onClose: () => void; item: JobType | null }) {
  const t = useT();
  const toast = useToast();
  const { set } = useJobTypes();
  const mk = (): Draft => item ? { name: item.name, name_en: item.name_en ?? "", group: item.group, color: item.color } : { name: "", name_en: "", group: "product", color: "#64748b" };
  const [d, setD] = useState<Draft>(mk);
  const [orig, setOrig] = useState<Draft>(mk);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { const v = mk(); setD(v); setOrig(v); setErr(null); } }, [open, item]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    if (!d.name.trim()) { setErr(t("ใส่ชื่อก่อน", "Enter a name first")); return; }
    setSaving(true);
    try {
      set(await postJobTypes({ action: "save", job_type: { id: item?.id, name: d.name.trim(), name_en: d.name_en.trim() || null, group: d.group, color: d.color } }));
      toast.success(item ? t("แก้ประเภทงานแล้ว", "Job type updated") : t("เพิ่มประเภทงานแล้ว", "Job type added"));
      onClose();
    } catch (e) { setErr((e as Error).message); }
    finally { setSaving(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} size="sm" hasUnsavedChanges={JSON.stringify(d) !== JSON.stringify(orig)}
      title={item ? t("แก้ประเภทงาน", "Edit job type") : t("เพิ่มประเภทงาน", "Add job type")}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <SaveButton onSave={save} saving={saving} label={t("บันทึก", "Save")} />
      </div>}>
      <div className="space-y-3">
        <label className="block"><span className="text-xs font-medium text-slate-600">{t("ชื่อ", "Name")} *</span>
          <input value={d.name} autoFocus onChange={(e) => { setD({ ...d, name: e.target.value }); setErr(null); }} placeholder={t("เช่น สินค้าใหม่", "e.g. New in")} className={`mt-1 w-full h-9 rounded-lg border px-3 text-sm ${err ? "border-rose-400" : "border-slate-200"}`} /></label>
        <label className="block"><span className="text-xs font-medium text-slate-600">{t("ชื่ออังกฤษ", "English name")}</span>
          <input value={d.name_en} onChange={(e) => setD({ ...d, name_en: e.target.value })} placeholder="New in" className="mt-1 w-full h-9 rounded-lg border border-slate-200 px-3 text-sm" /></label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block"><span className="text-xs font-medium text-slate-600">{t("กลุ่ม", "Group")}</span>
            <select value={d.group} onChange={(e) => setD({ ...d, group: e.target.value as JobTypeGroup })} className="mt-1 block h-9 rounded-lg border border-slate-200 px-2 text-sm">
              {JOB_TYPE_GROUPS.map((g) => <option key={g.value} value={g.value}>{tr(g.label, g.label_en)}</option>)}
            </select></label>
          <div><span className="text-xs font-medium text-slate-600">{t("สี", "Color")}</span><div className="mt-1"><ColorInput value={d.color} onChange={(v) => setD({ ...d, color: v })} allowText={false} /></div></div>
        </div>
        {err && <p className="text-xs text-rose-600">{err}</p>}
      </div>
    </ERPModal>
  );
}

/** จัดการประเภทงาน — เพิ่ม · แก้ · ลากเรียง · ลบ (เก็บไว้ก่อน) · กู้คืน */
export function ManageJobTypesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const { all, active, set } = useJobTypes();
  const deleted = all.filter((x) => x.deleted_at);
  const [edit, setEdit] = useState<JobType | "new" | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const run = async (body: Parameters<typeof postJobTypes>[0], optimistic?: JobType[]) => {
    const prev = all;
    if (optimistic) set(optimistic);
    try { set(await postJobTypes(body)); return true; }
    catch (e) { set(prev); toast.error((e as Error).message); return false; }
  };
  const drag = useDragReorder((from, to) => {
    const next = moveItem(active, from, to);
    void run({ action: "reorder", ids: next.map((x) => x.id) }, [...next.map((x, i) => ({ ...x, sort_order: i })), ...deleted]);
  });
  const remove = async (x: JobType) => {
    if (await run({ action: "remove", id: x.id }, all.map((y) => (y.id === x.id ? { ...y, deleted_at: new Date().toISOString() } : y))))
      toast.undo(t(`ลบ "${jobTypeName(x)}" แล้ว`, `Deleted "${jobTypeName(x)}"`), async () => { await run({ action: "restore", id: x.id }); }, { label: t("ย้อนกลับ", "Undo") });
  };
  return (
    <ERPModal open={open} onClose={onClose} size="md" title={t("จัดการประเภทงาน", "Manage job types")}
      footer={<div className="flex w-full items-center gap-2">
        <button type="button" onClick={() => setEdit("new")} className="h-9 px-3 rounded-lg border border-violet-300 bg-violet-50 text-sm text-violet-800 hover:bg-violet-100"><Icon value="i:plus" className="mr-1" />{t("เพิ่มประเภทงาน", "Add job type")}</button>
        <span className="flex-1" />
        <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
      </div>}>
      <p className="mb-2 text-xs text-slate-500">{t("บอกพนักงานว่างานนี้ทำเพื่ออะไร · ใช้ร่วมกันทั้งทีม · ลากที่หูจับเพื่อเรียง · ลบแล้วกู้คืนได้ (แผนเก่ายังโชว์ชื่อเดิม)", "Tells staff what the job is for · shared by the whole team · drag to reorder · deleted types can be restored (old plans keep the name)")}</p>
      <div className="space-y-1.5">
        {active.map((x, i) => (
          <div key={x.id} {...drag.rowProps(i)} className={`flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 ${drag.rowCls(i)}`}>
            <DragHandle {...drag.handleProps(i)} />
            <span className="h-3 w-3 flex-shrink-0 rounded-full" style={{ background: x.color }} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-slate-800 truncate">{jobTypeName(x)}</div>
              <div className="text-[11px] text-slate-400 truncate">{(() => { const g = JOB_TYPE_GROUPS.find((y) => y.value === x.group); return g ? tr(g.label, g.label_en) : ""; })()}{x.name_en && t(` · ${x.name_en}`, ` · ${x.name}`)}</div>
            </div>
            <button type="button" onClick={() => setEdit(x)} title={t("แก้", "Edit")} aria-label={t("แก้", "Edit")} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100"><Icon value="i:pencil" /></button>
            <button type="button" onClick={() => void remove(x)} title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")} className="h-8 w-8 rounded-lg text-rose-500 hover:bg-rose-50"><Icon value="i:trash" /></button>
          </div>
        ))}
      </div>
      {deleted.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowDeleted((v) => !v)} className="text-[11px] text-slate-400 hover:text-slate-600">
            {showDeleted ? t("▴ ซ่อนที่ลบแล้ว", "▴ Hide deleted") : t(`▸ ลบแล้ว ${deleted.length} ประเภท (กู้คืนได้)`, `▸ ${deleted.length} deleted (restorable)`)}
          </button>
          {showDeleted && <div className="mt-1 space-y-1">
            {deleted.map((x) => (
              <div key={x.id} className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 px-2 py-1 text-sm text-slate-400">
                <span className="flex-1 truncate line-through">{jobTypeName(x)}</span>
                <button type="button" onClick={() => void run({ action: "restore", id: x.id })} className="h-7 px-2 rounded border border-slate-200 text-xs text-slate-600 hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>
              </div>
            ))}
          </div>}
        </div>
      )}
      {edit && <JobTypeEditModal open item={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}
    </ERPModal>
  );
}
