"use client";
/**
 * ป๊อป "บอทไลน์รับของ" — ตั้งค่าได้ทุกอย่าง (เจ้าของเลือก 2026-12-19 · คำเรียกแบบ A ไม่บังคับ · ข้อเสนอ 1-6)
 *   แท็บ: กลุ่มไลน์ · คำที่บอทอ่าน · ขั้นตอน · ข้อความตอบ · ลองพิมพ์ · ประวัติ
 *   ค่าตั้ง/ตรวจ/ตัวแปร = lib/online-receive-line-settings · บันทึก/ลองพิมพ์ = /api/online-stock/receive (แอดมิน)
 *   ใช้ของกลาง: ERPModal · ScrollTabs · LineGroupSetup · ToneChip · toast · DateInput (วันหยุดพิเศษ) · ทำเอง: ช่องชิปคำ (ไม่มีของกลางแบบพิมพ์คำอิสระ)
 *   👀 แท็บลองพิมพ์ มีพรีวิวหน้าเล็ก “จัดการ ›” (ตัวจริง app/a/orl-view โหมด preview · สลับสถานะ · สินค้าจริงที่รอ QC อ่านอย่างเดียว) + ส่งลิงก์ทดลองเข้ากลุ่มจริง (เจ้าของเลือก 2026-12-20 แบบ A + ข้อเสนอ 1-3)
 *   ⏰ หมวดเวลา ในแท็บขั้นตอน (เจ้าของเลือก 2026-12-20 + ข้อเสนอ 1-5): ยกเลิกในไลน์ · ลิงก์หน้าเล็กใช้ได้นาน · แท็บรับแล้วย้อนหลัง · ช่วงเวลาที่บอทตอบ (วัน · วันหยุดพิเศษ · นอกเวลา · หัวหน้าใช้นอกเวลาได้)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { OrlMiniPage, type OrlMiniPreview } from "@/app/a/orl-view";
import type { OrlMiniView } from "@/lib/online-receive-line-mini";
import type { OrlPreview } from "@/lib/online-receive-line-server";
import { ScrollTabs } from "@/components/scroll-tabs";
import { LineGroupSetup } from "@/components/line-group-setup";
import { ToneChip } from "@/components/tone-chip";
import { Icon } from "@/components/icon";
import { LoadingState, ErrorState } from "@/components/state-views";
import { formatDate } from "@/lib/date";
import { DateInput } from "@/components/date-input";
import {
  ORL_DEFAULTS, ORL_DEFAULT_MSGS, ORL_MSG_LABEL, ORL_DAY_LABEL, ORL_LINK_MINUTE_OPTS, ORL_RECENT_DAY_OPTS, cleanOrlSettings, fillMsg, orlHoursLabel, orlOpenAt, orlOffHoursText, validateOrlSettings,
  type OrlMsgKey, type OrlSettings,
} from "@/lib/online-receive-line-settings";

type Tab = "group" | "words" | "steps" | "msgs" | "test" | "history";
type WordKey = "triggers" | "trial_words" | "good_words" | "bad_words" | "units" | "undo_words" | "filler_words" | "edit_words" | "move_words";
type LogRow = { created_at: string; sender_name: string | null; text: string | null; is_trial: boolean; outcome: string; detail: string | null };
type Hist = { at: string; by: string | null; settings: OrlSettings };
type TestOut = { lines: { tone: "ok" | "warn" | "info" | "stop"; th: string; en: string }[]; reply: string | null; errors: { th: string; en: string }[]; preview?: OrlPreview | null };
type PvState = "ok" | "trial" | "exp" | "link" | "done";

const OUTCOME: Record<string, [string, string, "success" | "warning" | "neutral" | "danger" | "info"]> = {
  no_trigger: ["ไม่มีคำเรียก — ไม่ตอบ", "No trigger — silent", "neutral"],
  chat: ["ไม่ใช่ข้อความรับของ — ไม่ตอบ", "Not a receiving message — silent", "neutral"],
  no_qty_silent: ["ลืมจำนวน (ปิดเตือน) — ไม่ตอบ", "Missing qty (reminder off)", "neutral"],
  no_qty: ["ลืมจำนวน — บอกให้ใส่", "Missing qty — asked", "warning"],
  trial_help: ["ทดลองอ่านไม่ออก", "Trial unreadable", "warning"],
  not_linked: ["ยังไม่ผูกไลน์", "LINE not linked", "danger"],
  no_perm: ["ไม่มีสิทธิ์", "No permission", "danger"],
  not_found: ["ไม่เจอสินค้า", "Not found", "warning"],
  guess: ["เสนอตัวใกล้เคียง", "Suggested matches", "info"],
  pick: ["ให้เลือก", "Asked to pick", "info"],
  confirm: ["ถามใช่ตัวนี้ไหม", "Asked to confirm", "info"],
  over: ["กรอกเกิน", "Over quantity", "warning"],
  ask_sale: ["ถามเปิดขาย", "Asked to sell", "info"],
  link: ["ส่งลิงก์จัดการ", "Sent manage link", "info"],
  saved: ["บันทึกแล้ว", "Saved", "success"],
  undo: ["ย้อนแล้ว", "Undone", "neutral"],
  undo_pick: ["ให้เลือกใบที่จะย้อน", "Asked which to undo", "info"],
  renew: ["ขอลิงก์ใหม่", "Renewed link", "info"],
  off_hours: ["นอกเวลา — ตอบข้อความนอกเวลา", "Outside hours — replied", "warning"],
  off_hours_silent: ["นอกเวลา — ไม่ตอบ", "Outside hours — silent", "neutral"],
  error: ["ผิดพลาด", "Error", "danger"],
};

/** ช่องชิปคำ: พิมพ์แล้ว Enter / จุลภาค เพื่อเพิ่ม · กด ✕ เพื่อลบ */
function WordChips({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const add = () => {
    const parts = draft.split(/[,，]/).map((x) => x.trim().replace(/\s+/g, " ").slice(0, 20)).filter(Boolean);
    if (parts.length) onChange([...new Set([...value, ...parts])].slice(0, 30));
    setDraft("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5">
      {value.map((w) => (
        <span key={w} className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-700">
          {w}
          <button type="button" onClick={() => onChange(value.filter((x) => x !== w))} aria-label={t(`ลบ ${w}`, `Remove ${w}`)} className="text-slate-400 hover:text-red-600"><Icon value="i:x" size={12} /></button>
        </span>
      ))}
      <input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1)); }}
        placeholder={placeholder} className="min-w-[90px] flex-1 h-7 text-xs outline-none bg-transparent" />
    </div>
  );
}

/** initialTab = แท็บที่เปิดก่อน (หน้า QC เปิดที่ "ลองพิมพ์") · คนไม่มีสิทธิ์แก้ (ไม่ใช่แอดมิน) = ดูอย่างเดียว — ซ่อนกลุ่มไลน์/ลองพิมพ์/บันทึก */
export function OrlBotSettings({ onClose, initialTab = "words" }: { onClose: () => void; initialTab?: Tab }) {
  const t = useT();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [canEdit, setCanEdit] = useState(true);
  const [saved, setSaved] = useState<OrlSettings | null>(null);
  const [form, setForm] = useState<OrlSettings>(ORL_DEFAULTS);
  const [history, setHistory] = useState<Hist[]>([]);
  const [log, setLog] = useState<LogRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testText, setTestText] = useState("ทดลอง TTM131 ดำ 100 ใบ");
  const [testOut, setTestOut] = useState<TestOut | null>(null);
  const [testing, setTesting] = useState(false);
  const [pvState, setPvState] = useState<PvState>("ok");
  const [askSend, setAskSend] = useState(false);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch("/api/online-stock/receive?bot=1");
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
      const cur = cleanOrlSettings(j.current);
      setSaved(cur); setForm(cur); setHistory(j.history ?? []); setLog(j.log ?? []);
      if (j.canEdit === false) { setCanEdit(false); setTab((k) => (k === "group" || k === "test" ? "words" : k)); }
    } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const dirty = !!saved && JSON.stringify(saved) !== JSON.stringify(form);
  const errors = useMemo(() => validateOrlSettings(form), [form]);
  const set = <K extends keyof OrlSettings>(k: K, v: OrlSettings[K]) => setForm((f) => ({ ...f, [k]: v }));
  const setMsg = (k: OrlMsgKey, v: string) => setForm((f) => ({ ...f, msgs: { ...f.msgs, [k]: v } }));

  const post = async (payload: Record<string, unknown>) => {
    const r = await apiFetch("/api/online-stock/receive", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error ?? `HTTP ${r.status}`);
    return j;
  };
  const save = async (next: OrlSettings = form, note?: string) => {
    if (validateOrlSettings(next).length) { toast.warning(t("ยังบันทึกไม่ได้ — แก้ช่องที่เตือนก่อน", "Fix the warnings before saving")); return; }
    const before = saved;
    setSaving(true);
    try {
      const j = await post({ action: "bot_save", settings: next });
      const cur = cleanOrlSettings(j.current);
      setSaved(cur); setForm(cur); setHistory(j.history ?? []);
      const msg = note ?? t("บันทึกค่าตั้งบอทแล้ว", "Bot settings saved");
      if (before) toast.undo(msg, () => void save(before, t("ย้อนค่าตั้งแล้ว", "Settings restored")), { ms: 10000 }); else toast.success(msg);
    } catch (e) { toast.error(t("บันทึกไม่สำเร็จ", "Couldn't save"), { details: e }); }
    finally { setSaving(false); }
  };
  const runTest = async () => {
    setTesting(true);
    try { setTestOut(await post({ action: "bot_test", text: testText, settings: form }) as TestOut); }
    catch (e) { toast.error(t("ลองไม่สำเร็จ", "Couldn't test"), { details: e }); }
    finally { setTesting(false); }
  };

  // 👀 พรีวิวหน้าเล็ก: เปิดแท็บลองพิมพ์ครั้งแรก = ลองข้อความตัวอย่างให้เลย (เห็นหน้าเล็กทันที)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (tab === "test" && canEdit && saved && !testOut && !testing && testText.trim()) void runTest(); }, [tab, canEdit, saved]);
  const sendTrialLink = async () => {
    setSending(true);
    try { await post({ action: "bot_preview_send", text: testText, settings: form }); toast.success(t("ส่งลิงก์ทดลองเข้ากลุ่มแล้ว — กด “จัดการ ›” ในไลน์ได้เลย", "Trial link sent — tap “Manage ›” in LINE")); setAskSend(false); }
    catch (e) { toast.error(t("ส่งไม่สำเร็จ", "Couldn't send"), { details: e }); }
    finally { setSending(false); }
  };
  const pvData = useMemo((): OrlMiniPreview | null => {
    const p = testOut?.preview;
    if (!p) return null;
    if (pvState === "link") return { view: null, gate: "not_linked" };
    const first = p.candidates[0];
    const view: OrlMiniView = {
      sid: "preview", step: p.good || p.bad.length ? (p.confident ? "confirm_qc" : "pick") : "need_qty", is_trial: p.trial || pvState === "trial",
      sender: null, me: t("คุณ (ตัวอย่าง)", "You (sample)"),
      candidates: p.candidates.map((c) => ({ mo_id: c.mo_id, mo_no: c.mo_no, code: c.code, name: c.name, waiting: c.waiting, image: c.image, sample: !!c.sample })),
      mo_id: p.confident && first ? first.mo_id : null, good: p.good, bad: p.bad, attachments: 0, can: { receive: true, sell: true },
      expired: pvState === "exp", undo_until: null, online: p.online,
    };
    const done = pvState === "done" && first
      ? { summary: fillMsg(form.msgs.done_presale, { รหัส: first.code, ดี: p.good || 1 }), sent: "yes" as const, undo_until: new Date(Date.now() + form.undo_minutes * 60_000).toISOString() }
      : null;
    return { view, done };
  }, [testOut, pvState, form.msgs.done_presale, form.undo_minutes, t]);
  const PV_STATES: { k: PvState; th: string; en: string }[] = [
    { k: "ok", th: "ปกติ", en: "Normal" }, { k: "trial", th: "โหมดทดลอง", en: "Trial" }, { k: "exp", th: "ลิงก์หมดเวลา", en: "Link expired" },
    { k: "link", th: "ยังไม่ผูกไลน์", en: "LINE not linked" }, { k: "done", th: "บันทึกแล้ว", en: "Saved" },
  ];

  const WORDS: { k: WordKey; th: string; en: string; hint: [string, string] }[] = [
    { k: "triggers", th: "คำเรียก", en: "Trigger words", hint: ["ใช้เมื่อเปิด “บังคับขึ้นต้นคำเรียก” เช่น “รับ TTM131 เข้า 50”", "Used when “require trigger” is on, e.g. “รับ TTM131 in 50”"] },
    { k: "trial_words", th: "คำโหมดทดลอง", en: "Trial words", hint: ["ขึ้นต้นคำนี้ = ทุกขั้นเหมือนจริง แต่ไม่แตะสต็อก", "Starting with this = full flow, no stock change"] },
    { k: "good_words", th: "คำบอกจำนวนของดี", en: "Good-quantity words", hint: ["คำ + ตัวเลข เช่น “เข้า 50” “รับงาน 50”", "Word + number, e.g. “เข้า 50”"] },
    { k: "bad_words", th: "คำบอกของเสีย", en: "Defect words", hint: ["คำ + ตัวเลข + สาเหตุ เช่น “เสีย 1 ด้ายหลุด”", "Word + number + reason, e.g. “เสีย 1 loose thread”"] },
    { k: "units", th: "หน่วย", en: "Units", hint: ["ตัวเลข + หน่วย = จำนวนของดี เช่น “100 ใบ”", "Number + unit = good quantity, e.g. “100 ใบ”"] },
    { k: "undo_words", th: "คำยกเลิก", en: "Undo words", hint: ["พิมพ์คำนี้คำเดียว = ย้อนใบล่าสุดของตัวเอง", "Typing just this word undoes your last receipt"] },
    { k: "edit_words", th: "คำแก้จำนวน", en: "Edit words", hint: ["คำ + รหัส + จำนวนรวมใหม่ เช่น “แก้ WK44 25” (ใบของตัวเองที่ยังแก้ได้)", "Word + code + new total, e.g. “แก้ WK44 25”"] },
    { k: "move_words", th: "คำย้ายรหัส", en: "Move words", hint: ["ใส่รหัสผิด: คำ + รหัสเดิม + รหัสที่ถูก เช่น “ย้าย WK44 WK45”", "Wrong code: word + old + correct, e.g. “ย้าย WK44 WK45”"] },
    { k: "filler_words", th: "คำที่ตัดทิ้งก่อนค้นสินค้า", en: "Ignored words", hint: ["คำพูดทั่วไปที่ไม่ใช่ชื่อสินค้า เช่น ค่ะ ครับ", "Filler words that aren't product names"] },
  ];

  const tabs = [
    ...(canEdit ? [{ key: "group", label: t("กลุ่มไลน์", "LINE group"), icon: "i:users" }] : []),
    { key: "words", label: t("คำที่บอทอ่าน", "Words"), icon: "i:abc" },
    { key: "steps", label: t("ขั้นตอน", "Steps"), icon: "i:list-check" },
    { key: "msgs", label: t("ข้อความตอบ", "Replies"), icon: "i:message-circle" },
    ...(canEdit ? [{ key: "test", label: t("ลองพิมพ์", "Try it"), icon: "i:flask" }] : []),
    { key: "history", label: t("ประวัติ", "History"), icon: "i:history" },
  ];

  const toggle = (k: "require_trigger" | "confirm_item" | "ask_sale" | "suggest_near" | "over_button" | "ask_qty" | "bare_number" | "trial_no_perm", th: string, en: string, sub?: [string, string]) => (
    <label className="flex items-start gap-2 py-2 border-t border-slate-100 first:border-t-0 text-sm">
      <input type="checkbox" checked={form[k]} onChange={(e) => set(k, e.target.checked)} className="mt-0.5" />
      <span>{t(th, en)}{sub && <span className="block text-xs text-slate-500">{t(sub[0], sub[1])}</span>}</span>
    </label>
  );
  const numSel = (k: "suggest_max" | "sample_count" | "undo_minutes", opts: number[]) => (
    <select value={form[k]} onChange={(e) => set(k, Number(e.target.value))} className="h-8 border border-slate-200 rounded-md px-2 text-sm">
      {opts.map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );

  const minLabel = (n: number) => (n >= 1440 ? t("ทั้งวัน (24 ชม.)", "All day (24 h)") : n >= 60 ? t(`${n / 60} ชั่วโมง`, `${n / 60} h`) : t(`${n} นาที`, `${n} min`));
  const linkOpts = [...new Set([...ORL_LINK_MINUTE_OPTS, form.link_minutes])].sort((a, b) => a - b);
  const dayOpts = [...new Set([...ORL_RECENT_DAY_OPTS, form.recent_days])].sort((a, b) => a - b);
  const openNow = orlOpenAt(form);
  const row = "flex items-center gap-2 py-2 border-t border-slate-100 first:border-t-0 text-sm flex-wrap";
  // ⏰ หมวดเวลา (ใต้ขั้นตอน)
  const timeSection = (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-1">
      <div className="py-2 text-sm font-medium text-slate-800">{t("เวลาและช่วงเวลา", "Time and hours")}</div>
      <div className={row}>{t("พนักงานแก้/ย้อนในไลน์ได้", "Staff can edit/undo in LINE")}
        <select value={form.edit_scope} onChange={(e) => set("edit_scope", e.target.value === "minutes" ? "minutes" : "day")} className="h-8 border border-slate-200 rounded-md px-2 text-sm">
          <option value="day">{t("ถึงเที่ยงคืนวันที่รับ", "Until midnight of that day")}</option>
          <option value="minutes">{t("ตามนาทีที่ตั้ง", "For set minutes")}</option>
        </select>
        {form.edit_scope === "minutes" && <>{numSel("undo_minutes", [1, 3, 5, 10, 15, 30, 60, 120])} {t("นาที", "min")}</>}
        <span className="basis-full text-xs text-slate-500">{t("เพิ่ม / ลด / เปลี่ยนรหัส / ย้อนทั้งใบ — เฉพาะคนที่ลงรายการ · เลยเวลา = หัวหน้าแก้ที่แท็บ “รับแล้ว” · พิมพ์คำยกเลิกแล้วมีหลายใบ → บอทให้กดเลือกใบที่จะย้อน", "Add / reduce / change code / undo — only the person who entered it · after that, a lead edits in the Received tab · undo with several receipts → the bot asks which one")}</span></div>
      <div className={row}>{t("ลิงก์หน้าเล็กใช้ได้นาน", "Mini page link lasts")}
        <select value={form.link_minutes} onChange={(e) => set("link_minutes", Number(e.target.value))} className="h-8 border border-slate-200 rounded-md px-2 text-sm">
          {linkOpts.map((n) => <option key={n} value={n}>{minLabel(n)}</option>)}
        </select>
        <span className="basis-full text-xs text-slate-500">{form.link_minutes < form.undo_minutes ? t(`สั้นกว่าเวลายกเลิก — ระบบใช้ ${form.undo_minutes} นาทีแทน`, `Shorter than the undo window — ${form.undo_minutes} min is used`) : t("หมดเวลาแล้ว ในหน้าเล็กมีปุ่ม “ขอลิงก์ใหม่”", "When it expires, the mini page shows “Get a new link”")}</span></div>
      <div className={row}>{t("แท็บ “รับแล้ว” ดูและย้อนได้ย้อนหลัง", "“Received” tab looks back")}
        <select value={form.recent_days} onChange={(e) => set("recent_days", Number(e.target.value))} className="h-8 border border-slate-200 rounded-md px-2 text-sm">
          {dayOpts.map((n) => <option key={n} value={n}>{n}</option>)}
        </select> {t("วัน", "days")}</div>
      <label className={row + " cursor-pointer"}>
        <input type="checkbox" checked={form.hours_on} onChange={(e) => set("hours_on", e.target.checked)} />
        <span className="flex-1">{t("จำกัดช่วงเวลาที่บอทตอบ", "Limit the hours the bot answers")}</span>
        {form.hours_on && <ToneChip tone={openNow ? "success" : "neutral"}>{openNow ? t("ตอนนี้: เปิดรับ", "Now: open") : t("ตอนนี้: นอกเวลา", "Now: closed")}</ToneChip>}
      </label>
      {form.hours_on && (
        <div className="pb-3 pl-6 space-y-2.5 text-sm">
          <div className="flex items-center gap-2 flex-wrap">{t("ตั้งแต่", "From")}
            <input type="time" value={form.hours_from} onChange={(e) => e.target.value && set("hours_from", e.target.value)} className="h-8 border border-slate-200 rounded-md px-2 text-sm" />
            {t("ถึง", "to")}
            <input type="time" value={form.hours_to} onChange={(e) => e.target.value && set("hours_to", e.target.value)} className="h-8 border border-slate-200 rounded-md px-2 text-sm" />
            {form.hours_from > form.hours_to && <span className="text-xs text-slate-500">{t("(ข้ามเที่ยงคืน)", "(past midnight)")}</span>}
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = form.hours_days.includes(d);
              return <button key={d} type="button" aria-pressed={on} onClick={() => set("hours_days", on ? form.hours_days.filter((x) => x !== d) : [...form.hours_days, d].sort((a, b) => a - b))}
                className={`h-8 min-w-[2.5rem] px-2 rounded-md border text-xs ${on ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>{t(ORL_DAY_LABEL[d].th, ORL_DAY_LABEL[d].en)}</button>;
            })}
          </div>
          <div>
            <div className="text-xs text-slate-600 mb-1">{t("วันหยุดพิเศษ (บอทไม่ตอบทั้งวัน)", "Special holidays (closed all day)")}</div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {form.holidays.map((d) => (
                <span key={d} className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 pl-2 pr-1 h-7 text-xs text-slate-700">
                  {formatDate(d)}
                  <button type="button" onClick={() => set("holidays", form.holidays.filter((x) => x !== d))} aria-label={t("ลบวันนี้", "Remove this day")} className="rounded-full p-0.5 hover:bg-slate-200"><Icon value="i:x" size={12} /></button>
                </span>
              ))}
              <div className="w-40"><DateInput key={form.holidays.join(",")} value="" onChange={(iso) => { if (iso && !form.holidays.includes(iso)) set("holidays", [...form.holidays, iso].sort()); }} placeholder={t("+ เพิ่มวันหยุด", "+ Add a holiday")} /></div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">{t("นอกเวลา:", "Outside hours:")}
            <select value={form.off_mode} onChange={(e) => set("off_mode", e.target.value === "silent" ? "silent" : "reply")} className="h-8 border border-slate-200 rounded-md px-2 text-sm">
              <option value="reply">{t("ตอบข้อความนอกเวลาทำการ", "Reply with the closed message")}</option>
              <option value="silent">{t("เงียบ ไม่ตอบ", "Stay silent")}</option>
            </select>
          </div>
          {form.off_mode === "reply" && (
            <div className="rounded-md bg-slate-50 border border-slate-200 px-2.5 py-2 text-xs text-slate-700 whitespace-pre-wrap">
              <span className="font-medium">{t("บอทจะตอบ:", "Bot replies:")}</span> {orlOffHoursText(form)}
              <button type="button" onClick={() => setTab("msgs")} className="ml-2 text-blue-600 hover:underline">{t("แก้ข้อความ (ไทย/อังกฤษ)", "Edit text (TH/EN)")}</button>
            </div>
          )}
          <label className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" checked={form.boss_anytime} onChange={(e) => set("boss_anytime", e.target.checked)} className="mt-0.5" />
            <span>{t("หัวหน้าและแอดมินใช้บอทนอกเวลาได้", "Leads and admins can use the bot anytime")}
              <span className="block text-xs text-slate-500">{t(`หัวหน้า = คนที่มีสิทธิ์ปรับสต็อก · พนักงานทั่วไปใช้ได้เฉพาะ ${orlHoursLabel(form, "th")}`, `Lead = has stock-adjust permission · others only ${orlHoursLabel(form, "en")}`)}</span></span>
          </label>
          <p className="text-xs text-slate-500">{t("พิมพ์คำยกเลิกได้ทุกเวลา · แชตทั่วไปในกลุ่มบอทยังเงียบเหมือนเดิม", "Undo works anytime · ordinary chat in the group stays ignored")}</p>
        </div>
      )}
    </div>
  );

  let body: React.ReactNode;
  if (err) body = <ErrorState title={t("โหลดค่าตั้งไม่สำเร็จ", "Couldn't load settings")} hint={err} onRetry={() => void load()} />;
  else if (!saved && tab !== "group") body = <LoadingState variant="list" rows={5} />;
  else if (tab === "group") {
    body = (
      <LineGroupSetup slot="online_receive" setupUrl="/api/online-stock/receive?setup=1" reloadKey={0} onOpenConsole={() => window.open("/admin/line", "_blank")}
        text={{
          purpose: t("รับของเข้าออนไลน์", "online receiving"),
          readyNote: t("พิมพ์รายการรับของในกลุ่มนี้ได้เลย บอทตอบด้วยปุ่ม (ไม่เสียโควตา) · คนพิมพ์ต้องผูกไลน์กับบัญชี ERP และมีสิทธิ์รับเข้า QC (เปิดขายต้องมีสิทธิ์ปรับสต๊อก)", "Type receipts in this group; the bot replies with buttons (no quota) · senders must link LINE to their ERP account and have QC receive permission (stock adjust to put on sale)"),
          pickHint: t("แนะนำกลุ่มที่ใช้รับของอย่างเดียว — ถ้าใช้กลุ่มเดียวกับระบบอื่น ให้เปิด “บังคับขึ้นต้นคำเรียก” ในแท็บคำที่บอทอ่าน", "Prefer a receiving-only group — if shared, turn on “require trigger” in the Words tab"),
          busyWarn: t("กลุ่มนี้ใช้กับระบบอื่นอยู่ — แนะนำเปิดบังคับคำเรียก", "This group is used by another system — consider requiring a trigger word"),
        }} />
    );
  } else if (tab === "words") {
    body = (
      <div className="space-y-3">
        <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-sm">
          <input type="checkbox" checked={form.require_trigger} onChange={(e) => set("require_trigger", e.target.checked)} className="mt-0.5" />
          <span>{t("บังคับขึ้นต้นคำเรียก", "Require a trigger word")}
            <span className="block text-xs text-slate-500">{form.require_trigger ? t("ข้อความที่ไม่ขึ้นต้นคำเรียก (หรือไม่แท็กบอท) บอทไม่ตอบ", "Messages without a trigger word (or tag) are ignored") : t("ปิดอยู่ — บอทอ่านทุกข้อความที่มีรหัสสินค้า + จำนวน", "Off — the bot reads every message with a product code + quantity")}</span></span>
        </label>
        <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-sm">
          <input type="checkbox" checked={form.mention_trigger} onChange={(e) => set("mention_trigger", e.target.checked)} className="mt-0.5" />
          <span>{t("แท็กบอทในไลน์ (@ชื่อบอท) = นับเป็นคำเรียก", "Tagging the bot in LINE (@bot) counts as a trigger")}
            <span className="block text-xs text-slate-500">{t("เช่น “@ลูก้า WK44 30” · ชื่อที่แท็กถูกตัดออกก่อนอ่านเสมอ", "e.g. “@Luca WK44 30” · the tagged name is always removed before reading")}</span></span>
        </label>
        {WORDS.map((w) => (
          <div key={w.k} className={w.k === "triggers" && !form.require_trigger ? "opacity-60" : ""}>
            <div className="text-xs font-medium text-slate-600 mb-1">{t(w.th, w.en)} <span className="font-normal text-slate-400">· {t(w.hint[0], w.hint[1])}</span></div>
            <WordChips value={form[w.k]} onChange={(v) => set(w.k, v)} placeholder={t("พิมพ์คำแล้วกด Enter", "Type a word, press Enter")} />
          </div>
        ))}
      </div>
    );
  } else if (tab === "steps") {
    body = (
      <div className="rounded-lg border border-slate-200 bg-white px-3 py-1">
        <div className="py-2 text-sm">
          <div className="mb-1">{t("วิธีตอบในไลน์", "How the bot replies")}</div>
          <select value={form.flow} onChange={(e) => set("flow", e.target.value === "chat" ? "chat" : "link")} className="h-8 border border-slate-200 rounded-md px-2 text-sm">
            <option value="link">{t("ลิงก์หน้าเล็ก — บอทตอบการ์ดเดียว “จัดการ ›” (กลุ่มไม่รก)", "Mini page link — one “Manage ›” card (tidy group)")}</option>
            <option value="chat">{t("ถามตอบในแชต — ใช่ตัวนี้ไหม / เปิดขายเลยไหม (แบบเดิม)", "Chat Q&A — confirm item / put on sale (classic)")}</option>
          </select>
          <span className="block text-xs text-slate-500 mt-1">{form.flow === "link" ? t("พนักงานกดจัดการ → เลือกตัว แก้จำนวน บันทึกในหน้าเล็ก → สรุปส่งเข้ากลุ่มในชื่อพนักงานเอง (ไม่กินโควตาบอท) · ข้อด้านล่างใช้กับแบบถามตอบในแชต", "Staff tap Manage → pick, edit, save → summary posted as the staff member (no bot quota) · options below apply to chat mode") : ""}</span>
        </div>
        {toggle("confirm_item", "ถาม “ใช่ตัวนี้ไหม” ก่อน", "Ask “is this the item?” first", ["ปิด = เจอสินค้าชัดแล้วไปขั้นถัดไปเลย (ไม่แน่ใจยังให้เลือกเหมือนเดิม)", "Off = skip when the match is clear (still asks to pick when unsure)"])}
        {toggle("ask_sale", "ถาม “เปิดขายเลยไหม” ก่อนบันทึก", "Ask “put on sale?” before saving", ["ปิด = บันทึกตามปุ่มหลักทันที", "Off = save with the main button right away"])}
        <div className="flex items-center gap-2 py-2 border-t border-slate-100 text-sm flex-wrap">
          <span>{t("ปุ่มหลักครั้งที่ 2 (ไม่มีของเสีย)", "Main 2nd button (no defects)")}</span>
          <select value={form.default_sale} onChange={(e) => set("default_sale", e.target.value === "checked" ? "checked" : "presale")} className="h-8 border border-slate-200 rounded-md px-2 text-sm">
            <option value="presale">{t("เปิดขายเลย ตรวจ QC ทีหลัง", "Sell now, QC check later")}</option>
            <option value="checked">{t("ตรวจแล้ว ดีหมด", "Already checked, all good")}</option>
          </select>
        </div>
        {toggle("suggest_near", "รหัสผิด → เสนอตัวใกล้เคียง", "Typo → suggest close matches")}
        <div className="flex items-center gap-2 py-2 border-t border-slate-100 text-sm">{t("จำนวนตัวเลือกที่ให้เลือก", "Options shown")} {numSel("suggest_max", [1, 2, 3, 4, 5, 6, 8, 10])}</div>
        {toggle("over_button", "กรอกเกินที่รอ QC → ปุ่ม “รับเท่าที่รอ”", "Over quantity → “receive what's waiting” button", ["ปิด = ให้พิมพ์ใหม่", "Off = ask to retype"])}
        {toggle("ask_qty", "ลืมใส่จำนวน → ถามจำนวน", "Missing quantity → ask for it", ["พนักงานตอบแค่ตัวเลข เช่น 30 แล้วบอทถามยืนยันต่อ · ปิด = เงียบ", "Staff reply with just a number, then the bot confirms · off = silent"])}
        {toggle("bare_number", "เลขโดด ๆ หลังรหัส = จำนวน", "Bare number after code = quantity", ["เช่น “WK44 30” = รับ 30 (ไม่ต้องมีคำว่าเข้า)", "e.g. “WK44 30” = receive 30 (no keyword needed)"])}
        {toggle("trial_no_perm", "โหมดทดลอง ไม่ต้องมีสิทธิ์", "Trial needs no permission", ["ใครผูกไลน์ก็ลองได้ (ฝึกพนักงาน)", "Anyone with LINE linked can practise"])}
        <div className="flex items-center gap-2 py-2 border-t border-slate-100 text-sm">{t("ใบตัวอย่าง MO-ทดลอง", "Sample trial orders")} {numSel("sample_count", [0, 1, 2, 3, 4, 5, 6, 8, 10])}</div>
      </div>
    );
    body = <div className="space-y-3">{body}{timeSection}</div>;
  } else if (tab === "msgs") {
    body = (
      <div className="space-y-3">
        <p className="text-xs text-slate-500">{t("แก้ข้อความที่บอทตอบในไลน์ได้ทุกข้อ · ใส่ตัวแปรในวงเล็บปีกกา เช่น {รหัส} ระบบเติมค่าให้ · ข้อความว่าง = ใช้ข้อความเดิม · ปุ่มในไลน์ยังเป็นคำเดิม", "Edit every reply · put variables in braces, e.g. {รหัส} · empty = default text · LINE button labels stay the same")}</p>
        {(Object.keys(ORL_DEFAULT_MSGS) as OrlMsgKey[]).map((k) => (
          <div key={k}>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-600 mb-1 flex-wrap">
              {t(ORL_MSG_LABEL[k].th, ORL_MSG_LABEL[k].en)}
              {ORL_MSG_LABEL[k].vars && <span className="font-mono font-normal text-[11px] text-slate-400">{ORL_MSG_LABEL[k].vars}</span>}
              <span className="flex-1" />
              {form.msgs[k] !== ORL_DEFAULT_MSGS[k] && <button type="button" onClick={() => setMsg(k, ORL_DEFAULT_MSGS[k])} className="text-[11px] text-blue-600 hover:underline">{t("กลับข้อความเดิม", "Restore default")}</button>}
            </div>
            <textarea value={form.msgs[k]} onChange={(e) => setMsg(k, e.target.value)} rows={Math.min(4, form.msgs[k].split("\n").length + 1)} className="w-full border border-slate-200 rounded-md px-2 py-1.5 text-sm" />
          </div>
        ))}
      </div>
    );
  } else if (tab === "test") {
    body = (
      <div className="space-y-3">
        <p className="text-xs text-slate-500">{t("ลองว่าบอทจะอ่านข้อความยังไง ตามค่าที่แก้อยู่ (ยังไม่บันทึกก็ลองได้) · ไม่ส่งไลน์ ไม่บันทึกอะไร", "See how the bot reads a message with the current (even unsaved) settings · nothing is sent or saved")}</p>
        <div className="flex gap-2">
          <input value={testText} onChange={(e) => setTestText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void runTest(); }} className="flex-1 min-w-0 h-9 border border-slate-200 rounded-md px-2 text-sm" placeholder={t("เช่น TTM131 ดำ เข้า 50", "e.g. TTM131 black in 50")} />
          <button type="button" onClick={() => void runTest()} disabled={testing || !testText.trim()} className="h-9 px-4 rounded-md bg-slate-800 text-white text-sm disabled:opacity-50">{testing ? t("กำลังลอง…", "Testing…") : t("ลอง", "Try")}</button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["WK44 30", "@ลูก้า WK44 30", "TTM131 ดำ เข้า 50", "ทดลอง รับงาน TTM131 สีดำ 100 ใบ", "TTM133 เข้า 5", "TTM131 ดำ", "ยกเลิก"].map((x) => <button key={x} type="button" onClick={() => setTestText(x)} className="text-[11px] px-2 py-0.5 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50">{x}</button>)}
        </div>
        {testOut && (
          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5">
            {testOut.errors?.map((e, i) => <p key={`e${i}`} className="text-xs text-red-600">⚠️ {t(e.th, e.en)}</p>)}
            {testOut.lines.map((l, i) => (
              <div key={i} className="flex items-start gap-2 text-sm">
                <span className="mt-0.5">{l.tone === "ok" ? "✅" : l.tone === "warn" ? "⚠️" : l.tone === "stop" ? "⛔" : "•"}</span>
                <span>{t(l.th, l.en)}</span>
              </div>
            ))}
            {testOut.reply && <div className="mt-2 rounded-md bg-emerald-50 border border-emerald-100 px-2.5 py-2 text-xs text-emerald-900 whitespace-pre-wrap"><span className="font-medium">{t("บอทจะตอบ:", "Bot replies:")}</span> {testOut.reply}</div>}
          </div>
        )}
        {pvData && (
          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-medium text-slate-800">{t("หน้าที่เด้งขึ้นเมื่อกด “จัดการ ›” ในไลน์", "Page that opens from “Manage ›” in LINE")}</span>
              {form.flow === "chat" && <ToneChip tone="warning">{t("ตอนนี้ตั้งเป็นถามตอบในแชต — หน้านี้ยังไม่ถูกใช้", "Chat mode is on — this page isn't used")}</ToneChip>}
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {PV_STATES.map((s) => (
                <button key={s.k} type="button" aria-pressed={pvState === s.k} onClick={() => setPvState(s.k)}
                  className={`h-7 px-2.5 rounded-full border text-xs ${pvState === s.k ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{t(s.th, s.en)}</button>
              ))}
            </div>
            <div className="mx-auto w-full max-w-[360px] rounded-[22px] border-4 border-slate-800 overflow-hidden">
              <div className="max-h-[560px] overflow-y-auto">
                <OrlMiniPage key={`${pvState}|${testOut?.preview?.candidates.map((c) => c.mo_id).join(",")}|${testOut?.preview?.good}`} preview={pvData} />
              </div>
            </div>
            <p className="text-xs text-slate-500 text-center">{t("พรีวิวอย่างเดียว · ใช้สินค้าจริงที่รอ QC (อ่านอย่างเดียว) · ไม่ส่งไลน์ ไม่แตะสต็อก", "Preview only · real items waiting for QC (read-only) · nothing sent or saved")}</p>
            <div className="flex justify-center">
              <button type="button" onClick={() => setAskSend(true)} className="h-9 px-3 rounded-md border border-slate-300 text-sm text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5">
                <Icon value="i:send" size={14} />{t("ส่งลิงก์ทดลองเข้ากลุ่มจริง", "Send a trial link to the group")}
              </button>
            </div>
          </div>
        )}
        <ConfirmDialog open={askSend} onClose={() => !sending && setAskSend(false)} onConfirm={() => void sendTrialLink()} loading={sending}
          title={t("ส่งลิงก์ทดลองเข้ากลุ่มไลน์?", "Send a trial link to the LINE group?")}
          message={t(`บอทจะส่งการ์ด “จัดการ ›” แบบทดลอง 1 ข้อความเข้ากลุ่มรับของ (ใช้โควตาข้อความไลน์) · คนในกลุ่มกดทำรายการได้แต่ไม่แตะสต็อก (ล้างได้ที่แท็บทดลอง) · ส่งแล้วดึงข้อความกลับไม่ได้`, `The bot posts one trial “Manage ›” card to the receiving group (uses LINE message quota) · members can try it without touching stock (clear it in the Trial tab) · a sent message can't be recalled`)}
          confirmText={t("ส่งเลย", "Send")} />
      </div>
    );
  } else {
    body = (
      <div className="space-y-4">
        <div>
          <div className="text-sm font-medium text-slate-700 mb-1.5">{t("รุ่นก่อนหน้า (ย้อนได้ 10 รุ่น)", "Previous versions (last 10)")}</div>
          {history.length === 0 ? <p className="text-xs text-slate-400">{t("ยังไม่เคยแก้", "No changes yet")}</p> : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {history.map((h, i) => (
                <div key={i} className="flex items-center gap-2 px-3 py-2 text-xs flex-wrap">
                  <span className="text-slate-700">{formatDate(h.at)} {new Date(h.at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span>
                  {h.by && <span className="text-slate-500">· {t("ก่อนที่", "before")} {h.by} {t("แก้", "edited")}</span>}
                  <span className="flex-1" />
                  <button type="button" onClick={() => { setForm(cleanOrlSettings(h.settings)); setTab("words"); toast.info(t("โหลดรุ่นนี้ใส่ฟอร์มแล้ว — กดบันทึกเพื่อใช้", "Loaded into the form — press Save to apply")); }} className="h-7 px-2.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1"><Icon value="i:arrow-back-up" />{t("ใช้รุ่นนี้", "Use this")}</button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div>
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-1.5">{t("ข้อความที่บอทได้รับล่าสุด (เก็บ 30 วัน)", "Recent messages the bot received (30 days)")}<span className="flex-1" /><button type="button" onClick={() => void load()} className="text-xs text-blue-600 hover:underline">{t("โหลดใหม่", "Reload")}</button></div>
          {log.length === 0 ? <p className="text-xs text-slate-400">{t("ยังไม่มีข้อความ", "No messages yet")}</p> : (
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
              {log.map((l, i) => {
                const o = OUTCOME[l.outcome] ?? [l.outcome, l.outcome, "neutral" as const];
                return (
                  <div key={i} className="px-3 py-2 text-xs">
                    <div className="flex items-center gap-1.5 flex-wrap text-slate-500">
                      <span>{formatDate(l.created_at)} {new Date(l.created_at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span>
                      {l.sender_name && <span>· {l.sender_name}</span>}
                      {l.is_trial && <ToneChip tone="warning">{t("ทดลอง", "Trial")}</ToneChip>}
                      <ToneChip tone={o[2]}>{t(o[0], o[1])}</ToneChip>
                    </div>
                    {l.text && <div className="mt-0.5 text-slate-800 break-words">{l.text}</div>}
                    {l.detail && <div className="text-slate-400 break-words">{l.detail}</div>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const editable = tab === "words" || tab === "steps" || tab === "msgs";
  return (
    <ERPModal open onClose={() => !saving && onClose()} size="lg" storageKey="online-receive-bot" hasUnsavedChanges={dirty}
      title={canEdit ? t("บอทไลน์รับของ", "LINE receiving bot") : t("บอทไลน์รับของ (ดูอย่างเดียว)", "LINE receiving bot (view only)")}
      description={t("ตั้งได้ทุกอย่าง: คำที่บอทอ่าน · ขั้นตอน · ข้อความตอบ · ลองพิมพ์ก่อนใช้จริง", "Configure everything: words, steps, replies · try before using")}
      footer={<>
        {canEdit && <button type="button" onClick={() => { if (window.confirm(t("ใส่ค่าเริ่มต้นทั้งหมดลงฟอร์ม? (ยังไม่บันทึกจนกดบันทึก)", "Load all defaults into the form? (not saved until you press Save)"))) setForm({ ...ORL_DEFAULTS, msgs: { ...ORL_DEFAULT_MSGS } }); }} disabled={!saved} className="mr-auto px-3 h-9 text-xs border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">{t("กลับค่าเริ่มต้น", "Reset to defaults")}</button>}
        {dirty && <span className="text-xs text-slate-500 self-center">{t("มีการแก้ที่ยังไม่บันทึก", "Unsaved changes")}</span>}
        <button type="button" onClick={onClose} disabled={saving} className="px-4 h-9 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50">{t("ปิด", "Close")}</button>
        {canEdit && <button type="button" onClick={() => void save()} disabled={saving || !dirty || errors.length > 0} className="px-5 h-9 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">{saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>}
      </>}>
      <div className="space-y-3">
        <ScrollTabs items={tabs} activeKey={tab} onChange={(k) => setTab(k as Tab)} />
        {!canEdit && <div className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">{t("ดูกฎได้อย่างเดียว — แก้ได้เฉพาะแอดมิน", "View only — only admins can change the rules")}</div>}
        {editable && errors.length > 0 && <div className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700">{errors.map((e) => t(e.th, e.en)).join(" · ")}</div>}
        <fieldset disabled={!canEdit} className="min-w-0">{body}</fieldset>
      </div>
    </ERPModal>
  );
}
