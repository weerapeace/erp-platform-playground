"use client";
/**
 * ชุดงานเหมา (รอบ 4 · เจ้าของเลือก 2026-12-11) — หลายขั้นในบาร์โค้ดเดียว เช่น "เย็บ+ติดดาว+ยัดนุ่น" (PJS-001)
 * สแกนที่จุดจ่ายงาน/ช่องสแกนหน้าจ่ายงาน = ได้ทุกขั้นในชุด → บันทึกงานละ 1 แถว
 * สร้าง · แก้ (ชื่อ TH/EN · ขั้นในชุด) · เก็บ (ย้อนกลับได้) · คืนกลับ · พิมพ์บาร์โค้ด — API /api/admin/piecework-job-sets
 */
import { useCallback, useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { openPieceworkLabels } from "@/lib/piecework-labels";
import type { PieceworkJobManage } from "@/app/api/admin/piecework-jobs/route";
import type { PieceworkJobSet } from "@/app/api/admin/piecework-job-sets/route";

const btn = "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm disabled:opacity-50";
const input = "h-9 w-full rounded-lg border border-slate-200 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-violet-400";
type Draft = { id: string | null; name: string; name_en: string; job_ids: string[] };

async function send<T>(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<T> {
  const r = await apiFetch(url, method === "DELETE" ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j?.error) throw new Error(j?.error || "บันทึกไม่สำเร็จ");
  return j as T;
}

export function PieceworkJobSetsModal({ open, onClose, jobs, canEdit }: { open: boolean; onClose: () => void; jobs: PieceworkJobManage[]; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const [sets, setSets] = useState<PieceworkJobSet[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    apiFetch("/api/admin/piecework-job-sets").then((r) => r.json()).then((j) => setSets((j.data ?? []) as PieceworkJobSet[])).catch(() => setSets([]));
  }, []);
  useEffect(() => { if (open) load(); }, [open, load]);

  const jobName = (id: string) => { const j = jobs.find((x) => x.id === id); return j ? t(j.name, j.name_en || j.name) : t("(งานที่เก็บแล้ว)", "(archived job)"); };
  const setLabel = (s: PieceworkJobSet) => t(s.name, s.name_en || s.name);
  const cur = draft?.id ? sets?.find((s) => s.id === draft.id) ?? null : null;
  const dirty = !!draft && (!cur ? !!draft.name.trim() || draft.job_ids.length > 0 : draft.name !== cur.name || draft.name_en !== (cur.name_en ?? "") || draft.job_ids.join() !== cur.job_ids.join());

  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) { toast.error(t("ตั้งชื่อชุดงานก่อน", "Name the set first")); return; }
    if (draft.job_ids.length < 2) { toast.error(t("เลือกอย่างน้อย 2 งาน", "Pick at least 2 jobs")); return; }
    setBusy(true);
    try {
      const body = { name: draft.name, name_en: draft.name_en, job_ids: draft.job_ids };
      const j = await send<{ data: PieceworkJobSet }>("/api/admin/piecework-job-sets", draft.id ? "PATCH" : "POST", draft.id ? { id: draft.id, ...body } : body);
      toast.success(draft.id ? t("บันทึกชุดงานแล้ว", "Set saved") : t(`สร้างชุดงาน ${j.data.code} แล้ว`, `Created set ${j.data.code}`));
      setDraft(null); load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
    finally { setBusy(false); }
  };
  const setActive = async (s: PieceworkJobSet, on: boolean) => {
    if (!on && !(await askConfirm({ title: t(`เก็บชุดงาน "${setLabel(s)}"?`, `Archive "${setLabel(s)}"?`), confirmText: t("เก็บ", "Archive"),
      message: t("บาร์โค้ดที่พิมพ์ไปแล้วจะสแกนไม่ติดจนกว่าจะคืนกลับ — งานที่จ่ายไปแล้วไม่หาย", "Printed barcodes stop working until restored — past dispatches stay") }))) return;
    try {
      if (on) await send("/api/admin/piecework-job-sets", "PATCH", { id: s.id, is_active: true });
      else await send(`/api/admin/piecework-job-sets?id=${encodeURIComponent(s.id)}`, "DELETE");
      load();
      if (!on) toast.undo(t(`เก็บ "${setLabel(s)}" แล้ว`, `Archived "${setLabel(s)}"`), async () => { await send("/api/admin/piecework-job-sets", "PATCH", { id: s.id, is_active: true }).catch(() => {}); load(); });
      else toast.success(t("คืนกลับมาใช้แล้ว", "Restored"));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
  };
  const print = (list: PieceworkJobSet[]) => {
    const ok = openPieceworkLabels(list.filter((s) => s.is_active).map((s) => ({ code: s.code, name: setLabel(s), sub: s.job_ids.map(jobName).join(" + "),
      icon: jobs.find((j) => j.id === s.job_ids[0])?.icon ?? "i:stack-2" })));
    if (!ok) toast.error(t("ยังไม่มีชุดงาน", "No job sets yet"));
  };
  const toggleJob = (id: string) => setDraft((d) => d && ({ ...d, job_ids: d.job_ids.includes(id) ? d.job_ids.filter((x) => x !== id) : [...d.job_ids, id] }));
  const move = (i: number, dir: -1 | 1) => setDraft((d) => { if (!d) return d; const ids = [...d.job_ids]; const k = i + dir; if (k < 0 || k >= ids.length) return d; [ids[i], ids[k]] = [ids[k], ids[i]]; return { ...d, job_ids: ids }; });

  return (
    <ERPModal open={open} onClose={() => { if (!busy) { setDraft(null); onClose(); } }} size="lg" hasUnsavedChanges={dirty}
      title={draft ? (draft.id ? t("แก้ชุดงาน", "Edit job set") : t("สร้างชุดงาน", "New job set")) : t("ชุดงาน (หลายขั้นในบาร์โค้ดเดียว)", "Job sets (several steps, one barcode)")}
      description={t("สแกนบาร์โค้ดชุดงานครั้งเดียว ได้ทุกขั้นในชุด — บันทึกงานละ 1 แถว ค่าแรงคิดตามราคาใน BOM ของแต่ละขั้น", "One scan gives every step in the set — saved one row per step, paid at each step's BOM rate")}
      footer={draft ? (
        <div className="flex w-full items-center gap-2">
          <button type="button" onClick={() => setDraft(null)} disabled={busy} className={`${btn} border-slate-200 bg-white text-slate-600 hover:bg-slate-50`}>{t("← กลับ", "← Back")}</button>
          <div className="flex-1" />
          <button type="button" onClick={() => void save()} disabled={busy || !dirty} className={`${btn} border-violet-600 bg-violet-600 font-medium text-white hover:bg-violet-700`}><Icon name="save" /> {busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
        </div>
      ) : (
        <div className="flex w-full flex-wrap items-center gap-2">
          <button type="button" onClick={() => print(sets ?? [])} disabled={!sets?.some((s) => s.is_active)} className={`${btn} border-slate-200 bg-white text-slate-600 hover:bg-slate-50`}><Icon name="print" /> {t("พิมพ์บาร์โค้ดทุกชุด", "Print all set barcodes")}</button>
          <div className="flex-1" />
          {canEdit && <button type="button" onClick={() => setDraft({ id: null, name: "", name_en: "", job_ids: [] })} className={`${btn} border-violet-600 bg-violet-600 font-medium text-white hover:bg-violet-700`}><Icon name="add" /> {t("สร้างชุดงาน", "New set")}</button>}
        </div>
      )}>
      {draft ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-slate-600">{t("ชื่อชุด (ไทย)", "Set name (Thai)")}<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={input} placeholder={t("เช่น เย็บ+ติดดาว+ยัดนุ่น", "e.g. Sew + stars + stuffing")} autoFocus /></label>
            <label className="text-sm text-slate-600">{t("ชื่อชุด (อังกฤษ)", "Set name (English)")}<input value={draft.name_en} onChange={(e) => setDraft({ ...draft, name_en: e.target.value })} className={input} placeholder={t("ไม่บังคับ", "Optional")} /></label>
          </div>
          <div>
            <div className="mb-1 text-sm text-slate-600">{t("ขั้นในชุด (เรียงตามลำดับทำ)", "Steps (in working order)")}</div>
            {draft.job_ids.length ? (
              <ol className="space-y-1">{draft.job_ids.map((id, i) => (
                <li key={id} className="flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50/50 px-2 py-1.5 text-sm">
                  <span className="w-5 text-center text-xs text-violet-500">{i + 1}</span>
                  <Icon value={jobs.find((j) => j.id === id)?.icon || "i:list-check"} size={18} />
                  <span className="flex-1 font-medium text-slate-800">{jobName(id)}</span>
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t("เลื่อนขึ้น", "Move up")} className="h-7 w-7 rounded text-slate-400 hover:bg-white disabled:opacity-30"><Icon value="i:chevron-up" size={14} /></button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === draft.job_ids.length - 1} aria-label={t("เลื่อนลง", "Move down")} className="h-7 w-7 rounded text-slate-400 hover:bg-white disabled:opacity-30"><Icon value="i:chevron-down" size={14} /></button>
                  <button type="button" onClick={() => toggleJob(id)} aria-label={t("เอาออก", "Remove")} className="h-7 w-7 rounded text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Icon name="delete" /></button>
                </li>))}</ol>
            ) : <div className="rounded-lg border border-dashed border-slate-200 py-3 text-center text-sm text-slate-400">{t("แตะงานด้านล่างเพื่อใส่ในชุด", "Tap jobs below to add them")}</div>}
          </div>
          <div className="flex flex-wrap gap-1.5">{jobs.filter((j) => !draft.job_ids.includes(j.id)).map((j) => (
            <button key={j.id} type="button" onClick={() => toggleJob(j.id)} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-700 hover:border-violet-400"><Icon value={j.icon || "i:list-check"} size={16} />{t(j.name, j.name_en || j.name)}</button>))}</div>
        </div>
      ) : sets === null ? <div className="py-8 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>
        : !sets.length ? <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-400">{t("ยังไม่มีชุดงาน — กด \"สร้างชุดงาน\"", "No job sets yet — press \"New set\"")}</div>
        : (
          <ul className="space-y-1.5">{sets.map((s) => (
            <li key={s.id} className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 ${s.is_active ? "border-slate-200 bg-white" : "border-slate-100 bg-slate-50 opacity-70"}`}>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-600">{s.code}</span>
              <span className="min-w-0 flex-1"><span className="block font-medium text-slate-800">{setLabel(s)}{!s.is_active && <span className="ml-1.5 rounded bg-slate-200 px-1.5 text-[11px] font-normal text-slate-500">{t("เก็บแล้ว", "Archived")}</span>}</span>
                <span className="block truncate text-xs text-slate-500">{s.job_ids.map(jobName).join(" → ")}</span></span>
              {s.is_active && <button type="button" onClick={() => print([s])} className={`${btn} h-8 border-slate-200 bg-white text-slate-600 hover:bg-slate-50`}><Icon name="print" /> {t("พิมพ์", "Print")}</button>}
              {canEdit && s.is_active && <button type="button" onClick={() => setDraft({ id: s.id, name: s.name, name_en: s.name_en ?? "", job_ids: [...s.job_ids] })} className={`${btn} h-8 border-slate-200 bg-white text-slate-600 hover:bg-slate-50`}><Icon name="edit" /> {t("แก้", "Edit")}</button>}
              {canEdit && <button type="button" onClick={() => void setActive(s, !s.is_active)} className={`${btn} h-8 ${s.is_active ? "border-slate-200 bg-white text-slate-500 hover:bg-slate-50" : "border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50"}`}><Icon name={s.is_active ? "folder" : "refresh"} /> {s.is_active ? t("เก็บ", "Archive") : t("คืนกลับ", "Restore")}</button>}
            </li>))}</ul>
        )}
    </ERPModal>
  );
}
