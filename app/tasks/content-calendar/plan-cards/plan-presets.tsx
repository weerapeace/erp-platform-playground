"use client";
// ============================================================
// 🧩 ชุดสำเร็จรูป ประเภท+ช่องทาง ในป๊อปเพิ่มแผน — เจ้าของเลือก 2026-12-15 (ข้อ 1 · 2 · 9)
//   PresetCards = การ์ดเลือกชุด (PC 5 คอลัมน์ / มือถือ 2) + การ์ด "กำหนดเอง"
//   PresetEditModal = เพิ่ม/แก้ชุด (ชื่อ · ชื่ออังกฤษ · ประเภท · ช่องทาง · เวลาโพสต์แนะนำ)
//   ManagePresetsModal = จัดการชุด: แก้ · ลากเรียง (ของกลาง sortable-list) · ลบแบบเก็บไว้ก่อน + ย้อนกลับ/กู้คืน
// ข้อมูล = lib/content-plan-presets (ui_config ใช้ร่วมทั้งทีม · audit ฝั่งเซิร์ฟเวอร์)
// ============================================================
import { useMemo, useEffect, useState } from "react";
import { useMediaQuery } from "@/lib/use-media-query";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { PlatformIcon } from "@/components/platform-icon";
import { Icon } from "@/components/icon";
import { DragHandle, moveItem, useDragReorder } from "@/components/sortable-list";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { POST_TYPES, postTypeLabel } from "@/lib/creative-tasks";
import { tr } from "@/lib/lang";
import { useSWRLite, mutateSWR } from "@/lib/swr-lite";
import { activePresets, type PlanPreset } from "@/lib/content-plan-presets";
import { listPlanPresets, postPlanPresets, PLAN_PRESETS_SWR_KEY } from "../../data";
import { useJobTypes } from "./job-types";
import { jobTypeName } from "@/lib/content-job-types";
import type { PlatformOpt } from "../../use-options";

export function usePlanPresets() {
  const swr = useSWRLite(PLAN_PRESETS_SWR_KEY, listPlanPresets, { revalidateOnFocus: false });
  const all = useMemo(() => swr.data ?? [], [swr.data]);   // อ้างอิงเดิมจนกว่าข้อมูลเปลี่ยน — ไม่งั้น effect ที่ผูกไว้วนไม่หยุด
  const active = useMemo(() => activePresets(all), [all]);
  return { all, active, loading: swr.loading && !swr.data, set: (v: PlanPreset[]) => mutateSWR(PLAN_PRESETS_SWR_KEY, v) };
}

export const presetName = (p: Pick<PlanPreset, "name" | "name_en">) => tr(p.name, p.name_en || p.name);

const chip = (on: boolean) => `h-8 px-2.5 rounded-lg border text-xs inline-flex items-center gap-1.5 ${on ? "border-violet-400 bg-violet-50 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`;

/** การ์ดเลือกชุด — selected = id ชุด · "custom" = กำหนดเอง · null = ยังไม่เลือก */
export function PresetCards({ presets, selected, onPick, platforms, loading, mobileLimit }: {
  presets: PlanPreset[]; selected: string | null; onPick: (p: PlanPreset | "custom") => void; platforms: PlatformOpt[]; loading?: boolean;
  /** มือถือ: โชว์แค่ N การ์ด (ตัวที่เลือกอยู่โชว์เสมอ) + การ์ด "+N" กางที่เหลือ */
  mobileLimit?: number;
}) {
  const t = useT();
  const phone = useMediaQuery("(max-width: 639px)");
  const [expanded, setExpanded] = useState(false);
  const fold = !!mobileLimit && phone && !expanded && selected !== "custom" && presets.length > mobileLimit;
  let shown = presets;
  if (fold) {
    shown = presets.slice(0, mobileLimit);
    const sel = presets.find((p) => p.id === selected);
    if (sel && !shown.includes(sel)) shown = [...shown.slice(0, mobileLimit! - 1), sel];
  }
  const hiddenN = presets.length - shown.length + 1;   // +1 = การ์ด "กำหนดเอง"
  const enabled = new Set(platforms.map((p) => p.value));
  const card = (on: boolean) => `relative min-h-[68px] rounded-xl border p-2 text-left transition ${on ? "border-violet-500 bg-violet-50 ring-1 ring-violet-400" : "border-slate-200 bg-white hover:border-violet-300"}`;
  if (loading) return <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">{Array.from({ length: 5 }, (_, i) => <div key={i} className="h-[68px] rounded-xl bg-slate-100 animate-pulse" />)}</div>;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      {shown.map((p) => {
        const on = selected === p.id;
        const plats = p.platforms.filter((x) => enabled.has(x));
        return (
          <button key={p.id} type="button" onClick={() => onPick(p)} className={card(on)} aria-pressed={on}>
            <div className="text-[13px] font-semibold text-slate-800 leading-tight line-clamp-2">{presetName(p)}</div>
            <div className="mt-0.5 text-[10px] text-slate-500 truncate">{postTypeLabel(p.post_types.join(",")) || "—"}</div>
            <div className="mt-1 flex items-center gap-0.5">
              {plats.slice(0, 5).map((c) => { const o = platforms.find((x) => x.value === c); return <PlatformIcon key={c} code={c} iconKey={o?.icon_key ?? null} size={12} />; })}
              {plats.length > 5 && <span className="text-[9px] text-slate-400">+{plats.length - 5}</span>}
              {p.time && <span className="ml-auto text-[9px] tabular-nums text-slate-400">{p.time}</span>}
            </div>
            {on && <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-violet-600 text-white"><Icon value="i:check" size={10} /></span>}
          </button>
        );
      })}
      {fold ? (
        <button type="button" onClick={() => setExpanded(true)} className={`${card(false)} border-dashed flex flex-col items-center justify-center`}>
          <div className="text-lg font-semibold text-violet-700">+{hiddenN}</div>
          <div className="text-[10px] text-slate-500">{t("ดูชุดอื่น / กำหนดเอง", "More sets / custom")}</div>
        </button>
      ) : (
      <button type="button" onClick={() => onPick("custom")} className={`${card(selected === "custom")} border-dashed`} aria-pressed={selected === "custom"}>
        <div className="text-[13px] font-semibold text-slate-700 flex items-center gap-1"><Icon value="i:adjustments" size={13} />{t("กำหนดเอง", "Custom")}</div>
        <div className="mt-0.5 text-[10px] text-slate-500">{t("เลือกประเภท/ช่องทางเอง", "Pick type & channels")}</div>
      </button>
      )}
    </div>
  );
}

/** ชิปประเภท + ช่องทาง (ใช้ทั้งโหมดกำหนดเองในป๊อปแผน และตัวแก้ชุด) */
export function TypePlatformChips({ postTypes, platforms, all, onChange }: {
  postTypes: string[]; platforms: string[]; all: PlatformOpt[]; onChange: (v: { post_types?: string[]; platforms?: string[] }) => void;
}) {
  const t = useT();
  return (
    <div className="space-y-2">
      <div>
        <span className="text-[11px] font-medium text-slate-500">{t("ประเภท", "Type")}</span>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {POST_TYPES.map((p) => { const on = postTypes.includes(p.value); return (
            <button key={p.value} type="button" onClick={() => onChange({ post_types: on ? postTypes.filter((x) => x !== p.value) : [...postTypes, p.value] })} className={chip(on)}>{tr(p.label, p.label_en)}</button>
          ); })}
        </div>
      </div>
      <div>
        <span className="text-[11px] font-medium text-slate-500">{t("ช่องทาง", "Channels")}</span>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {all.map((p) => { const on = platforms.includes(p.value); return (
            <button key={p.value} type="button" onClick={() => onChange({ platforms: on ? platforms.filter((x) => x !== p.value) : [...platforms, p.value] })}
              className={`${chip(on)} w-9 justify-center !px-0`} title={p.label} aria-label={p.label} aria-pressed={on}>
              <PlatformIcon code={p.value} iconKey={p.icon_key ?? null} size={16} />
            </button>
          ); })}
        </div>
      </div>
    </div>
  );
}

type Draft = { name: string; name_en: string; post_types: string[]; platforms: string[]; time: string; job_type: string };

/** เพิ่ม/แก้ 1 ชุด — preset = แก้ · initial = ค่าเริ่ม (บันทึกจากที่เลือกเองในป๊อปแผน) */
export function PresetEditModal({ open, onClose, preset, initial, platforms, onSaved }: {
  open: boolean; onClose: () => void; preset?: PlanPreset | null; initial?: Partial<Draft>; platforms: PlatformOpt[]; onSaved?: (p: PlanPreset) => void;
}) {
  const t = useT();
  const toast = useToast();
  const { set } = usePlanPresets();
  const { active: jobTypes } = useJobTypes();
  const mk = (): Draft => preset
    ? { name: preset.name, name_en: preset.name_en ?? "", post_types: preset.post_types, platforms: preset.platforms, time: preset.time ?? "", job_type: preset.job_type ?? "" }
    : { name: initial?.name ?? "", name_en: initial?.name_en ?? "", post_types: initial?.post_types ?? [], platforms: initial?.platforms ?? [], time: initial?.time ?? "", job_type: initial?.job_type ?? "" };
  const [d, setD] = useState<Draft>(mk);
  const [orig, setOrig] = useState<Draft>(mk);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { const v = mk(); setD(v); setOrig(v); setErr(null); } }, [open, preset]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    if (!d.name.trim()) { setErr(t("ใส่ชื่อชุดก่อน", "Enter a name first")); return; }
    if (!d.post_types.length && !d.platforms.length) { setErr(t("เลือกประเภทหรือช่องทางอย่างน้อย 1 อย่าง", "Pick at least one type or channel")); return; }
    setSaving(true);
    try {
      const next = await postPlanPresets({ action: "save", preset: { id: preset?.id, name: d.name.trim(), name_en: d.name_en.trim() || null, post_types: d.post_types, platforms: d.platforms, time: d.time || null, job_type: d.job_type || null } });
      set(next);
      const saved = preset ? next.find((x) => x.id === preset.id) : next.find((x) => x.name === d.name.trim() && !x.deleted_at);
      toast.success(preset ? t("แก้ชุดแล้ว", "Set updated") : t("บันทึกเป็นชุดใหม่แล้ว", "Saved as a new set"));
      if (saved) onSaved?.(saved);
      onClose();
    } catch (e) { setErr((e as Error).message); }
    finally { setSaving(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} size="md" hasUnsavedChanges={JSON.stringify(d) !== JSON.stringify(orig)}
      title={preset ? t("แก้ชุด", "Edit set") : t("บันทึกเป็นชุดใหม่", "Save as a new set")}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <SaveButton onSave={save} saving={saving} label={t("บันทึกชุด", "Save set")} />
      </div>}>
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="block"><span className="text-xs font-medium text-slate-600">{t("ชื่อชุด", "Set name")} *</span>
            <input value={d.name} autoFocus onChange={(e) => { setD({ ...d, name: e.target.value }); setErr(null); }} placeholder={t("เช่น โปรโมทวิดีโอ", "e.g. Promo video")} className={`mt-1 w-full h-9 rounded-lg border px-3 text-sm ${err ? "border-rose-400" : "border-slate-200"}`} /></label>
          <label className="block"><span className="text-xs font-medium text-slate-600">{t("ชื่ออังกฤษ", "English name")}</span>
            <input value={d.name_en} onChange={(e) => setD({ ...d, name_en: e.target.value })} placeholder="Promo video" className="mt-1 w-full h-9 rounded-lg border border-slate-200 px-3 text-sm" /></label>
        </div>
        <TypePlatformChips postTypes={d.post_types} platforms={d.platforms} all={platforms} onChange={(v) => { setD({ ...d, ...v }); setErr(null); }} />
        <label className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-600">{t("เวลาโพสต์แนะนำ", "Suggested post time")}</span>
          <input type="time" value={d.time} onChange={(e) => setD({ ...d, time: e.target.value })} className="h-9 w-[110px] rounded-lg border border-slate-200 px-2 text-sm" />
          {d.time && <button type="button" onClick={() => setD({ ...d, time: "" })} className="text-[11px] text-slate-400 hover:text-rose-600">{t("ล้าง", "Clear")}</button>}
          <span className="text-[11px] text-slate-400">{t("ว่าง = ใช้เวลาแนะนำของระบบ", "Empty = system suggestion")}</span>
        </label>
        <label className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-600">{t("ประเภทงานของชุดนี้", "Job type for this set")}</span>
          <select value={d.job_type} onChange={(e) => setD({ ...d, job_type: e.target.value })} className="h-9 rounded-lg border border-slate-200 px-2 text-sm">
            <option value="">{t("— ไม่ตั้ง (เลือกเองในแผน) —", "— None (pick in the plan) —")}</option>
            {jobTypes.map((x) => <option key={x.id} value={x.id}>{jobTypeName(x)}</option>)}
          </select>
        </label>
        {err && <p className="text-xs text-rose-600">{err}</p>}
      </div>
    </ERPModal>
  );
}

/** จัดการชุด — แก้ · ลากเรียง · ลบ (เก็บไว้ก่อน) · กู้คืน */
export function ManagePresetsModal({ open, onClose, platforms }: { open: boolean; onClose: () => void; platforms: PlatformOpt[] }) {
  const t = useT();
  const toast = useToast();
  const { all, active, set } = usePlanPresets();
  const deleted = all.filter((p) => p.deleted_at);
  const [edit, setEdit] = useState<PlanPreset | "new" | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const run = async (body: Parameters<typeof postPlanPresets>[0], optimistic?: PlanPreset[]) => {
    const prev = all;
    if (optimistic) set(optimistic);
    try { set(await postPlanPresets(body)); return true; }
    catch (e) { set(prev); toast.error((e as Error).message); return false; }
  };
  const drag = useDragReorder((from, to) => {
    const next = moveItem(active, from, to);
    const ids = next.map((p) => p.id);
    void run({ action: "reorder", ids }, [...next.map((p, i) => ({ ...p, sort_order: i })), ...deleted]);
  });
  const remove = async (p: PlanPreset) => {
    if (await run({ action: "remove", id: p.id }, all.map((x) => (x.id === p.id ? { ...x, deleted_at: new Date().toISOString() } : x))))
      toast.undo(t(`ลบชุด "${presetName(p)}" แล้ว`, `Deleted "${presetName(p)}"`), async () => { await run({ action: "restore", id: p.id }); }, { label: t("ย้อนกลับ", "Undo") });
  };
  return (
    <ERPModal open={open} onClose={onClose} size="md" title={t("จัดการชุดประเภท + ช่องทาง", "Manage type + channel sets")}
      footer={<div className="flex w-full items-center gap-2">
        <button type="button" onClick={() => setEdit("new")} className="h-9 px-3 rounded-lg border border-violet-300 bg-violet-50 text-sm text-violet-800 hover:bg-violet-100"><Icon value="i:plus" className="mr-1" />{t("เพิ่มชุด", "Add set")}</button>
        <span className="flex-1" />
        <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
      </div>}>
      <p className="mb-2 text-xs text-slate-500">{t("ใช้ร่วมกันทั้งทีม · ลากที่หูจับเพื่อเรียง · ลบแล้วกู้คืนได้", "Shared by the whole team · drag the handle to reorder · deleted sets can be restored")}</p>
      {active.length === 0 && <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-center text-sm text-slate-400">{t("ยังไม่มีชุด — กด เพิ่มชุด", "No sets yet — press Add set")}</p>}
      <div className="space-y-1.5">
        {active.map((p, i) => (
          <div key={p.id} {...drag.rowProps(i)} className={`flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 ${drag.rowCls(i)}`}>
            <DragHandle {...drag.handleProps(i)} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-slate-800 truncate">{presetName(p)}{p.time && <span className="ml-1.5 text-[11px] font-normal tabular-nums text-slate-400">{p.time}</span>}</div>
              <div className="flex items-center gap-1 text-[11px] text-slate-500 truncate">
                <span className="truncate">{postTypeLabel(p.post_types.join(",")) || "—"}</span>
                <span>→</span>
                {p.platforms.map((c) => { const o = platforms.find((x) => x.value === c); return o ? <PlatformIcon key={c} code={c} iconKey={o.icon_key ?? null} size={12} /> : null; })}
              </div>
            </div>
            <button type="button" onClick={() => setEdit(p)} title={t("แก้", "Edit")} aria-label={t("แก้", "Edit")} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100"><Icon value="i:pencil" /></button>
            <button type="button" onClick={() => void remove(p)} title={t("ลบ", "Delete")} aria-label={t("ลบ", "Delete")} className="h-8 w-8 rounded-lg text-rose-500 hover:bg-rose-50"><Icon value="i:trash" /></button>
          </div>
        ))}
      </div>
      {deleted.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowDeleted((v) => !v)} className="text-[11px] text-slate-400 hover:text-slate-600">
            {showDeleted ? t("▴ ซ่อนชุดที่ลบแล้ว", "▴ Hide deleted sets") : t(`▸ ลบแล้ว ${deleted.length} ชุด (กู้คืนได้)`, `▸ ${deleted.length} deleted (restorable)`)}
          </button>
          {showDeleted && <div className="mt-1 space-y-1">
            {deleted.map((p) => (
              <div key={p.id} className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 px-2 py-1 text-sm text-slate-400">
                <span className="flex-1 truncate line-through">{presetName(p)}</span>
                <button type="button" onClick={() => void run({ action: "restore", id: p.id })} className="h-7 px-2 rounded border border-slate-200 text-xs text-slate-600 hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>
              </div>
            ))}
          </div>}
        </div>
      )}
      {edit && <PresetEditModal open preset={edit === "new" ? null : edit} platforms={platforms} onClose={() => setEdit(null)} />}
    </ERPModal>
  );
}
