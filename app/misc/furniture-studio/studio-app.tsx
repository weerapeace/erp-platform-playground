"use client";

/**
 * 🪑 Furniture Studio — หน้ารวมแบบ + เปิดตัวแก้แบบ (?design=<id>)
 *   แบบทั้งหมด (การ์ด) · สร้างใหม่จากแบบสำเร็จรูป · แก้ชื่อ/โน้ต · ทำสำเนา · ลบ (ถังขยะ + ย้อนกลับ) · ถังขยะ (กู้คืน / ลบถาวรพิมพ์ชื่อ)
 *   เก็บในฐานข้อมูลผ่าน store.ts (/api/furniture-studio) · สิทธิ์ furniture_studio.view / .edit · สูตร lib/furniture-studio · คู่มือ docs/furniture-studio.md
 */
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useAuth } from "@/components/auth";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { ScrollTabs } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { costSummary, defaultDoc, FURNITURE_STUDIO_EDIT, FURNITURE_STUDIO_VIEW, generateParts, KINDS, type FurnKind } from "@/lib/furniture-studio";
import { createDesign, destroyDesign, duplicateDesign, fmtWhen, patchDesign, useDesigns, type Design } from "./store";

const FurnitureEditor = dynamic(() => import("./editor").then((m) => m.FurnitureEditor), { ssr: false, loading: () => <LoadingState /> });

const inp = "w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-blue-400 focus:outline-none";
const readParam = () => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("design"));

const KIND_ICON: Record<FurnKind, string> = { cabinet: "cabinet", shelf: "list", wardrobe: "shirt", drawers: "folders", table: "desk" };

export function FurnitureStudioApp() {
  const t = useT();
  const { lang } = useLang();
  const toast = useToast();
  const { can, permsReady } = useAuth();
  const canView = can(FURNITURE_STUDIO_VIEW);
  const canEdit = can(FURNITURE_STUDIO_EDIT);
  const { ready, error, reload, active, trash } = useDesigns(permsReady && canView);
  const [tab, setTab] = useState<"all" | "trash">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<{ id: string | null; name: string; note: string; kind: FurnKind } | null>(null);
  const [hardDel, setHardDel] = useState<Design | null>(null);

  useEffect(() => {
    setOpenId(readParam());
    const pop = () => setOpenId(readParam());
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const go = (id: string | null) => {
    const u = new URL(window.location.href);
    if (id) u.searchParams.set("design", id); else u.searchParams.delete("design");
    window.history.pushState({}, "", u.toString());
    setOpenId(id);
  };

  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : t("ทำรายการไม่ได้", "Something went wrong"));
  const saveForm = async () => {
    if (!form) return;
    if (!form.name.trim()) { toast.error(t("ตั้งชื่อแบบก่อน", "Name the design first")); return; }
    try {
      if (form.id) {
        await patchDesign(form.id, { name: form.name.trim(), note: form.note.trim() });
        toast.success(t("แก้ชื่อแล้ว", "Design renamed"));
        setForm(null);
      } else {
        const d = await createDesign(form.name.trim(), defaultDoc(form.kind), form.note.trim());
        setForm(null);
        go(d.id);
      }
    } catch (e) { fail(e); }
  };
  const duplicate = async (d: Design) => {
    try {
      const c = await duplicateDesign(d.id, `${d.name} (${t("สำเนา", "copy")})`);
      toast.undo(t(`ทำสำเนาแล้ว: ${d.name}`, `Duplicated: ${d.name}`), () => { void patchDesign(c.id, { trashed: true }).catch(fail); });
    } catch (e) { fail(e); }
  };
  const archive = async (d: Design) => {
    try {
      await patchDesign(d.id, { trashed: true });
      toast.undo(t(`ย้าย "${d.name}" เข้าถังขยะแล้ว`, `Moved "${d.name}" to trash`), () => { void patchDesign(d.id, { trashed: false }).catch(fail); });
    } catch (e) { fail(e); }
  };
  const restore = async (d: Design) => {
    try { await patchDesign(d.id, { trashed: false }); toast.success(t(`กู้คืน "${d.name}" แล้ว`, `Restored "${d.name}"`)); } catch (e) { fail(e); }
  };
  const destroy = async () => {
    if (!hardDel) return;
    const snap = hardDel;
    try {
      await destroyDesign(snap.id);
      setHardDel(null);
      // ย้อนกลับ = สร้างคืนจากสำเนาล่าสุด (เวอร์ชันเก่าไม่กลับมา · สำเนาเต็มอยู่ใน audit log)
      toast.undo(t("ลบถาวรแล้ว", "Deleted forever"), () => { void createDesign(snap.name, snap.doc, snap.note).catch(fail); });
    } catch (e) { fail(e); }
  };

  const open = openId ? active.find((d) => d.id === openId) ?? trash.find((d) => d.id === openId) ?? null : null;
  if (openId) {
    if (!ready) return <LoadingState />;
    if (!open) return <div className="p-6"><EmptyState title={t("ไม่พบแบบนี้", "Design not found")} hint={t("แบบอาจถูกลบถาวรแล้ว", "It may have been deleted forever")} action={{ label: t("กลับหน้ารวม", "Back to designs"), onClick: () => go(null) }} /></div>;
    return <FurnitureEditor key={open.id} design={open} canEdit={canEdit && !open.deletedAt} onBack={() => go(null)} />;
  }

  if (!permsReady) return <div className="p-4"><LoadingState /></div>;
  if (!canView) return <div className="p-4"><EmptyState icon="i:lock" title={t("ยังไม่มีสิทธิ์ดูแบบเฟอร์นิเจอร์", "You can't view furniture designs yet")} hint={t("ขอสิทธิ์ ดูแบบเฟอร์นิเจอร์ (Furniture Studio) จากแอดมิน", "Ask an admin for the Furniture Studio view permission")} /></div>;
  const rows = tab === "all" ? active : trash;
  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1">
          <h1 className="flex items-center gap-2 text-xl font-semibold"><Icon name="saw" />{t("ออกแบบเฟอร์นิเจอร์", "Furniture Studio")}</h1>
          <p className="text-sm text-slate-500">{t("ใส่ขนาด → ดู 3D → ได้รายการตัดไม้ ผังจัดลงแผ่น คู่มือประกอบ และต้นทุน", "Enter sizes → see it in 3D → get the cut list, sheet layout, assembly manual and cost")}</p>
        </div>
        {canEdit && <button type="button" onClick={() => setForm({ id: null, name: "", note: "", kind: "cabinet" })} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-sm text-white"><Icon name="add" />{t("สร้างแบบใหม่", "New design")}</button>}
      </div>
      <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as "all" | "trash")} items={[
        { key: "all", label: t("แบบทั้งหมด", "All designs"), count: active.length },
        { key: "trash", label: t("ถังขยะ", "Trash"), count: trash.length || null },
      ]} />
      {!ready ? <LoadingState variant="cards" /> : error ? <ErrorState title={t("โหลดแบบไม่ได้", "Couldn't load designs")} hint={error} onRetry={() => void reload()} /> : rows.length === 0 ? (
        tab === "all"
          ? <EmptyState title={t("เริ่มแบบแรกของคุณ", "Start your first design")} hint={t("เลือกแบบสำเร็จรูป เช่น ตู้ ชั้นวาง ตู้เสื้อผ้า ตู้ลิ้นชัก หรือโต๊ะ แล้วปรับขนาดเอง", "Pick a ready-made style, then adjust the sizes")} onCreate={canEdit ? () => setForm({ id: null, name: "", note: "", kind: "cabinet" }) : undefined} createLabel={t("สร้างแบบใหม่", "New design")} />
          : <EmptyState title={t("ถังขยะว่าง", "Trash is empty")} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((d) => {
            const k = KINDS.find((x) => x.id === d.doc.kind)!;
            const parts = generateParts(d.doc);
            const total = costSummary(d.doc, parts).total;
            return (
              <div key={d.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-3">
                <button type="button" onClick={() => tab === "all" && go(d.id)} className="flex items-start gap-3 text-left">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-xl text-amber-800"><Icon name={KIND_ICON[d.doc.kind]} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{d.name}</span>
                    <span className="block text-xs text-slate-500">{t(k.th, k.en)} · {d.doc.W}×{d.doc.H}×{d.doc.D} {t("มม.", "mm")}</span>
                    <span className="block text-xs text-slate-500">{parts.length} {t("ชิ้น", "parts")} · ฿{total.toLocaleString("en-US", { maximumFractionDigits: 0 })} · v{d.version}</span>
                    {d.note && <span className="mt-1 block truncate text-xs text-slate-400">{d.note}</span>}
                  </span>
                </button>
                <div className="mt-3 flex items-center gap-1 border-t border-slate-100 pt-2 text-xs">
                  <span className="flex-1 text-slate-400">{fmtWhen(tab === "all" ? d.updatedAt : d.deletedAt, lang)}</span>
                  {tab === "all" ? (<>
                    <button type="button" onClick={() => go(d.id)} className="rounded-md border border-slate-200 px-2 py-1">{t("เปิด", "Open")}</button>
                    {canEdit && <><button type="button" onClick={() => setForm({ id: d.id, name: d.name, note: d.note, kind: d.doc.kind })} className="rounded-md border border-slate-200 px-2 py-1" aria-label={t("แก้ชื่อ", "Rename")}><Icon name="edit" /></button>
                    <button type="button" onClick={() => duplicate(d)} className="rounded-md border border-slate-200 px-2 py-1" aria-label={t("ทำสำเนา", "Duplicate")}><Icon name="documents" /></button>
                    <button type="button" onClick={() => archive(d)} className="rounded-md border border-slate-200 px-2 py-1 text-red-600" aria-label={t("ลบ", "Delete")}><Icon name="delete" /></button></>}
                  </>) : canEdit ? (<>
                    <button type="button" onClick={() => restore(d)} className="rounded-md border border-slate-200 px-2 py-1">{t("กู้คืน", "Restore")}</button>
                    <button type="button" onClick={() => setHardDel(d)} className="rounded-md border border-red-200 px-2 py-1 text-red-600">{t("ลบถาวร", "Delete forever")}</button>
                  </>) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {form && (
        <ERPModal open onClose={() => setForm(null)} size="sm" title={form.id ? t("แก้ชื่อแบบ", "Rename design") : t("สร้างแบบใหม่", "New design")}
          hasUnsavedChanges={!!form.name.trim()}
          footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setForm(null)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm">{t("ยกเลิก", "Cancel")}</button><SaveButton onSave={saveForm} label={form.id ? t("บันทึก", "Save") : t("สร้าง", "Create")} /></div>}>
          <div className="space-y-3">
            <label className="block text-sm"><span className="text-xs text-slate-500">{t("ชื่อแบบ *", "Design name *")}</span><input autoFocus className={inp} value={form.name} placeholder={t("เช่น ตู้เก็บของห้องแพ็ก", "e.g. Packing room cabinet")} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            {!form.id && (
              <div className="text-sm"><span className="text-xs text-slate-500">{t("เริ่มจากแบบ", "Start from")}</span>
                <div className="mt-1 grid grid-cols-2 gap-2">{KINDS.map((k) => (
                  <button key={k.id} type="button" onClick={() => setForm({ ...form, kind: k.id })} className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left ${form.kind === k.id ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200"}`}><Icon name={KIND_ICON[k.id]} />{t(k.th, k.en)}</button>
                ))}</div>
              </div>
            )}
            <label className="block text-sm"><span className="text-xs text-slate-500">{t("โน้ต", "Note")}</span><textarea rows={2} className={inp} value={form.note} placeholder={t("เช่น ลูกค้าคุณเอ ส่งภายในเดือนนี้", "e.g. For customer A, due this month")} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          </div>
        </ERPModal>
      )}

      <ConfirmDialog open={!!hardDel} onClose={() => setHardDel(null)} onConfirm={destroy} variant="danger"
        title={t("ลบแบบถาวร", "Delete design forever")}
        message={t(`ลบ "${hardDel?.name}" และทุกเวอร์ชันถาวร — พิมพ์ชื่อแบบเพื่อยืนยัน`, `Delete "${hardDel?.name}" and all its versions forever — type the name to confirm`)}
        confirmText={t("ลบถาวร", "Delete forever")} requireTyped={hardDel?.name} />
    </div>
  );
}
