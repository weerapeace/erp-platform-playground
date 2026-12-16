"use client";

/**
 * ✅ แพ็คแล้ววันนี้ — ดู / แก้ / ยกเลิกการแพ็ค / แพ็คใหม่ (เจ้าของสั่ง 2026-11-19: "ต้องย้อน แก้ได้ พนักงานจะได้กล้าใช้")
 * ข้อมูล /api/packing?today=1 · แก้ = POST edit (เก็บประวัติทุกครั้ง · แจ้งผลมีปุ่ม "ย้อนกลับ")
 * สิทธิ์: คนแพ็คแก้ของตัวเองภายในวันนี้ · หัวหน้า (packing.manage) แก้ได้ทุกใบ — ตัดสินที่ API (can_edit)
 */
import { useCallback, useEffect, useState } from "react";
import { packFetch } from "./trial";   // 🧪 ด่านเดียวของโหมดทดลอง (ปกติ = apiFetch)
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { tr, getLang } from "@/lib/lang";
import { useToast } from "@/components/toast";
import { ErrorState, LoadingState } from "@/components/state-views";
import { PackPics, OrderTimeCell, type PackPic } from "./pack-pics";
import { PACK_PROBLEMS, packProblemLabel, packStatusLabel, type BoxSize, type PackEditStatus } from "@/lib/packing";

export type TodaySession = {
  id: string; order_id: string; order_no: string | null; status: string; packer_id: string | null; packer_name: string | null; station: string | null;
  started_at: string; finished_at: string | null; duration_sec: number; box_used: string | null; box_suggested: string | null;
  problem: string | null; problem_note: string | null; has_clip: boolean; edited_at: string | null; can_edit: boolean;
  /** 📦 บันทึกนี้เป็นงานส่งของตามไป (id งาน) */ followup_id?: string | null;
  /** 2026-12-06 สเปก 6.1/6.3: รูปสินค้า + เวลาลูกค้าสั่ง (เหมือนในคิว) */ ordered_at?: string | null; pics?: PackPic[];
};

const fmtSec = (s: number): string => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} ${tr("นาที", "min")}` : `${s} ${tr("วิ", "s")}`);
const hhmm = (iso: string | null): string => (iso ? new Date(iso).toLocaleTimeString(getLang() === "en" ? "en-GB" : "th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hour12: false }) : "");
const TONE: Record<string, string> = { done: "bg-emerald-100 text-emerald-800", problem: "bg-red-100 text-red-700", voided: "bg-slate-100 text-slate-500" };
const problemLabel = (k: string | null) => packProblemLabel(k, getLang());

type EditForm = { status: PackEditStatus; box_used: string; problem: string; problem_note: string };

export function TodayPacked({ refreshKey, boxes, onRepack, onChanged }: { refreshKey: number; boxes: BoxSize[]; onRepack: (s: TodaySession) => void; onChanged: () => void }) {
  const toast = useToast();
  const t = useT();
  const { lang } = useLang();
  const [rows, setRows] = useState<TodaySession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<TodaySession | null>(null);
  const [form, setForm] = useState<EditForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [mineOnly, setMineOnly] = useState(false);
  const [meId, setMeId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await packFetch("/api/packing?today=1");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error || tr("โหลดไม่สำเร็จ", "Couldn't load")); return; }
      setError(null); setRows(j.sessions ?? []); setMeId(j.me?.id ?? null);
    } catch { setError(tr("เน็ตหลุด — โหลดไม่ได้", "Connection lost — couldn't load")); }
  }, []);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const openEdit = (s: TodaySession) => {
    setEditing(s);
    setForm({ status: (["done", "problem", "voided"].includes(s.status) ? s.status : "done") as PackEditStatus, box_used: s.box_used ?? "", problem: s.problem ?? "missing", problem_note: s.problem_note ?? "" });
  };

  const post = async (body: Record<string, unknown>): Promise<boolean> => {
    const r = await packFetch("/api/packing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || t("บันทึกไม่สำเร็จ", "Couldn't save — try again")); return false; }
    return true;
  };

  const save = async () => {
    if (!editing || !form) return;
    setSaving(true);
    const before = { status: editing.status, box_used: editing.box_used ?? "", problem: editing.problem ?? "", problem_note: editing.problem_note ?? "" };
    const ok = await post({ action: "edit", session_id: editing.id, status: form.status, box_used: form.box_used || null, problem: form.problem, problem_note: form.problem_note });
    setSaving(false);
    if (!ok) return;
    const label = editing.order_no ?? "";
    setEditing(null); setForm(null);
    void load(); onChanged();
    // ย้อนกลับ = ส่งค่าเดิมกลับไป (ลงประวัติอีกรอบ)
    toast.action(t(`แก้ ${label} แล้ว`, `Edited ${label}`), t("ย้อนกลับ", "Undo"), () => {
      void post({ action: "edit", session_id: editing.id, status: before.status === "abandoned" ? "voided" : before.status, box_used: before.box_used || null, problem: before.problem || undefined, problem_note: before.problem_note })
        .then((done) => { if (done) { toast.success(t(`ย้อน ${label} กลับเป็นแบบเดิมแล้ว`, `${label} changed back`)); void load(); onChanged(); } });
    }, { ms: 10_000 });
  };

  const shown = (rows ?? []).filter((r) => !mineOnly || r.packer_id === meId);
  const done = shown.filter((r) => r.status === "done");
  const avg = done.length ? Math.round(done.reduce((a, r) => a + r.duration_sec, 0) / done.length) : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-slate-800">{t("แพ็คแล้ววันนี้", "Packed today")} {rows ? `(${shown.length})` : ""}</p>
        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span>{t("เสร็จ", "Done")} {done.length} · {t("มีปัญหา", "Problem")} {shown.filter((r) => r.status === "problem").length} · {t("เฉลี่ย", "Avg")} {fmtSec(avg)}</span>
          <label className="inline-flex cursor-pointer items-center gap-1"><input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> {t("ของฉัน", "Mine")}</label>
        </div>
      </div>
      {error ? <ErrorState title={t("โหลดไม่ได้", "Couldn't load")} hint={error} onRetry={() => void load()} />
        : !rows ? <LoadingState label={t("กำลังโหลด…", "Loading…")} />
        : shown.length === 0 ? <p className="py-4 text-center text-sm text-slate-400">{t("ยังไม่มีออเดอร์ที่แพ็ควันนี้", "No orders packed today yet")}</p>
        : (
          <ul className="max-h-[45vh] divide-y divide-slate-100 overflow-auto">
            {shown.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 py-2">
                <PackPics pics={s.pics ?? []} size={40} max={2} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1 text-sm font-medium text-slate-900">
                    <span className="truncate">{s.order_no ?? "-"}</span>
                    {s.followup_id && <span className="shrink-0 rounded-full bg-violet-600 px-1.5 text-[10px] font-semibold text-white">{t("ส่งตาม", "Follow-up")}</span>}
                    <span className={`rounded-full px-2 py-0.5 text-[11px] ${TONE[s.status] ?? "bg-slate-100 text-slate-600"}`}>{packStatusLabel(s.status, lang)}{s.status === "problem" && problemLabel(s.problem) ? `: ${problemLabel(s.problem)}` : ""}</span>
                    {!s.has_clip && s.status !== "voided" && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700">{t("ไม่มีคลิป", "No clip")}</span>}
                    {s.edited_at && <span className="text-[11px] text-slate-400">{t("แก้แล้ว", "Edited")}</span>}
                  </p>
                  <p className="truncate text-xs text-slate-500">{hhmm(s.finished_at ?? s.started_at)} · {s.packer_name ?? "-"}{s.station ? ` · ${s.station}` : ""} · {fmtSec(s.duration_sec)}{s.box_used ? ` · ${t("กล่อง", "Box")} ${s.box_used}` : ""}{s.problem_note ? ` · ${s.problem_note}` : ""}</p>
                </div>
                <OrderTimeCell orderedAt={s.ordered_at ?? null} showAge={false} />
                {s.can_edit && (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => openEdit(s)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs"><Icon name="edit" /> {t("แก้", "Edit")}</button>
                    {s.status !== "voided" && <button type="button" onClick={() => onRepack(s)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs">{t("แพ็คใหม่", "Repack")}</button>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

      <ERPModal open={!!editing} onClose={() => { setEditing(null); setForm(null); }} title={`${t("แก้บันทึกการแพ็ค", "Edit pack record")} ${editing?.order_no ?? ""}`} description={t("เก็บประวัติการแก้ทุกครั้ง · ย้อนกลับได้จากแจ้งเตือนหลังบันทึก", "Every edit is kept in history · undo from the notice after saving")} size="sm"
        hasUnsavedChanges={!!editing && !!form && (form.status !== editing.status || (form.box_used || "") !== (editing.box_used ?? "") || form.problem_note !== (editing.problem_note ?? ""))}
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => { setEditing(null); setForm(null); }} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">{t("ยกเลิก", "Cancel")}</button><button type="button" disabled={saving} onClick={() => void save()} className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button></div>}>
        {form && (
          <div className="grid gap-3 text-sm">
            <div>
              <p className="mb-1 text-xs text-slate-500">{t("ผลการแพ็ค", "Pack result")}</p>
              <div className="flex flex-wrap gap-1.5">
                {(["done", "problem", "voided"] as PackEditStatus[]).map((st) => (
                  <button key={st} type="button" onClick={() => setForm({ ...form, status: st })} className={`rounded-lg border px-3 py-1.5 ${form.status === st ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200"}`}>{packStatusLabel(st, lang)}</button>
                ))}
              </div>
              {form.status === "voided" && <p className="mt-1 text-xs text-amber-700">{t("ออเดอร์จะกลับไปอยู่ในคิว \"รอแพ็ค\" (ถ้าไม่มีบันทึกเสร็จใบอื่น) · บันทึกนี้ยังเก็บไว้เป็นประวัติ", "The order goes back to the \"To pack\" queue (if no other done record) · this record stays in history")}</p>}
            </div>
            {form.status === "problem" && (
              <div>
                <p className="mb-1 text-xs text-slate-500">{t("ปัญหา", "Problem")}</p>
                <div className="flex flex-wrap gap-1.5">
                  {PACK_PROBLEMS.map((p) => (
                    <button key={p.key} type="button" onClick={() => setForm({ ...form, problem: p.key })} className={`rounded-lg border px-3 py-1.5 ${form.problem === p.key ? "border-red-600 bg-red-600 text-white" : "border-slate-200"}`}>{packProblemLabel(p.key, lang)}</button>
                  ))}
                </div>
                <input value={form.problem_note} onChange={(e) => setForm({ ...form, problem_note: e.target.value })} placeholder={t("หมายเหตุ เช่น สีผิด ส่งชิ้นใหม่พรุ่งนี้", "Note, e.g. wrong colour, sending a new one tomorrow")} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
            )}
            <label className="grid gap-1">
              <span className="text-xs text-slate-500">{t("กล่องที่ใช้", "Box used")}</span>
              <select value={form.box_used} onChange={(e) => setForm({ ...form, box_used: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2">
                <option value="">{t("— ไม่ระบุ —", "— Not set —")}</option>
                {boxes.map((b) => <option key={b.name} value={b.name}>{b.name}</option>)}
                {form.box_used && !boxes.some((b) => b.name === form.box_used) && <option value={form.box_used}>{form.box_used}</option>}
              </select>
            </label>
          </div>
        )}
      </ERPModal>
    </div>
  );
}
