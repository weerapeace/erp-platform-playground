"use client";

/**
 * ⚡ แท็บ "อัตโนมัติ" ในป๊อปขั้นงาน (เส้นทางงาน แดชบอร์ดผลิต) — กฎ เมื่อ/ถ้า/ให้ (รูปแบบเดียวกับกล่องอัตโนมัติบนกระดานกลาง lib/flow-automation) + คนรับ
 *   แอดมิน (admin.users): เพิ่ม · แก้ · ลบ (ถังขยะ กู้คืนได้ 30 วัน) · ย้อนกลับ (ปุ่มในแจ้งผลมุมจอ) · ลองกฎ (ไม่ส่งจริง)
 *   คนอื่นดูอย่างเดียว · ทำงานจริง: แจ้ง (กระดิ่ง/LINE/อีเมล) + สร้างงาน · "ถ้า" เช็กจริง · กฎสำเร็จรูป · ประวัติ + ย้อนกลับ
 *   กล่อง "อยากให้ทำอย่างอื่น" → ใส่ตะกร้าคำขอเดิม (useFlowBasket) ให้ส่ง Claude Code
 */
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { AUTO_TRIGGERS, AUTO_ACTIONS, AUTO_STATUSES, AUTO_STATUS_META, autoTrigger, autoAction, type AutoStatus } from "@/lib/flow-automation";
import { LINE_SLOTS } from "@/lib/line-registry";
import { isLiveTrigger, LIVE_ACTIONS, ruleProblems, COND_FIELDS, COND_OPS, TRIGGER_FIELDS, FLOW_RULE_TEMPLATES, FLOW_DOC_TYPES, docTypesFor, FLOW_STATUS_MOVES, movesFor, type FlowMoveKey, isTimeTrigger, TIME_DOCS, WEEKDAYS, timeDocFor, type TimeDoc, type FlowRule, type FlowStepsScene, type FlowCond, type CondField, type CondOp } from "@/lib/flow-steps";
import type { FlowStepsApi } from "./use-flow-steps";
import type { FlowBasket } from "../request";

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
const blank = (step: string, title: string): FlowRule => ({ id: newId(), step, title, auto: { acts: [{ key: "notify_app" }], status: "plan" }, to: { users: [], emails: [] } });
const fmtDate = (d: string) => new Date(d).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

type DryResult = { message: { title: string; body: string }; lines: { channel: string; to: string; ready: boolean; note?: string }[]; problems: string[]; pass?: boolean };
type Run = { id: string; at: string; event: string; sent: Record<string, unknown>; created: { kind: string; id: string; no: string; from?: string | null; to?: string }[]; undone: boolean };

export function FlowStepRules({ step, stepLabel, api, basket }: { step: string; stepLabel: string; api: FlowStepsApi; basket?: FlowBasket }) {
  const t = useT();
  const toast = useToast();
  const { scene, canEdit, runs } = api;
  const [edit, setEdit] = useState<FlowRule | null>(null);
  const [dry, setDry] = useState<{ id: string; r: DryResult } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [hist, setHist] = useState<string | null>(null);
  const list = scene.rules.filter((r) => r.step === step && !r.deleted_at);
  const trash = scene.rules.filter((r) => r.step === step && r.deleted_at);
  const nameOf = (r: FlowRule) => t(r.title, r.title_en || r.title);

  const write = (fn: (s: FlowStepsScene) => FlowStepsScene, msg: string) => api.save(fn(api.scene), msg);
  const upsert = async (r: FlowRule) => {
    const exists = scene.rules.some((x) => x.id === r.id);
    const stamped = { ...r, updated_at: new Date().toISOString() };
    const ok = await write((s) => ({ ...s, rules: exists ? s.rules.map((x) => (x.id === r.id ? stamped : x)) : [...s.rules, stamped] }),
      exists ? t(`แก้กฎ “${r.title}” แล้ว`, "Rule updated") : t(`เพิ่มกฎ “${r.title}” แล้ว`, "Rule added"));
    if (ok) setEdit(null);
  };
  const trashRule = (r: FlowRule) => write((s) => ({ ...s, rules: s.rules.map((x) => (x.id === r.id ? { ...x, deleted_at: new Date().toISOString() } : x)) }), t(`ย้ายกฎ “${r.title}” ไปถังขยะแล้ว`, "Rule moved to trash"));
  const restore = (r: FlowRule) => write((s) => ({ ...s, rules: s.rules.map((x) => (x.id === r.id ? { ...x, deleted_at: undefined } : x)) }), t("กู้คืนกฎแล้ว", "Rule restored"));
  const setStatus = (r: FlowRule, status: AutoStatus) => write((s) => ({ ...s, rules: s.rules.map((x) => (x.id === r.id ? { ...x, auto: { ...x.auto, status }, updated_at: new Date().toISOString() } : x)) }), t(`เปลี่ยนสถานะเป็น “${AUTO_STATUS_META[status].th}”`, `Status: ${AUTO_STATUS_META[status].en}`));
  const tryRule = async (r: FlowRule) => {
    setBusy(r.id);
    try {
      const res = await apiFetch("/api/flow-map/steps/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rule: r }) });
      const j = await res.json();
      if (!res.ok || j?.error) throw new Error(j?.error || "x");
      setDry({ id: r.id, r: j.data as DryResult });
    } catch (e) { toast.error(e instanceof Error && e.message !== "x" ? e.message : t("ลองกฎไม่สำเร็จ", "Test failed")); }
    finally { setBusy(null); }
  };

  if (edit) return <RuleEditor initial={edit} onCancel={() => setEdit(null)} onSave={upsert} saving={api.saving} onTry={tryRule} dry={dry?.id === edit.id ? dry.r : null} busy={busy === edit.id} />;

  return (
    <div className="space-y-2 text-[13px]">
      <div className="rounded-lg border border-violet-100 bg-violet-50/40 px-3 py-2 text-[12px] text-violet-800 leading-relaxed">
        {t("กฎ = “เมื่อ…เกิดขึ้น ถ้า… ให้…” · ทำงานจริงตอนนี้: แจ้ง (กระดิ่ง ERP · LINE กลุ่ม · อีเมล) · สร้างงาน · สร้างเอกสาร (รอยืนยัน) · เหตุการณ์ครบทุกกล่อง (ดูเครื่องหมาย ✓) + ตามเวลา (ทุกวัน · เกินกำหนด · ใกล้ครบกำหนด เช็กทุกเช้า 08:00)",
          "Rule = “when… if… do…” · Live now: notify (ERP bell · LINE group · email) · create task · create document (to confirm) · triggers on every step (marked ✓) + time-based (daily · overdue · due soon, checked 08:00 every morning)")}
      </div>
      {list.length === 0 && <div className="py-4 text-center text-slate-500">{t("ขั้นนี้ยังไม่มีกฎอัตโนมัติ", "No automation rules for this step yet")}</div>}
      {list.map((r) => {
        const probs = ruleProblems(r, t), run = runs[r.id], meta = AUTO_STATUS_META[r.auto.status];
        return (
          <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-3">
            <div className="flex items-start gap-2">
              <div className="flex-1 min-w-0">
                <div className="font-medium text-slate-800">{nameOf(r)}</div>
                <div className="mt-0.5 text-[12px] text-slate-600">
                  <b>{t("เมื่อ", "When")}</b> {r.auto.when ? t(autoTrigger(r.auto.when.key)?.th ?? r.auto.when.text ?? "", autoTrigger(r.auto.when.key)?.en ?? r.auto.when.text ?? "") : "—"}
                  {r.conds?.length ? <> · <b>{t("ถ้า", "If")}</b> {r.conds.map((c) => `${t(COND_FIELDS[c.field].th, COND_FIELDS[c.field].en)} ${t(COND_OPS[c.op].th, COND_OPS[c.op].en)} ${c.value}`).join(r.join === "or" ? t(" หรือ ", " or ") : t(" และ ", " and "))}</>
                    : r.auto.cond ? <> · <b>{t("ถ้า", "If")}</b> {r.auto.cond}</> : null}
                  {" · "}<b>{t("ให้", "Do")}</b> {r.auto.acts.map((a) => { const ref = autoAction(a.key); return ref ? t(ref.th, ref.en) : a.text; }).filter(Boolean).join(", ") || "—"}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className={`px-1.5 py-0.5 rounded border ${meta.cls}`}>{t(meta.th, meta.en)}</span>
                  {run ? <button type="button" onClick={() => setHist(hist === r.id ? null : r.id)} className="text-emerald-700 hover:underline">{t(`ทำงานแล้ว ${run.n} ครั้ง · ล่าสุด ${fmtDate(run.last)} · ดูประวัติ`, `Ran ${run.n}× · last ${fmtDate(run.last)} · history`)}</button>
                    : <span className="text-slate-400">{t("ยังไม่เคยทำงาน (90 วัน)", "Never ran (90 days)")}</span>}
                </div>
                {probs.length > 0 && <div className="mt-1 text-[11.5px] text-amber-700">{probs.join(" · ")}</div>}
              </div>
              {canEdit && (
                <div className="flex shrink-0 gap-1">
                  <button type="button" onClick={() => void tryRule(r)} disabled={busy === r.id} title={t("ลองกฎ — ดูว่าจะส่งอะไรถึงใคร (ไม่ส่งจริง)", "Test — preview only, nothing is sent")}
                    className="h-8 px-2 inline-flex items-center gap-1 text-[12px] rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50"><Icon value="i:flask" size={14} />{t("ลอง", "Test")}</button>
                  <button type="button" onClick={() => { setDry(null); setEdit(r); }} aria-label={t("แก้กฎ", "Edit rule")} className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Icon value="i:pencil" size={14} /></button>
                  <button type="button" onClick={() => void trashRule(r)} aria-label={t("ลบกฎ", "Delete rule")} className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"><Icon value="i:trash" size={14} /></button>
                </div>
              )}
            </div>
            {canEdit && (
              <div className="mt-2 flex flex-wrap gap-1">
                {AUTO_STATUSES.map((s) => {
                  const block = s === "live" && probs.length > 0;
                  return (
                    <button key={s} type="button" disabled={r.auto.status === s || block || api.saving} onClick={() => void setStatus(r, s)}
                      title={block ? t("แก้ข้อที่เตือนก่อน ถึงจะเปิดใช้งานได้", "Fix the warnings first") : undefined}
                      className={`h-7 px-2 text-[11.5px] rounded-md border ${r.auto.status === s ? AUTO_STATUS_META[s].cls + " font-medium" : "border-slate-200 text-slate-500 hover:bg-slate-50"} disabled:cursor-not-allowed ${block ? "opacity-40" : ""}`}>
                      {t(AUTO_STATUS_META[s].th, AUTO_STATUS_META[s].en)}
                    </button>
                  );
                })}
              </div>
            )}
            {dry?.id === r.id && <DryBox r={dry.r} onClose={() => setDry(null)} />}
            {hist === r.id && <RunHistory ruleId={r.id} canEdit={canEdit} />}
          </div>
        );
      })}
      {canEdit ? (
        <button type="button" onClick={() => { setDry(null); setEdit(blank(step, t(`แจ้งเมื่อมีงานที่ ${stepLabel}`, `Notify on ${stepLabel}`))); }}
          className="w-full h-10 inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-violet-300 text-violet-700 hover:bg-violet-50"><Icon value="i:plus" size={15} />{t("เพิ่มกฎ", "Add rule")}</button>
      ) : <div className="text-[11.5px] text-slate-400">{t("แก้กฎได้เฉพาะแอดมิน", "Only admins can edit rules")}</div>}
      {canEdit && (
        <select value="" onChange={(e) => { const tp = FLOW_RULE_TEMPLATES.find((x) => x.id === e.target.value); if (!tp) return; setDry(null); setEdit({ ...blank(step, ""), ...tp.make(), id: newId(), step, to: { users: [], emails: [] } }); }}
          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 text-[12.5px] text-slate-600">
          <option value="">{t("เริ่มจากกฎสำเร็จรูป…", "Start from a ready-made rule…")}</option>
          {[...FLOW_RULE_TEMPLATES].sort((a, b) => Number(b.step === step) - Number(a.step === step)).map((tp) => <option key={tp.id} value={tp.id}>{t(tp.th, tp.en)}</option>)}
        </select>
      )}
      {basket && <AskClaude step={step} stepLabel={stepLabel} basket={basket} />}
      {canEdit && trash.length > 0 && (
        <details className="rounded-lg border border-slate-200 px-3 py-2">
          <summary className="cursor-pointer text-[12px] text-slate-500">{t(`ถังขยะ ${trash.length} กฎ (กู้คืนได้ 30 วัน)`, `Trash: ${trash.length} (restorable for 30 days)`)}</summary>
          {trash.map((r) => (
            <div key={r.id} className="mt-1.5 flex items-center gap-2 text-[12.5px]">
              <span className="flex-1 truncate text-slate-600">{nameOf(r)}</span>
              <button type="button" onClick={() => void restore(r)} className="h-7 px-2 text-[12px] rounded-md border border-slate-200 hover:bg-slate-50">{t("กู้คืน", "Restore")}</button>
            </div>
          ))}
        </details>
      )}
    </div>
  );
}

function DryBox({ r, onClose }: { r: DryResult; onClose: () => void }) {
  const t = useT();
  const ch: Record<string, string> = { notify_app: t("กระดิ่ง ERP", "ERP bell"), notify_line: "LINE", send_email: t("อีเมล", "Email"), create_task: t("สร้างงาน", "Create task"), create_doc: t("สร้างเอกสาร (รอยืนยัน)", "Create document (to confirm)"), notify_discord: "Discord", set_status: t("เปลี่ยนสถานะ (รอยืนยัน)", "Change status (to confirm)"), assign: t("มอบหมาย", "Reassign") };
  return (
    <div className="mt-2 rounded-lg border border-sky-200 bg-sky-50/50 p-2.5 text-[12px]">
      <div className="flex items-center gap-2">
        <span className="font-medium text-sky-800">{t("ผลลองกฎ (ไม่ได้ส่งจริง)", "Test result (nothing sent)")}</span>
        <button type="button" onClick={onClose} aria-label={t("ปิด", "Close")} className="ml-auto text-slate-400 hover:text-slate-700"><Icon value="i:x" size={13} /></button>
      </div>
      {r.pass === false && <div className="mt-1 text-amber-700">{t("ค่าตัวอย่าง (3 รายการ · ยอด 12,500 · ร้านตัวอย่าง) ไม่ผ่าน “ถ้า” — ถ้าเกิดจริงแบบนี้ กฎจะไม่ทำ", "Sample values (3 items · 12,500 · sample shop) fail the conditions — the rule would skip")}</div>}
      <div className="mt-1 rounded-md bg-white border border-sky-100 px-2 py-1.5 whitespace-pre-line text-slate-700"><b>{r.message.title}</b>{"\n"}{r.message.body}</div>
      <div className="mt-1.5 space-y-0.5">
        {r.lines.map((l, i) => (
          <div key={i} className="flex items-start gap-1.5">
            <Icon value={l.ready ? "i:circle-check" : "i:alert-triangle"} size={13} className={l.ready ? "text-emerald-600 mt-0.5" : "text-amber-600 mt-0.5"} />
            <span>{ch[l.channel] ?? l.channel} → {l.to}{l.note ? <span className="text-slate-500"> · {l.note}</span> : null}</span>
          </div>
        ))}
        {!r.lines.length && <div className="text-slate-500">{t("กฎนี้ยังไม่มีการแจ้งที่ทำงานได้", "No live notification in this rule")}</div>}
      </div>
      {r.problems.length > 0 && <div className="mt-1.5 text-amber-700">{r.problems.join(" · ")}</div>}
    </div>
  );
}

function RuleEditor({ initial, onCancel, onSave, saving, onTry, dry, busy }: {
  initial: FlowRule; onCancel: () => void; onSave: (r: FlowRule) => void; saving: boolean; onTry: (r: FlowRule) => void; dry: DryResult | null; busy: boolean;
}) {
  const t = useT();
  const [r, setR] = useState<FlowRule>(initial);
  const [emailText, setEmailText] = useState(initial.to.emails.join(", "));
  const groups = useMemo(() => [...new Set(AUTO_TRIGGERS.map((x) => x.group))], []);
  const acts = new Set(r.auto.acts.map((a) => a.key));
  const toggleAct = (key: string) => setR((x) => ({ ...x, auto: { ...x.auto, acts: acts.has(key) ? x.auto.acts.filter((a) => a.key !== key) : [...x.auto.acts, { key }] } }));
  const withEmails = (x: FlowRule): FlowRule => ({ ...x, to: { ...x.to, emails: emailText.split(/[,\s]+/).map((e) => e.trim()).filter(Boolean) } });
  const probs = ruleProblems(withEmails(r), t);
  const dirty = JSON.stringify(withEmails(r)) !== JSON.stringify(initial);
  const lbl = "block text-[11.5px] text-slate-500 mb-1";
  const inp = "w-full h-9 px-2.5 rounded-lg border border-slate-200 text-[13px] focus:outline-none focus:ring-2 focus:ring-violet-200";
  return (
    <div className="space-y-3 text-[13px]">
      <div className="grid gap-2 sm:grid-cols-2">
        <label><span className={lbl}>{t("ชื่อกฎ", "Rule name")}</span><input className={inp} value={r.title} maxLength={120} onChange={(e) => setR({ ...r, title: e.target.value })} /></label>
        <label><span className={lbl}>{t("ชื่ออังกฤษ (ไม่ใส่ก็ได้)", "English name (optional)")}</span><input className={inp} value={r.title_en ?? ""} maxLength={120} onChange={(e) => setR({ ...r, title_en: e.target.value || undefined })} /></label>
      </div>
      <label className="block"><span className={lbl}>{t("เมื่อ (เหตุการณ์)", "When (trigger)")}</span>
        <select className={inp} value={r.auto.when?.key ?? ""} onChange={(e) => { const k = e.target.value; setR({ ...r, auto: { ...r.auto, when: k ? { key: k } : undefined }, ...(isTimeTrigger(k) && !r.time ? { time: { doc: timeDocFor(r.step), days: k === "schedule" ? 0 : k === "doc_overdue" ? 2 : 3 } } : {}) }); }}>
          <option value="">{t("— เลือก —", "— pick —")}</option>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {AUTO_TRIGGERS.filter((x) => x.group === g).map((x) => <option key={x.key} value={x.key}>{t(x.th, x.en)}{isLiveTrigger(x.key) ? t(" ✓ ใช้ได้จริง", " ✓ live") : t(" (รอบถัดไป)", " (next round)")}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {isTimeTrigger(r.auto.when?.key) && <TimeEditor r={r} setR={setR} />}
      <CondEditor r={r} setR={setR} />
      <div>
        <span className={lbl}>{t("ให้ (ทำอะไร)", "Do")}</span>
        <div className="grid gap-1.5 sm:grid-cols-3">
          {AUTO_ACTIONS.map((a) => {
            const live = LIVE_ACTIONS.has(a.key);
            return (
              <label key={a.key} className={`flex items-center gap-2 h-9 px-2 rounded-lg border ${acts.has(a.key) ? "border-violet-300 bg-violet-50" : "border-slate-200"} ${live ? "cursor-pointer" : "opacity-50 cursor-not-allowed"}`}
                title={live ? undefined : t("รอบถัดไป", "Next round")}>
                <input type="checkbox" disabled={!live} checked={acts.has(a.key)} onChange={() => toggleAct(a.key)} />
                <Icon value={a.icon} size={14} /><span className="text-[12.5px] truncate">{t(a.th, a.en)}</span>
                {!live && <span className="ml-auto text-[10px] text-slate-500">{t("รอบถัดไป", "next")}</span>}
              </label>
            );
          })}
        </div>
      </div>
      {acts.has("create_task") && (
        <div className="rounded-lg border border-slate-200 p-2.5 space-y-2">
          <div className="text-[12px] font-medium text-slate-700 flex items-center gap-1"><Icon value="i:checklist" size={14} />{t("ตั้งค่า “สร้างงาน”", "Task settings")}</div>
          <label className="block"><span className={lbl}>{t("ชื่องาน — ใส่ {เลขใบ} {ร้าน} {จำนวน} แทนค่าจริงได้", "Task title — {เลขใบ} {ร้าน} {จำนวน} fill in real values")}</span>
            <input className={inp} value={r.task?.title ?? ""} maxLength={200} placeholder={t("เช่น ตรวจของที่รับเข้า {เลขใบ}", "e.g. Inspect goods {เลขใบ}")} onChange={(e) => setR({ ...r, task: { due_days: r.task?.due_days ?? 1, ...(r.task?.assignee ? { assignee: r.task.assignee } : {}), title: e.target.value } })} />
          </label>
          <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
            <div><span className={lbl}>{t("มอบให้", "Assign to")}</span>
              {r.task?.assignee ? (
                <span className="inline-flex items-center gap-1 h-9 pl-2.5 pr-1 rounded-lg bg-slate-100 text-[12.5px]">{r.task.assignee.name}
                  <button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => setR({ ...r, task: { ...r.task!, assignee: undefined } })} className="h-6 w-6 inline-flex items-center justify-center rounded hover:bg-slate-200"><Icon value="i:x" size={11} /></button></span>
              ) : <UserPicker value={null} placeholder={t("ไม่ระบุ (ใครก็รับได้)", "Unassigned")} onChange={(u: UserPickerValue | null) => { if (u?.id) setR({ ...r, task: { title: r.task?.title ?? "", due_days: r.task?.due_days ?? 1, assignee: { id: u.id, name: u.name } } }); }} />}
            </div>
            <label><span className={lbl}>{t("เสร็จภายใน (วัน)", "Due in (days)")}</span>
              <input type="number" min={0} max={60} className={inp} value={r.task?.due_days ?? 1} onChange={(e) => setR({ ...r, task: { title: r.task?.title ?? "", ...(r.task?.assignee ? { assignee: r.task.assignee } : {}), due_days: Math.max(0, Math.min(60, Number(e.target.value) || 0)) } })} /></label>
          </div>
        </div>
      )}
      {acts.has("create_doc") && (() => {
        const types = docTypesFor(r.auto.when?.key);
        return (
          <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 space-y-2">
            <div className="text-[12px] font-medium text-slate-700 flex items-center gap-1"><Icon value="i:file-plus" size={14} />{t("ตั้งค่า “สร้างเอกสาร (รอยืนยัน)”", "Create document settings")}</div>
            {types.length === 0 ? (
              <div className="text-[12px] text-amber-800">{t("เลือก “เมื่อ” เป็น ลูกค้าตอบรับ · ได้ใบสั่งขายใหม่ · หรือ ออกใบส่งของ ก่อน — เอกสารต้องมีใบต้นทางให้ดึงค่า", "Pick a trigger first: quote accepted · new sales order · or delivery note — the document needs a source to copy from")}</div>
            ) : (<>
              <label className="block"><span className={lbl}>{t("ประเภทเอกสาร", "Document type")}</span>
                <select className={inp} value={r.doc?.type && types.includes(r.doc.type) ? r.doc.type : ""} onChange={(e) => { const v = e.target.value as keyof typeof FLOW_DOC_TYPES; setR({ ...r, doc: v ? { type: v, ...(r.doc?.assignee ? { assignee: r.doc.assignee } : {}) } : undefined }); }}>
                  <option value="">{t("— เลือก —", "— pick —")}</option>
                  {types.map((k) => <option key={k} value={k}>{t(FLOW_DOC_TYPES[k].th, FLOW_DOC_TYPES[k].en)}</option>)}
                </select></label>
              <div><span className={lbl}>{t("ใครกดยืนยัน (ทิ้งการ์ดได้ด้วย)", "Who confirms (can also dismiss)")}</span>
                {r.doc?.assignee ? (
                  <span className="inline-flex items-center gap-1 h-9 pl-2.5 pr-1 rounded-lg bg-slate-100 text-[12.5px]">{r.doc.assignee.name}
                    <button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => setR({ ...r, doc: { type: r.doc!.type } })} className="h-6 w-6 inline-flex items-center justify-center rounded hover:bg-slate-200"><Icon value="i:x" size={11} /></button></span>
                ) : <UserPicker value={null} placeholder={t("ไม่ระบุ (ใครก็กดได้)", "Anyone")} onChange={(u: UserPickerValue | null) => { if (u?.id && r.doc?.type) setR({ ...r, doc: { type: r.doc.type, assignee: { id: u.id, name: u.name } } }); }} />}
              </div>
              <div className="text-[11.5px] text-slate-500">{t("ระบบไม่สร้างเอกสารเอง — ขึ้นการ์ดในแท็บ “รอสร้าง” · กด “สร้างจริง” = เปิดหน้าสร้างที่กรอกค่าจากใบต้นทางไว้แล้ว ตรวจแล้วบันทึกเอง", "Nothing is created automatically — a card appears in the “To create” tab · “Create” opens the normal form pre-filled from the source, you check and save")}</div>
            </>)}
          </div>
        );
      })()}
      {acts.has("set_status") && (() => {
        const moves = movesFor(r.auto.when?.key);
        return (
          <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 space-y-2">
            <div className="text-[12px] font-medium text-slate-700 flex items-center gap-1"><Icon value="i:arrows-exchange" size={14} />{t("ตั้งค่า “เปลี่ยนสถานะ (รอยืนยัน)”", "Change status settings")}</div>
            {moves.length === 0 ? (
              <div className="text-[12px] text-amber-800">{t("เลือก “เมื่อ” เป็น ออกใบวางบิล (→ วางบิล) หรือ ช่างส่งงาน (→ ปิดงานใบสั่งผลิต) ก่อน", "Pick a trigger first: billing note issued (→ issue) or work submitted (→ close production order)")}</div>
            ) : (
              <select className={inp} value={r.move?.key && moves.includes(r.move.key) ? r.move.key : ""} onChange={(e) => setR({ ...r, move: e.target.value ? { key: e.target.value as FlowMoveKey } : undefined })}>
                <option value="">{t("— เลือก —", "— pick —")}</option>
                {moves.map((k) => <option key={k} value={k}>{t(FLOW_STATUS_MOVES[k].th, FLOW_STATUS_MOVES[k].en)}</option>)}
              </select>
            )}
            <div className="text-[11.5px] text-slate-500">{t("ระบบไม่เปลี่ยนเอง — ขึ้นการ์ดในแท็บ “รอยืนยัน” · กด “ยืนยัน” = เปลี่ยนผ่านประตูสถานะเดิม ด้วยสิทธิ์ของคนกด และลงประวัติ", "Nothing changes automatically — a card appears in “To confirm” · “Confirm” uses the document's own status gate with the clicker's permissions")}</div>
          </div>
        );
      })()}
      {acts.has("assign") && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 space-y-2">
          <div className="text-[12px] font-medium text-slate-700 flex items-center gap-1"><Icon value="i:user-check" size={14} />{t("ตั้งค่า “มอบหมาย”", "Reassign settings")}</div>
          {r.assign?.user ? (
            <span className="inline-flex items-center gap-1 h-9 pl-2.5 pr-1 rounded-lg bg-white border border-slate-200 text-[12.5px]">{r.assign.user.name}
              <button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => setR({ ...r, assign: undefined })} className="h-6 w-6 inline-flex items-center justify-center rounded hover:bg-slate-100"><Icon value="i:x" size={11} /></button></span>
          ) : <UserPicker value={null} placeholder={t("เลือกคนที่จะรับงานแทน…", "Pick the new owner…")} onChange={(u: UserPickerValue | null) => { if (u?.id) setR({ ...r, assign: { user: { id: u.id, name: u.name } } }); }} />}
          <div className="text-[11.5px] text-slate-500">{t("ใช้กับกฎตามเวลาที่เช็ก “งาน (Task)” — เช่น งานเกินกำหนด 3 วัน → โอนให้หัวหน้า · เปลี่ยนผู้รับผิดชอบจริงทันที ย้อนกลับได้ที่ “ดูประวัติ”", "For time rules checking Tasks — e.g. tasks 3 days late → hand to a lead · changes the owner right away, undo from “History”")}</div>
        </div>
      )}
      {acts.has("notify_discord") && (
        <div className="rounded-lg border border-slate-200 p-2.5 text-[12px] text-slate-600 flex items-start gap-1.5"><Icon value="i:messages" size={14} />
          <span>{t("ส่งเข้าห้อง Discord ตามที่ตั้งไว้ที่ ตั้งค่า Discord › เหตุการณ์ “กฎเส้นทางงาน” (ต้องเปิดและเลือกห้องก่อน) · เคารพช่วงเวลาเงียบ", "Goes to the room set in Discord settings › event “Work-flow rules” (turn it on and pick a room first) · respects quiet hours")} <a href="/admin/discord" target="_blank" rel="noopener" className="text-amber-700 underline">{t("ไปตั้งค่า", "Open settings")}</a></span>
        </div>
      )}
      {(acts.has("notify_app") || acts.has("send_email")) && (
        <div>
          <span className={lbl}>{t("คนรับ (กระดิ่ง ERP + อีเมลของคนนั้น)", "Recipients (ERP bell + their email)")}</span>
          <div className="flex flex-wrap gap-1.5 mb-1.5">
            {r.to.users.map((u) => (
              <span key={u.id} className="inline-flex items-center gap-1 h-7 pl-2 pr-1 rounded-full bg-slate-100 text-[12px]">
                {u.name}
                <button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => setR({ ...r, to: { ...r.to, users: r.to.users.filter((x) => x.id !== u.id) } })} className="h-5 w-5 inline-flex items-center justify-center rounded-full hover:bg-slate-200"><Icon value="i:x" size={11} /></button>
              </span>
            ))}
          </div>
          <UserPicker value={null} placeholder={t("＋ เพิ่มคนรับ…", "＋ Add recipient…")} exclude={r.to.users.map((u) => u.id)}
            onChange={(u: UserPickerValue | null) => { if (u?.id && !r.to.users.some((x) => x.id === u.id)) setR({ ...r, to: { ...r.to, users: [...r.to.users, { id: u.id, name: u.name, email: u.email ?? null }] } }); }} />
        </div>
      )}
      {acts.has("notify_line") && (
        <label className="block"><span className={lbl}>{t("กลุ่ม LINE (ต้องผูกกลุ่มในศูนย์ LINE ก่อน · กินโควตาตามจำนวนคนในกลุ่ม)", "LINE group (set up in the LINE console · uses quota per member)")}</span>
          <select className={inp} value={r.to.line ?? ""} onChange={(e) => setR({ ...r, to: { ...r.to, line: e.target.value || undefined } })}>
            <option value="">{t("— เลือกกลุ่ม —", "— pick a group —")}</option>
            {Object.values(LINE_SLOTS).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
      )}
      {acts.has("send_email") && (
        <label className="block"><span className={lbl}>{t("อีเมลเพิ่ม (คั่นด้วย , )", "Extra emails (comma separated)")}</span>
          <input className={inp} value={emailText} onChange={(e) => setEmailText(e.target.value)} placeholder="name@company.com" />
        </label>
      )}
      {probs.length > 0 && <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[12px] text-amber-800">{probs.join(" · ")}{t(" — บันทึกเป็น “แผน” ได้ แต่ยังเปิดใช้งานจริงไม่ได้", " — can be saved as a plan, not live yet")}</div>}
      {dry && <DryBox r={dry} onClose={() => { /* ปิดด้วยการแก้ต่อ */ }} />}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="button" onClick={onCancel} className="h-9 px-3 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => onTry(withEmails(r))} disabled={busy} className="h-9 px-3 inline-flex items-center gap-1 rounded-lg border border-sky-200 text-sky-700 hover:bg-sky-50 disabled:opacity-50"><Icon value="i:flask" size={14} />{t("ลองกฎ (ไม่ส่งจริง)", "Test (no send)")}</button>
        <button type="button" disabled={saving || !r.title.trim() || !dirty} onClick={() => { const x = withEmails(r); onSave(probs.length && x.auto.status === "live" ? { ...x, auto: { ...x.auto, status: "plan" } } : x); }}
          className="ml-auto h-9 px-4 rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึกกฎ", "Save rule")}</button>
      </div>
    </div>
  );
}

function CondEditor({ r, setR }: { r: FlowRule; setR: (x: FlowRule) => void }) {
  const t = useT();
  const fields = TRIGGER_FIELDS[r.auto.when?.key ?? ""] ?? [];
  const conds = r.conds ?? [];
  const put = (c: FlowCond[], join = r.join) => setR({ ...r, conds: c.length ? c : undefined, join: c.length ? (join ?? "and") : undefined });
  const sel = "h-8 px-2 rounded-lg border border-slate-200 text-[12.5px]";
  return (
    <div>
      <span className="block text-[11.5px] text-slate-500 mb-1">{t("ถ้า (ระบบเช็กจริง · ไม่ใส่ = ทำทุกครั้ง)", "If (checked for real · empty = always)")}</span>
      {!fields.length ? <div className="text-[12px] text-slate-400">{t("เลือก “เมื่อ” ที่ใช้ได้จริงก่อน แล้วจะตั้งเงื่อนไขได้", "Pick a live trigger first")}</div> : (
        <div className="space-y-1.5">
          {conds.map((c, i) => {
            const kind = COND_FIELDS[c.field].kind;
            return (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                {i > 0 && <select className={sel} value={r.join ?? "and"} onChange={(e) => put(conds, e.target.value as "and" | "or")}><option value="and">{t("และ", "and")}</option><option value="or">{t("หรือ", "or")}</option></select>}
                <select className={sel} value={c.field} onChange={(e) => { const f = e.target.value as CondField; const ok = COND_OPS[c.op].kinds.includes(COND_FIELDS[f].kind); put(conds.map((x, j) => (j === i ? { ...x, field: f, op: ok ? x.op : (COND_FIELDS[f].kind === "num" ? "gt" : "contains") } : x))); }}>
                  {fields.map((f) => <option key={f} value={f}>{t(COND_FIELDS[f].th, COND_FIELDS[f].en)}</option>)}
                </select>
                <select className={sel} value={c.op} onChange={(e) => put(conds.map((x, j) => (j === i ? { ...x, op: e.target.value as CondOp } : x)))}>
                  {(Object.keys(COND_OPS) as CondOp[]).filter((o) => COND_OPS[o].kinds.includes(kind)).map((o) => <option key={o} value={o}>{t(COND_OPS[o].th, COND_OPS[o].en)}</option>)}
                </select>
                <input className={`${sel} w-32`} value={c.value} inputMode={kind === "num" ? "decimal" : undefined} onChange={(e) => put(conds.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} placeholder={kind === "num" ? "10000" : t("ชื่อร้าน", "Shop name")} />
                <button type="button" aria-label={t("ลบเงื่อนไข", "Remove condition")} onClick={() => put(conds.filter((_, j) => j !== i))} className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-red-600"><Icon value="i:trash" size={13} /></button>
              </div>
            );
          })}
          {conds.length < 5 && <button type="button" onClick={() => put([...conds, { field: fields[0], op: COND_FIELDS[fields[0]].kind === "num" ? "gt" : "contains", value: "" }])} className="text-[12px] text-violet-700 hover:underline">{t("+ เพิ่มเงื่อนไข", "+ Add condition")}</button>}
          {conds.some((c) => !c.value.trim()) && <div className="text-[11.5px] text-amber-700">{t("เงื่อนไขที่ยังไม่ใส่ค่าจะถูกตัดทิ้งตอนบันทึก", "Conditions without a value are dropped on save")}</div>}
        </div>
      )}
    </div>
  );
}

function RunHistory({ ruleId, canEdit }: { ruleId: string; canEdit: boolean }) {
  const t = useT();
  const toast = useToast();
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [err, setErr] = useState(false);
  const load = () => apiFetch(`/api/flow-map/steps/runs?rule=${encodeURIComponent(ruleId)}`).then((r) => r.json()).then((j) => { if (j?.error) throw new Error(); setRuns(j.data ?? []); }).catch(() => setErr(true));
  useEffect(() => { void load(); }, [ruleId]); // eslint-disable-line react-hooks/exhaustive-deps
  const undo = async (run: Run) => {
    const r = await apiFetch("/api/flow-map/steps/runs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ audit_id: run.id }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.error) { toast.error(j?.error || t("ย้อนกลับไม่สำเร็จ", "Undo failed")); return; }
    toast.success(t(`ย้อนกลับแล้ว ${j.closed} รายการ (ปิดงาน/ทิ้งการ์ด/คืนผู้รับผิดชอบเดิม)`, `Undone ${j.closed} item(s) (tasks closed / cards dismissed / owners restored)`));
    void load();
  };
  if (err) return <div className="mt-2 text-[12px] text-amber-700">{t("โหลดประวัติไม่สำเร็จ", "Couldn't load history")}</div>;
  if (!runs) return <div className="mt-2 text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>;
  return (
    <div className="mt-2 rounded-lg border border-slate-200 divide-y divide-slate-100 text-[12px]">
      {!runs.length && <div className="px-2.5 py-2 text-slate-400">{t("ยังไม่มีประวัติ", "No history yet")}</div>}
      {runs.map((run) => (
        <div key={run.id} className="flex items-center gap-2 px-2.5 py-1.5">
          <span className="text-slate-500 shrink-0">{fmtDate(run.at)}</span>
          <span className="flex-1 min-w-0 truncate text-slate-700">{run.event}{run.created.length ? ` → ${run.created.map((c) => c.no).join(", ")}` : ""}</span>
          {run.undone ? <span className="text-slate-400">{t("ย้อนแล้ว", "Undone")}</span>
            : canEdit && run.created.length > 0 && <button type="button" onClick={() => void undo(run)} className="h-7 px-2 rounded-md border border-slate-200 hover:bg-slate-50">{t("ย้อนกลับ", "Undo")}</button>}
        </div>
      ))}
      <div className="px-2.5 py-1.5 text-[11px] text-slate-400">{t("ย้อนกลับ = ปิดงานที่กฎสร้าง (กู้คืนได้ในหน้างาน) · ทิ้งการ์ดที่ยังไม่กด · คืนผู้รับผิดชอบเดิม · การแจ้งที่ส่งไปแล้วดึงกลับไม่ได้", "Undo closes tasks the rule created (restorable) · dismisses open cards · restores previous owners · sent notifications can't be recalled")}</div>
    </div>
  );
}

function AskClaude({ step, stepLabel, basket }: { step: string; stepLabel: string; basket: FlowBasket }) {
  const t = useT();
  const toast = useToast();
  const [text, setText] = useState("");
  const [err, setErr] = useState(false);
  const add = () => {
    const v = text.trim();
    if (!v) { setErr(true); return; }
    basket.add([{ kind: "n", ref: step, text: `[กฎอัตโนมัติ · ${stepLabel}] อยากให้ระบบทำ: ${v}` }]);
    setText(""); setErr(false);
    toast.success(t("ใส่ตะกร้าคำขอแล้ว — เปิดตะกร้าในหน้าแผนผังการทำงาน เพื่อสร้างคำสั่งส่ง Claude Code", "Added to the request basket — open it on the flow map to build a Claude Code prompt"));
  };
  return (
    <div className="rounded-xl border border-dashed border-slate-300 p-3">
      <div className="text-[12.5px] font-medium text-slate-700 flex items-center gap-1.5"><Icon value="i:messages" size={14} />{t("อยากให้ทำอย่างอื่นที่ไม่มีในรายการ", "Want something not on the list?")}</div>
      <textarea value={text} onChange={(e) => { setText(e.target.value); setErr(false); }} rows={2} maxLength={500}
        placeholder={t("เช่น ถ้าลูกค้าตอบรับ ให้จองผ้าในคลังตามสูตร BOM ไว้ก่อน", "e.g. when the customer accepts, reserve fabric per BOM")}
        className="mt-1.5 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-[12.5px]" />
      {err && <div className="text-[12px] text-red-600">{t("พิมพ์สิ่งที่อยากให้ทำก่อน", "Type what you want first")}</div>}
      <button type="button" onClick={add} className="mt-1 h-8 px-3 text-[12px] rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50">{t("เขียนคำขอให้ Claude Code (ใส่ตะกร้า)", "Write a request for Claude Code")}</button>
    </div>
  );
}

/** ตั้งค่ากฎตามเวลา: เอกสาร · N วัน · วันในสัปดาห์ (ทุกวัน) · เตือนซ้ำทุก N วัน — ระบบเช็กทุกเช้า 08:00 ส่ง 1 ข้อความสรุปต่อกฎ */
function TimeEditor({ r, setR }: { r: FlowRule; setR: (r: FlowRule) => void }) {
  const t = useT();
  const k = r.auto.when?.key ?? "";
  const tm = r.time ?? { doc: timeDocFor(r.step), days: 1 };
  const set = (p: Partial<typeof tm>) => setR({ ...r, time: { ...tm, ...p } });
  const wd = tm.weekdays ?? [];
  const lbl = "block text-[11.5px] text-slate-500 mb-0.5";
  const inp = "h-9 w-full px-2.5 rounded-lg border border-slate-200 bg-white text-[13px]";
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 space-y-2 text-[12.5px]">
      <div className="text-[12px] font-medium text-slate-700 flex items-center gap-1"><Icon value="i:alarm" size={14} />{t("ตั้งค่าตามเวลา — ระบบเช็กทุกเช้า 08:00 แล้วส่ง 1 ข้อความสรุปต่อกฎ", "Time settings — checked every morning at 08:00, one summary per rule")}</div>
      <div className="grid gap-2 sm:grid-cols-[1fr_140px]">
        <label><span className={lbl}>{t("เอกสารที่เช็ก", "Documents to check")}</span>
          <select className={inp} value={tm.doc} onChange={(e) => set({ doc: e.target.value as TimeDoc })}>
            {(Object.keys(TIME_DOCS) as TimeDoc[]).map((d) => <option key={d} value={d}>{t(`${TIME_DOCS[d].th} (${TIME_DOCS[d].open})`, `${TIME_DOCS[d].en} (${TIME_DOCS[d].open_en})`)}</option>)}
          </select></label>
        {k !== "schedule" && (
          <label><span className={lbl}>{k === "doc_overdue" ? t("เกินกำหนดตั้งแต่ (วัน)", "Overdue by at least (days)") : t("ครบกำหนดภายใน (วัน)", "Due within (days)")}</span>
            <input type="number" min={1} max={90} className={inp} value={tm.days || 1} onChange={(e) => set({ days: Math.max(1, Math.min(90, Number(e.target.value) || 1)) })} /></label>
        )}
      </div>
      {k === "schedule" && (
        <div><span className={lbl}>{t("วันที่ส่ง (ไม่เลือก = ทุกวัน)", "Days to send (none = every day)")}</span>
          <div className="flex flex-wrap gap-1">{WEEKDAYS.map((d, i) => {
            const on = wd.includes(i);
            return <button key={i} type="button" aria-pressed={on} onClick={() => set({ weekdays: on ? wd.filter((x) => x !== i) : [...wd, i].sort() })}
              className={`h-8 min-w-9 px-2 rounded-lg border text-[12px] ${on ? "border-amber-500 bg-amber-500 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{t(d.th, d.en)}</button>;
          })}</div></div>
      )}
      <label className="flex flex-wrap items-center gap-1.5">
        <input type="checkbox" checked={!!tm.repeat_days} onChange={(e) => set({ repeat_days: e.target.checked ? 3 : undefined })} />
        <span>{t("ใบเดิมเตือนซ้ำได้ไม่ถี่กว่าทุก", "Remind the same document at most every")}</span>
        {tm.repeat_days ? <input type="number" min={1} max={30} className="h-8 w-16 px-2 rounded-lg border border-slate-200 bg-white" value={tm.repeat_days} onChange={(e) => set({ repeat_days: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })} /> : null}
        <span>{t("วัน", "days")}</span>
        {!tm.repeat_days && <span className="text-slate-400">{t("(ไม่ติ๊ก = เตือนทุกวันจนกว่าจะเสร็จ)", "(off = remind daily until done)")}</span>}
      </label>
      <div className="text-[11.5px] text-slate-500">{t("กด “ลองกฎ” เพื่อดูรายการจริงที่จะแจ้งวันนี้ (ยังไม่ส่ง)", "Press “Try rule” to see today's real list (nothing is sent)")}</div>
    </div>
  );
}
