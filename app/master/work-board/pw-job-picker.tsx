"use client";

/**
 * ป๊อปเลือกงานเหมา (ไอคอนใหญ่ · ขยับตามความหมายเมื่อชี้) + ป๊อปตั้งค่างาน — จ่ายงานเหมา รอบ 3 (2026-12-11)
 *   ส่วนบน "ในสูตรผลิตของใบนี้" = งานใน BOM ของใบนั้น พร้อมจ่ายไปแล้วเท่าไหร่ · ส่วนล่าง = งานทั้งหมด
 *   ตั้งค่างาน (production.piecework): ชื่อไทย/อังกฤษ · ไอคอน+สี (IconField กลาง + ไอคอนขยับชุดงาน) · ราคามาตรฐาน · ตัวคูณเริ่มต้น
 *     ลากเรียง (SortableList กลาง) · ซ่อน/แสดง (ย้อนได้) · เพิ่มงาน · บันทึกผ่าน /api/admin/piecework-jobs (audit ที่นั่น)
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import { SaveButton } from "@/components/save-button";
import { useDragReorder, DragHandle, moveItem } from "@/components/sortable-list";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { SCENE_ICONS } from "@/lib/icon-scenes";
import type { PwJob } from "@/app/api/mo/piecework/batch/route";
import type { PieceworkJobManage } from "@/app/api/admin/piecework-jobs/route";

export const PW_FALLBACK_ICON = "i:list-check";
const PW_SCENES = ["sc-fold", "sc-rivet", "sc-needle", "sc-seam", "sc-star", "sc-stuff", "sc-scissors", "sc-box"];
const fmt = (n: number) => (Math.round(n * 100) / 100).toLocaleString("th-TH", { maximumFractionDigits: 2 });

export type PwBomJob = { job_id: string | null; job_name: string; need: number; paid: number };

export function PwJobPicker({ open, onClose, jobs, bomJobs, onPick, onCreate, canSetup, onJobsChanged }: {
  open: boolean;
  onClose: () => void;
  jobs: PwJob[];
  /** งานในสูตรผลิตของใบนี้ + จ่ายไปแล้ว */
  bomJobs: PwBomJob[];
  onPick: (jobId: string) => void;
  /** พิมพ์ชื่องานใหม่ที่ยังไม่มี (บันทึกเข้ารายชื่องานกลางตอนจ่าย) */
  onCreate?: (name: string) => void;
  canSetup: boolean;
  onJobsChanged: () => void;
}) {
  const t = useT();
  const [setup, setSetup] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => { if (open) setQ(""); }, [open]);
  const name = (j: PwJob) => t(j.name, j.name_en || j.name);
  const s = q.trim().toLowerCase();
  const list = jobs.filter((j) => !j.id.startsWith("new:") && (!s || `${j.name} ${j.name_en ?? ""}`.toLowerCase().includes(s)));
  const tile = (j: PwJob, sub?: React.ReactNode) => (
    <button key={j.id} type="button" onClick={() => { onPick(j.id); onClose(); }}
      className="group flex flex-col items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-3 text-center hover:border-violet-400 hover:bg-violet-50/50">
      <Icon value={j.icon || PW_FALLBACK_ICON} size={40} animate="hoverloop" />
      <span className="text-sm font-semibold text-slate-800">{name(j)}</span>
      <span className="text-xs tabular-nums text-slate-500">฿{fmt(j.default_rate)}{(j.default_multiplier ?? 1) !== 1 ? ` · ×${fmt(j.default_multiplier ?? 1)}` : ""}</span>
      {sub}
    </button>
  );
  const bom = bomJobs.map((b) => ({ b, j: jobs.find((x) => (b.job_id && x.id === b.job_id) || x.name === b.job_name) })).filter((x): x is { b: PwBomJob; j: PwJob } => !!x.j);
  return (
    <>
      <ERPModal open={open && !setup} onClose={onClose} size="lg" title={t("เลือกงานเหมา", "Pick a piecework job")}
        headerActions={canSetup ? <button type="button" onClick={() => setSetup(true)} className="inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs text-slate-600 hover:bg-slate-50"><Icon value="i:settings" size={14} />{t("ตั้งค่างาน", "Job settings")}</button> : undefined}>
        <div className="space-y-4">
          {bom.length > 0 && !s && (
            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-500">{t("ในสูตรผลิตของใบนี้", "In this order's recipe")}</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {bom.map(({ b, j }) => tile(j, <span className={`rounded-full px-2 text-[11px] ${b.paid >= b.need && b.need > 0 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{t(`จ่ายแล้ว ${fmt(b.paid)}/${fmt(b.need)}`, `Paid ${fmt(b.paid)}/${fmt(b.need)}`)}</span>))}
              </div>
            </div>
          )}
          <div>
            <div className="mb-1.5 flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">{t("งานทั้งหมด", "All jobs")}</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นงาน", "Search jobs")} className="ml-auto h-8 w-40 rounded-md border border-slate-200 px-2 text-sm" />
            </div>
            {onCreate && s && !jobs.some((j) => j.name.trim().toLowerCase() === s) && (
              <button type="button" onClick={() => { onCreate(q.trim()); onClose(); }} className="mb-2 inline-flex h-9 items-center gap-1 rounded-lg border border-dashed border-violet-300 px-3 text-sm text-violet-700 hover:bg-violet-50"><Icon value="i:plus" size={14} />{t(`ใช้งานใหม่ "${q.trim()}"`, `Use new job "${q.trim()}"`)}</button>
            )}
            {list.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{list.map((j) => tile(j))}</div>
              : <div className="py-8 text-center text-sm text-slate-400">{t("ไม่พบงาน — เพิ่มได้ที่ ตั้งค่างาน", "No jobs found — add one in Job settings")}</div>}
          </div>
        </div>
      </ERPModal>
      {setup && <PwJobSettings onClose={() => setSetup(false)} onChanged={onJobsChanged} />}
    </>
  );
}

type Draft = PieceworkJobManage & { _dirty?: boolean };

function PwJobSettings({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const t = useT();
  const toast = useToast();
  const [rows, setRows] = useState<Draft[] | null>(null);
  const [newName, setNewName] = useState("");
  const load = useCallback(async () => {
    const j = await apiFetch("/api/admin/piecework-jobs?manage=1").then((r) => r.json()).catch(() => ({ error: "x" }));
    if (j.error) { toast.error(t("โหลดงานเหมาไม่สำเร็จ", "Couldn't load jobs")); setRows([]); return; }
    setRows(j.data as Draft[]);
  }, [toast, t]);
  useEffect(() => { void load(); }, [load]);
  const call = async (method: string, body: unknown, url = "/api/admin/piecework-jobs") => {
    const r = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || "fail");
    return j;
  };
  const edit = (id: string, p: Partial<Draft>) => setRows((rs) => (rs ?? []).map((r) => (r.id === id ? { ...r, ...p, _dirty: true } : r)));
  const dirty = (rows ?? []).filter((r) => r._dirty);
  const saveAll = async () => {
    if (!dirty.length) { toast.info(t("ยังไม่มีอะไรเปลี่ยน", "Nothing changed")); return; }
    if (dirty.some((r) => !r.name.trim())) { toast.error(t("ชื่องานห้ามว่าง", "Job name can't be empty")); return; }
    try {
      for (const r of dirty) await call("PATCH", { id: r.id, name: r.name, name_en: r.name_en ?? "", icon: r.icon ?? "", default_rate: r.default_rate, default_multiplier: r.default_multiplier ?? 1 });
      toast.success(t(`บันทึกแล้ว ${dirty.length} งาน`, `Saved ${dirty.length} jobs`)); await load(); onChanged();
    } catch (e) { toast.error(e instanceof Error && e.message !== "fail" ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
  };
  const setActive = async (r: Draft, on: boolean) => {
    try {
      if (on) await call("PATCH", { id: r.id, is_active: true }); else await call("DELETE", null, `/api/admin/piecework-jobs?id=${r.id}`);
      await load(); onChanged();
      toast.undo(on ? t(`แสดง ${r.name} แล้ว`, `${r.name} shown`) : t(`ซ่อน ${r.name} แล้ว`, `${r.name} hidden`), async () => {
        if (on) await call("DELETE", null, `/api/admin/piecework-jobs?id=${r.id}`); else await call("PATCH", { id: r.id, is_active: true });
        await load(); onChanged();
      });
    } catch { toast.error(t("เปลี่ยนไม่สำเร็จ", "Couldn't change")); }
  };
  const drag = useDragReorder((from, to) => {
    const before = rows ?? []; const next = moveItem(before, from, to); setRows(next);
    call("POST", { action: "reorder", ids: next.map((r) => r.id) }).then(() => { onChanged(); toast.undo(t("จัดลำดับแล้ว", "Reordered"), async () => { await call("POST", { action: "reorder", ids: before.map((r) => r.id) }); setRows(before); onChanged(); }); })
      .catch(() => { setRows(before); toast.error(t("จัดลำดับไม่สำเร็จ", "Couldn't reorder")); });
  });
  const add = async () => {
    const nm = newName.trim(); if (!nm) return;
    try { await call("POST", { name: nm, default_rate: 0 }); setNewName(""); await load(); onChanged(); toast.success(t(`เพิ่ม ${nm} แล้ว`, `Added ${nm}`)); }
    catch (e) { toast.error(e instanceof Error && e.message !== "fail" ? e.message : t("เพิ่มไม่สำเร็จ", "Couldn't add")); }
  };
  const inp = "h-9 rounded-md border border-slate-200 px-2 text-sm";
  return (
    <ERPModal open onClose={onClose} size="xl" title={t("ตั้งค่างานเหมา", "Piecework job settings")} hasUnsavedChanges={dirty.length > 0}
      description={t("ลากหูจับ ⠿ เพื่อเรียงลำดับ · ราคามาตรฐาน = ราคาเริ่มต้นตอนจ่าย · ตัวคูณ = จำนวนตั้งต้นคูณให้เอง", "Drag ⠿ to reorder · standard rate = default when dispatching · multiplier = applied to the default quantity")}
      footer={<div className="flex w-full items-center gap-2">
        <form className="flex flex-1 gap-1.5" onSubmit={(e) => { e.preventDefault(); void add(); }}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t("ชื่องานใหม่", "New job name")} className={`${inp} w-48`} />
          <button type="submit" className="inline-flex h-9 items-center gap-1 rounded-md border px-2 text-sm hover:bg-slate-50"><Icon value="i:plus" size={14} />{t("เพิ่มงาน", "Add job")}</button>
        </form>
        <SaveButton onSave={saveAll} label={t("บันทึกทั้งหมด", "Save all")} disabled={!dirty.length} />
      </div>}>
      {rows === null ? <div className="py-10 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div> : (
        <ul className="space-y-2">
          {rows.map((r, i) => (
            <li key={r.id} {...drag.rowProps(i)} className={`rounded-xl border p-2 ${r.is_active ? "bg-white" : "bg-slate-50 opacity-70"} ${r._dirty ? "border-amber-300" : "border-slate-200"} ${drag.rowCls(i)}`}>
              <div className="flex flex-wrap items-center gap-2">
                <DragHandle {...drag.handleProps(i)} title={t("ลากจัดลำดับ", "Drag to reorder")} />
                <Icon value={r.icon || PW_FALLBACK_ICON} size={32} animate="hoverloop" />
                <input value={r.name} onChange={(e) => edit(r.id, { name: e.target.value })} className={`${inp} w-36`} aria-label={t("ชื่อไทย", "Thai name")} />
                <input value={r.name_en ?? ""} onChange={(e) => edit(r.id, { name_en: e.target.value })} placeholder="English" className={`${inp} w-32`} aria-label={t("ชื่ออังกฤษ", "English name")} />
                <label className="inline-flex items-center gap-1 text-xs text-slate-500">฿<input type="number" min={0} step="any" value={r.default_rate} onChange={(e) => edit(r.id, { default_rate: Math.max(0, Number(e.target.value) || 0) })} className={`${inp} w-20 text-right`} aria-label={t("ราคามาตรฐาน", "Standard rate")} /></label>
                <label className="inline-flex items-center gap-1 text-xs text-slate-500">×<input type="number" min={0.01} step="any" value={r.default_multiplier ?? 1} onChange={(e) => edit(r.id, { default_multiplier: Math.max(0.01, Number(e.target.value) || 1) })} className={`${inp} w-16 text-right`} aria-label={t("ตัวคูณเริ่มต้น", "Default multiplier")} /></label>
                <span className="text-[11px] text-slate-400">{t(`BOM ${r.bom_count} · จ่าย ${r.dispatch_count}`, `BOM ${r.bom_count} · paid ${r.dispatch_count}`)}</span>
                <button type="button" onClick={() => void setActive(r, !r.is_active)} className="ml-auto inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs text-slate-600 hover:bg-slate-50">
                  <Icon value={r.is_active ? "i:eye-off" : "i:eye"} size={13} />{r.is_active ? t("ซ่อน", "Hide") : t("แสดง", "Show")}
                </button>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1 pl-9">
                <span className="text-[11px] text-slate-400">{t("ไอคอนขยับ", "Animated")}</span>
                {PW_SCENES.map((k) => (
                  <button key={k} type="button" onClick={() => edit(r.id, { icon: `a:${k}` })} title={t(SCENE_ICONS[k]?.label ?? k, SCENE_ICONS[k]?.label_en ?? k)}
                    className={`rounded-md p-1 hover:bg-violet-50 ${r.icon === `a:${k}` ? "bg-violet-100 ring-1 ring-violet-400" : ""}`}><Icon value={`a:${k}`} size={20} animate="hoverloop" /></button>
                ))}
                <span className="mx-1 text-[11px] text-slate-400">{t("หรือ", "or")}</span>
                <IconField value={r.icon} onChange={(v) => edit(r.id, { icon: v })} suggestFrom={r.name} size="sm" undo={false} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </ERPModal>
  );
}
