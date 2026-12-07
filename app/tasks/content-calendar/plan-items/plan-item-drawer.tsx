"use client";

// ============================================================
// 📌 ลิ้นชักแผนโปรโมท — ดู/แก้ทุกช่องของแผน + ความคืบหน้า + โพสต์/งานในแผน
//   ปุ่ม: สร้างโพสต์ร่าง (PlanPostsModal) · เพิ่มงาน (ตัวสร้างงานกลาง CreateTaskModal ล็อกแผนนี้) · ประวัติ · ลบ (กู้คืนได้)
//   บันทึกแล้วกด "ย้อนกลับ" ได้ (ส่งค่าเดิมกลับ) · ลบแล้วกด "ย้อนกลับ" ได้ (กู้คืน)
// ของกลาง: Drawer/DrawerSection · BrandSelect · DateRangeInput/DateInput · ParentSkuPicker · UserPicker · DesignSheetPickerModal
//          SaveButton · askConfirm · useToast · RecordHistoryDrawer · CreateTaskModal · useSWRLite
// ============================================================
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { Drawer, DrawerSection } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { ERPFormField, ERPInput, ERPSelect } from "@/components/form";
import { BrandSelect } from "@/components/brand-select";
import { DateInput } from "@/components/date-input";
import { DateRangeInput } from "@/components/date-input/range";
import { ParentSkuPicker, UserPicker, type ParentSkuPickerValue, type UserPickerValue } from "@/components/pickers";
import { DesignSheetPickerModal } from "@/components/design-sheet-picker";
import { SaveButton } from "@/components/save-button";
import { RecordHistoryDrawer, type RecordHistoryTarget } from "@/components/activity-feed/record-history-drawer";
import { LoadingState, ErrorState } from "@/components/state-views";
import { useAuth } from "@/components/auth";
import { useSWRLite, invalidateSWR } from "@/lib/swr-lite";
import { CONTENT_STATUS_META } from "@/lib/creative-tasks";
import { PLAN_GOALS, PLAN_STATUS, pct, postGoal, type PlanGoal, type PlanStatus, type UpcomingItem } from "@/lib/content-plan-items";
import { listCampaigns, listContent, listTasks, type BrandOption } from "../../data";
import { statusLabel, isTerminal } from "../../use-statuses";
import { useCreativeOptions } from "../../use-options";
import { CreateTaskModal } from "../../create-task-modal";
import { PlanPostsModal } from "./plan-posts-modal";
import { createPlanItem, deletePlanItem, getPlanItem, PLAN_ITEMS_SWR, refreshPlans, restorePlanItem, updatePlanItem, type PlanItem } from "./api";

export type PlanDrawerOpen = { id: string } | { new: true; preset?: Partial<Form> } | null;

type Form = {
  name: string; brand_id: string; goal: PlanGoal | ""; status: PlanStatus; start_date: string; end_date: string; platforms: string[];
  parents: ParentSkuPickerValue[]; upcoming: UpcomingItem[]; owner: UserPickerValue | null; parent_id: string; post_target: string; note: string;
};
const emptyForm = (): Form => ({ name: "", brand_id: "", goal: "", status: "planning", start_date: "", end_date: "", platforms: [], parents: [], upcoming: [], owner: null, parent_id: "", post_target: "", note: "" });
const formOf = (p: PlanItem): Form => ({
  name: p.name, brand_id: p.brand_id ?? "", goal: p.goal ?? "", status: p.status, start_date: p.start_date ?? "", end_date: p.end_date ?? "", platforms: p.platforms,
  parents: p.products.map((x) => ({ id: x.id, code: x.code, name: x.name ?? "" })), upcoming: p.upcoming,
  owner: p.owner_id ? ({ id: p.owner_id, name: p.owner_name ?? "" } as UserPickerValue) : null, parent_id: p.parent_id ?? "",
  post_target: p.post_target != null ? String(p.post_target) : "", note: p.note ?? "",
});
const bodyOf = (f: Form) => ({
  name: f.name.trim(), brand_id: f.brand_id || null, goal: f.goal || null, status: f.status, start_date: f.start_date || null, end_date: f.end_date || null,
  platforms: f.platforms, parent_sku_ids: f.parents.map((p) => p.id), upcoming: f.upcoming.filter((u) => u.name.trim()),
  owner_id: f.owner?.id ?? null, parent_id: f.parent_id || null, post_target: f.post_target === "" ? null : Number(f.post_target), note: f.note.trim() || null,
});
const thShort = (k: string | null) => { if (!k) return ""; const [y, m, d] = k.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" }); };

function Bar({ value, tone }: { value: number; tone: string }) {
  return <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone}`} style={{ width: `${value}%` }} /></div>;
}

export function PlanItemDrawer({ open, onClose, brands, onSaved }: { open: PlanDrawerOpen; onClose: () => void; brands: BrandOption[]; onSaved?: (id: string) => void }) {
  const t = useT();
  const toast = useToast();
  const { can } = useAuth();
  const canCreate = can("tasks.create" as never), canEdit = can("tasks.edit" as never), canDelete = can("tasks.delete" as never);
  const { platforms: allPlatforms } = useCreativeOptions();
  const [createdId, setCreatedId] = useState<string | null>(null);   // สร้างแผนใหม่เสร็จ → ลิ้นชักกลายเป็นแผนนั้น
  const id = open && "id" in open ? open.id : createdId;
  const isNew = !!open && "new" in open && !createdId;
  const one = useSWRLite(id ? `${PLAN_ITEMS_SWR}:one:${id}` : null, () => getPlanItem(id as string));
  const plan = id ? one.data ?? null : null;
  const postsSWR = useSWRLite(id ? `creative:content:plan:${id}` : null, () => listContent({ campaign_id: id as string }));
  const tasksSWR = useSWRLite(id ? `creative:tasks:plan:${id}` : null, () => listTasks({ campaign_id: id as string }));
  const campSWR = useSWRLite(open ? "creative:campaigns" : null, () => listCampaigns());
  const umbrellas = useMemo(() => (campSWR.data ?? []).filter((c) => c.kind !== "plan"), [campSWR.data]);

  const [form, setForm] = useState<Form>(emptyForm());
  const [base, setBase] = useState<string>(JSON.stringify(bodyOf(emptyForm())));
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [postsFor, setPostsFor] = useState<PlanItem | null>(null);
  const [taskOpen, setTaskOpen] = useState(false);
  const [history, setHistory] = useState<RecordHistoryTarget | null>(null);
  const [sheetFor, setSheetFor] = useState<number | null>(null);   // แถว "รุ่นที่กำลังจะมา" ที่กำลังเลือกใบงานออกแบบ

  // เปิดใหม่ / โหลดแผนเสร็จ → ตั้งฟอร์ม
  useEffect(() => { if (!open) setCreatedId(null); }, [open]);
  useEffect(() => {
    if (!open) return;
    if (isNew) { const f = { ...emptyForm(), ...("new" in open ? open.preset ?? {} : {}) }; setForm(f); setBase(JSON.stringify(bodyOf(emptyForm()))); setErr(null); }
  }, [open, isNew]);
  useEffect(() => { if (plan) { const f = formOf(plan); setForm(f); setBase(JSON.stringify(bodyOf(f))); setErr(null); } }, [plan]);

  const dirty = JSON.stringify(bodyOf(form)) !== base;
  const upd = (p: Partial<Form>) => setForm((f) => ({ ...f, ...p }));
  const readOnly = isNew ? !canCreate : !canEdit;

  const save = async () => {
    const body = bodyOf(form);
    if (!body.name) { setErr(t("ใส่หัวข้อแผนก่อน", "Give the plan a title")); return; }
    if (body.start_date && body.end_date && body.end_date < body.start_date) { setErr(t("วันจบต้องไม่ก่อนวันเริ่ม", "End must be on/after start")); return; }
    setSaving(true); setErr(null);
    try {
      if (isNew) {
        const r = await createPlanItem(body);
        refreshPlans(); setCreatedId(r.id); onSaved?.(r.id);
        toast.success(t("สร้างแผนแล้ว — สร้างโพสต์ร่าง/เพิ่มงานต่อได้เลย", "Plan created — add posts or tasks next"));
      } else if (id) {
        const r = await updatePlanItem(id, body);
        refreshPlans(); onSaved?.(id);
        if (r.changed) toast.undo(t("บันทึกแผนแล้ว", "Plan saved"), async () => {
          try { await updatePlanItem(id, { ...r.before, undo: true }); refreshPlans(); toast.success(t("ย้อนกลับแล้ว", "Undone")); } catch (e) { toast.error((e as Error).message); }
        }, { ms: 8000 });
        else toast.info(t("ไม่มีอะไรเปลี่ยน", "No changes"));
      }
    } catch (e) { setErr((e as Error).message); }
    finally { setSaving(false); }
  };

  const remove = async () => {
    if (!plan) return;
    const ok = await askConfirm({ title: t("ลบแผนนี้?", "Delete this plan?"), message: t(`"${plan.name}" จะย้ายไปถัง (กู้คืนได้) · โพสต์ ${plan.counts.posts} / งาน ${plan.counts.tasks} ที่ผูกไว้ยังอยู่ในปฏิทิน/บอร์ดงาน`, `"${plan.name}" goes to the trash (restorable). Its posts and tasks stay.`), variant: "danger", confirmText: t("ลบ", "Delete") });
    if (!ok) return;
    try {
      await deletePlanItem(plan.id); refreshPlans(); onClose();
      toast.undo(t(`ลบแผน "${plan.name}" แล้ว`, `Deleted "${plan.name}"`), async () => {
        try { await restorePlanItem(plan.id); refreshPlans(); toast.success(t("กู้คืนแผนแล้ว", "Plan restored")); } catch (e) { toast.error((e as Error).message); }
      }, { ms: 8000 });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restore = async () => {
    if (!plan) return;
    try { await restorePlanItem(plan.id); refreshPlans(); void one.revalidate(true); toast.success(t("กู้คืนแผนแล้ว", "Plan restored")); } catch (e) { toast.error((e as Error).message); }
  };

  const chip = (on: boolean, cls = "border-violet-600 bg-violet-600 text-white") => `h-8 px-3 rounded-full border text-xs font-medium transition ${on ? cls : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"} disabled:opacity-60`;
  const c = plan ? (plan.kind === "campaign" ? plan.rollup : plan.counts) : null;
  const posts = (postsSWR.data ?? []).filter((p) => !p.is_template).sort((a, b) => String(a.scheduled_at ?? "9").localeCompare(String(b.scheduled_at ?? "9")));
  const tasks = tasksSWR.data ?? [];
  const title = isNew ? t("แผนใหม่", "New plan") : plan?.name ?? t("แผน", "Plan");

  return (
    <>
      <Drawer open={!!open} onClose={onClose} size="lg" storageKey="content-plan-item" hasUnsavedChanges={dirty && !readOnly}
        title={title}
        description={plan ? `${plan.start_date ? `${thShort(plan.start_date)} – ${thShort(plan.end_date)}` : t("ยังไม่ระบุช่วงวันที่", "No dates yet")}${plan.parent_name ? ` · ${t("ใต้แคมเปญ", "Under")} ${plan.parent_name}` : ""}` : undefined}
        headerActions={plan ? () => (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setHistory({ entityType: "creative_campaign", entityId: plan.id, title: plan.name })} title={t("ประวัติการแก้", "History")} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100"><Icon value="i:history" /></button>
            {canDelete && plan.is_active && <button type="button" onClick={remove} title={t("ลบแผน (กู้คืนได้)", "Delete (restorable)")} className="h-8 w-8 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Icon value="i:trash" /></button>}
          </div>
        ) : undefined}
        footer={readOnly ? undefined : (
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-xs text-rose-600">{err}</span>
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="h-10 rounded-lg border border-slate-200 px-4 text-sm text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
              <SaveButton onSave={save} saving={saving} disabled={!dirty} label={isNew ? t("สร้างแผน", "Create plan") : t("บันทึก", "Save")} />
            </div>
          </div>
        )}>
        {id && one.loading && !plan ? <LoadingState /> : id && one.error && !plan ? <ErrorState title={t("โหลดแผนไม่สำเร็จ", "Couldn't load the plan")} onRetry={() => void one.revalidate(true)} /> : (
          <div className="space-y-4">
            {plan && !plan.is_active && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <span><Icon value="i:trash" className="mr-1" />{t("แผนนี้อยู่ในถัง", "This plan is in the trash")}</span>
                {canDelete && <button type="button" onClick={restore} className="font-medium underline">{t("กู้คืน", "Restore")}</button>}
              </div>
            )}

            {plan && c && (
              <DrawerSection title={t("ความคืบหน้า", "Progress")} right={plan.overdue_days > 0 ? <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">{t(`เลยกำหนด ${plan.overdue_days} วัน`, `${plan.overdue_days}d overdue`)}</span> : undefined}>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-500"><span>{t("โพสต์ (พร้อม/โพสต์แล้ว)", "Posts (ready/published)")}</span><span className="font-semibold text-slate-700">{c.posts_ready + c.posts_published}/{postGoal(c, plan.post_target)}</span></div>
                    <Bar value={pct(c.posts_ready + c.posts_published, postGoal(c, plan.post_target))} tone="bg-violet-500" />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-500"><span>{t("งานทีม (เสร็จ)", "Tasks (done)")}</span><span className="font-semibold text-slate-700">{c.tasks_done}/{c.tasks}</span></div>
                    <Bar value={pct(c.tasks_done, c.tasks)} tone="bg-emerald-500" />
                  </div>
                </div>
                {plan.is_active && plan.kind === "plan" && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {canCreate && <button type="button" onClick={() => setPostsFor(plan)} className="h-9 rounded-lg bg-violet-600 px-3 text-sm font-medium text-white hover:bg-violet-700"><Icon value="i:calendar-plus" className="mr-1" />{t("สร้างโพสต์ร่าง", "Create draft posts")}</button>}
                    {canCreate && <button type="button" onClick={() => setTaskOpen(true)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"><Icon value="i:clipboard-list" className="mr-1" />{t("เพิ่มงาน", "Add task")}</button>}
                  </div>
                )}
              </DrawerSection>
            )}

            <DrawerSection title={t("ข้อมูลแผน", "Plan details")}>
              <div className="grid gap-3 sm:grid-cols-2">
                <ERPFormField label={t("หัวข้อแผน", "Title")} required span={2}>
                  <ERPInput value={form.name} onChange={(e) => upd({ name: e.target.value })} disabled={readOnly} placeholder={t("เช่น ดัน Ma tote เดือนมกรา", "e.g. Push Ma tote in January")} maxLength={200} />
                </ERPFormField>
                <ERPFormField label={t("แบรนด์", "Brand")}>
                  <BrandSelect brands={brands} value={form.brand_id} onChange={(v) => upd({ brand_id: v })} emptyLabel={t("— ไม่ระบุ —", "— None —")} disabled={readOnly} />
                </ERPFormField>
                <ERPFormField label={t("ช่วงวันที่", "Dates")}>
                  <DateRangeInput value={{ from: form.start_date, to: form.end_date }} onChange={(r) => upd({ start_date: r.from ?? "", end_date: r.to ?? "" })} disabled={readOnly} />
                </ERPFormField>
                <ERPFormField label={t("เป้าหมาย", "Goal")} span={2}>
                  <div className="flex flex-wrap gap-1.5">
                    {PLAN_GOALS.map((g) => <button key={g.value} type="button" disabled={readOnly} onClick={() => upd({ goal: form.goal === g.value ? "" : g.value })} className={chip(form.goal === g.value)}>{t(g.th, g.en)}</button>)}
                  </div>
                </ERPFormField>
                <ERPFormField label={t("สถานะ", "Status")} span={2}>
                  <div className="flex flex-wrap gap-1.5">
                    {PLAN_STATUS.map((s) => <button key={s.value} type="button" disabled={readOnly} onClick={() => upd({ status: s.value })} className={chip(form.status === s.value, s.cls)}>{t(s.th, s.en)}</button>)}
                  </div>
                </ERPFormField>
                <ERPFormField label={t("ลงที่ไหน", "Platforms")} span={2}>
                  <div className="flex flex-wrap gap-1.5">
                    {allPlatforms.map((p) => <button key={p.value} type="button" disabled={readOnly} onClick={() => upd({ platforms: form.platforms.includes(p.value) ? form.platforms.filter((x) => x !== p.value) : [...form.platforms, p.value] })} className={chip(form.platforms.includes(p.value))}>{p.label}</button>)}
                  </div>
                </ERPFormField>
                <ERPFormField label={t("ผู้รับผิดชอบ", "Owner")}>
                  <UserPicker value={form.owner} onChange={(v) => upd({ owner: v })} disabled={readOnly} />
                </ERPFormField>
                <ERPFormField label={t("อยู่ใต้แคมเปญใหญ่", "Under campaign")} hint={t("เช่น 12.12 — ความคืบหน้ารวมขึ้นไปที่แคมเปญ", "Progress rolls up")}>
                  <ERPSelect value={form.parent_id} disabled={readOnly} onChange={(e) => upd({ parent_id: e.target.value })}
                    options={[{ value: "", label: t("— ไม่อยู่ใต้แคมเปญ —", "— None —") }, ...umbrellas.map((u) => ({ value: u.id, label: u.name }))]} />
                </ERPFormField>
                <ERPFormField label={t("เป้าจำนวนโพสต์", "Post target")} hint={t("ไม่ใส่ = นับจากโพสต์ที่มี", "Empty = count existing posts")}>
                  <ERPInput type="number" min={0} max={1000} value={form.post_target} onChange={(e) => upd({ post_target: e.target.value })} disabled={readOnly} />
                </ERPFormField>
                <ERPFormField label={t("โน้ต", "Note")} span={2}>
                  <textarea value={form.note} onChange={(e) => upd({ note: e.target.value })} rows={3} disabled={readOnly} maxLength={4000}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-violet-400 disabled:bg-slate-50" />
                </ERPFormField>
              </div>
            </DrawerSection>

            <DrawerSection title={t("รุ่นสินค้าที่ดัน", "Products")}>
              {!readOnly && <ParentSkuPicker value={null} onChange={(v) => { if (v && !form.parents.some((p) => p.id === v.id)) upd({ parents: [...form.parents, v] }); }} />}
              {form.parents.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {form.parents.map((p) => (
                    <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2 pr-1 text-xs">
                      <span className="font-mono text-slate-500">{p.code}</span>{p.name}
                      {!readOnly && <button type="button" onClick={() => upd({ parents: form.parents.filter((x) => x.id !== p.id) })} className="px-1 text-slate-400 hover:text-rose-500" aria-label={t("เอาออก", "Remove")}><Icon value="i:x" /></button>}
                    </span>
                  ))}
                </div>
              ) : <p className="mt-2 text-xs text-slate-400">{t("ยังไม่ได้เลือกรุ่น", "No products yet")}</p>}

              <div className="mt-4 mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500">{t("รุ่นที่กำลังจะมา (ยังไม่วางขาย)", "Upcoming models (not on sale yet)")}</span>
                {!readOnly && <button type="button" onClick={() => upd({ upcoming: [...form.upcoming, { name: "", design_sheet_id: null, design_sheet_code: null, expected_date: null }] })} className="text-xs font-medium text-violet-700 hover:underline">＋ {t("เพิ่ม", "Add")}</button>}
              </div>
              {form.upcoming.length === 0 ? <p className="text-xs text-slate-400">{t("ไม่มี", "None")}</p> : (
                <div className="space-y-2">
                  {form.upcoming.map((u, i) => (
                    <div key={i} className="grid grid-cols-[1fr_auto] gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[1fr_auto_9rem_auto]">
                      <ERPInput value={u.name} disabled={readOnly} placeholder={t("ชื่อรุ่น", "Model name")} onChange={(e) => upd({ upcoming: form.upcoming.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                      <button type="button" disabled={readOnly} onClick={() => setSheetFor(i)} className="h-10 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50" title={t("ผูกใบงานออกแบบ", "Link a design sheet")}>
                        <Icon value="i:file-description" className="mr-1" />{u.design_sheet_code ?? t("ใบออกแบบ", "Design sheet")}
                      </button>
                      <DateInput value={u.expected_date ?? ""} disabled={readOnly} placeholder={t("ของเข้า", "Arrives")} onChange={(v) => upd({ upcoming: form.upcoming.map((x, j) => (j === i ? { ...x, expected_date: v || null } : x)) })} />
                      {!readOnly && <button type="button" onClick={() => upd({ upcoming: form.upcoming.filter((_, j) => j !== i) })} className="h-10 w-10 rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={t("เอาออก", "Remove")}><Icon value="i:trash" /></button>}
                    </div>
                  ))}
                </div>
              )}
            </DrawerSection>

            {plan && (
              <DrawerSection title={`${t("โพสต์ในแผน", "Posts in this plan")} (${posts.length})`}>
                {postsSWR.loading && !postsSWR.data ? <p className="text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</p> : posts.length === 0 ? <p className="text-xs text-slate-400">{t("ยังไม่มีโพสต์ — กด \"สร้างโพสต์ร่าง\"", "No posts yet")}</p> : (
                  <ul className="divide-y divide-slate-100">
                    {posts.slice(0, 40).map((p) => {
                      const m = CONTENT_STATUS_META[p.status as keyof typeof CONTENT_STATUS_META];
                      return (
                        <li key={p.id}>
                          <a href={`/tasks/content-calendar?content=${p.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 py-1.5 text-sm hover:bg-slate-50">
                            <span className="w-16 shrink-0 text-xs text-slate-500">{p.scheduled_at ? thShort(p.scheduled_at.slice(0, 10)) : "—"}</span>
                            <span className="min-w-0 flex-1 truncate text-slate-700">{p.title}</span>
                            {m && <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${m.cls}`}>{t(m.label, m.label_en)}</span>}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </DrawerSection>
            )}
            {plan && (
              <DrawerSection title={`${t("งานในแผน", "Tasks in this plan")} (${tasks.length})`}>
                {tasksSWR.loading && !tasksSWR.data ? <p className="text-xs text-slate-400">{t("กำลังโหลด…", "Loading…")}</p> : tasks.length === 0 ? <p className="text-xs text-slate-400">{t("ยังไม่มีงาน", "No tasks yet")}</p> : (
                  <ul className="divide-y divide-slate-100">
                    {tasks.slice(0, 40).map((tk) => (
                      <li key={tk.id}>
                        <a href={`/tasks?task=${tk.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 py-1.5 text-sm hover:bg-slate-50">
                          <span className="w-20 shrink-0 font-mono text-xs text-slate-500">{tk.task_no}</span>
                          <span className={`min-w-0 flex-1 truncate ${isTerminal(tk.status) ? "text-slate-400 line-through" : "text-slate-700"}`}>{tk.title}</span>
                          <span className="shrink-0 text-[11px] text-slate-500">{statusLabel(tk.status)}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </DrawerSection>
            )}
          </div>
        )}
      </Drawer>

      <PlanPostsModal plan={postsFor} onClose={() => setPostsFor(null)} onCreated={() => { invalidateSWR(`creative:content:plan:${plan?.id ?? ""}`); }} />
      {plan && (
        <CreateTaskModal open={taskOpen} onClose={() => setTaskOpen(false)}
          onCreated={() => { setTaskOpen(false); invalidateSWR("creative:tasks"); refreshPlans(); }}
          pushToast={(type, m) => (type === "error" ? toast.error(m) : type === "info" ? toast.info(m) : toast.success(m))}
          lockedCampaignId={plan.id} lockedCampaignLabel={`${t("แผน", "Plan")} · ${plan.name}`}
          presetProducts={{ brandId: plan.brand_id, parents: plan.products.map((x) => ({ id: x.id, code: x.code, name: x.name ?? "" })), platforms: plan.platforms }} />
      )}
      <DesignSheetPickerModal open={sheetFor != null} onClose={() => setSheetFor(null)} title={t("เลือกใบงานออกแบบของรุ่นที่กำลังจะมา", "Pick the design sheet")}
        onConfirm={(s) => { const i = sheetFor; setSheetFor(null); if (i == null) return; upd({ upcoming: form.upcoming.map((x, j) => (j === i ? { ...x, design_sheet_id: s.id, design_sheet_code: s.code, name: x.name || s.name } : x)) }); }} />
      <RecordHistoryDrawer target={history} onClose={() => setHistory(null)} />
    </>
  );
}
