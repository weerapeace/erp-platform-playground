"use client";

// ============================================================
// โปรแกรมให้ดาวน์โหลด (/admin/downloads) — เจ้าของเลือกแบบ B + ข้อเสนอ 1,2,3,5,6,7 (2026-12-15)
//   (ก) ดาวน์โหลดจาก ERP · (ข) อยู่บน NAS Z: (เปิดโฟลเดอร์ + คัดลอก path) · วิธีใช้ + เวอร์ชัน/วันที่
//   แอดมิน เพิ่ม/แก้/ซ่อน/ลบ (ถังขยะ + ย้อนกลับ) · ส่งให้พนักงาน (ในระบบ + LINE) · ติดตาม ยังไม่เปิด/เปิดแล้ว/เชื่อมบัญชีแล้ว · ส่งเตือนอีกครั้ง
//   ข้อมูล /api/admin/programs* (สิทธิ์ admin.users) · ตาราง erp_programs / erp_program_sends · คู่มือ docs/downloads-page.md
// ของกลาง: PlaygroundShell · ProgramCard · ERPModal/ConfirmDialog · UserPicker · Choice · CopyPathButton · toast.undo · state-views
// ============================================================

import { useCallback, useEffect, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { AccessDenied, usePermission } from "@/components/auth";
import { ConfirmDialog } from "@/components/modal";
import { Choice } from "@/components/choice";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { ProgramCard } from "@/components/programs/program-card";
import type { AdminProgram, ProgramsData } from "@/components/programs/types";
import type { Program, ProgramKind } from "@/lib/programs";
import { ProgramEditModal } from "./edit-modal";
import { ProgramSendModal } from "./send-modal";

export default function DownloadsPage() {
  return <PlaygroundShell><DownloadsView /></PlaygroundShell>;
}

function DownloadsView() {
  const canUse = usePermission("admin.users");
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<"list" | "trash">("list");
  const [data, setData] = useState<ProgramsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ program: Program | null; kind: ProgramKind } | null>(null);
  const [sendTo, setSendTo] = useState<Program | null>(null);
  const [remind, setRemind] = useState<{ program: AdminProgram; ids: string[] } | null>(null);
  const [reminding, setReminding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch(`/api/admin/programs${tab === "trash" ? "?trash=1" : ""}`);
      const j = await res.json().catch(() => null) as { data?: ProgramsData; error?: string } | null;
      if (!res.ok || !j?.data) throw new Error(j?.error || t("โหลดไม่สำเร็จ", "Load failed"));
      setData(j.data);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, [tab, t]);
  useEffect(() => { if (canUse) void load(); }, [canUse, load]);

  const patch = async (id: string, body: Record<string, unknown>) => {
    const res = await apiFetch(`/api/admin/programs/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => null) as { error?: string } | null;
    if (!res.ok) throw new Error(j?.error || t("บันทึกไม่สำเร็จ", "Save failed"));
  };

  const toggleHidden = async (p: Program) => {
    try {
      await patch(p.id, { hidden: !p.hidden });
      toast.undo(p.hidden ? t("แสดงให้พนักงานแล้ว", "Now visible to staff") : t("ซ่อนจากพนักงานแล้ว", "Hidden from staff"),
        async () => { await patch(p.id, { hidden: p.hidden }).catch((e) => toast.error(String(e))); void load(); }, { label: t("ย้อนกลับ", "Undo") });
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };

  const remove = async (p: Program) => {
    try {
      const res = await apiFetch(`/api/admin/programs/${p.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(t("ลบไม่สำเร็จ", "Delete failed"));
      toast.undo(t(`ลบ "${p.name}" แล้ว (อยู่ในถังขยะ)`, `Deleted "${p.name_en || p.name}" (in trash)`),
        async () => { await patch(p.id, { restore: true }).catch((e) => toast.error(String(e))); void load(); }, { label: t("ย้อนกลับ", "Undo") });
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };

  const restore = async (p: Program) => {
    try { await patch(p.id, { restore: true }); toast.success(t("กู้คืนแล้ว", "Restored")); void load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };

  const doRemind = async () => {
    if (!remind) return;
    setReminding(true);
    try {
      const res = await apiFetch("/api/admin/programs/send", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ program_id: remind.program.id, user_ids: remind.ids, mode: "remind", channels: { app: true, line: true } }) });
      const j = await res.json().catch(() => null) as { data?: { sent: number; line: number }; error?: string } | null;
      if (!res.ok || !j?.data) throw new Error(j?.error || t("ส่งเตือนไม่สำเร็จ", "Remind failed"));
      toast.success(t(`ส่งเตือน ${j.data.sent} คนแล้ว (LINE ${j.data.line})`, `Reminded ${j.data.sent} (LINE ${j.data.line})`));
      setRemind(null); void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setReminding(false); }
  };

  if (!canUse) return <AccessDenied message={t("หน้านี้สำหรับผู้ดูแลระบบ", "Admins only")} />;
  const programs = data?.programs ?? [];
  const groups: { kind: ProgramKind; title: string; hint: string }[] = [
    { kind: "download", title: t("ดาวน์โหลดจาก ERP", "Download from ERP"), hint: t("กดดาวน์โหลดได้จากเว็บเลย", "Download straight from the web") },
    { kind: "nas", title: t("อยู่บน NAS (ไดรฟ์ Z:)", "On the NAS (drive Z:)"), hint: t("ต้องอยู่ในเครือข่ายออฟฟิศ · เปิดโฟลเดอร์หรือคัดลอก path", "Office network only · open the folder or copy the path") },
  ];

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-5 py-5 space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-800"><Icon name="download" />{t("โปรแกรมให้ดาวน์โหลด", "Programs to download")}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{t("รวมโปรแกรมที่พนักงานต้องติดตั้ง · ส่งให้พนักงานแล้วติดตามได้ว่าใครเปิด/เชื่อมบัญชีแล้ว", "Every tool staff need · send it to staff and track who opened / linked it")}</p>
        </div>
        <a href="/my-programs" className="h-9 px-3 text-sm rounded-lg border border-slate-200 hover:bg-slate-50 inline-flex items-center gap-1.5"><Icon name="external-link" />{t("หน้าของพนักงาน", "Staff view")}</a>
        <button type="button" onClick={() => setEdit({ program: null, kind: "download" })} className="h-9 px-3 text-sm rounded-lg bg-orange-500 text-white hover:bg-orange-600 inline-flex items-center gap-1.5"><Icon name="plus" />{t("เพิ่มโปรแกรม", "Add program")}</button>
      </div>

      <Choice use="section" value={tab} onChange={(v) => setTab(v as "list" | "trash")}
        options={[{ key: "list", label: "โปรแกรม", label_en: "Programs", icon: "i:apps" }, { key: "trash", label: "ถังขยะ", label_en: "Trash", icon: "i:trash" }]} />

      {loading && !data ? <LoadingState variant="cards" rows={6} />
        : error ? <ErrorState title={t("โหลดรายการไม่สำเร็จ", "Could not load")} hint={error} onRetry={() => void load()} retrying={loading} />
        : tab === "trash" ? (
          programs.length === 0 ? <EmptyState icon={<Icon name="trash" />} title={t("ถังขยะว่าง", "Trash is empty")} hint={t("โปรแกรมที่ลบจะมาอยู่ที่นี่ กู้คืนได้", "Deleted programs land here and can be restored")} />
          : <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {programs.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3 min-w-0">
                <span className="flex-1 min-w-0 truncate text-sm text-slate-700">{t(p.name, p.name_en || p.name)}</span>
                <button type="button" onClick={() => void restore(p)} className="h-8 px-3 text-xs rounded-lg border border-slate-200 hover:bg-slate-50 inline-flex items-center gap-1"><Icon name="refresh" />{t("กู้คืน", "Restore")}</button>
              </li>
            ))}
          </ul>
        ) : groups.map((g) => {
          const list = programs.filter((p) => p.kind === g.kind);
          return (
            <section key={g.kind} className="space-y-2">
              <div className="flex flex-wrap items-baseline gap-2">
                <h2 className="text-base font-semibold text-slate-700">{g.title}</h2>
                <span className="text-xs text-slate-400">{g.hint}</span>
                <button type="button" onClick={() => setEdit({ program: null, kind: g.kind })} className="ml-auto text-xs text-orange-600 hover:underline inline-flex items-center gap-1"><Icon name="plus" />{t("เพิ่ม", "Add")}</button>
              </div>
              {list.length === 0 ? <EmptyState title={t("ยังไม่มีโปรแกรมในกลุ่มนี้", "No programs here yet")} onCreate={() => setEdit({ program: null, kind: g.kind })} createLabel={t("เพิ่มโปรแกรม", "Add program")} />
                : <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {list.map((p) => (
                    <ProgramCard key={p.id} program={p} admin={{
                      onSend: () => setSendTo(p), onEdit: () => setEdit({ program: p, kind: p.kind }),
                      onToggleHidden: () => void toggleHidden(p), onDelete: () => void remove(p),
                      onRemind: (ids) => setRemind({ program: p, ids }),
                    }} />
                  ))}
                </div>}
            </section>
          );
        })}

      <ProgramEditModal open={!!edit} program={edit?.program ?? null} defaultKind={edit?.kind ?? "download"} desktopApps={data?.desktop_apps ?? []}
        onClose={() => setEdit(null)}
        onSaved={(p, created) => { setEdit(null); toast.success(created ? t(`เพิ่ม "${p.name}" แล้ว`, `Added "${p.name_en || p.name}"`) : t("บันทึกแล้ว", "Saved")); void load(); }} />
      <ProgramSendModal open={!!sendTo} program={sendTo} departments={data?.departments ?? []} onClose={() => setSendTo(null)} onSent={() => { setSendTo(null); void load(); }} />
      <ConfirmDialog open={!!remind} onClose={() => setRemind(null)} onConfirm={() => void doRemind()} loading={reminding}
        title={t("ส่งเตือนอีกครั้ง", "Remind again")} confirmText={t(`ส่งเตือน ${remind?.ids.length ?? 0} คน`, `Remind ${remind?.ids.length ?? 0}`)}
        message={remind ? <div className="space-y-1.5 text-sm">
          <p>{remind.program.recipients.filter((r) => remind.ids.includes(r.user_id)).map((r) => r.name).join(", ")}</p>
          <p className="text-slate-500">{t("ส่งทางแจ้งเตือนในระบบ + LINE (คนที่ผูกไว้)", "Via in-app + LINE (for those linked)")}</p>
          <p className="text-amber-700">{t("ส่งแล้วดึงข้อความกลับไม่ได้", "Sent messages cannot be recalled")}</p>
        </div> : ""} />
    </div>
  );
}
