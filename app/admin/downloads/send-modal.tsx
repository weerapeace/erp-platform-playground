"use client";

// ป๊อป "ส่งให้พนักงาน" (หน้า /admin/downloads) — เลือกคน (UserPicker ติ๊กหลายคน) / ทั้งแผนก (Choice many) · ข้อความ · ช่องทาง
//   ตัวอย่างสิ่งที่พนักงานได้รับ (POST mode preview) → ยืนยัน (ส่งแล้วดึงกลับไม่ได้) → POST mode send · audit ฝั่ง API

import { useEffect, useMemo, useState } from "react";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { ERPFormField, ERPTextarea } from "@/components/form";
import { Choice } from "@/components/choice";
import { ToggleSwitch } from "@/components/toggle-switch";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import type { Program } from "@/lib/programs";
import type { Dept } from "@/components/programs/types";

type Preview = { recipients: { id: string; name: string; has_line: boolean }[]; with_line: number; title: string; message: string; too_many: boolean };
type SendResult = { sent: number; inApp: number; line: number; lineFailed: number; lineError: string | null; lineReady: boolean };

export function ProgramSendModal({ open, program, departments, onClose, onSent }: {
  open: boolean; program: Program | null; departments: Dept[]; onClose: () => void; onSent: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [depts, setDepts] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [app, setApp] = useState(true);
  const [line, setLine] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loadingPrev, setLoadingPrev] = useState(false);
  const [prevError, setPrevError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => { if (open) { setUsers([]); setDepts([]); setMessage(""); setApp(true); setLine(false); setPreview(null); } }, [open, program?.id]);

  const body = useMemo(() => ({ program_id: program?.id, user_ids: users.map((u) => u.id), dept_ids: depts, message, channels: { app, line } }), [program?.id, users, depts, message, app, line]);

  // ตัวอย่าง + จำนวนผู้รับ (หน่วง 400ms ตอนพิมพ์)
  useEffect(() => {
    if (!open || !program) return;
    let alive = true;
    const h = setTimeout(async () => {
      setLoadingPrev(true); setPrevError(null);
      try {
        const res = await apiFetch("/api/admin/programs/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, mode: "preview" }) });
        const j = await res.json().catch(() => null) as { data?: Preview; error?: string } | null;
        if (!res.ok || !j?.data) throw new Error(j?.error || t("ดูตัวอย่างไม่ได้", "Preview failed"));
        if (alive) setPreview(j.data);
      } catch (e) { if (alive) setPrevError(e instanceof Error ? e.message : String(e)); }
      finally { if (alive) setLoadingPrev(false); }
    }, 400);
    return () => { alive = false; clearTimeout(h); };
  }, [open, program, body, t]);

  const count = preview?.recipients.length ?? 0;
  const dirty = users.length > 0 || depts.length > 0 || !!message.trim();
  const canSend = !!preview && count > 0 && !preview.too_many && (app || line) && !loadingPrev;

  const send = async () => {
    setSending(true);
    try {
      const res = await apiFetch("/api/admin/programs/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, mode: "send" }) });
      const j = await res.json().catch(() => null) as { data?: SendResult; error?: string } | null;
      if (!res.ok || !j?.data) throw new Error(j?.error || t("ส่งไม่สำเร็จ", "Send failed"));
      const r = j.data;
      const parts = [t(`ส่งให้ ${r.sent} คนแล้ว`, `Sent to ${r.sent}`), r.inApp ? t(`ในระบบ ${r.inApp}`, `in-app ${r.inApp}`) : null, line ? t(`LINE ${r.line}`, `LINE ${r.line}`) : null].filter(Boolean).join(" · ");
      toast.success(parts);
      if (line && (r.lineFailed || !r.lineReady)) toast.warning(t(`LINE ส่งไม่ได้บางคน: ${r.lineError ?? ""}`, `Some LINE messages failed: ${r.lineError ?? ""}`));
      setConfirm(false);
      onSent();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setSending(false); }
  };

  if (!program) return null;
  const pname = t(program.name, program.name_en || program.name);

  return (
    <>
      <ERPModal open={open} onClose={onClose} hasUnsavedChanges={dirty} size="lg" storageKey="program-send"
        title={t(`ส่งให้พนักงาน — ${pname}`, `Send to staff — ${pname}`)}
        footer={<div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-slate-500">{loadingPrev ? t("กำลังนับผู้รับ…", "Counting…") : t(`ผู้รับ ${count} คน`, `${count} recipients`)}</span>
          <button type="button" onClick={onClose} className="h-9 px-4 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => setConfirm(true)} disabled={!canSend} className="h-9 px-4 text-sm rounded-lg bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-40 inline-flex items-center gap-1.5"><Icon name="send" />{t("ส่ง", "Send")}</button>
        </div>}>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-3 min-w-0">
            <ERPFormField label={t("ส่งให้ใคร", "Send to")}>
              <UserPicker value={null} placeholder={t("＋ เลือกคน (ติ๊กได้หลายคน)…", "＋ Pick people (tick several)…")} exclude={users.map((u) => u.id)}
                onChange={(u: UserPickerValue | null) => { if (u?.id) setUsers((x) => x.some((y) => y.id === u.id) ? x : [...x, { id: u.id, name: u.name }]); }}
                onPickMany={(vs: UserPickerValue[]) => setUsers((x) => [...x, ...vs.filter((v) => !x.some((y) => y.id === v.id)).map((v) => ({ id: v.id, name: v.name }))])} />
              {users.length > 0 && <div className="flex flex-wrap gap-1 mt-2">
                {users.map((u) => <span key={u.id} className="inline-flex items-center gap-1 h-6 pl-2 pr-1 rounded-full bg-orange-50 text-orange-800 text-xs">{u.name}
                  <button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => setUsers((x) => x.filter((y) => y.id !== u.id))} className="w-4 h-4 rounded-full hover:bg-orange-200 leading-none">×</button></span>)}
              </div>}
            </ERPFormField>
            {departments.length > 0 && <Choice use="many" label={t("หรือทั้งแผนก", "Or whole departments")} note={t("ทุกคนในแผนกที่มีบัญชี ERP", "everyone in it with an ERP account")}
              placeholder={t("— เลือกแผนก —", "— Pick departments —")} options={departments.map((d) => ({ key: d.id, label: d.name, label_en: d.name_en }))} values={depts} onChange={setDepts} />}
            <ERPFormField label={t("ข้อความถึงพนักงาน", "Message to staff")} hint={t("ไม่บังคับ — เช่น ติดตั้งภายในวันศุกร์", "Optional — e.g. please install by Friday")}>
              <ERPTextarea rows={3} value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} />
            </ERPFormField>
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-700">{t("ช่องทาง", "Channels")}</p>
              <ToggleSwitch on={app} onChange={setApp} label={t("แจ้งเตือนในระบบ (กระดิ่ง)", "In-app notification (bell)")} />
              <ToggleSwitch on={line} onChange={setLine} label={<span>LINE <span className="text-slate-500">· {t(`ผูก LINE แล้ว ${preview?.with_line ?? 0}/${count} คน`, `${preview?.with_line ?? 0}/${count} have LINE linked`)}</span></span>} />
              {line && preview && preview.with_line < count && <p className="text-[11px] text-amber-700">{t("คนที่ยังไม่ผูก LINE จะได้แค่แจ้งเตือนในระบบ (ผูกเองได้ที่ บัญชีของฉัน → LINE)", "People without LINE only get the in-app notice (they can link at My account → LINE)")}</p>}
            </div>
          </div>
          <div className="min-w-0 space-y-2">
            <p className="text-xs font-medium text-slate-700">{t("ตัวอย่างที่พนักงานได้รับ", "What staff will receive")}</p>
            {prevError ? <p className="text-xs text-red-600">{prevError}</p> : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-3">
                {app && <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400"><Icon name="bell" />{t("แจ้งเตือนในระบบ", "In-app")}</div>
                  <p className="text-sm font-medium text-slate-800 mt-0.5">{preview?.title ?? "…"}</p>
                  {message.trim() && <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{message.trim()}</p>}
                  <p className="text-[11px] text-orange-600 mt-1">{t("กดแล้วไปหน้า \"โปรแกรมของฉัน\"", "Opens \"My programs\"")}</p>
                </div>}
                {line && <div className="rounded-lg bg-[#e8f8ec] border border-emerald-200 p-2.5">
                  <div className="text-[11px] text-emerald-700 mb-1">LINE</div>
                  <pre className="whitespace-pre-wrap break-words font-sans text-xs text-slate-800">{preview?.message ?? "…"}</pre>
                </div>}
                {preview && count > 0 && <div className="text-[11px] text-slate-500">
                  {t("ผู้รับ", "Recipients")}: {preview.recipients.slice(0, 12).map((r) => r.name + (line && r.has_line ? " (LINE)" : "")).join(", ")}{count > 12 ? ` +${count - 12}` : ""}
                </div>}
                {preview?.too_many && <p className="text-xs text-red-600">{t("ผู้รับเยอะเกินไปสำหรับการส่งครั้งเดียว", "Too many recipients for one send")}</p>}
              </div>
            )}
          </div>
        </div>
      </ERPModal>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => void send()} loading={sending}
        title={t("ยืนยันส่งโปรแกรม", "Confirm sending")} confirmText={t(`ส่งให้ ${count} คน`, `Send to ${count}`)}
        message={<div className="space-y-1.5 text-sm">
          <p>{t(`ส่ง "${pname}" ให้ ${count} คน ทาง${[app ? "ในระบบ" : null, line ? `LINE (${preview?.with_line ?? 0} คน)` : null].filter(Boolean).join(" + ")}`,
            `Send "${pname}" to ${count} people via ${[app ? "in-app" : null, line ? `LINE (${preview?.with_line ?? 0})` : null].filter(Boolean).join(" + ")}`)}</p>
          <p className="text-amber-700">{t("ส่งแล้วดึงข้อความกลับไม่ได้", "Sent messages cannot be recalled")}</p>
        </div>} />
    </>
  );
}
