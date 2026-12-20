"use client";
/**
 * 🔔 ป๊อปตั้งค่าแจ้งเตือน (เจ้าของเลือก 2026-12-13 · ทุกแผนก · Discord · ทีวี · แก้ข้อความได้ · ข้อเสนอ 1-7)
 *   4 ส่วน: เมื่อไหร่ (แผนก → เอกสาร → เหตุการณ์) · เงื่อนไข · ส่งทางไหน/ถึงใคร · ข้อความ (แก้เองต่อช่องทาง + ตัวอย่างจากเอกสารจริง)
 *   PC = 2 คอลัมน์ · มือถือ = เรียงลงมา · บันทึกเป็นกฎในก้อนเดียวกับกฎเส้นทางงาน (FlowRule · auto.when.key = "doc_event")
 *   ลองส่ง = ส่งหาคนกดเท่านั้น (ไม่เข้าห้อง Discord / LINE / ทีวีจริง) · ทะเบียน lib/doc-events · ตัวทำงาน lib/doc-events-server
 *   ใช้ของกลาง: ERPModal · Choice (ตัวเลือกตามหน้าที่ · 2026-12-13) · ToggleSwitch · UserPicker · Icon · useT · apiFetch · useToast
 *   ตัวเลือก: แผนก = แท็บ · เอกสาร = สวิตช์กลุ่ม (ยุบเป็นดรอปดาวน์เอง) · เหตุการณ์ = ไทล์ไอคอน · ช่องทาง = การ์ดเปิด/ปิด
 *             ตำแหน่ง/คนที่เกี่ยวกับใบ = ติ๊กเล็ก · แผนกผู้รับ = ดรอปดาวน์ค้นได้ · คนเพิ่ม = ตัวเลือกคนกลาง
 *   ข้อความ (2026-12-13 รอบ 2): ชื่อกฎ/หัวข้อ/ข้อความ เติมให้เองตามเอกสาร+เหตุการณ์ (ยังไม่แก้ = เปลี่ยนตาม · แก้แล้ว = เก็บของผู้ใช้)
 *     ช่องพิมพ์มีไอคอนจริง + ตัวหนา/เส้นคั่น/หัวข้อย่อย/ค่าจากเอกสาร (IconTextBox) · ลบจนว่างแล้วกด Tab = ใส่ข้อความที่ระบบเติม
 *     Discord = ตัวแก้การ์ดกลาง (DiscordCardEditor + ตัวอย่างสด) · ช่องทางอื่นเห็นไอคอนเป็นอีโมจิ (plainChannelText)
 */
import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPInput } from "@/components/form";
import { DiscordCardEditor, DiscordCardPreview, IconText, IconTextBox } from "@/components/discord-card-editor";
import { Popover } from "@/components/popover";
import { AlertImageSettings, AlertImageStrip } from "./alert-image";
import { AlertGifSettings, gifPreviewUrl } from "./alert-gif";
import type { EvGifSpec } from "@/lib/doc-events";
import { AlertAppLook, AlertAppPreview, LineCardPreview } from "./alert-app-look";
import type { EvAppSpec } from "@/lib/notif-style";
import { CHANNEL_CAPS } from "@/lib/msg-format";
import { DEFAULT_CARD, confirmTargets, type CardField, type DiscordCardSpec } from "@/lib/discord-card";
import { plainChannelText } from "@/lib/msg-icons";
import { Choice, ChoiceLabel, type ChoiceOption } from "@/components/choice";
import { ToggleSwitch } from "@/components/toggle-switch";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { apiFetch } from "@/lib/api";
import { LINE_SLOTS } from "@/lib/line-registry";
import { DOC_EVENT_TRIGGER, ruleProblems, type FlowRule, type FlowRuleMapRef } from "@/lib/flow-steps";
import { docStep } from "@/lib/system-map-alerts";
import {
  EV_DEPTS, EV_DOCS, EV_KINDS, EV_OPS, EV_RELS, EV_TONES, EV_CHANNELS, EV_DIGESTS, docsOfDept, kindsOf, opsFor, relsOf, varsOf, evStatusLabel, evSummary,
  defaultTitle, defaultBody, defaultTv, templateMsg, EV_MSG_TEMPLATES, type EvMsgTemplate, type EvImgSpec, type EvDept, type EvDoc, type EvKind, type EvChannel, type EvCond, type EvSpec, type EvWho, type EvTvSpec, type EvMsg, type EvOp,
} from "@/lib/doc-events";
import type { FlowStepsApi } from "./use-flow-steps";

type Opts = { tv: { id: string; name: string }[]; depts: { id: string; name: string; name_en?: string | null }[]; discord: { id: string; name: string; guild: string }[]; discord_ready: boolean; roles: { id: string; th: string; en: string }[] };
type Preview = { sample: { no: string; pass: boolean } | null; rendered: { title: string; bodies: Partial<Record<EvChannel, string>>; fields?: CardField[]; image?: string | null; print?: string | null; status?: string | null; imgKeys?: string[]; no?: string } | null; recipients: string[] };
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
const CH_ORDER: EvChannel[] = ["app", "line", "email", "discord", "tv"];
const TV_ICONS = ["i:bell", "i:alert-triangle", "i:circle-check", "i:cash", "i:package", "i:building-factory-2", "i:file-text", "i:clock"];

/** doc = เอกสารที่เลือกไว้ก่อนตอนตั้งกฎใหม่ (ป๊อปขั้นงานส่งเอกสารของขั้นมา) */
/** mapRef = กฎใหม่จากเส้นในผังวางแผนระบบ (ขั้นของกฎตามเอกสารที่เลือก · กฎเดิมที่ผูกเส้นอยู่แล้วคงการผูกไว้) · titlePreset = ชื่อตั้งต้นของกฎใหม่ */
export function AlertRulePopup({ open, onClose, step, api, rule, doc, ev: preset, mapRef, titlePreset }: { open: boolean; onClose: () => void; step: string; api: FlowStepsApi; rule: FlowRule | null; doc?: EvDoc; ev?: EvSpec; mapRef?: FlowRuleMapRef; titlePreset?: string }) {
  const t = useT();
  const toast = useToast();
  const init: EvSpec = rule?.ev ? rule.ev : preset ?? { doc: (doc ?? "qt") as EvDoc, kind: "create" as EvKind };
  const [dept, setDept] = useState<EvDept>(EV_DOCS[init.doc].dept);
  const [ev, setEv] = useState<EvSpec>(init);
  const [conds, setConds] = useState<EvCond[]>(rule?.xconds ?? []);
  const [join, setJoin] = useState<"and" | "or">(rule?.xjoin ?? "and");
  const [chs, setChs] = useState<Set<EvChannel>>(() => new Set(rule ? (CH_ORDER.filter((c) => rule.auto.acts.some((a) => a.key === EV_CHANNELS[c].act))) : ["app"]));
  const [users, setUsers] = useState(rule?.to.users ?? []);
  const [who, setWho] = useState<EvWho>(rule?.who ?? { rels: ["creator"] });
  const [line, setLine] = useState(rule?.to.line ?? "");
  const [emails, setEmails] = useState((rule?.to.emails ?? []).join(", "));
  const [discord, setDiscord] = useState(rule?.discord ?? null);
  const [tv, setTv] = useState<EvTvSpec>(rule?.tv ?? defaultTv());
  const [msg, setMsg] = useState<EvMsg>(rule?.msg ?? {});
  const [msgTab, setMsgTab] = useState<EvChannel>("app");
  const [digest, setDigest] = useState(rule?.digest ?? 0);
  // ชื่อกฎ: null = ยังไม่แก้ (เปลี่ยนตามเอกสาร/เหตุการณ์) · กฎเดิมที่ชื่อตรงกับชื่ออัตโนมัติ = นับว่ายังไม่แก้
  const [title, setTitle] = useState<string | null>(() => !rule && titlePreset ? titlePreset : !rule?.title || !rule.ev || [evSummary(rule.ev), `${EV_DOCS[rule.ev.doc].th} · ${EV_KINDS[rule.ev.kind].th}`].includes(rule.title) ? null : rule.title);
  const [card, setCard] = useState<DiscordCardSpec>(rule?.card ?? DEFAULT_CARD);
  const [img, setImg] = useState<EvImgSpec | null>(rule?.img ?? null);
  const [appLook, setAppLook] = useState<EvAppSpec | null>(rule?.app ?? null);
  const [lineCard, setLineCard] = useState<boolean>(rule?.lineCard === true);
  const [gif, setGif] = useState<EvGifSpec | null>(rule?.gif ?? null);
  const [live, setLive] = useState(rule ? rule.auto.status === "live" : true);
  const [opts, setOpts] = useState<Opts | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const d = EV_DOCS[ev.doc];
  const fields = Object.entries(d.fields);
  const mark = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { setDirty(true); fn(...a); };

  useEffect(() => {
    if (!open) return;
    let off = false;
    apiFetch("/api/flow-map/alerts").then((r) => r.json()).then((j) => { if (!off && j?.data && !Array.isArray(j.data)) setOpts(j.data); }).catch(() => {});
    return () => { off = true; };
  }, [open]);

  const autoTitle = evSummary(ev, t);
  const linked = rule?.map ?? mapRef;
  const build = (): FlowRule => {
    const acts = CH_ORDER.filter((c) => chs.has(c)).map((c) => ({ key: EV_CHANNELS[c].act }));
    return {
      id: rule?.id ?? newId(), step: linked ? docStep(ev.doc) : step, title: title?.trim() || autoTitle, ...(rule?.title_en ? { title_en: rule.title_en } : {}),
      ...(linked ? { map: linked } : {}),
      auto: { when: { key: DOC_EVENT_TRIGGER }, acts, status: live ? "live" : "plan" },
      to: { users, emails: emails.split(/[,\s]+/).map((e) => e.trim()).filter(Boolean), ...(line && chs.has("line") ? { line } : {}) },
      ev, ...(conds.length ? { xconds: conds, xjoin: join } : {}),
      ...((who.rels?.length || who.roles?.length || who.depts?.length) ? { who } : {}),
      ...(chs.has("tv") ? { tv } : {}), ...(chs.has("discord") && discord ? { discord } : {}),
      ...(Object.values(msg).some((v) => v && v.trim()) ? { msg } : {}), ...(chs.has("discord") ? { card } : {}), ...(img ? { img } : {}), ...(appLook && (chs.has("app") || chs.has("tv")) ? { app: appLook } : {}), ...(lineCard && chs.has("line") ? { lineCard: true } : {}), ...(gif ? { gif } : {}), ...(digest ? { digest } : {}),
      updated_at: new Date().toISOString(),
    };
  };

  // ตัวอย่างจากเอกสารล่าสุดจริง (รอพิมพ์เสร็จ 0.6 วิ)
  const sig = JSON.stringify([ev, conds, join, msg, who, users.map((u) => u.id), card, chs.has("discord"), img, [...chs], appLook, lineCard, gif]);
  useEffect(() => {
    if (!open) return;
    const h = setTimeout(() => {
      apiFetch("/api/flow-map/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "preview", rule: build() }) })
        .then((r) => r.json()).then((j) => setPreview(j?.data && Array.isArray(j.data.recipients) ? j.data : null)).catch(() => setPreview(null));
    }, 600);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sig]);

  // ข้อความที่ผู้ใช้แก้แล้วเก็บไว้ (เจ้าของ 2026-12-13) — ที่ยังไม่แก้เปลี่ยนตามเอกสารใหม่เอง · ปุ่มยืนยันที่ใบใหม่ทำไม่ได้ = เอาออก
  const pickDoc = (doc: EvDoc) => mark(() => {
    const k = kindsOf(doc).includes(ev.kind) ? ev.kind : "create"; setEv({ doc, kind: k }); setConds([]);
    setCard((c) => (c.confirm_to && !confirmTargets(doc).some((x) => x.status === c.confirm_to) ? { ...c, confirm_to: undefined, buttons: c.buttons.filter((b) => b !== "confirm") } : c));
  })();
  const pickKind = (kind: EvKind) => mark(() => setEv({ doc: ev.doc, kind, ...(kind === "overdue" ? { days: 0, date_col: EV_DOCS[ev.doc].dueCols[0] } : {}) }))();
  const setCond = (i: number, p: Partial<EvCond>) => mark(() => setConds((cs) => cs.map((c, j) => (j === i ? { ...c, ...p } : c))))();

  const save = async () => {
    const r = build();
    if (!chs.size) { setErr(t("เลือกช่องทางอย่างน้อย 1", "Pick at least one channel")); return; }
    if (chs.has("line") && !line && !who.rels?.length && !users.length) { setErr(t("LINE: เลือกกลุ่ม หรือคนรับ", "LINE: pick a group or recipients")); return; }
    if (chs.has("discord") && !discord && !opts?.discord_ready) { /* ใช้ห้องของเรื่อง "กฎเส้นทางงาน" */ }
    const probs = ruleProblems(r, t);
    if (probs.length) { setErr(probs.join(" · ")); return; }
    const exists = api.scene.rules.some((x) => x.id === r.id);
    const ok = await api.save({ ...api.scene, rules: exists ? api.scene.rules.map((x) => (x.id === r.id ? r : x)) : [...api.scene.rules, r] }, exists ? t("บันทึกแจ้งเตือนแล้ว", "Alert saved") : t("เพิ่มแจ้งเตือนแล้ว", "Alert added"));
    if (ok) { setDirty(false); onClose(); }
  };
  const trash = async () => {
    if (!rule) return;
    const ok = await api.save({ ...api.scene, rules: api.scene.rules.map((x) => (x.id === rule.id ? { ...x, deleted_at: new Date().toISOString() } : x)) }, t("ย้ายแจ้งเตือนไปถังขยะแล้ว (กู้คืนได้ในหน้าระบบอัตโนมัติ)", "Alert moved to trash (restore it in Automation)"));
    if (ok) onClose();
  };
  const test = async () => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/flow-map/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "test", rule: build() }) });
      const j = await r.json();
      if (!r.ok || !j?.data) throw new Error(j?.error || "x");
      toast.success(t(`ส่งหาตัวเองแล้ว: ${j.data.sent.join(", ") || "—"}`, `Sent to you: ${j.data.sent.join(", ") || "—"}`) + (j.data.skipped.length ? ` · ${t("ข้าม", "skipped")}: ${j.data.skipped.join(", ")}` : ""));
    } catch (e) { toast.error(e instanceof Error && e.message !== "x" ? e.message : t("ลองส่งไม่สำเร็จ", "Test failed")); }
    finally { setBusy(false); }
  };

  const vars = useMemo(() => varsOf(ev.doc), [ev.doc]);
  const deptOpts: ChoiceOption<EvDept>[] = (Object.keys(EV_DEPTS) as EvDept[]).map((k) => ({ key: k, label: EV_DEPTS[k].th, label_en: EV_DEPTS[k].en, icon: EV_DEPTS[k].icon }));
  const docOpts: ChoiceOption<EvDoc>[] = docsOfDept(dept).map((k) => ({ key: k, label: EV_DOCS[k].th, label_en: EV_DOCS[k].en }));
  const kindOpts: ChoiceOption<EvKind>[] = kindsOf(ev.doc).map((k) => ({ key: k, label: EV_KINDS[k].th, label_en: EV_KINDS[k].en, icon: EV_KINDS[k].icon }));
  const fieldOpts: ChoiceOption[] = fields.map(([c, f]) => ({ key: c, label: f.th, label_en: f.en }));
  const chOpts: ChoiceOption<EvChannel>[] = CH_ORDER.map((c) => ({ key: c, label: EV_CHANNELS[c].th, label_en: EV_CHANNELS[c].en, icon: EV_CHANNELS[c].icon, color: EV_CHANNELS[c].color }));
  const relOpts: ChoiceOption[] = relsOf(ev.doc).map((k) => ({ key: k, label: EV_RELS[k].th, label_en: EV_RELS[k].en }));
  const roleOpts: ChoiceOption[] = (opts?.roles ?? []).map((r) => ({ key: r.id, label: r.th, label_en: r.en }));
  const depOpts: ChoiceOption[] = (opts?.depts ?? []).map((x) => ({ key: x.id, label: x.name, label_en: x.name_en }));
  const tvOpts: ChoiceOption[] = (opts?.tv ?? []).map((x) => ({ key: x.id, label: x.name }));
  const digestOpts: ChoiceOption[] = EV_DIGESTS.map(([m, th, en]) => ({ key: String(m), label: th, label_en: en }));
  const msgOpts: ChoiceOption<EvChannel>[] = chOpts.filter((o) => chs.has(o.key));
  const setWhoList = (k: keyof EvWho) => (v: string[]) => mark(() => setWho((w) => ({ ...w, [k]: v })))();
  const box = "rounded-xl border border-slate-200 bg-white p-3 space-y-2";
  const head = (n: number, th: string, en: string, icon: string) => <div className="flex items-center gap-1.5 pb-1 text-[14px] font-semibold text-slate-900"><span className="h-6 w-6 rounded-full bg-slate-800 text-white text-[12px] inline-flex items-center justify-center">{n}</span><Icon value={icon} size={15} className="text-slate-500" />{t(th, en)}</div>;
  const sub = "space-y-2 pt-2 border-t border-slate-100";
  const sel = "h-8 px-2 rounded-lg border border-slate-200 bg-white text-[12.5px]";
  const rendered = preview?.rendered;
  // ย้อนได้: เก็บข้อความก่อนเปลี่ยน → ปุ่มย้อนกลับในแจ้งผล
  const replaceMsg = (next: EvMsg, done: string) => {
    const before = msg;
    mark(setMsg)(next);
    toast.undo(done, () => setMsg(before));
  };
  const applyTemplate = (k: EvMsgTemplate) => replaceMsg({ ...msg, ...templateMsg(k, ev, [...chs]) }, t("ใส่แม่แบบแล้ว", "Template applied"));
  const copyToAll = () => {
    const cur = msg[msgTab] ?? defaultBody(ev, msgTab);
    const next: EvMsg = { ...msg };
    for (const c of chs) if (c !== msgTab) next[c] = c === "tv" ? cur.split("\n").filter((l) => l.trim() && l.trim() !== "---").join(" · ").slice(0, 300) : cur;
    replaceMsg(next, t("ใช้ข้อความนี้กับทุกช่องทางแล้ว", "Copied to every channel"));
  };
  const capsOf = (c: EvChannel) => CHANNEL_CAPS[c];
  const styled = (c: EvChannel) => Object.keys(capsOf(c)).length > 0;

  return (
    <ERPModal open={open} onClose={onClose} title={rule ? t("แก้แจ้งเตือน", "Edit alert") : t("ตั้งค่าแจ้งเตือน", "Alert settings")} description={evSummary(ev, t)} size="xl" storageKey="flow-alert-popup" zIndex={60} hasUnsavedChanges={dirty} defaultExpanded={false}
      footer={
        <div className="flex flex-wrap items-center gap-2 w-full">
          <ToggleSwitch on={live} onChange={mark(setLive)} label={<span className="text-[12.5px]">{t("เปิดใช้งาน", "Enabled")}</span>} />
          {rule && <button type="button" onClick={() => void trash()} className="h-8 px-3 rounded-full border border-rose-200 text-rose-700 text-[12.5px] hover:bg-rose-50 inline-flex items-center gap-1"><Icon value="i:trash" size={13} />{t("ลบ", "Delete")}</button>}
          {err && <span className="text-[12px] text-rose-600 basis-full sm:basis-auto">{err}</span>}
          <span className="flex-1" />
          <button type="button" onClick={() => void test()} disabled={busy} title={t("ส่งหาคุณคนเดียว — ไม่เข้าห้อง Discord / LINE / ทีวีจริง", "Only to you — not to real Discord rooms, LINE or TVs")} className="h-9 px-3 rounded-full border border-slate-200 text-[12.5px] hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1"><Icon value="i:send" size={13} />{busy ? t("กำลังส่ง…", "Sending…") : t("ลองส่งหาตัวเอง", "Test to myself")}</button>
          <button type="button" onClick={() => void save()} disabled={api.saving} className="h-9 px-4 rounded-full bg-amber-500 text-white text-[13px] hover:bg-amber-600 disabled:opacity-50">{api.saving ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button>
        </div>
      }>
      <div className="grid gap-3 lg:grid-cols-2 text-[12.5px]">
        <div className="space-y-3 min-w-0">
          {/* 1 เมื่อไหร่ */}
          <section className={box}>
            {head(1, "เมื่อไหร่", "When", "i:bolt")}
            <Choice use="section" label={t("แผนก", "Department")} options={deptOpts} value={dept} onChange={setDept} />
            <Choice use="one" label={t("เอกสาร", "Document")} options={docOpts} value={ev.doc} onChange={pickDoc} />
            <Choice use="action" className={sub} label={t("เหตุการณ์", "Event")} options={kindOpts} value={ev.kind} onChange={pickKind} collapseAt={false} />
            {ev.kind === "update" && (
              <Choice use="few" label={t("แก้ช่องไหน", "Which fields")} note={t("ไม่เลือก = ช่องไหนก็ได้", "none = any field")} options={fieldOpts} values={ev.fields ?? []}
                onChange={(v) => mark(() => setEv({ ...ev, fields: v.length ? v : undefined }))()} />
            )}
            {ev.kind === "status" && (
              <div className="flex flex-wrap items-center gap-2">
                <select value={ev.from ?? ""} onChange={(e) => mark(() => setEv({ ...ev, from: e.target.value || undefined }))()} className={sel}><option value="">{t("จาก: สถานะใดก็ได้", "From: any")}</option>{d.statuses.map((s) => <option key={s} value={s}>{evStatusLabel(s, t, ev.doc)}</option>)}</select>
                <Icon value="i:chevron-right" size={14} className="text-slate-400" />
                <select value={ev.to ?? ""} onChange={(e) => mark(() => setEv({ ...ev, to: e.target.value || undefined }))()} className={sel}><option value="">{t("เป็น: สถานะใดก็ได้", "To: any")}</option>{d.statuses.map((s) => <option key={s} value={s}>{evStatusLabel(s, t, ev.doc)}</option>)}</select>
              </div>
            )}
            {ev.kind === "overdue" && (
              <div className="flex flex-wrap items-center gap-2">{t("เกิน", "Over")}
                <input type="number" min={0} max={365} value={ev.days ?? 0} onChange={(e) => mark(() => setEv({ ...ev, days: Math.max(0, Math.min(365, Number(e.target.value) || 0)) }))()} className={`${sel} w-16`} />{t("วัน นับจาก", "days after")}
                <select value={ev.date_col ?? d.dueCols[0]} onChange={(e) => mark(() => setEv({ ...ev, date_col: e.target.value }))()} className={sel}>{d.dueCols.map((c) => <option key={c} value={c}>{d.fields[c] ? t(d.fields[c].th, d.fields[c].en) : c}</option>)}</select>
                <span className="text-slate-400 basis-full">{t("เช็กชั่วโมงละครั้ง · 1 ใบแจ้งครั้งเดียว · ใบที่จบแล้วไม่นับ", "Checked hourly · once per document · closed ones skipped")}</span>
              </div>
            )}
          </section>
          {/* 2 เงื่อนไข */}
          <section className={box}>
            {head(2, "เงื่อนไข (ไม่ใส่ = ทุกใบ)", "Conditions (none = every document)", "i:filter")}
            {conds.map((c, i) => {
              const f = d.fields[c.col], ops = f ? opsFor(f.type) : [];
              return (
                <div key={i} className="flex flex-wrap items-center gap-1.5">
                  {i > 0 && <button type="button" onClick={() => mark(setJoin)(join === "and" ? "or" : "and")} className="h-7 px-2 rounded-md bg-slate-100 text-[11.5px]">{join === "and" ? t("และ", "AND") : t("หรือ", "OR")}</button>}
                  <select value={c.col} onChange={(e) => { const nf = d.fields[e.target.value]; setCond(i, { col: e.target.value, op: opsFor(nf.type)[0], value: "" }); }} className={`${sel} min-w-0 flex-1`}>{fields.map(([k, x]) => <option key={k} value={k}>{t(x.th, x.en)}</option>)}</select>
                  <select value={c.op} onChange={(e) => setCond(i, { op: e.target.value as EvOp })} className={sel}>{ops.map((o) => <option key={o} value={o}>{t(EV_OPS[o].th, EV_OPS[o].en)}</option>)}</select>
                  {!EV_OPS[c.op]?.noValue && (f?.type === "status"
                    ? <select value={c.value ?? ""} onChange={(e) => setCond(i, { value: e.target.value })} className={sel}>{d.statuses.map((s) => <option key={s} value={s}>{evStatusLabel(s, t, ev.doc)}</option>)}</select>
                    : <input value={c.value ?? ""} inputMode={f?.type === "num" || f?.type === "money" || c.op.endsWith("_days") ? "decimal" : "text"} onChange={(e) => setCond(i, { value: e.target.value })} placeholder={c.op.endsWith("_days") ? t("วัน", "days") : t("ค่า", "value")} className={`${sel} w-28`} />)}
                  <button type="button" aria-label={t("ลบเงื่อนไข", "Remove condition")} onClick={() => mark(() => setConds((cs) => cs.filter((_, j) => j !== i)))()} className="h-7 w-7 inline-flex items-center justify-center rounded-full text-slate-400 hover:text-rose-600"><Icon value="i:x" size={12} /></button>
                </div>
              );
            })}
            {fields.length > 0 && conds.length < 8 && <button type="button" onClick={() => mark(() => { const [k, f] = fields[0]; setConds((cs) => [...cs, { col: k, op: opsFor(f.type)[0], value: "" }]); })()} className="text-amber-800 hover:underline">{t("+ เพิ่มเงื่อนไข", "+ Add condition")}</button>}
            {preview?.sample && conds.length > 0 && <div className={preview.sample.pass ? "text-emerald-700" : "text-slate-500"}>{t(`ใบล่าสุด ${preview.sample.no}: ${preview.sample.pass ? "ผ่านเงื่อนไข" : "ไม่ผ่านเงื่อนไข"}`, `Latest ${preview.sample.no}: ${preview.sample.pass ? "matches" : "doesn't match"}`)}</div>}
          </section>
        </div>

        <div className="space-y-3 min-w-0">
          {/* 3 ส่งทางไหน ถึงใคร */}
          <section className={box}>
            {head(3, "ส่งทางไหน · ถึงใคร", "Channels · recipients", "i:send")}
            <Choice use="switches" label={t("ช่องทาง", "Channels")} options={chOpts} values={CH_ORDER.filter((c) => chs.has(c))} onChange={(v) => mark(() => setChs(new Set(v)))()} />
            {(chs.has("app") || chs.has("line") || chs.has("email")) && (
              <div className={sub}>
                {relOpts.length > 0 && <Choice use="few" label={t("คนที่เกี่ยวกับใบ", "Related people")} options={relOpts} values={who.rels ?? []} onChange={setWhoList("rels")} />}
                {roleOpts.length > 0 && <Choice use="few" label={t("ตำแหน่ง", "Role")} options={roleOpts} values={who.roles ?? []} onChange={setWhoList("roles")} collapseAt={8} collapseAtMobile={8} />}
                {depOpts.length > 0 && <Choice use="many" label={t("แผนก", "Department")} note={t("ทุกคนในแผนกที่เลือก", "everyone in the picked departments")} placeholder={t("— เลือกแผนก —", "— Pick departments —")} options={depOpts} values={who.depts ?? []} onChange={setWhoList("depts")} />}
                <ChoiceLabel>{t("คนเพิ่ม", "More people")}</ChoiceLabel>
                <div className="flex flex-wrap gap-1">{users.map((u) => <span key={u.id} className="inline-flex items-center gap-1 h-7 pl-2 pr-1 rounded-full bg-slate-50 border border-slate-200">{u.name}<button type="button" aria-label={t("เอาออก", "Remove")} onClick={() => mark(() => setUsers((x) => x.filter((y) => y.id !== u.id)))()} className="h-5 w-5 inline-flex items-center justify-center rounded-full hover:bg-slate-200"><Icon value="i:x" size={10} /></button></span>)}</div>
                <UserPicker value={null} placeholder={t("＋ เลือกคนเพิ่ม…", "＋ Add a person…")} exclude={users.map((u) => u.id)} onChange={(u: UserPickerValue | null) => { if (u?.id && !users.some((x) => x.id === u.id)) mark(() => setUsers((x) => [...x, { id: u.id, name: u.name, email: u.email ?? null }]))(); }} />
                {preview && <div className="text-slate-500">{t("ใบล่าสุดจะส่งถึง", "Latest document goes to")}: {preview.recipients.length ? preview.recipients.slice(0, 8).join(", ") + (preview.recipients.length > 8 ? ` +${preview.recipients.length - 8}` : "") : t("— ยังไม่มีคนรับ —", "— nobody yet —")}</div>}
              </div>
            )}
            {chs.has("line") && <label className="flex items-center gap-2"><span className="w-16 text-slate-500">LINE</span><select value={line} onChange={(e) => mark(setLine)(e.target.value)} className={`${sel} flex-1`}><option value="">{t("— กลุ่ม (ไม่เลือก = ส่งรายคน) —", "— group (none = each person) —")}</option>{Object.values(LINE_SLOTS).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>}
            {chs.has("email") && <label className="flex items-center gap-2"><span className="w-16 text-slate-500">{t("อีเมลเพิ่ม", "More email")}</span><input value={emails} onChange={(e) => mark(setEmails)(e.target.value)} placeholder="name@company.com" className={`${sel} flex-1 min-w-0`} /></label>}
            {chs.has("discord") && (
              <label className="flex items-center gap-2"><span className="w-16 text-slate-500">Discord</span>
                <select value={discord?.channel_id ?? ""} onChange={(e) => { const c = opts?.discord.find((x) => x.id === e.target.value); mark(setDiscord)(c ? { channel_id: c.id, channel_name: c.name } : null); }} className={`${sel} flex-1 min-w-0`}>
                  <option value="">{t("ห้องเริ่มต้น (ตั้งในหน้า Discord)", "Default room (set in Discord page)")}</option>
                  {(opts?.discord ?? []).map((c) => <option key={c.id} value={c.id}>#{c.name} · {c.guild}</option>)}
                </select></label>
            )}
            {chs.has("discord") && opts && !opts.discord_ready && <div className="text-amber-700">{t("ยังไม่ได้ต่อบอท Discord — ข้อความจะรอในคิวจนกว่าจะต่อ", "Discord bot not connected — messages wait in the queue")}</div>}
            {chs.has("tv") && (
              <div className={sub}>
                <Choice use="few" label={t("จอทีวี", "TV screens")} note={t("ไม่เลือก = ทุกจอ", "none = every screen")} options={tvOpts} values={tv.devices ?? []} onChange={(v) => mark(setTv)({ ...tv, devices: v.length ? v : undefined })} />
                <div className="flex flex-wrap items-center gap-1.5"><ChoiceLabel>{t("สี", "Colour")}</ChoiceLabel>
                  {(Object.keys(EV_TONES) as (keyof typeof EV_TONES)[]).map((k) => <button key={k} type="button" onClick={() => mark(setTv)({ ...tv, tone: k })} title={t(EV_TONES[k].th, EV_TONES[k].en)} className={`h-7 w-7 rounded-full border-2 ${tv.tone === k ? "border-slate-800" : "border-transparent"}`} style={{ background: EV_TONES[k].color }} />)}
                  <ChoiceLabel className="ml-2">{t("ไอคอน", "Icon")}</ChoiceLabel>
                  {TV_ICONS.map((ic) => <button key={ic} type="button" onClick={() => mark(setTv)({ ...tv, icon: ic })} className={`h-7 w-7 inline-flex items-center justify-center rounded-lg border ${(tv.icon ?? "i:bell") === ic ? "border-slate-700 bg-slate-100" : "border-slate-200"}`}><Icon value={ic} size={14} /></button>)}
                </div>
                <div className="flex flex-wrap items-center gap-2">{t("โชว์", "Show")}<input type="number" min={5} max={120} value={tv.secs} onChange={(e) => mark(setTv)({ ...tv, secs: Math.max(5, Math.min(120, Number(e.target.value) || 10)) })} className={`${sel} w-16`} />{t("วินาที", "sec")}
                  <ToggleSwitch size="sm" className="ml-2" on={tv.sound} onChange={(v) => mark(setTv)({ ...tv, sound: v })} label={t("มีเสียง", "Sound")} /></div>
              </div>
            )}
            <Choice use="one" className={sub} label={t("ส่งเมื่อ", "Send")} options={digestOpts} value={String(digest)} onChange={(v) => mark(setDigest)(Number(v))} collapseAt={3} />
          </section>
          {/* 4 ข้อความ */}
          <section className={box}>
            {head(4, "ข้อความ", "Message", "i:pencil")}
            <label className="block space-y-1"><span className="text-slate-500 flex items-center gap-1.5">{t("ชื่อกฎ", "Rule name")}{title === null && <span className="text-[10.5px] text-emerald-700 bg-emerald-50 rounded px-1">{t("ตั้งให้อัตโนมัติ", "auto")}</span>}</span>
              <ERPInput value={title ?? autoTitle} onChange={(e) => mark(setTitle)(e.target.value)} example={autoTitle} className="!h-8 text-[12.5px]" /></label>
            <div className="space-y-1"><div className="text-slate-500 flex items-center gap-1.5">{t("หัวข้อ", "Title")}{msg.title === undefined && <span className="text-[10.5px] text-emerald-700 bg-emerald-50 rounded px-1">{t("ตั้งให้อัตโนมัติ", "auto")}</span>}
              {msg.title !== undefined && <button type="button" onClick={() => mark(setMsg)({ ...msg, title: undefined })} className="ml-auto text-[11.5px] text-slate-500 hover:underline">{t("กลับไปใช้ข้อความอัตโนมัติ", "Back to auto text")}</button>}</div>
              <IconTextBox single noBold value={msg.title ?? defaultTitle(ev)} onChange={(v) => mark(setMsg)({ ...msg, title: v })} example={defaultTitle(ev)} vars={vars} ariaLabel={t("หัวข้อ", "Title")} /></div>
            {msgOpts.length > 0 && <Choice use="section" label={t("ข้อความของช่องทาง", "Message for channel")} options={msgOpts} value={msgTab} onChange={setMsgTab} />}
            <div className="flex flex-wrap items-center gap-1.5">
              <Popover panelClassName="p-1 w-[200px]" trigger={(toggle) => <button type="button" onClick={toggle} className="h-7 px-2 rounded-md border border-slate-200 inline-flex items-center gap-1 text-[12px] text-slate-600 hover:bg-slate-50"><Icon value="i:wand" size={13} />{t("แม่แบบสำเร็จรูป", "Ready-made templates")}</button>}>
                {(close) => <div className="grid">{EV_MSG_TEMPLATES.map((x) => <button key={x.key} type="button" onClick={() => { close(); applyTemplate(x.key); }} className="flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-[12.5px] hover:bg-amber-50"><Icon value={x.icon} size={14} />{t(x.th, x.en)}</button>)}</div>}
              </Popover>
              {msgOpts.length > 1 && <button type="button" onClick={copyToAll} className="h-7 px-2 rounded-md border border-slate-200 inline-flex items-center gap-1 text-[12px] text-slate-600 hover:bg-slate-50" title={t("เอาข้อความช่องนี้ไปใช้กับทุกช่องทางที่เลือก (แก้แยกต่อได้)", "Use this text for every chosen channel (still editable per channel)")}><Icon value="i:copy" size={13} />{t("ใช้ข้อความนี้ทุกช่องทาง", "Use for all channels")}</button>}
            </div>
            <div className="space-y-1"><div className="text-slate-500 flex items-center gap-1.5">{t("ข้อความ", "Message")}{msg[msgTab] === undefined && <span className="text-[10.5px] text-emerald-700 bg-emerald-50 rounded px-1">{t("ตั้งให้อัตโนมัติ", "auto")}</span>}
              {msg[msgTab] !== undefined && <button type="button" onClick={() => mark(setMsg)({ ...msg, [msgTab]: undefined })} className="ml-auto text-[11.5px] text-slate-500 hover:underline">{t("กลับไปใช้ข้อความอัตโนมัติ", "Back to auto text")}</button>}</div>
              <IconTextBox key={msgTab} value={msg[msgTab] ?? defaultBody(ev, msgTab)} onChange={(v) => mark(setMsg)({ ...msg, [msgTab]: v })} example={defaultBody(ev, msgTab)} vars={vars} single={msgTab === "tv"} ariaLabel={t("ข้อความ", "Message")}
                channel={msgTab} font={msg.font} onFont={(f) => mark(setMsg)({ ...msg, font: f })} /></div>
            {msgTab === "discord" && chs.has("discord") && <div className={sub}><DiscordCardEditor value={card} onChange={mark(setCard)} doc={ev.doc} vars={vars} /></div>}
            {msgTab === "line" && <div className={sub}>
              <ToggleSwitch size="sm" on={lineCard} onChange={mark(setLineCard)} label={<span className="text-[12.5px]">{t("ส่งเป็นการ์ด (แต่งตัวหนา/สี/ขนาดได้ · มีปุ่มเปิดเอกสาร/คัดลอกเลขที่)", "Send as a card (bold/colour/size · open/copy buttons)")}</span>} />
              <div className="mt-1 text-[11px] text-slate-400">{t("ส่ง 1 ครั้ง = 1 ข้อความเหมือนเดิม (โควตาไม่เพิ่ม) · ปิด = ข้อความธรรมดา ตัดการแต่งทั้งหมด", "1 send = 1 message (same quota) · off = plain text, styling dropped")}</div>
            </div>}
            {(msgTab === "app" || msgTab === "tv") && <div className={sub}><AlertAppLook value={appLook} onChange={mark(setAppLook)} showTv={chs.has("tv")} /></div>}
            <div className={sub}><AlertImageSettings doc={ev.doc} value={img} onChange={mark(setImg)} channels={[...chs]} /></div>
            <div className={sub}><AlertGifSettings value={gif} onChange={mark(setGif)} channels={[...chs]} /></div>
            <div className="text-slate-500">{t("ตัวอย่างจากใบล่าสุด", "Preview from latest document")}{preview?.sample ? ` (${preview.sample.no})` : ""}</div>
            {!rendered ? <div className="text-slate-400">{preview ? t("ยังไม่มีเอกสารชนิดนี้", "No documents of this type yet") : t("กำลังโหลด…", "Loading…")}</div>
              : msgTab === "tv" ? (
                <div className="rounded-2xl bg-slate-900 p-3 flex items-center gap-3"><span className="h-11 w-11 shrink-0 rounded-xl inline-flex items-center justify-center text-white" style={{ background: EV_TONES[tv.tone].color }}><Icon value={tv.icon ?? "i:bell"} size={22} /></span>
                  <div className="min-w-0"><div className="text-white font-semibold text-[15px] truncate">{plainChannelText(rendered.title)}</div>{styled("tv") ? <IconText text={rendered.bodies.tv ?? ""} caps={capsOf("tv")} font={msg.font} className="text-slate-300 text-[12.5px]" /> : <div className="text-slate-300 text-[12.5px]">{plainChannelText(rendered.bodies.tv ?? "")}</div>}</div></div>
              ) : msgTab === "discord" ? (
                <DiscordCardPreview spec={card} doc={ev.doc} ruleName={title?.trim() || autoTitle} data={{ title: rendered.title, body: rendered.bodies.discord ?? "", fields: rendered.fields ?? [], image: rendered.image, status: rendered.status, print: rendered.print }} />
              ) : msgTab === "line" && lineCard ? (
                <LineCardPreview title={plainChannelText(rendered.title)} text={rendered.bodies.line ?? ""} tone={appLook?.tone ?? "info"} no={rendered.no}
                  {...(img?.chs.includes("line") && img.mode !== "off" ? { imgs: rendered.imgKeys, imgMode: img.mode === "big" || img.mode === "gallery" ? img.mode : "thumb", round: img.round } : {})} />
              ) : msgTab === "app" ? (
                <AlertAppPreview title={plainChannelText(rendered.title)} text={rendered.bodies.app ?? ""} font={msg.font} look={appLook} no={rendered.no} gif={gif?.chs.includes("app") ? gifPreviewUrl(gif.src) : undefined}
                  {...(img?.chs.includes("app") && img.mode !== "off" ? { imgs: rendered.imgKeys, imgMode: img.mode === "big" || img.mode === "gallery" ? img.mode : "thumb", round: img.round } : {})} />
              ) : (
                <div className="rounded-lg bg-slate-50 border border-slate-100 p-3"><div className="font-medium text-slate-800">{plainChannelText(rendered.title)}</div>{styled(msgTab) ? <IconText text={rendered.bodies[msgTab] ?? ""} caps={capsOf(msgTab)} font={msg.font} className="text-slate-600" /> : <div className="whitespace-pre-wrap text-slate-600">{plainChannelText(rendered.bodies[msgTab] ?? "")}</div>}</div>
              )}
            {rendered && msgTab !== "app" && !(msgTab === "line" && lineCard) && img?.chs.includes(msgTab) && <AlertImageStrip keys={rendered.imgKeys} spec={img} />}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {gif && msgTab !== "app" && gif.chs.includes(msgTab) && <img src={gifPreviewUrl(gif.src)} alt="" className="mt-2 max-h-32 rounded-lg" />}
          </section>
        </div>
      </div>
    </ERPModal>
  );
}
