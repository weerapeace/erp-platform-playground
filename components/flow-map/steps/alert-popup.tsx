"use client";
/**
 * 🔔 ป๊อปตั้งค่าแจ้งเตือน (เจ้าของเลือก 2026-12-13 · ทุกแผนก · Discord · ทีวี · แก้ข้อความได้ · ข้อเสนอ 1-7)
 *   4 ส่วน: เมื่อไหร่ (แผนก → เอกสาร → เหตุการณ์) · เงื่อนไข · ส่งทางไหน/ถึงใคร · ข้อความ (แก้เองต่อช่องทาง + ตัวอย่างจากเอกสารจริง)
 *   PC = 2 คอลัมน์ · มือถือ = เรียงลงมา · บันทึกเป็นกฎในก้อนเดียวกับกฎเส้นทางงาน (FlowRule · auto.when.key = "doc_event")
 *   ลองส่ง = ส่งหาคนกดเท่านั้น (ไม่เข้าห้อง Discord / LINE / ทีวีจริง) · ทะเบียน lib/doc-events · ตัวทำงาน lib/doc-events-server
 *   ใช้ของกลาง: ERPModal · ScrollTabs · UserPicker · Icon · useT · apiFetch · useToast
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { apiFetch } from "@/lib/api";
import { LINE_SLOTS } from "@/lib/line-registry";
import { DOC_EVENT_TRIGGER, ruleProblems, type FlowRule } from "@/lib/flow-steps";
import {
  EV_DEPTS, EV_DOCS, EV_KINDS, EV_OPS, EV_RELS, EV_TONES, EV_CHANNELS, EV_DIGESTS, docsOfDept, kindsOf, opsFor, relsOf, varsOf, evStatusLabel, evSummary,
  defaultTitle, defaultBody, defaultTv, type EvDept, type EvDoc, type EvKind, type EvChannel, type EvCond, type EvSpec, type EvWho, type EvTvSpec, type EvMsg, type EvOp,
} from "@/lib/doc-events";
import type { FlowStepsApi } from "./use-flow-steps";

type Opts = { tv: { id: string; name: string }[]; depts: { id: string; name: string; name_en?: string | null }[]; discord: { id: string; name: string; guild: string }[]; discord_ready: boolean; roles: { id: string; th: string; en: string }[] };
type Preview = { sample: { no: string; pass: boolean } | null; rendered: { title: string; bodies: Partial<Record<EvChannel, string>> } | null; recipients: string[] };
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
const CH_ORDER: EvChannel[] = ["app", "line", "email", "discord", "tv"];
const TV_ICONS = ["i:bell", "i:alert-triangle", "i:circle-check", "i:cash", "i:package", "i:building-factory-2", "i:file-text", "i:clock"];

export function AlertRulePopup({ open, onClose, step, api, rule }: { open: boolean; onClose: () => void; step: string; api: FlowStepsApi; rule: FlowRule | null }) {
  const t = useT();
  const toast = useToast();
  const init = rule?.ev ? rule.ev : { doc: "qt" as EvDoc, kind: "create" as EvKind };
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
  const [title, setTitle] = useState(rule?.title ?? "");
  const [live, setLive] = useState(rule ? rule.auto.status === "live" : true);
  const [opts, setOpts] = useState<Opts | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const d = EV_DOCS[ev.doc];
  const fields = Object.entries(d.fields);
  const mark = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { setDirty(true); fn(...a); };

  useEffect(() => {
    if (!open) return;
    let off = false;
    apiFetch("/api/flow-map/alerts").then((r) => r.json()).then((j) => { if (!off && j?.data) setOpts(j.data); }).catch(() => {});
    return () => { off = true; };
  }, [open]);

  const autoTitle = `${t(d.th, d.en)} · ${t(EV_KINDS[ev.kind].th, EV_KINDS[ev.kind].en)}`;
  const build = (): FlowRule => {
    const acts = CH_ORDER.filter((c) => chs.has(c)).map((c) => ({ key: EV_CHANNELS[c].act }));
    return {
      id: rule?.id ?? newId(), step, title: title.trim() || autoTitle, ...(rule?.title_en ? { title_en: rule.title_en } : {}),
      auto: { when: { key: DOC_EVENT_TRIGGER }, acts, status: live ? "live" : "plan" },
      to: { users, emails: emails.split(/[,\s]+/).map((e) => e.trim()).filter(Boolean), ...(line && chs.has("line") ? { line } : {}) },
      ev, ...(conds.length ? { xconds: conds, xjoin: join } : {}),
      ...((who.rels?.length || who.roles?.length || who.depts?.length) ? { who } : {}),
      ...(chs.has("tv") ? { tv } : {}), ...(chs.has("discord") && discord ? { discord } : {}),
      ...(Object.values(msg).some((v) => v && v.trim()) ? { msg } : {}), ...(digest ? { digest } : {}),
      updated_at: new Date().toISOString(),
    };
  };

  // ตัวอย่างจากเอกสารล่าสุดจริง (รอพิมพ์เสร็จ 0.6 วิ)
  const sig = JSON.stringify([ev, conds, join, msg, who, users.map((u) => u.id)]);
  useEffect(() => {
    if (!open) return;
    const h = setTimeout(() => {
      apiFetch("/api/flow-map/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "preview", rule: build() }) })
        .then((r) => r.json()).then((j) => setPreview(j?.data ?? null)).catch(() => setPreview(null));
    }, 600);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sig]);

  const pickDoc = (doc: EvDoc) => mark(() => { const k = kindsOf(doc).includes(ev.kind) ? ev.kind : "create"; setEv({ doc, kind: k }); setConds([]); setMsg({}); })();
  const pickKind = (kind: EvKind) => mark(() => setEv({ doc: ev.doc, kind, ...(kind === "overdue" ? { days: 0, date_col: EV_DOCS[ev.doc].dueCols[0] } : {}) }))();
  const toggleCh = (c: EvChannel) => mark(() => setChs((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; }))();
  const toggleIn = <K extends keyof EvWho>(k: K, v: string) => mark(() => setWho((w) => { const cur = (w[k] ?? []) as string[]; return { ...w, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] }; }))();
  const setCond = (i: number, p: Partial<EvCond>) => mark(() => setConds((cs) => cs.map((c, j) => (j === i ? { ...c, ...p } : c))))();
  const insertVar = (key: string) => {
    const el = bodyRef.current, cur = msg[msgTab] ?? defaultBody(ev, msgTab), tok = `{${key}}`;
    const at = el ? el.selectionStart : cur.length;
    setDirty(true);
    setMsg((m) => ({ ...m, [msgTab]: cur.slice(0, at) + tok + cur.slice(at) }));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + tok.length, at + tok.length); });
  };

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
  const chip = (on: boolean) => `inline-flex items-center gap-1 h-8 px-2.5 rounded-full border text-[12px] ${on ? "border-amber-400 bg-amber-50 text-amber-900" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const box = "rounded-xl border border-slate-200 bg-white p-3 space-y-2";
  const head = (n: number, th: string, en: string, icon: string) => <div className="flex items-center gap-1.5 text-[13px] font-medium text-slate-800"><span className="h-5 w-5 rounded-full bg-amber-500 text-white text-[11px] inline-flex items-center justify-center">{n}</span><Icon value={icon} size={14} />{t(th, en)}</div>;
  const sel = "h-8 px-2 rounded-lg border border-slate-200 bg-white text-[12.5px]";
  const rendered = preview?.rendered;

  return (
    <ERPModal open={open} onClose={onClose} title={rule ? t("แก้แจ้งเตือน", "Edit alert") : t("ตั้งค่าแจ้งเตือน", "Alert settings")} description={evSummary(ev, t)} size="xl" storageKey="flow-alert-popup" zIndex={60} hasUnsavedChanges={dirty} defaultExpanded={false}
      footer={
        <div className="flex flex-wrap items-center gap-2 w-full">
          <label className="inline-flex items-center gap-1.5 text-[12.5px] cursor-pointer"><input type="checkbox" checked={live} onChange={(e) => mark(setLive)(e.target.checked)} />{t("เปิดใช้งาน", "Enabled")}</label>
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
            <ScrollTabs activeKey={dept} className="border-b border-slate-100">
              {(Object.keys(EV_DEPTS) as EvDept[]).map((k) => (
                <button key={k} type="button" data-tab-key={k} onClick={() => setDept(k)} className={`h-9 px-2.5 whitespace-nowrap border-b-2 inline-flex items-center gap-1 ${dept === k ? "border-amber-500 text-amber-800 font-medium" : "border-transparent text-slate-500"}`}>
                  <Icon value={EV_DEPTS[k].icon} size={13} />{t(EV_DEPTS[k].th, EV_DEPTS[k].en)}</button>
              ))}
            </ScrollTabs>
            <div className="flex flex-wrap gap-1.5">{docsOfDept(dept).map((k) => <button key={k} type="button" onClick={() => pickDoc(k)} className={chip(ev.doc === k)}>{t(EV_DOCS[k].th, EV_DOCS[k].en)}</button>)}</div>
            <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">{kindsOf(ev.doc).map((k) => <button key={k} type="button" onClick={() => pickKind(k)} className={chip(ev.kind === k)}><Icon value={EV_KINDS[k].icon} size={12} />{t(EV_KINDS[k].th, EV_KINDS[k].en)}</button>)}</div>
            {ev.kind === "update" && (
              <div><div className="text-slate-500 mb-1">{t("แก้ช่องไหน (ไม่เลือก = ช่องไหนก็ได้)", "Which fields (none = any field)")}</div>
                <div className="flex flex-wrap gap-1">{fields.map(([c, f]) => { const on = ev.fields?.includes(c) ?? false; return <button key={c} type="button" onClick={() => mark(() => setEv({ ...ev, fields: on ? ev.fields!.filter((x) => x !== c) : [...(ev.fields ?? []), c] }))()} className={chip(on)}>{t(f.th, f.en)}</button>; })}</div></div>
            )}
            {ev.kind === "status" && (
              <div className="flex flex-wrap items-center gap-2">
                <select value={ev.from ?? ""} onChange={(e) => mark(() => setEv({ ...ev, from: e.target.value || undefined }))()} className={sel}><option value="">{t("จาก: สถานะใดก็ได้", "From: any")}</option>{d.statuses.map((s) => <option key={s} value={s}>{evStatusLabel(s, t)}</option>)}</select>
                <Icon value="i:chevron-right" size={14} className="text-slate-400" />
                <select value={ev.to ?? ""} onChange={(e) => mark(() => setEv({ ...ev, to: e.target.value || undefined }))()} className={sel}><option value="">{t("เป็น: สถานะใดก็ได้", "To: any")}</option>{d.statuses.map((s) => <option key={s} value={s}>{evStatusLabel(s, t)}</option>)}</select>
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
                    ? <select value={c.value ?? ""} onChange={(e) => setCond(i, { value: e.target.value })} className={sel}>{d.statuses.map((s) => <option key={s} value={s}>{evStatusLabel(s, t)}</option>)}</select>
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
            <div className="flex flex-wrap gap-1.5">{CH_ORDER.map((c) => <button key={c} type="button" onClick={() => toggleCh(c)} className={chip(chs.has(c))}><Icon value={EV_CHANNELS[c].icon} size={13} />{t(EV_CHANNELS[c].th, EV_CHANNELS[c].en)}</button>)}</div>
            {(chs.has("app") || chs.has("line") || chs.has("email")) && (
              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                {relsOf(ev.doc).length > 0 && <div className="flex flex-wrap items-center gap-1"><span className="text-slate-500 w-full sm:w-auto sm:mr-1">{t("คนที่เกี่ยวกับใบ", "Related people")}</span>
                  {relsOf(ev.doc).map((k) => <button key={k} type="button" onClick={() => toggleIn("rels", k)} className={chip(!!who.rels?.includes(k))}>{t(EV_RELS[k].th, EV_RELS[k].en)}</button>)}</div>}
                <div className="flex flex-wrap items-center gap-1"><span className="text-slate-500 w-full sm:w-auto sm:mr-1">{t("ตำแหน่ง", "Role")}</span>
                  {(opts?.roles ?? []).map((r) => <button key={r.id} type="button" onClick={() => toggleIn("roles", r.id)} className={chip(!!who.roles?.includes(r.id))}>{t(r.th, r.en)}</button>)}</div>
                {!!opts?.depts.length && <div className="flex flex-wrap items-center gap-1"><span className="text-slate-500 w-full sm:w-auto sm:mr-1">{t("แผนก", "Department")}</span>
                  {opts.depts.map((x) => <button key={x.id} type="button" onClick={() => toggleIn("depts", x.id)} className={chip(!!who.depts?.includes(x.id))}>{t(x.name, x.name_en || x.name)}</button>)}</div>}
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
              <div className="space-y-1.5 pt-1 border-t border-slate-100">
                <div className="flex flex-wrap items-center gap-1"><span className="text-slate-500 w-full sm:w-auto sm:mr-1">{t("จอ", "Screens")}</span>
                  <button type="button" onClick={() => mark(setTv)({ ...tv, devices: undefined })} className={chip(!tv.devices?.length)}>{t("ทุกจอ", "All")}</button>
                  {(opts?.tv ?? []).map((x) => { const on = !!tv.devices?.includes(x.id); return <button key={x.id} type="button" onClick={() => mark(setTv)({ ...tv, devices: on ? tv.devices!.filter((y) => y !== x.id) : [...(tv.devices ?? []), x.id] })} className={chip(on)}>{x.name}</button>; })}</div>
                <div className="flex flex-wrap items-center gap-1.5"><span className="text-slate-500">{t("สี", "Colour")}</span>
                  {(Object.keys(EV_TONES) as (keyof typeof EV_TONES)[]).map((k) => <button key={k} type="button" onClick={() => mark(setTv)({ ...tv, tone: k })} title={t(EV_TONES[k].th, EV_TONES[k].en)} className={`h-7 w-7 rounded-full border-2 ${tv.tone === k ? "border-slate-800" : "border-transparent"}`} style={{ background: EV_TONES[k].color }} />)}
                  <span className="text-slate-500 ml-2">{t("ไอคอน", "Icon")}</span>
                  {TV_ICONS.map((ic) => <button key={ic} type="button" onClick={() => mark(setTv)({ ...tv, icon: ic })} className={`h-7 w-7 inline-flex items-center justify-center rounded-lg border ${(tv.icon ?? "i:bell") === ic ? "border-slate-700 bg-slate-100" : "border-slate-200"}`}><Icon value={ic} size={14} /></button>)}
                </div>
                <div className="flex flex-wrap items-center gap-2">{t("โชว์", "Show")}<input type="number" min={5} max={120} value={tv.secs} onChange={(e) => mark(setTv)({ ...tv, secs: Math.max(5, Math.min(120, Number(e.target.value) || 10)) })} className={`${sel} w-16`} />{t("วินาที", "sec")}
                  <label className="inline-flex items-center gap-1 ml-2"><input type="checkbox" checked={tv.sound} onChange={(e) => mark(setTv)({ ...tv, sound: e.target.checked })} />{t("มีเสียง", "Sound")}</label></div>
              </div>
            )}
            <label className="flex items-center gap-2 pt-1 border-t border-slate-100"><span className="text-slate-500">{t("ส่งเมื่อ", "Send")}</span>
              <select value={digest} onChange={(e) => mark(setDigest)(Number(e.target.value))} className={`${sel} flex-1`}>{EV_DIGESTS.map(([m, th, en]) => <option key={m} value={m}>{t(th, en)}</option>)}</select></label>
          </section>
          {/* 4 ข้อความ */}
          <section className={box}>
            {head(4, "ข้อความ", "Message", "i:pencil")}
            <label className="flex items-center gap-2"><span className="w-16 text-slate-500">{t("ชื่อกฎ", "Rule name")}</span><input value={title} onChange={(e) => mark(setTitle)(e.target.value)} placeholder={autoTitle} className={`${sel} flex-1 min-w-0`} /></label>
            <label className="flex items-center gap-2"><span className="w-16 text-slate-500">{t("หัวข้อ", "Title")}</span><input value={msg.title ?? ""} onChange={(e) => mark(setMsg)({ ...msg, title: e.target.value })} placeholder={defaultTitle(ev)} className={`${sel} flex-1 min-w-0`} /></label>
            <ScrollTabs activeKey={msgTab} className="border-b border-slate-100">
              {CH_ORDER.filter((c) => chs.has(c)).map((c) => <button key={c} type="button" data-tab-key={c} onClick={() => setMsgTab(c)} className={`h-8 px-2.5 whitespace-nowrap border-b-2 ${msgTab === c ? "border-amber-500 text-amber-800" : "border-transparent text-slate-500"}`}>{t(EV_CHANNELS[c].th, EV_CHANNELS[c].en)}</button>)}
            </ScrollTabs>
            <textarea ref={bodyRef} rows={4} value={msg[msgTab] ?? defaultBody(ev, msgTab)} onChange={(e) => mark(setMsg)({ ...msg, [msgTab]: e.target.value })} className="w-full rounded-lg border border-slate-200 p-2 text-[12.5px] font-mono" />
            <div className="flex flex-wrap gap-1">{vars.map((v) => <button key={v.key} type="button" onClick={() => insertVar(v.key)} className="h-6 px-2 rounded-md bg-slate-100 text-[11.5px] hover:bg-amber-100">{`{${v.key}}`}</button>)}
              {msg[msgTab] && <button type="button" onClick={() => mark(setMsg)({ ...msg, [msgTab]: undefined })} className="h-6 px-2 text-[11.5px] text-slate-500 hover:underline">{t("คืนค่าเริ่มต้น", "Reset")}</button>}</div>
            <div className="text-slate-500">{t("ตัวอย่างจากใบล่าสุด", "Preview from latest document")}{preview?.sample ? ` (${preview.sample.no})` : ""}</div>
            {!rendered ? <div className="text-slate-400">{preview ? t("ยังไม่มีเอกสารชนิดนี้", "No documents of this type yet") : t("กำลังโหลด…", "Loading…")}</div>
              : msgTab === "tv" ? (
                <div className="rounded-2xl bg-slate-900 p-3 flex items-center gap-3"><span className="h-11 w-11 shrink-0 rounded-xl inline-flex items-center justify-center text-white" style={{ background: EV_TONES[tv.tone].color }}><Icon value={tv.icon ?? "i:bell"} size={22} /></span>
                  <div className="min-w-0"><div className="text-white font-semibold text-[15px] truncate">{rendered.title}</div><div className="text-slate-300 text-[12.5px]">{rendered.bodies.tv}</div></div></div>
              ) : msgTab === "discord" ? (
                <div className="rounded-lg bg-[#313338] p-3 text-[12.5px] text-slate-100"><div className="font-semibold">{rendered.title}</div><div className="whitespace-pre-wrap text-slate-300">{rendered.bodies.discord}</div></div>
              ) : (
                <div className="rounded-lg bg-slate-50 border border-slate-100 p-3"><div className="font-medium text-slate-800">{rendered.title}</div><div className="whitespace-pre-wrap text-slate-600">{rendered.bodies[msgTab]}</div></div>
              )}
          </section>
        </div>
      </div>
    </ERPModal>
  );
}
