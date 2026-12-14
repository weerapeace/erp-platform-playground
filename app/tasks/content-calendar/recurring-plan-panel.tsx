"use client";

// ============================================================
// 🔁 เทมเพลตประจำ (เดิม "งานประจำเดือน") — สเปก 2026-12-06 · 2026-12-14 เพิ่มรอบ ทุกวัน/ทุกสัปดาห์/ทุก 2 สัปดาห์/ทุก N วัน
//   + ประเภทโพสต์/ช่องทาง + ปุ่ม "เป็นโพสต์จริง" · เปิดเป็นป๊อปจากปฏิทินคอนเทนต์ได้ (embedded) · รอบโผล่ในปฏิทินเป็นการ์ดส้ม
//   บน   = รอบที่กำลังมา (เดือนนี้ + เดือนหน้า) 1 บรรทัด/งาน สีตามสถานะ · ปุ่ม สร้างงาน / ข้าม / ย้อนกลับ
//   ล่าง = เทมเพลตงานประจำ (เพิ่ม · แก้ · พักไว้ · ลบแบบกู้คืนได้)
// ข้อมูล/กติกา: lib/content-plan-recurring-rules (บริสุทธิ์) · API /api/marketing/content-plan/recurring*
// ของกลาง: ERPModal · ConfirmDialog(askConfirm) · UserPicker · BrandSelect · useToast (undo) · useSWRLite · state-views
// ============================================================

import { useCallback, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { UserPicker, type UserPickerValue } from "@/components/pickers";
import { BrandSelect } from "@/components/brand-select";
import { LoadingState, ErrorState } from "@/components/state-views";
import { useSWRLite, invalidateSWR } from "@/lib/swr-lite";
import { POST_TYPES, joinPostTypes, splitPostTypes } from "@/lib/creative-tasks";
import { DateInput } from "@/components/date-input";
import {
  OCC_STATUS_META, PLAN_RULE_KINDS, WEEKDAY_LABELS, ruleLabel,
  type PlanOccurrence, type PlanRule, type PlanRuleKind,
} from "@/lib/content-plan-recurring-rules";
import {
  listPlanRecurring, savePlanRule, deletePlanRule, planOccurrenceAction, listTemplates, listBrands, PLAN_RECURRING_SWR,
} from "../data";

const pad = (n: number) => String(n).padStart(2, "0");
const localKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const thDate = (k: string) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("th-TH", { day: "numeric", month: "short" }); };
const monthTitle = (k: string) => { const [y, m] = k.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("th-TH", { month: "long", year: "numeric" }); };

type Draft = {
  id: string | null; name: string; rule_kind: PlanRuleKind; day_of_month: number | ""; lead_days: number;
  brand_id: string; assignee: UserPickerValue | null; task_template_id: string;
  auto_create: boolean; auto_days: number; note: string;
  weekday: number; interval_days: number; start_date: string; post_types: string[]; platforms: string[];
};
const emptyDraft = (): Draft => ({ id: null, name: "", rule_kind: "monthly_day", day_of_month: 1, lead_days: 5, brand_id: "", assignee: null, task_template_id: "", auto_create: false, auto_days: 3, note: "", weekday: 1, interval_days: 3, start_date: "", post_types: [], platforms: [] });
const ruleToDraft = (r: PlanRule): Draft => ({
  id: r.id, name: r.name, rule_kind: r.rule_kind, day_of_month: r.day_of_month ?? "", lead_days: r.lead_days,
  brand_id: r.brand_id ?? "", assignee: r.assignee_id ? ({ id: r.assignee_id, name: r.assignee_name ?? "" } as UserPickerValue) : null,
  task_template_id: r.task_template_id ?? "", auto_create: r.auto_create, auto_days: r.auto_days, note: r.note ?? "",
  weekday: r.weekday ?? 1, interval_days: r.interval_days ?? 3, start_date: r.start_date ?? "", post_types: splitPostTypes(r.post_type ?? null), platforms: r.platforms ?? [],
});

/** ช่วงที่โหลด: ต้นเดือนนี้ → สิ้นเดือนหน้า */
function rangeThisAndNext(): { from: string; to: string } {
  const n = new Date();
  return { from: localKey(new Date(n.getFullYear(), n.getMonth(), 1)), to: localKey(new Date(n.getFullYear(), n.getMonth() + 2, 0)) };
}

export function RecurringPlanPanel({ canCreate, canEdit, embedded = false, platforms = [], onChanged }: {
  canCreate: boolean; canEdit: boolean;
  /** อยู่ในป๊อป (ปฏิทินคอนเทนต์) → ไม่มีกรอบ/ระยะขอบของหน้า + เปิดรายการเทมเพลตไว้ */
  embedded?: boolean;
  /** ช่องทางให้ติ๊ก (ตอนเปลี่ยนรอบเป็นโพสต์จริง) — ไม่ส่ง = ไม่โชว์ช่องนี้ */
  platforms?: { key: string; label: string }[];
  /** มีการเปลี่ยนแปลง (ปฏิทินโหลดการ์ดส้มใหม่) */
  onChanged?: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const range = useMemo(rangeThisAndNext, []);
  const swrKey = `${PLAN_RECURRING_SWR}:panel:${range.from}`;
  const swr = useSWRLite(swrKey, () => listPlanRecurring({ ...range, manage: true }));
  const [busy, setBusy] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(embedded);
  const tplSWR = useSWRLite(draft ? "creative:templates:all" : null, () => listTemplates());
  const brandsSWR = useSWRLite("creative:brands", () => listBrands());

  const reload = useCallback(() => { invalidateSWR(PLAN_RECURRING_SWR); void swr.revalidate(true); onChanged?.(); }, [swr, onChanged]);
  const today = localKey(new Date());
  const occ = swr.data?.occurrences ?? [];
  const rules = swr.data?.rules ?? [];
  // แสดงตามวันแคมเปญในช่วง (รอบที่โผล่เพราะวันต้องส่งอยู่ในช่วงแต่แคมเปญเลยไป ก็โชว์ในเดือนของแคมเปญ)
  const byMonth = useMemo(() => {
    const m = new Map<string, PlanOccurrence[]>();
    for (const o of occ) { const k = o.campaign_date.slice(0, 7); (m.get(k) ?? m.set(k, []).get(k)!).push(o); }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [occ]);

  const act = async (o: PlanOccurrence, action: "create_task" | "skip" | "reset" | "make_real") => {
    setBusy(o.key);
    try {
      const res = await planOccurrenceAction(o.recurring_id, o.campaign_date, action);
      reload();
      if (action === "create_task") {
        toast.undo(t(`สร้างงาน ${res.task_no ?? ""} แล้ว — อยู่บนกระดาน WIP`, `Task ${res.task_no ?? ""} created`), async () => {
          await planOccurrenceAction(o.recurring_id, o.campaign_date, "reset"); reload();
        }, { ms: 10000 });
      } else if (action === "make_real") {
        toast.undo(t("เปลี่ยนเป็นโพสต์จริงแล้ว — อยู่ในปฏิทินคอนเทนต์", "Made into a real post"), async () => { await planOccurrenceAction(o.recurring_id, o.campaign_date, "reset"); reload(); });
      } else if (action === "skip") {
        toast.undo(t("ข้ามรอบนี้แล้ว", "Skipped"), async () => { await planOccurrenceAction(o.recurring_id, o.campaign_date, "reset"); reload(); });
      } else toast.success(res.removed_task ? t(`ย้อนกลับแล้ว (เอางาน ${res.removed_task} ออก)`, `Reverted (removed ${res.removed_task})`) : t("ย้อนกลับเป็นวางแผนแล้ว", "Back to planned"));
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) { setFormErr(t("กรุณาใส่ชื่องาน", "Enter a name")); return; }
    setSaving(true); setFormErr(null);
    try {
      await savePlanRule(draft.id, {
        name: draft.name, rule_kind: draft.rule_kind, day_of_month: draft.rule_kind === "monthly_day" ? Number(draft.day_of_month) || null : null,
        lead_days: draft.lead_days, brand_id: draft.brand_id || null, assignee_id: draft.assignee?.id ?? null,
        task_template_id: draft.task_template_id || null, auto_create: draft.auto_create, auto_days: draft.auto_days, note: draft.note || null,
        weekday: draft.rule_kind === "weekly" || draft.rule_kind === "biweekly" ? draft.weekday : null,
        interval_days: draft.rule_kind === "every_n_days" ? draft.interval_days : null,
        start_date: draft.start_date || null, post_type: joinPostTypes(draft.post_types) || null, platforms: draft.platforms,
      });
      setDraft(null); reload(); toast.success(t("บันทึกแล้ว", "Saved"));
    } catch (e) { setFormErr((e as Error).message); }
    finally { setSaving(false); }
  };

  const togglePause = async (r: PlanRule) => {
    try { await savePlanRule(r.id, { is_active: !r.is_active }); reload(); toast.success(r.is_active ? t("พักไว้แล้ว", "Paused") : t("เปิดใช้แล้ว", "Resumed")); }
    catch (e) { toast.error((e as Error).message); }
  };
  const remove = async (r: PlanRule) => {
    if (!(await askConfirm({ title: t(`ลบงานประจำ "${r.name}"?`, `Delete "${r.name}"?`), message: t("งานที่สร้างไปแล้วยังอยู่ครบ · ย้อนกลับได้จากแจ้งผล", "Tasks already created stay"), variant: "danger" }))) return;
    try {
      await deletePlanRule(r.id); reload();
      toast.undo(t("ลบแล้ว", "Deleted"), async () => { await savePlanRule(r.id, { restore: true }); reload(); });
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <section className={embedded ? "" : "mx-4 mt-4 rounded-xl border border-slate-200 bg-white p-4 sm:mx-8"}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {!embedded && <h2 className="text-base font-semibold text-slate-900"><Icon name="repeat" className="mr-1" />{t("เทมเพลตประจำ", "Recurring templates")}</h2>}
        <span className="text-xs text-slate-400">{t("รอบที่กำลังมา เดือนนี้–เดือนหน้า", "Upcoming, this month and next")}</span>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => setShowRules((v) => !v)} className="h-8 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50">
            {showRules ? t("ซ่อนเทมเพลต", "Hide templates") : t(`เทมเพลต (${rules.length})`, `Templates (${rules.length})`)}
          </button>
          {canEdit && <button onClick={() => { setDraft(emptyDraft()); setFormErr(null); }} className="h-8 rounded-lg bg-violet-600 px-3 text-xs font-medium text-white hover:bg-violet-700">＋ {t("เทมเพลตประจำ", "Recurring template")}</button>}
        </div>
      </div>

      {swr.loading && !swr.data ? <LoadingState rows={3} /> : swr.error && !swr.data ? (
        <ErrorState title={t("โหลดงานประจำไม่สำเร็จ", "Couldn't load recurring jobs")} onRetry={() => void swr.revalidate(true)} />
      ) : occ.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-400">{rules.length ? t("ไม่มีรอบในช่วงนี้", "No rounds in this period") : t("ยังไม่มีงานประจำ — กด ＋ งานประจำ", "No recurring jobs yet")}</p>
      ) : (
        <div className="space-y-3">
          {byMonth.map(([ym, list]) => (
            <div key={ym}>
              <p className="mb-1 text-xs font-medium text-slate-500">{monthTitle(`${ym}-01`)}</p>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                {list.map((o) => {
                  const meta = OCC_STATUS_META[o.status];
                  const late = o.status === "planned" && o.due_date < today;
                  return (
                    <li key={o.key} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dot}`} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-800">{o.name}</p>
                        <p className={`text-[11px] ${late ? "text-rose-600" : "text-slate-400"}`}>
                          {t("วันแคมเปญ", "Campaign")} {thDate(o.campaign_date)} · {t("ต้องส่ง", "Due")} {thDate(o.due_date)}{late ? ` · ${t("เลยกำหนดเตรียม", "prep overdue")}` : ""}
                          {o.auto_create && o.status === "planned" ? ` · ${t("สร้างงานอัตโนมัติ", "auto")}` : ""}
                        </p>
                      </div>
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] ${meta.cls}`}>{t(meta.th, meta.en)}</span>
                      {o.task_id && <a href={`/tasks?task=${o.task_id}`} className="text-xs text-violet-600 hover:underline">{o.task_no ?? t("เปิดงาน", "Open task")}</a>}
                      {o.status === "planned" && canCreate && (
                        <button disabled={busy === o.key} onClick={() => void act(o, "make_real")} className="h-7 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50">{t("เป็นโพสต์จริง", "Make real post")}</button>
                      )}
                      {o.status === "planned" && canCreate && (
                        <button disabled={busy === o.key} onClick={() => void act(o, "create_task")} className="h-7 rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50">{t("สร้างงาน", "Create task")}</button>
                      )}
                      {o.status === "planned" && canEdit && (
                        <button disabled={busy === o.key} onClick={() => void act(o, "skip")} className="h-7 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50">{t("ข้าม", "Skip")}</button>
                      )}
                      {(o.status === "skipped" || o.status === "task_created" || o.status === "content_created") && canEdit && (
                        <button disabled={busy === o.key} onClick={() => void act(o, "reset")} className="h-7 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600 hover:bg-slate-50 disabled:opacity-50">{o.status === "skipped" ? t("ยกเลิกข้าม", "Unskip") : t("ย้อนกลับ", "Undo")}</button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {showRules && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <p className="mb-1 text-xs font-medium text-slate-500">{t("เทมเพลตงานประจำ", "Recurring templates")}</p>
          <ul className="divide-y divide-slate-100">
            {rules.map((r) => (
              <li key={r.id} className={`flex flex-wrap items-center gap-2 py-2 text-sm ${r.is_active ? "" : "opacity-50"}`}>
                <Icon name="repeat" className="text-slate-400" />
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{r.name}{!r.is_active && <span className="ml-1 text-[11px] text-slate-400">({t("พักไว้", "paused")})</span>}</span>
                <span className="text-xs text-slate-500">{ruleLabel(r, t("th", "en") as "th" | "en")} · {t(`ส่งก่อน ${r.lead_days} วัน`, `due ${r.lead_days}d before`)}</span>
                {r.post_type && <span className="text-xs text-slate-400">{r.post_type}</span>}
                {r.brand_name && <span className="text-xs text-slate-400">{r.brand_name}</span>}
                {r.assignee_name && <span className="text-xs text-slate-400">{r.assignee_name}</span>}
                {r.auto_create && <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-700">{t("อัตโนมัติ", "auto")}</span>}
                {canEdit && <>
                  <button onClick={() => { setDraft(ruleToDraft(r)); setFormErr(null); }} className="h-7 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50" aria-label={t("แก้ไข", "Edit")}><Icon name="edit" /></button>
                  <button onClick={() => void togglePause(r)} className="h-7 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50">{r.is_active ? t("พักไว้", "Pause") : t("เปิดใช้", "Resume")}</button>
                  <button onClick={() => void remove(r)} className="h-7 rounded-lg border border-slate-200 px-2 text-xs text-rose-600 hover:bg-rose-50" aria-label={t("ลบ", "Delete")}><Icon name="delete" /></button>
                </>}
              </li>
            ))}
          </ul>
        </div>
      )}

      <ERPModal open={!!draft} onClose={() => !saving && setDraft(null)} size="lg"
        title={draft?.id ? t("แก้งานประจำ", "Edit recurring job") : t("เพิ่มงานประจำ", "New recurring job")}
        footer={
          <div className="flex w-full justify-end gap-2">
            <button onClick={() => setDraft(null)} className="h-9 rounded-lg border border-slate-300 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button onClick={() => void save()} disabled={saving} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50">{saving ? t("กำลังบันทึก...", "Saving...") : t("บันทึก", "Save")}</button>
          </div>
        }>
        {draft && (
          <div className="space-y-3">
            {formErr && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{formErr}</p>}
            <label className="block"><span className="text-xs text-slate-500">{t("ชื่องาน", "Name")} *</span>
              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={t("เช่น แบนเนอร์เงินเดือนออก", "e.g. Payday banner")} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block sm:col-span-2"><span className="text-xs text-slate-500">{t("รอบ", "Repeats")}</span>
                <select value={draft.rule_kind} onChange={(e) => setDraft({ ...draft, rule_kind: e.target.value as PlanRuleKind })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
                  {PLAN_RULE_KINDS.map((k) => <option key={k.value} value={k.value}>{t(k.th, k.en)}</option>)}
                </select>
              </label>
              {(draft.rule_kind === "weekly" || draft.rule_kind === "biweekly") && (
                <label className="block"><span className="text-xs text-slate-500">{t("วันในสัปดาห์", "Weekday")}</span>
                  <select value={draft.weekday} onChange={(e) => setDraft({ ...draft, weekday: Number(e.target.value) })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
                    {WEEKDAY_LABELS.map((w, i) => <option key={i} value={i}>{t(w.th, w.en)}</option>)}
                  </select>
                </label>
              )}
              {draft.rule_kind === "every_n_days" && (
                <label className="block"><span className="text-xs text-slate-500">{t("ทุกกี่วัน", "Every how many days")}</span>
                  <input type="number" min={1} max={365} value={draft.interval_days} onChange={(e) => setDraft({ ...draft, interval_days: Math.max(1, Number(e.target.value) || 1) })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" />
                </label>
              )}
              {draft.rule_kind === "monthly_day" && (
                <label className="block"><span className="text-xs text-slate-500">{t("วันที่ (1–31)", "Day (1–31)")}</span>
                  <input type="number" min={1} max={31} value={draft.day_of_month} onChange={(e) => setDraft({ ...draft, day_of_month: e.target.value === "" ? "" : Number(e.target.value) })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" />
                </label>
              )}
            </div>
            {(draft.rule_kind === "biweekly" || draft.rule_kind === "every_n_days") && (
              <div><span className="text-xs text-slate-500">{t("เริ่มนับรอบจากวันที่ (ไม่ใส่ = วันนี้)", "Count rounds from (empty = today)")}</span>
                <div className="mt-0.5"><DateInput value={draft.start_date} onChange={(v) => setDraft({ ...draft, start_date: v })} /></div>
              </div>
            )}
            <div><span className="text-xs text-slate-500">{t("ประเภทโพสต์ (ใช้ตอนเปลี่ยนเป็นโพสต์จริง · นับเป้าเดือน)", "Post type (used when made real · counts toward targets)")}</span>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {POST_TYPES.map((p) => { const on = draft.post_types.includes(p.value); return (
                  <button key={p.value} type="button" onClick={() => setDraft({ ...draft, post_types: on ? draft.post_types.filter((x) => x !== p.value) : [...draft.post_types, p.value] })}
                    className={`h-7 rounded-full border px-2.5 text-xs ${on ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>{t(p.label, p.label_en)}</button>
                ); })}
              </div>
            </div>
            {platforms.length > 0 && (
              <div><span className="text-xs text-slate-500">{t("ช่องทาง", "Platforms")}</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {platforms.map((p) => { const on = draft.platforms.includes(p.key); return (
                    <button key={p.key} type="button" onClick={() => setDraft({ ...draft, platforms: on ? draft.platforms.filter((x) => x !== p.key) : [...draft.platforms, p.key] })}
                      className={`h-7 rounded-full border px-2.5 text-xs ${on ? "border-violet-400 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>{p.label}</button>
                  ); })}
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block"><span className="text-xs text-slate-500">{t("เตือน/ต้องส่งก่อนวันโพสต์ (วัน)", "Remind / due days before the post day")}</span>
                <input type="number" min={0} max={60} value={draft.lead_days} onChange={(e) => setDraft({ ...draft, lead_days: Number(e.target.value) || 0 })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 px-2 text-sm" />
              </label>
              <label className="block"><span className="text-xs text-slate-500">{t("แบรนด์", "Brand")}</span>
                <BrandSelect plain brands={brandsSWR.data ?? []} value={draft.brand_id} onChange={(v) => setDraft({ ...draft, brand_id: v })} emptyLabel={`— ${t("ไม่ระบุ", "None")} —`} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" />
              </label>
            </div>
            <div><span className="text-xs text-slate-500">{t("คนทำ", "Who does it")}</span>
              <div className="mt-0.5"><UserPicker value={draft.assignee} onChange={(v) => setDraft({ ...draft, assignee: v })} disableCreate /></div>
            </div>
            <label className="block"><span className="text-xs text-slate-500">{t("เทมเพลตงาน (งานย่อย · คนตรวจ · ประเภทงาน)", "Task template (sub-tasks, reviewers)")}</span>
              <select value={draft.task_template_id} onChange={(e) => setDraft({ ...draft, task_template_id: e.target.value })} className="mt-0.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm">
                <option value="">— {t("ไม่ใช้เทมเพลต (งานเปล่า)", "No template")} —</option>
                {(tplSWR.data ?? []).map((tp) => <option key={tp.id} value={tp.id}>{tp.name}</option>)}
              </select>
            </label>
            <div className="rounded-lg border border-slate-200 p-3">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={draft.auto_create} onChange={(e) => setDraft({ ...draft, auto_create: e.target.checked })} />
                {t("สร้างงานให้อัตโนมัติ", "Create the task automatically")}
              </label>
              {draft.auto_create ? (
                <label className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                  {t("สร้างก่อนวันต้องส่ง", "Create")}
                  <input type="number" min={0} max={60} value={draft.auto_days} onChange={(e) => setDraft({ ...draft, auto_days: Number(e.target.value) || 0 })} className="h-8 w-16 rounded-lg border border-slate-200 px-2 text-sm" />
                  {t("วัน", "days before the due date")}
                </label>
              ) : <p className="mt-1 text-[11px] text-slate-400">{t("ไม่ติ๊ก = กด \"สร้างงาน\" เองทีละรอบ", "Unticked = press \"Create task\" yourself each round")}</p>}
            </div>
            <label className="block"><span className="text-xs text-slate-500">{t("โน้ต (ใส่ในรายละเอียดงาน)", "Note (goes into the task)")}</span>
              <textarea rows={2} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className="mt-0.5 w-full rounded-lg border border-slate-200 px-2 py-1.5 text-sm" />
            </label>
          </div>
        )}
      </ERPModal>
    </section>
  );
}
