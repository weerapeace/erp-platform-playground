"use client";

/**
 * 📦 Box Studio — หน้ารวมงาน + เปิดตัวแก้แบบ (?project=<id>)
 *   งานทั้งหมด (การ์ด) · สร้างแบบ (ทรงลาด / ถาดผนังตรง / ฝาครอบ+หน้าต่าง / ลิ้นชัก / ถาดช่องตาราง) · แก้ชื่อ · ทำสำเนา · ลบ (ถังขยะ + ย้อนกลับ) · ถังขยะ (กู้คืน / ลบถาวรพิมพ์ชื่อ)
 *   สิทธิ์ box_studio.view / box_studio.edit · ข้อมูลผ่าน /api/box-studio · คู่มือ docs/box-studio.md
 */
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { BOX_STUDIO_EDIT, BOX_STUDIO_VIEW, defaultDoc, STATUS_LABEL, straightTrayDoc, TEMPLATE_META, templateDoc, type TemplateId } from "@/lib/box-studio";
import { BoxEditor } from "./editor";
import { bsCall, fmtWhen, useProjectList, type ProjectFull, type ProjectListRow } from "./use-box-studio";

type Form = { id?: string; name: string; owner: string; note: string; template: StartKind };
/** ตัวเลือก "เริ่มจาก" ตอนสร้างงาน: ทรงลาดตัวอย่าง · ถาดผนังตรง (ทรงลาด F = H) · แบบชุดใหม่ */
type StartKind = "sample" | "tray" | Exclude<TemplateId, "sloped-bin">;
const metaOf = (id: string) => TEMPLATE_META[(id in TEMPLATE_META ? id : "sloped-bin") as TemplateId];
const startDoc = (k: StartKind) => (k === "tray" ? straightTrayDoc() : k === "sample" ? defaultDoc() : templateDoc(k));

function readParam(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("project");
}

export const STATUS_CLS: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700", trial_cut: "bg-amber-50 text-amber-800", trial_passed: "bg-emerald-50 text-emerald-800",
};

export function BoxStudioApp() {
  const t = useT();
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const canView = can(BOX_STUDIO_VIEW);
  const canEdit = can(BOX_STUDIO_EDIT);
  const [tab, setTab] = useState<"all" | "trash">("all");
  const [stamp, setStamp] = useState(0);
  const list = useProjectList(false, stamp);
  const trash = useProjectList(true, stamp);
  const [openId, setOpenId] = useState<string | null>(null);
  const [proj, setProj] = useState<ProjectFull | null>(null);
  const [projErr, setProjErr] = useState<string | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [hardDel, setHardDel] = useState<ProjectListRow | null>(null);
  const refresh = useCallback(() => setStamp((s) => s + 1), []);

  useEffect(() => {
    setOpenId(readParam());
    const pop = () => setOpenId(readParam());
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const go = (id: string | null) => {
    const u = new URL(window.location.href);
    if (id) u.searchParams.set("project", id); else u.searchParams.delete("project");
    window.history.pushState({}, "", u.toString());
    setOpenId(id);
    if (!id) refresh();
  };

  useEffect(() => {
    if (!openId) { setProj(null); return; }
    let alive = true;
    setProj(null); setProjErr(null);
    void bsCall<ProjectFull>(`/api/box-studio/${openId}`).then((r) => {
      if (!alive) return;
      if (r.error || !r.data?.doc) setProjErr(r.error ?? t("เปิดงานนี้ไม่ได้", "Couldn't open this project")); else setProj(r.data);
    });
    return () => { alive = false; };
  }, [openId, t]);

  const newForm = (): Form => ({ name: "", owner: "", note: "", template: "sample" });

  const saveForm = async () => {
    if (!form) return;
    if (!form.name.trim()) { toast.error(t("ตั้งชื่องานก่อน", "Name the project first")); return; }
    setSaving(true);
    if (form.id) {
      const r = await bsCall(`/api/box-studio/${form.id}`, "PATCH", { name: form.name, owner_name: form.owner, note: form.note });
      setSaving(false);
      if (r.error) { toast.error(r.error); return; }
      toast.success(t("แก้ชื่องานแล้ว", "Project renamed"));
      setForm(null); refresh();
      if (proj && proj.id === form.id) setProj({ ...proj, name: form.name.trim(), owner_name: form.owner.trim() || null, note: form.note.trim() || null });
      return;
    }
    const doc = startDoc(form.template);
    const r = await bsCall<ProjectListRow>("/api/box-studio", "POST", { name: form.name, owner_name: form.owner, note: form.note, doc });
    setSaving(false);
    if (r.error || !r.data) { toast.error(r.error ?? t("สร้างงานไม่ได้", "Couldn't create")); return; }
    setForm(null);
    go(r.data.id);
  };

  const duplicate = async (row: ProjectListRow) => {
    const r = await bsCall<ProjectListRow>("/api/box-studio", "POST", { name: `${row.name} (${t("สำเนา", "copy")})`, owner_name: row.owner_name, note: row.note, copy_of: row.id });
    if (r.error || !r.data) { toast.error(r.error ?? t("ทำสำเนาไม่ได้", "Couldn't duplicate")); return; }
    refresh();
    const newId = r.data.id;
    toast.undo(t(`ทำสำเนาแล้ว: ${row.name}`, `Duplicated: ${row.name}`), async () => {
      const u = await bsCall(`/api/box-studio/${newId}`, "DELETE");
      if (u.error) toast.error(u.error); else refresh();
    });
  };
  const archive = async (row: ProjectListRow) => {
    const r = await bsCall(`/api/box-studio/${row.id}`, "DELETE");
    if (r.error) { toast.error(r.error); return; }
    refresh();
    toast.undo(t(`ย้าย "${row.name}" เข้าถังขยะแล้ว`, `Moved "${row.name}" to trash`), async () => {
      const u = await bsCall(`/api/box-studio/${row.id}`, "PATCH", { is_active: true });
      if (u.error) toast.error(u.error); else refresh();
    });
  };
  const restore = async (row: ProjectListRow) => {
    const r = await bsCall(`/api/box-studio/${row.id}`, "PATCH", { is_active: true });
    if (r.error) { toast.error(r.error); return; }
    toast.success(t(`กู้คืน "${row.name}" แล้ว`, `Restored "${row.name}"`));
    refresh();
  };
  const destroy = async () => {
    if (!hardDel) return;
    const r = await bsCall(`/api/box-studio/${hardDel.id}?hard=1`, "DELETE");
    setHardDel(null);
    if (r.error) { toast.error(r.error); return; }
    toast.success(t("ลบถาวรแล้ว", "Deleted permanently"));
    refresh();
  };

  if (!permsReady) return <div className="p-4"><LoadingState /></div>;
  if (!canView) return <div className="p-4"><EmptyState icon="i:lock" title={t("ยังไม่มีสิทธิ์ดูแบบกล่อง", "You can't view box designs yet")} hint={t("ขอสิทธิ์ ดูแบบกล่อง (Box Studio) จากแอดมิน", "Ask an admin for the Box Studio view permission")} /></div>;

  function renderForm() {
    if (!form) return null;
    const set = (p: Partial<Form>) => setForm((f) => (f ? { ...f, ...p } : f));
    const inp = "h-9 w-full rounded-md border border-slate-200 px-2 text-sm focus:border-indigo-400 focus:outline-none";
    return (
      <ERPModal open onClose={() => setForm(null)} title={form.id ? t("แก้ชื่องาน", "Rename project") : t("สร้างแบบกล่อง", "New box design")} size="sm" storageKey="box-studio-form"
        hasUnsavedChanges={!!form.name.trim()} footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={saveForm} saving={saving} label={form.id ? t("บันทึก", "Save") : t("สร้างแบบ", "Create")} /></div>}>
        <div className="space-y-3">
          {!form.id && (
            <div>
              <div className="mb-1 text-xs text-slate-500">{t("เริ่มจาก", "Start from")}</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {([
                  ["sample", "i:box", t("กล่องทรงลาด (ตัวอย่าง 130 × 240)", "Sloped bin (sample 130 × 240)"), t(TEMPLATE_META["sloped-bin"].hintTh, TEMPLATE_META["sloped-bin"].hintEn), null, false],
                  ["tray", "i:square", t("ถาดผนังตรง", "Straight-wall tray"), t("ความสูงหน้าเท่าหลัง", "Front height equals back"), null, false],
                  ...(["lid-box", "drawer-box", "grid-tray"] as const).map((k) => [k, TEMPLATE_META[k].icon, t(TEMPLATE_META[k].th, TEMPLATE_META[k].en), t(TEMPLATE_META[k].hintTh, TEMPLATE_META[k].hintEn), TEMPLATE_META[k].fefco, true] as const),
                ] as const).map(([k, icon, title, hint, fefco, isNew]) => (
                  <button key={k} type="button" onClick={() => set({ template: k })} className={`rounded-lg border p-2 text-left text-sm ${form.template === k ? "border-indigo-400 bg-indigo-50" : "border-slate-200 hover:bg-slate-50"}`}>
                    <div className="flex items-center gap-1.5 font-medium text-slate-800"><Icon value={icon} /><span className="min-w-0 flex-1">{title}</span></div>
                    <div className="text-[11px] text-slate-500">{hint}</div>
                    {(fefco || isNew) && <div className="mt-1 flex flex-wrap gap-1">
                      {isNew && <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-700">{t("ใหม่", "New")}</span>}
                      {fefco && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600" title={t("รหัสแบบกล่องมาตรฐานที่ใกล้เคียง (ไว้คุยกับโรงงาน)", "Closest standard box style code (for talking to the factory)")}>{fefco}</span>}
                    </div>}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่องาน *", "Project name *")}</span><input autoFocus className={inp} value={form.name} placeholder={t("เช่น กล่องอะไหล่ชั้น B", "e.g. Spare-parts bin, shelf B")} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="block text-sm"><span className="text-xs text-slate-500">{t("เจ้าของงาน", "Owner")}</span><input className={inp} value={form.owner} onChange={(e) => set({ owner: e.target.value })} /></label>
          <label className="block text-sm"><span className="text-xs text-slate-500">{t("โน้ต", "Note")}</span><textarea className={`${inp} h-16 py-1`} value={form.note} onChange={(e) => set({ note: e.target.value })} /></label>
        </div>
      </ERPModal>
    );
  }

  if (openId) {
    return (
      <div className="mx-auto max-w-[1700px] p-2 md:p-3">
        {projErr ? <ErrorState title={projErr} onRetry={() => { const id = openId; setOpenId(null); setTimeout(() => setOpenId(id), 0); }} />
          : !proj ? <LoadingState label={t("กำลังเปิดงาน…", "Opening…")} />
          : <BoxEditor key={proj.id} project={proj} canEdit={canEdit} onBack={() => go(null)}
              onRename={() => setForm({ id: proj.id, name: proj.name, owner: proj.owner_name ?? "", note: proj.note ?? "", template: "sample" })}
              onDuplicated={(id) => go(id)} />}
        {renderForm()}
      </div>
    );
  }

  const rows = tab === "all" ? list : trash;
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 md:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-xl text-amber-700"><Icon value="i:package" /></div>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-semibold text-slate-800">{t("ออกแบบกล่อง (บล็อกตัด)", "Box Studio (die-cut)")}</h1>
          <p className="text-sm text-slate-500">{t("กรอกขนาด ดูแบบคลี่ ทดลองพับ 3D แล้วพิมพ์ต้นแบบหรือส่งไฟล์ให้ร้านทำบล็อกมีด", "Enter sizes, check the flat pattern, test-fold in 3D, then print a prototype or send die-cut files")}</p>
        </div>
        {canEdit && <button type="button" onClick={() => setForm(newForm())} className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700"><Icon value="i:plus" /> {t("สร้างแบบ", "New design")}</button>}
      </div>

      <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as "all" | "trash")} items={[
        { key: "all", label: t("งานทั้งหมด", "All projects"), icon: "layout-grid", count: list.rows.length },
        { key: "trash", label: t("ถังขยะ", "Trash"), icon: "trash", count: trash.rows.length || null, hidden: !canEdit },
      ]} />

      {rows.loading ? <LoadingState variant="cards" />
        : rows.error ? <ErrorState title={rows.error} onRetry={() => void rows.reload()} />
        : !rows.rows.length ? (tab === "all"
          ? <EmptyState icon="i:package" title={t("เริ่มแบบกล่องแรก", "Start your first box")} hint={t("เลือกแบบกล่อง (ทรงลาด ฝาครอบ ลิ้นชัก ถาดช่องตาราง) แล้วแก้ขนาดได้ทันที", "Pick a box style (sloped, lid, drawer, grid tray) and resize it right away")} onCreate={canEdit ? () => setForm(newForm()) : undefined} createLabel={t("สร้างแบบ", "New design")} />
          : <EmptyState icon="i:trash" title={t("ถังขยะว่าง", "Trash is empty")} hint={t("งานที่ลบจะมาอยู่ที่นี่ กู้คืนได้", "Deleted projects land here and can be restored")} />)
        : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {rows.rows.map((r) => (
              <div key={r.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-3">
                <button type="button" disabled={tab === "trash"} onClick={() => go(r.id)} className="mb-2 block text-left">
                  <MiniBox size={r.size} />
                  <div className="mt-2 flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{r.name}</span>
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] ${STATUS_CLS[r.status]}`}>{t(STATUS_LABEL[r.status].th, STATUS_LABEL[r.status].en)}</span>
                  </div>
                  <div className="truncate text-xs text-slate-500">{t(metaOf(r.template_id).th, metaOf(r.template_id).en)} · {r.owner_name || "-"}</div>
                </button>
                <div className="mb-2 grid grid-cols-3 gap-1 text-center text-[11px] text-slate-500">
                  <span className="rounded bg-slate-50 py-1">{r.size ? `${r.size.W}×${r.size.D}` : "-"}<br />{t("มม.", "mm")}</span>
                  <span className="rounded bg-slate-50 py-1">{r.sheet[0]}×{r.sheet[1]}<br />{t("แผ่นคลี่", "sheet")}</span>
                  <span className="rounded bg-slate-50 py-1">{r.pieces}<br />{t("ชิ้น/ชุด", "pcs/set")}</span>
                </div>
                <div className="mb-2 text-[11px] text-slate-400">v{r.version} · {tab === "trash" ? `${t("ลบเมื่อ", "Deleted")} ${fmtWhen(r.deleted_at)}` : `${t("แก้ล่าสุด", "Edited")} ${fmtWhen(r.updated_at)} · ${r.updated_by ?? "-"}`}{r.trial_count ? ` · ${t("ทดลอง", "trials")} ${r.trial_count}` : ""}</div>
                <div className="mt-auto flex gap-1.5">
                  {tab === "all" ? (
                    <>
                      <button type="button" onClick={() => go(r.id)} className="flex-1 rounded-md bg-indigo-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">{t("เปิดแบบ", "Open")}</button>
                      {canEdit && <>
                        <button type="button" onClick={() => setForm({ id: r.id, name: r.name, owner: r.owner_name ?? "", note: r.note ?? "", template: "sample" })} className="rounded-md border border-slate-200 px-2 py-1.5 text-xs hover:bg-slate-50" title={t("แก้ชื่อ", "Rename")} aria-label={t("แก้ชื่อ", "Rename")}><Icon value="i:pencil" /></button>
                        <button type="button" onClick={() => void duplicate(r)} className="rounded-md border border-slate-200 px-2 py-1.5 text-xs hover:bg-slate-50" title={t("ทำสำเนา", "Duplicate")} aria-label={t("ทำสำเนา", "Duplicate")}><Icon value="i:copy" /></button>
                        <button type="button" onClick={() => void archive(r)} className="rounded-md border border-rose-200 px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50" title={t("ลบ (กู้คืนได้)", "Delete (restorable)")} aria-label={t("ลบ", "Delete")}><Icon value="i:trash" /></button>
                      </>}
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => void restore(r)} className="flex-1 rounded-md border border-emerald-200 px-2 py-1.5 text-xs text-emerald-700 hover:bg-emerald-50">{t("กู้คืน", "Restore")}</button>
                      <button type="button" onClick={() => setHardDel(r)} className="rounded-md border border-rose-200 px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50">{t("ลบถาวร", "Delete forever")}</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      <p className="text-xs text-slate-400">{t("ทุกคนที่มีสิทธิ์เห็นงานชุดเดียวกัน · บันทึกทุกครั้ง = เวอร์ชันใหม่ · ขนาดฐานวัดระหว่างแนวกึ่งกลางรอยพับ", "Everyone with access sees the same projects · each save is a new version · sizes are measured crease-center to crease-center")}</p>

      {renderForm()}
      <ConfirmDialog open={!!hardDel} onClose={() => setHardDel(null)} onConfirm={() => void destroy()} variant="danger"
        title={t("ลบงานถาวร", "Delete project forever")} message={<>{t(`ลบ "${hardDel?.name}" และทุกเวอร์ชันถาวร กู้คืนไม่ได้ — พิมพ์ชื่องานเพื่อยืนยัน`, `Delete "${hardDel?.name}" and all its versions forever. This can't be undone — type the name to confirm`)}</>}
        confirmText={t("ลบถาวร", "Delete forever")} requireTyped={hardDel?.name} />
    </div>
  );
}

/** ภาพข้างกล่องย่อบนการ์ด (สัดส่วนจริง หน้าเตี้ย หลังสูง) */
function MiniBox({ size }: { size: ProjectListRow["size"] }) {
  if (!size) return <div className="h-24 rounded-lg bg-slate-50" />;
  const k = Math.min(200 / (size.D || 1), 80 / (size.H || 1));
  const d = size.D * k, h = size.H * k, f = size.F * k;
  return (
    <div className="flex h-24 items-center justify-center rounded-lg bg-slate-50">
      <svg width={d + 8} height={h + 8} viewBox={`-4 -4 ${d + 8} ${h + 8}`} aria-hidden>
        <polygon points={`0,0 ${d * 0.42},0 ${d},${h - f} ${d},${h} 0,${h}`} fill="#e9d8bd" stroke="#8a6a3d" strokeWidth={1.5} />
      </svg>
    </div>
  );
}
