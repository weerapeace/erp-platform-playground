"use client";
/**
 * 📧→📋 อีเมลเป็นงาน — หน้าตั้งค่า (/tasks/mail-rules · ทางเข้าอีกทาง = ปุ่มในป๊อป Workflow ของ /tasks)
 *   1) กล่องเมลที่ให้ตรวจ (ใช้การเชื่อม Gmail ของกลาง · เพิ่มกล่อง = เข้าระบบ Google เอง)
 *   2) กฎ: เมลจากใคร + มีคำอะไร → สร้างงาน (ประเภท/ผู้รับผิดชอบ/ครบกำหนด) + แจ้งเตือน · ลองกับเมลเก่าก่อนเปิด
 *   3) เมลที่ระบบจับได้ล่าสุด → เปิดงาน / เปิดเมล / ลบงานที่สร้างผิด (ย้อนกลับได้)
 *   ใช้ของกลาง: ERPModal · ConfirmDialog · useToast(undo) · Choice · MultiUserPicker · Icon · useT · startGmailConnect
 *   กติกา lib/mail-task · API /api/mail-tasks · คู่มือ docs/mail-tasks.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { Choice } from "@/components/choice";
import { useToast } from "@/components/toast";
import { useT, useLang } from "@/components/i18n";
import { usePermission } from "@/components/auth";
import { MultiUserPicker } from "@/app/tasks/multi-user-picker";
import type { UserPickerValue } from "@/components/pickers/master";
import { apiFetch } from "@/lib/api";
import { onGmailConnected, startGmailConnect } from "@/lib/gmail-connect-client";
import { DEFAULT_TITLE_TPL, type MailBoxRun, type MailLogEntry, type MailPriority, type MailRule, type MailTaskConfig } from "@/lib/mail-task";

type Conn = { email: string; connected_at: string; last_used_at: string | null; last_error: string };
type Data = { config: MailTaskConfig; log: MailLogEntry[]; runs: Record<string, MailBoxRun>; connections: Conn[]; gmail_configured: boolean; task_types: { key: string; label: string }[]; users: Record<string, string> };
type DryHit = { box: string; id: string; at: string | null; from: string; subject: string; rule_name: string; skus: string[]; link: string };
type RunResult = { found: number; matched: number; created: number; merged: number; failed: string[]; hits?: DryHit[] };

const API = "/api/mail-tasks";
const PAGE = "/tasks/mail-rules";
const fmt = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
const splitWords = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const card = "rounded-xl border border-slate-200 bg-white p-3 sm:p-4";
const btn = "h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 text-[12px] text-slate-700 hover:bg-slate-50 disabled:opacity-50";

async function post(body: Record<string, unknown>) {
  const res = await apiFetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  return { ok: res.ok, j };
}

export function MailTasksManager() {
  const { t, lang } = useTL();
  const toast = useToast();
  const canEdit = usePermission("tasks.edit");
  const canDelete = usePermission("tasks.delete");
  const [data, setData] = useState<Data | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState<MailRule | null>(null);
  const [purge, setPurge] = useState<MailRule | null>(null);
  const [newBox, setNewBox] = useState("");
  const [showTrash, setShowTrash] = useState(false);
  const errText = (j: { error?: string; error_en?: string }) => (lang === "en" ? j.error_en || j.error : j.error) || t("ทำไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't do that. Try again.");

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(API);
      if (!res.ok) throw new Error();
      setData(await res.json()); setLoadErr(false);
    } catch { setLoadErr(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => onGmailConnected(() => { void load(); }), [load]);

  const act = async (key: string, body: Record<string, unknown>, done?: (j: Record<string, unknown>) => void) => {
    setBusy(key);
    const { ok, j } = await post(body);
    setBusy("");
    if (!ok) { toast.error(errText(j)); return null; }
    if (j.config) setData((d) => (d ? { ...d, config: j.config as MailTaskConfig } : d));
    if (j.log) setData((d) => (d ? { ...d, log: j.log as MailLogEntry[] } : d));
    done?.(j);
    return j;
  };

  const ruleName = (r: MailRule) => t(r.name, r.name_en || r.name);
  const setBoxes = (boxes: string[]) => act("boxes", { op: "set_boxes", boxes }, (j) => {
    const prev = j.prev as string[];
    toast.undo(t("บันทึกกล่องที่ตรวจแล้ว", "Mailboxes saved"), () => { void act("boxes", { op: "set_boxes", boxes: prev }); });
  });
  const toggleRule = (r: MailRule) => act(`rule:${r.id}`, { op: "save_rule", rule: { ...r, enabled: !r.enabled } }, (j) => {
    toast.undo(r.enabled ? t(`ปิดกฎ "${ruleName(r)}" แล้ว`, `Turned off "${ruleName(r)}"`) : t(`เปิดกฎ "${ruleName(r)}" แล้ว`, `Turned on "${ruleName(r)}"`),
      () => { void act(`rule:${r.id}`, { op: "undo_save", id: r.id, prev: j.prev }); });
  });
  const trash = (r: MailRule) => act(`rule:${r.id}`, { op: "trash_rule", id: r.id }, () => {
    toast.undo(t(`ย้าย "${ruleName(r)}" ไปถังขยะแล้ว`, `Moved "${ruleName(r)}" to trash`), () => { void act(`rule:${r.id}`, { op: "restore_rule", id: r.id }); });
  });
  const removeTask = (e: MailLogEntry) => act(`log:${e.id}`, { op: "remove_task", task_id: e.task_id, message_id: e.id }, () => {
    toast.undo(t(`ลบงาน ${e.task_no} แล้ว`, `Deleted task ${e.task_no}`), () => { void act(`log:${e.id}`, { op: "restore_task", task_id: e.task_id, message_id: e.id }); });
  });
  const runNow = async () => {
    const j = await act("run", { op: "run" });
    if (!j) return;
    const r = j.result as RunResult;
    toast.success(t(`ตรวจแล้ว: อ่าน ${r.found} ฉบับ · ตรงกฎ ${r.matched} · งานใหม่ ${r.created} · รวมงานเดิม ${r.merged}`, `Checked: read ${r.found} · matched ${r.matched} · new tasks ${r.created} · merged ${r.merged}`));
    if (r.failed.length) toast.warning(r.failed.slice(0, 2).join(" · "));
    void load();
  };

  if (loadErr) return (
    <div className={`${card} text-center text-[13px] text-slate-600`}>
      {t("เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่", "Couldn't load. Try again.")}
      <div className="mt-2"><button type="button" className={btn} onClick={() => void load()}><Icon value="i:refresh" size={13} />{t("ลองใหม่", "Retry")}</button></div>
    </div>
  );
  if (!data) return <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-28 rounded-xl bg-slate-100 animate-pulse" />)}</div>;

  const { config, connections, runs } = data;
  const live = config.rules.filter((r) => !r.deleted_at);
  const trashed = config.rules.filter((r) => r.deleted_at);
  const typeLabel = (k: string) => data.task_types.find((x) => x.key === k)?.label ?? k;
  const otherBoxes = config.boxes.filter((b) => !connections.some((c) => c.email === b));

  return (
    <div className="space-y-3 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <p className="text-[13px] text-slate-600">{t("เมลจากแพลตฟอร์มที่ตรงกฎ → สร้างงานเตือนอัตโนมัติ (ระบบตรวจทุก 15 นาที · อ่านอย่างเดียว ไม่ลบ/ไม่ตอบเมล)", "Platform emails that match a rule become reminder tasks (checked every 15 minutes, read-only: never deletes or replies)")}</p>
        {canEdit && <button type="button" className={btn} disabled={!!busy} onClick={() => void runNow()}><Icon value="i:refresh" size={13} />{busy === "run" ? t("กำลังตรวจ…", "Checking…") : t("ตรวจตอนนี้", "Check now")}</button>}
      </div>

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        {/* 1) กล่องเมล */}
        <section className={card}>
          <h2 className="text-[14px] font-medium text-slate-800 mb-2">{t("1. กล่องเมลที่ให้ตรวจ", "1. Mailboxes to check")}</h2>
          {!data.gmail_configured && <p className="mb-2 rounded-lg bg-amber-50 px-2 py-1.5 text-[12px] text-amber-800">{t("ผู้ดูแลยังไม่ได้ตั้งค่าการเชื่อม Gmail ของระบบ", "Gmail connection isn't set up for this system yet")}</p>}
          {connections.length === 0 && <p className="text-[12px] text-slate-500">{t("ยังไม่มีกล่องที่เชื่อม — ใส่อีเมลด้านล่างแล้วกดเชื่อม", "No mailbox connected yet. Enter an email below and connect it.")}</p>}
          <ul className="space-y-1">
            {[...connections.map((c) => c.email), ...otherBoxes].map((email) => {
              const c = connections.find((x) => x.email === email);
              const on = config.boxes.includes(email);
              const run = runs[email];
              const broken = !c || !!c.last_error || (run && !run.ok);
              return (
                <li key={email} className="flex flex-wrap items-center gap-2 py-1 text-[13px]">
                  <label className="flex items-center gap-2 min-w-0 flex-1">
                    <input type="checkbox" checked={on} disabled={!canEdit || !!busy} onChange={() => void setBoxes(on ? config.boxes.filter((b) => b !== email) : [...config.boxes, email])} />
                    <span className="truncate">{email}</span>
                  </label>
                  {broken
                    ? <button type="button" className="text-[11px] rounded-full bg-red-50 px-2 py-0.5 text-red-700" title={run?.error || c?.last_error || ""} onClick={() => void startGmailConnect(email, PAGE)}>{c ? t("หลุด · เชื่อมใหม่", "Disconnected · reconnect") : t("ยังไม่เชื่อม · เชื่อม", "Not connected · connect")}</button>
                    : <span className="text-[11px] rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">{t("เชื่อมแล้ว", "Connected")}</span>}
                  {on && run && <span className="w-full pl-6 text-[11px] text-slate-400">{t("ตรวจล่าสุด", "Last check")} {fmt(run.at)} · {t("ตรงกฎ", "matched")} {run.matched}</span>}
                </li>
              );
            })}
          </ul>
          {canEdit && (
            <div className="mt-2 flex gap-2">
              <input value={newBox} onChange={(e) => setNewBox(e.target.value)} placeholder="shop@gmail.com" className="h-8 min-w-0 flex-1 rounded-lg border border-slate-200 px-2 text-[13px]" />
              <button type="button" className={btn} onClick={() => {
                const e = newBox.trim().toLowerCase();
                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { toast.warning(t("ใส่อีเมลให้ถูกรูปแบบ", "Enter a valid email")); return; }
                void startGmailConnect(e, PAGE).then((r) => { if (r.error) toast.error(r.error); });
                if (!config.boxes.includes(e)) void setBoxes([...config.boxes, e]);
                setNewBox("");
              }}><Icon value="i:plus" size={13} />{t("เพิ่ม + เข้าระบบ Google", "Add + sign in with Google")}</button>
            </div>
          )}
          <p className="mt-2 text-[11px] text-slate-400">{t("การเข้าระบบ Google ต้องทำเองโดยเจ้าของกล่อง · ขอสิทธิ์อ่านอย่างเดียว", "The mailbox owner signs in with Google themselves. Read-only access.")}</p>
        </section>

        {/* 2) กฎ */}
        <section className={card}>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[14px] font-medium text-slate-800">{t("2. กฎ (เมลแบบไหน → ทำอะไร)", "2. Rules (which email → what happens)")}</h2>
            {canEdit && <button type="button" className={btn} onClick={() => setEditing(newRule())}><Icon value="i:plus" size={13} />{t("กฎใหม่", "New rule")}</button>}
          </div>
          {live.length === 0 && <p className="text-[12px] text-slate-500">{t("ยังไม่มีกฎ — กด กฎใหม่", "No rules yet. Press New rule.")}</p>}
          <ul className="divide-y divide-slate-100">
            {live.map((r, i) => {
              const hits = data.log.filter((e) => e.rule_id === r.id).length;
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-[13px]">
                  <input type="checkbox" aria-label={t("เปิดใช้", "Enabled")} checked={r.enabled} disabled={!canEdit || !!busy} onChange={() => void toggleRule(r)} />
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(r)}>
                    <span className="font-medium text-slate-800">{ruleName(r)}</span>
                    <span className="ml-2 text-[11px] text-slate-500">{r.from_any.join(" · ") || t("ทุกผู้ส่ง", "any sender")} → {r.act.task ? typeLabel(r.act.task_type) : t("แจ้งเตือน", "notify")}{r.act.due_days != null ? ` · ${t("ครบใน", "due in")} ${r.act.due_days} ${t("วัน", "d")}` : ""}</span>
                  </button>
                  <span className="text-[11px] text-slate-400">{r.enabled ? t(`จับได้ ${hits}`, `${hits} caught`) : t("ปิดอยู่", "Off")}</span>
                  {canEdit && <span className="flex gap-0.5">
                    <button type="button" className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" disabled={i === 0 || !!busy} title={t("เลื่อนขึ้น (กฎบนตรวจก่อน)", "Move up (top rule checks first)")} onClick={() => void act("move", { op: "move_rule", id: r.id, dir: -1 })}><Icon value="i:chevron-up" size={13} /></button>
                    <button type="button" className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30" disabled={i === live.length - 1 || !!busy} title={t("เลื่อนลง", "Move down")} onClick={() => void act("move", { op: "move_rule", id: r.id, dir: 1 })}><Icon value="i:chevron-down" size={13} /></button>
                    <button type="button" className="p-1 text-slate-400 hover:text-red-600" title={t("ลบ (ไปถังขยะ)", "Delete (to trash)")} onClick={() => void trash(r)}><Icon value="i:trash" size={13} /></button>
                  </span>}
                </li>
              );
            })}
          </ul>
          {trashed.length > 0 && (
            <div className="mt-2 border-t border-slate-100 pt-2">
              <button type="button" className="text-[12px] text-slate-500 hover:text-slate-800" onClick={() => setShowTrash((v) => !v)}><Icon value="i:trash" size={12} /> {t(`ถังขยะ (${trashed.length})`, `Trash (${trashed.length})`)}</button>
              {showTrash && trashed.map((r) => (
                <div key={r.id} className="flex items-center gap-2 py-1 text-[12px] text-slate-500">
                  <span className="flex-1 truncate line-through">{ruleName(r)}</span>
                  {canEdit && <><button type="button" className="text-violet-700 hover:underline" onClick={() => void act(`rule:${r.id}`, { op: "restore_rule", id: r.id })}>{t("กู้คืน", "Restore")}</button>
                    <button type="button" className="text-red-600 hover:underline" onClick={() => setPurge(r)}>{t("ลบถาวร", "Delete for good")}</button></>}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 3) เมลที่จับได้ */}
      <section className={card}>
        <h2 className="text-[14px] font-medium text-slate-800 mb-2">{t("3. เมลที่ระบบจับได้ล่าสุด", "3. Recently caught emails")}</h2>
        {data.log.length === 0
          ? <p className="text-[12px] text-slate-500">{t("ยังไม่มีเมลที่ตรงกฎ — เปิดกฎแล้วระบบจะเริ่มจับเมลใหม่ที่เข้ามา", "No matching emails yet. Turn on a rule and new emails will be caught.")}</p>
          : <ul className="divide-y divide-slate-100">
            {data.log.map((e) => (
              <li key={`${e.box}:${e.id}`} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5 text-[12px]">
                <span className="w-24 shrink-0 text-slate-400">{fmt(e.at)}</span>
                <span className="min-w-0 flex-1 truncate text-slate-700" title={e.from}>{e.subject || t("(ไม่มีหัวเรื่อง)", "(no subject)")}</span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{e.rule_name}</span>
                {e.skus.map((s) => <span key={s} className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-700">{s}</span>)}
                {e.error ? <span className="text-red-600" title={e.error}>{t("สร้างงานไม่สำเร็จ", "Task failed")}</span>
                  : e.task_id ? <a href={`/tasks?task=${e.task_id}`} className={`text-violet-700 hover:underline ${e.removed ? "line-through opacity-60" : ""}`}>{e.merged ? t(`รวมกับ ${e.task_no}`, `Merged into ${e.task_no}`) : e.task_no}</a>
                    : <span className="text-slate-500">{t("แจ้งเตือนแล้ว", "Notified")}</span>}
                <a href={`https://mail.google.com/mail/u/${encodeURIComponent(e.box)}/#all/${encodeURIComponent(e.id)}`} target="_blank" rel="noreferrer" className="text-slate-500 hover:text-slate-800" title={t("เปิดเมลต้นฉบับ", "Open original email")}><Icon value="i:mail" size={13} /></a>
                {canDelete && e.task_id && !e.merged && (e.removed
                  ? <button type="button" className="text-violet-700 hover:underline" disabled={!!busy} onClick={() => void act(`log:${e.id}`, { op: "restore_task", task_id: e.task_id, message_id: e.id })}>{t("กู้งาน", "Restore task")}</button>
                  : <button type="button" className="text-slate-400 hover:text-red-600" disabled={!!busy} title={t("ลบงานนี้ (สร้างผิด)", "Delete this task (made by mistake)")} onClick={() => void removeTask(e)}><Icon value="i:trash" size={13} /></button>)}
              </li>
            ))}
          </ul>}
      </section>

      {editing && <RuleEditor rule={editing} data={data} onClose={() => setEditing(null)} onSaved={(cfg, prev, rule) => {
        setData((d) => (d ? { ...d, config: cfg } : d));
        setEditing(null);
        toast.undo(t(`บันทึกกฎ "${ruleName(rule)}" แล้ว`, `Saved "${ruleName(rule)}"`), () => { void act(`rule:${rule.id}`, { op: "undo_save", id: rule.id, prev }); });
        void load();
      }} />}
      <ConfirmDialog open={!!purge} onClose={() => setPurge(null)} variant="danger"
        title={t("ลบกฎถาวร?", "Delete rule for good?")}
        message={t(`กฎ "${purge ? ruleName(purge) : ""}" จะหายไปและกู้คืนไม่ได้ (งานที่เคยสร้างไว้ไม่หาย)`, `"${purge ? ruleName(purge) : ""}" will be gone and can't be restored (tasks it made stay).`)}
        confirmText={t("ลบถาวร", "Delete for good")}
        onConfirm={() => { const r = purge; setPurge(null); if (r) void act(`rule:${r.id}`, { op: "purge_rule", id: r.id }); }} />
    </div>
  );
}

function useTL() {
  const t = useT();
  const { lang } = useLang();
  return { t, lang };
}

function newRule(): MailRule {
  return {
    id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: "", name_en: "", enabled: true, boxes: [],
    from_any: ["shopee", "lazada", "tiktok"], words_any: [], words_none: [],
    act: { task: true, task_type: "other", assignee_ids: [], due_days: 3, priority: "normal", title_tpl: DEFAULT_TITLE_TPL, notify_ids: [], merge_days: 14 },
    owner_id: null, updated_at: "", deleted_at: null,
  };
}

function RuleEditor({ rule, data, onClose, onSaved }: { rule: MailRule; data: Data; onClose: () => void; onSaved: (cfg: MailTaskConfig, prev: MailRule | null, rule: MailRule) => void }) {
  const { t, lang } = useTL();
  const toast = useToast();
  const [r, setR] = useState<MailRule>(rule);
  const [txt, setTxt] = useState({ from: rule.from_any.join(", "), any: rule.words_any.join(", "), none: rule.words_none.join(", ") });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [dry, setDry] = useState<RunResult | null>(null);
  const [dryBusy, setDryBusy] = useState(false);
  const isNew = !data.config.rules.some((x) => x.id === rule.id);
  const set = (p: Partial<MailRule>) => { setR((x) => ({ ...x, ...p })); setErr(""); };
  const setAct = (p: Partial<MailRule["act"]>) => { setR((x) => ({ ...x, act: { ...x.act, ...p } })); setErr(""); };
  const built = useMemo<MailRule>(() => ({ ...r, from_any: splitWords(txt.from), words_any: splitWords(txt.any), words_none: splitWords(txt.none) }), [r, txt]);
  const dirty = JSON.stringify(built) !== JSON.stringify(rule);
  const users = (ids: string[]): UserPickerValue[] => ids.map((id) => ({ id, name: data.users[id] ?? id } as UserPickerValue));
  const boxes = [...new Set([...data.connections.map((c) => c.email), ...data.config.boxes])];
  const field = "w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[13px]";
  const lbl = "block text-[12px] text-slate-600 mb-1 mt-3";

  const save = async () => {
    if (!built.name.trim()) { setErr(t("ตั้งชื่อกฎก่อน", "Name the rule first")); return; }
    if (!built.words_any.length) { setErr(t("ใส่คำในหัวเรื่อง/เนื้อเมลอย่างน้อย 1 คำ", "Add at least one subject/body word")); return; }
    setSaving(true);
    const { ok, j } = await post({ op: "save_rule", rule: built });
    setSaving(false);
    if (!ok) { setErr((lang === "en" ? j.error_en || j.error : j.error) || t("บันทึกไม่สำเร็จ", "Couldn't save")); return; }
    onSaved(j.config, j.prev ?? null, j.rule);
  };
  const tryRule = async () => {
    if (!built.words_any.length) { setErr(t("ใส่คำในหัวเรื่อง/เนื้อเมลอย่างน้อย 1 คำ", "Add at least one subject/body word")); return; }
    setDryBusy(true); setDry(null);
    const { ok, j } = await post({ op: "dry_run", rule: built, days: 30 });
    setDryBusy(false);
    if (!ok) { toast.error((lang === "en" ? j.error_en || j.error : j.error) || t("ลองไม่สำเร็จ", "Test failed")); return; }
    setDry(j.result as RunResult);
  };

  return (
    <ERPModal open onClose={onClose} size="lg" hasUnsavedChanges={dirty}
      title={isNew ? t("กฎใหม่: อีเมลเป็นงาน", "New rule: email to task") : t("แก้กฎ", "Edit rule")}
      footer={<div className="flex flex-wrap items-center justify-between gap-2 w-full">
        <button type="button" className={btn} disabled={dryBusy} onClick={() => void tryRule()}><Icon value="i:player-play" size={13} />{dryBusy ? t("กำลังลอง…", "Testing…") : t("ลองกับเมล 30 วันก่อน", "Test on last 30 days")}</button>
        <div className="flex gap-2">
          <button type="button" className={btn} onClick={onClose}>{t("ยกเลิก", "Cancel")}</button>
          <button type="button" className="h-8 px-4 rounded-lg bg-violet-600 text-white text-[12px] hover:bg-violet-700 disabled:opacity-50" disabled={saving} onClick={() => void save()}>{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
        </div>
      </div>}>
      <div className="text-[13px]">
        <div className="grid gap-2 sm:grid-cols-2">
          <div><label className={lbl}>{t("ชื่อกฎ", "Rule name")}</label><input className={field} value={r.name} onChange={(e) => set({ name: e.target.value })} placeholder={t("หมวดหมู่สินค้าไม่ถูกต้อง", "Wrong product category")} /></div>
          <div><label className={lbl}>{t("ชื่ออังกฤษ", "English name")}</label><input className={field} value={r.name_en} onChange={(e) => set({ name_en: e.target.value })} placeholder="Wrong product category" /></div>
        </div>
        <label className="mt-3 flex items-center gap-2"><input type="checkbox" checked={r.enabled} onChange={(e) => set({ enabled: e.target.checked })} />{t("เปิดใช้กฎนี้", "Rule is on")}</label>

        <h3 className="mt-4 text-[13px] font-medium text-slate-800">{t("เมลแบบไหน", "Which emails")}</h3>
        <label className={lbl}>{t("เมลจาก (ผู้ส่งมีคำใดคำหนึ่ง · คั่นด้วย ,) — ว่าง = ใครก็ได้", "From (sender contains any of, comma separated). Empty = anyone")}</label>
        <input className={field} value={txt.from} onChange={(e) => setTxt((x) => ({ ...x, from: e.target.value }))} placeholder="shopee, lazada, tiktok" />
        <label className={lbl}>{t("หัวเรื่อง/เนื้อเมล มีคำใดคำหนึ่ง (บังคับ)", "Subject or body contains any of (required)")}</label>
        <textarea className={field} rows={2} value={txt.any} onChange={(e) => setTxt((x) => ({ ...x, any: e.target.value }))} placeholder={t("หมวดหมู่ไม่ถูกต้อง, wrong category", "wrong category, หมวดหมู่ไม่ถูกต้อง")} />
        <label className={lbl}>{t("ยกเว้นถ้ามีคำ", "Skip if it contains")}</label>
        <input className={field} value={txt.none} onChange={(e) => setTxt((x) => ({ ...x, none: e.target.value }))} placeholder={t("โปรโมชั่น", "promotion")} />
        {boxes.length > 1 && <div className="mt-3"><Choice use="few" label={t("ใช้กับกล่อง", "Mailboxes")} note={t("ไม่เลือก = ทุกกล่องที่ติ๊กไว้", "None = every ticked mailbox")} options={boxes.map((b) => ({ key: b, label: b }))} values={r.boxes} onChange={(v) => set({ boxes: v })} /></div>}

        <h3 className="mt-4 text-[13px] font-medium text-slate-800">{t("ทำอะไร", "What happens")}</h3>
        <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={r.act.task} onChange={(e) => setAct({ task: e.target.checked })} />{t("สร้างงาน", "Create a task")}</label>
        {r.act.task && <div className="ml-6 grid gap-2 sm:grid-cols-2">
          <div><label className={lbl}>{t("ประเภทงาน", "Job type")}</label>
            <select className={field} value={r.act.task_type} onChange={(e) => setAct({ task_type: e.target.value })}>
              {data.task_types.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select></div>
          <div><label className={lbl}>{t("ครบกำหนดใน (วัน) — ว่าง = ไม่ตั้ง", "Due in (days). Empty = none")}</label>
            <input type="number" min={0} max={365} className={field} value={r.act.due_days ?? ""} onChange={(e) => setAct({ due_days: e.target.value === "" ? null : Number(e.target.value) })} /></div>
          <div className="sm:col-span-2"><Choice use="one" label={t("ความสำคัญ", "Priority")} value={r.act.priority} onChange={(k) => setAct({ priority: k as MailPriority })}
            options={[{ key: "low", label: "ต่ำ", label_en: "Low" }, { key: "normal", label: "ปกติ", label_en: "Normal" }, { key: "high", label: "สำคัญ", label_en: "High" }, { key: "urgent", label: "ด่วน", label_en: "Urgent" }]} /></div>
          <div className="sm:col-span-2"><label className={lbl}>{t("ผู้รับผิดชอบ", "Assignees")}</label>
            <MultiUserPicker value={users(r.act.assignee_ids)} onChange={(v) => setAct({ assignee_ids: v.map((u) => u.id) })} disableCreate /></div>
          <div className="sm:col-span-2"><label className={lbl}>{t("ชื่องาน — ใช้ {platform} {subject} {sku} ได้", "Task title — you can use {platform} {subject} {sku}")}</label>
            <input className={field} value={r.act.title_tpl} onChange={(e) => setAct({ title_tpl: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={lbl}>{t("เมลเรื่องเดิมซ้ำภายใน (วัน) = เพิ่มโน้ตในงานเดิม · 0 = สร้างใหม่ทุกฉบับ", "Repeat email on the same subject within (days) = add a note to the existing task. 0 = always new")}</label>
            <input type="number" min={0} max={90} className={field} value={r.act.merge_days} onChange={(e) => setAct({ merge_days: Number(e.target.value) || 0 })} /></div>
        </div>}
        <label className={lbl}>{t("แจ้งกระดิ่งเพิ่ม (นอกจากผู้รับผิดชอบ)", "Also notify (besides assignees)")}</label>
        <MultiUserPicker value={users(r.act.notify_ids)} onChange={(v) => setAct({ notify_ids: v.map((u) => u.id) })} disableCreate />
        <p className="mt-2 text-[11px] text-slate-500">{t("ถ้าเมลมีรหัสสินค้าที่อยู่ใน ERP ระบบผูก SKU กับงานให้เอง · งานมีลิงก์กลับไปเมลต้นฉบับ", "If the email names a product code in the ERP, the SKU is linked to the task. Every task links back to the email.")}</p>

        {err && <p className="mt-3 text-[12px] text-red-600">{err}</p>}
        {dry && <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-2">
          <p className="text-[12px] text-slate-700">{t(`ลองกับเมล 30 วัน: อ่าน ${dry.found} ฉบับ · จะสร้างงาน ${dry.matched} งาน (ยังไม่สร้างจริง)`, `Test on 30 days: read ${dry.found} · would make ${dry.matched} tasks (none made)`)}</p>
          {dry.failed.length > 0 && <p className="text-[11px] text-red-600">{dry.failed.slice(0, 2).join(" · ")}</p>}
          <ul className="mt-1 max-h-48 overflow-auto">
            {(dry.hits ?? []).slice(0, 50).map((h) => (
              <li key={`${h.box}:${h.id}`} className="flex gap-2 py-0.5 text-[11px]">
                <span className="w-20 shrink-0 text-slate-400">{fmt(h.at)}</span>
                <a href={h.link} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-slate-700 hover:underline">{h.subject}</a>
                {h.skus.map((s) => <span key={s} className="text-violet-700">{s}</span>)}
              </li>
            ))}
          </ul>
        </div>}
      </div>
    </ERPModal>
  );
}
