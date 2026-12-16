"use client";
/**
 * ➡️ ป๊อปขั้นงาน — กดการ์ดในเส้นทางงานแล้วเด้งป๊อปของขั้นนั้น (เจ้าของเลือก 2026-12-13 ข้อ 1-6)
 *   หัว: ชื่อขั้น + "ตอนนี้ N ใบ" + ‹ › ไปขั้นก่อน/ถัดไป (ลูกศรซ้าย/ขวาบนคีย์บอร์ดก็ได้ — ยกเว้นตอนพิมพ์)
 *   บนสุด: ดูหน้าจริง (ป๊อปดูหน้า) · เปิดหน้าเต็ม · ขอให้ทำ
 *   "ขั้นนี้คืออะไร": นับอะไร · มาจาก → ขั้นนี้ → ไปไหน · ใครดูแล · ต่อไปทำอะไร — ระบบเขียนให้ (lib/flow-step-about) แอดมินแก้ได้ ไทย/อังกฤษ
 *     เก็บใน scene.about ผ่าน useFlowSteps (ย้อนกลับได้ + audit) · "ใช้ข้อความของระบบ" = ลบที่แก้
 *   การ์ดลิงก์: แจ้งเตือน (ป๊อปตั้งค่าแจ้งเตือนตัวเต็ม เลือกเอกสารของขั้นไว้แล้ว) · ระบบอัตโนมัติ (/master/automation?doc=…)
 *   โน้ต + โน้ตภายใน (FlowInternalNotes เดิม — แก้/แชร์ทีม/ลบ ได้เหมือนเดิม)
 *   แท็บ: ภาพรวม · กฎที่ตั้งไว้ (N) — กฎแจ้งเตือน + กฎอัตโนมัติของขั้นเป็นประโยคอ่านง่าย + เปิด/ปิด · รอยืนยัน/ทำเลย · ทำงานล่าสุด/7 วัน · ใครตั้ง · ปุ่มแก้
 *   ใช้ของกลาง: ScrollTabs · ERPModal · FlowInternalNotes · FlowRequestBox · AlertRulePopup · FlowStepRules · Icon · useT
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { FLOW_NODES } from "@/lib/flow-map";
import { AUTO_STATUS_META } from "@/lib/flow-automation";
import { EV_DOCS } from "@/lib/doc-events";
import { isDocEventTrigger, type FlowRule } from "@/lib/flow-steps";
import { stepRules, STEP_ABOUT_FIELDS, STEP_ABOUT_MAX, STEP_DOC, stepAbout, stepAboutDefault, stepNeighbors, type StepAboutEdit, type StepAboutField } from "@/lib/flow-step-about";
import { evSummary } from "@/lib/doc-events";
import { BUILTIN_AUTOMATIONS, actionLabel, chainLoop, chainProblems, condLabel, startLabels, type ChainRule } from "@/lib/automation-chain";
import { ToggleSwitch } from "@/components/toggle-switch";
import { useToast } from "@/components/toast";
import type { EvDoc } from "@/lib/doc-events";
import { FlowInternalNotes, type useFlowNotes } from "../notes";
import { FlowRequestBox, type useFlowBasket } from "../request";
import type { FlowStepsApi } from "./use-flow-steps";
import { FlowStepRules } from "./rules";
import { stepLook } from "./step-look";

// ป๊อปแก้กฎเปิดเมื่อกดเท่านั้น → โหลดตอนเปิด
const AlertRulePopup = dynamic(() => import("./alert-popup").then((m) => m.AlertRulePopup), { ssr: false });
const ChainRulePopup = dynamic(() => import("./chain-popup").then((m) => m.ChainRulePopup), { ssr: false });

type Health = Parameters<typeof FlowRequestBox>[0]["health"];
type Count = { text: string; n: number | null; bad: boolean; label?: string };

export function FlowStepPopup({ id, onNavigate, onClose, api, notesApi, basket, health, count, nameOf, onPreview, ruleLine, chName }: {
  id: string; onNavigate: (id: string) => void; onClose: () => void;
  api: FlowStepsApi; notesApi: ReturnType<typeof useFlowNotes>; basket: ReturnType<typeof useFlowBasket>; health: Health;
  count: Count; nameOf: (id: string) => string; onPreview: (id: string) => void;
  ruleLine: (r: FlowRule) => string; chName: (key: string) => string | undefined;
}) {
  const t = useT();
  const n = FLOW_NODES[id];
  const lk = stepLook(id);
  const nb = stepNeighbors(id);
  const [ask, setAsk] = useState(false);
  const [tab, setTab] = useState<"ov" | "rules">("ov");

  // ‹ › บนคีย์บอร์ด (ไม่ทำตอนพิมพ์ในช่อง)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.key === "ArrowLeft" && nb.prev) { e.preventDefault(); onNavigate(nb.prev); }
      if (e.key === "ArrowRight" && nb.next) { e.preventDefault(); onNavigate(nb.next); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [nb.prev, nb.next, onNavigate]);

  if (!n) return null;
  const notes = notesApi.notes.filter((x) => x.attach?.kind === "n" && x.attach.id === id);
  const promptNotes = notesApi.notes.map((x) => ({ attach: x.attach, text: x.text, author: x.author }));
  const navBtn = "h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30 disabled:hover:bg-transparent";
  const nowText = count.n == null ? count.text : t(`ตอนนี้ ${count.text} ใบ`, `${count.text} now`);

  return (
    <ERPModal open onClose={onClose} title={nameOf(id)} description={nowText} size="lg" defaultExpanded={false} storageKey="flow-step-popup"
      headerActions={
        <div className="flex items-center gap-0.5">
          <button type="button" className={navBtn} disabled={!nb.prev} onClick={() => nb.prev && onNavigate(nb.prev)} aria-label={t("ขั้นก่อนหน้า", "Previous step")} title={nb.prev ? `‹ ${nameOf(nb.prev)}` : undefined}><Icon value="i:chevron-right" size={16} className="rotate-180" /></button>
          <span className="text-[11.5px] tabular-nums text-slate-400 min-w-[2.6rem] text-center">{nb.index + 1}/{nb.total}</span>
          <button type="button" className={navBtn} disabled={!nb.next} onClick={() => nb.next && onNavigate(nb.next)} aria-label={t("ขั้นถัดไป", "Next step")} title={nb.next ? `${nameOf(nb.next)} ›` : undefined}><Icon value="i:chevron-right" size={16} /></button>
        </div>
      }>
      <StepTabs id={id} api={api} tab={tab} setTab={setTab} />
      {tab === "rules" ? <StepRulesTab id={id} api={api} ruleLine={ruleLine} chName={chName} /> : (
      <div className="space-y-4 text-[13px]">
        {/* หัว: ไอคอนขั้น + ตัวเลข */}
        <div className="flex items-center gap-3">
          <span className="h-11 w-11 shrink-0 rounded-xl inline-flex items-center justify-center" style={{ background: lk.bg, color: lk.fg }}><Icon value={lk.icon} size={22} animate="hover" /></span>
          <div className="min-w-0">
            <div className={`text-[22px] font-semibold tabular-nums leading-none ${count.bad ? "text-rose-600" : "text-slate-800"}`}>{count.text}</div>
            <div className="mt-1 text-[12px] text-slate-500 truncate">{count.label ?? n.sub}</div>
          </div>
        </div>

        {/* ปุ่มหลัก */}
        <div className="grid gap-2 sm:grid-cols-3">
          {n.href && <button type="button" onClick={() => onPreview(id)} className="h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 text-white text-[14px] font-medium hover:bg-amber-600"><Icon value="i:eye" size={16} />{t("ดูหน้าจริง", "Live page")}</button>}
          {n.href && <Link href={n.href} className="h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 text-amber-900 text-[14px] hover:bg-amber-50"><Icon value="i:external-link" size={16} />{t("เปิดหน้าเต็ม", "Open full page")}</Link>}
          <button type="button" onClick={() => setAsk((v) => !v)} aria-expanded={ask} className="h-11 px-4 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 text-slate-700 text-[14px] hover:bg-slate-50"><Icon value="i:message" size={16} />{t("ขอให้ทำ", "Request a change")}</button>
        </div>
        {ask && <FlowRequestBox kind="n" target={id} gaps={n.gaps ?? []} health={health} basket={basket} notes={promptNotes} />}

        <StepAbout id={id} api={api} nameOf={nameOf} onNavigate={onNavigate} />

        <RuleCounts id={id} api={api} onOpen={() => setTab("rules")} />
        <div className="grid gap-2 sm:grid-cols-2">
          <AlertsCard id={id} api={api} ruleLine={ruleLine} chName={chName} />
          <AutomationCard id={id} api={api} onAll={() => setTab("rules")} />
        </div>

        <section>
          <div className="mb-1 text-[13px] font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:note" size={15} />{t("โน้ต", "Notes")}</div>
          <div className="[&>div:first-child]:mt-1 [&>div:first-child]:border-t-0 [&>div:first-child]:pt-0">
            <FlowInternalNotes notes={notes} api={notesApi} attach={{ kind: "n", id }} view="ov" />
          </div>
        </section>
      </div>
      )}
    </ERPModal>
  );
}

/** "ขั้นนี้คืออะไร" — ระบบเขียนให้ · แอดมินแก้ได้ (ไทย/อังกฤษ) · ใช้ข้อความของระบบ = ลบที่แก้ */
function StepAbout({ id, api, nameOf, onNavigate }: { id: string; api: FlowStepsApi; nameOf: (id: string) => string; onNavigate: (id: string) => void }) {
  const t = useT();
  const { lang } = useLang();
  const en = lang === "en";
  const edit = api.scene.about?.[id];
  const a = stepAbout(id, edit, en);
  const nb = stepNeighbors(id);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<StepAboutEdit>({});
  useEffect(() => { setEditing(false); }, [id]);
  const def = stepAboutDefault(id);
  const label: Record<StepAboutField, [string, string, string]> = {
    what: ["นับอะไร / สถานะ", "What it counts", "i:hash"],
    who: ["ใครดูแล", "Who looks after it", "i:users"],
    next: ["ต่อไปทำอะไร", "What happens next", "i:chevron-right"],
  };
  const start = () => { setForm({ ...(edit ?? {}) }); setEditing(true); };
  const saveAbout = async (next: StepAboutEdit | null, msg: string) => {
    const about = { ...(api.scene.about ?? {}) };
    if (next && Object.keys(next).some((k) => k !== "updated_at" && (next as Record<string, string>)[k]?.trim())) about[id] = { ...next, updated_at: new Date().toISOString() };
    else delete about[id];
    if (await api.save({ ...api.scene, about }, msg)) setEditing(false);
  };
  const chip = (sid: string | undefined, cur = false) => sid
    ? cur ? <span className="inline-flex items-center h-7 px-2.5 rounded-full bg-amber-500 text-white text-[12px] font-medium">{nameOf(sid)}</span>
      : <button type="button" onClick={() => onNavigate(sid)} className="inline-flex items-center h-7 px-2.5 rounded-full border border-amber-200 bg-white text-amber-900 text-[12px] hover:bg-amber-50">{nameOf(sid)}</button>
    : <span className="inline-flex items-center h-7 px-2.5 rounded-full border border-dashed border-slate-200 text-slate-400 text-[12px]">{nb.prev ? t("จบ", "End") : t("เริ่ม", "Start")}</span>;
  const inp = "w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12.5px] focus:border-amber-400 focus:outline-none";
  return (
    <section className="rounded-xl border border-amber-100 bg-amber-50/30 p-3 space-y-2.5">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-[13px] font-semibold text-slate-700 flex items-center gap-1.5"><Icon value="i:info-circle" size={15} />{t("ขั้นนี้คืออะไร", "About this step")}</span>
        {api.canEdit && !editing && <button type="button" onClick={start} className="h-7 px-2.5 inline-flex items-center gap-1 text-[12px] rounded-full border border-amber-200 text-amber-800 hover:bg-amber-50"><Icon value="i:pencil" size={12} />{t("แก้ข้อความ", "Edit text")}</button>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5" aria-label={t("ลำดับขั้น", "Step order")}>
        {chip(nb.prev)}<Icon value="i:chevron-right" size={13} className="text-amber-400" />{chip(id, true)}<Icon value="i:chevron-right" size={13} className="text-amber-400" />{chip(nb.next)}
      </div>
      {editing ? (
        <div className="space-y-2.5">
          {STEP_ABOUT_FIELDS.map((f) => (
            <div key={f} className="space-y-1">
              <div className="text-[12px] font-medium text-slate-600">{t(label[f][0], label[f][1])}</div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                <textarea rows={3} maxLength={STEP_ABOUT_MAX} className={inp} value={form[f] ?? ""} placeholder={def.th[f]} onChange={(e) => setForm({ ...form, [f]: e.target.value })} aria-label={t(`${label[f][0]} (ไทย)`, `${label[f][1]} (Thai)`)} />
                <textarea rows={3} maxLength={STEP_ABOUT_MAX} className={inp} value={form[`${f}_en`] ?? ""} placeholder={def.en[f]} onChange={(e) => setForm({ ...form, [`${f}_en`]: e.target.value })} aria-label={t(`${label[f][0]} (อังกฤษ)`, `${label[f][1]} (English)`)} />
              </div>
            </div>
          ))}
          <div className="text-[11.5px] text-slate-500">{t("ช่องว่าง = ใช้ข้อความที่ระบบเขียน (ตัวจาง) · ช่องอังกฤษว่าง = ใช้ข้อความไทยที่แก้", "Blank = the system text (greyed) · blank English = uses your Thai text")}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={api.saving} onClick={() => void saveAbout(form, t("บันทึกคำอธิบายขั้นแล้ว", "Step text saved"))} className="h-8 px-3 rounded-full bg-amber-500 text-white text-[12.5px] hover:bg-amber-600 disabled:opacity-50">{t("บันทึก", "Save")}</button>
            <button type="button" onClick={() => setEditing(false)} className="h-8 px-3 rounded-full border border-slate-200 bg-white text-[12.5px] hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            {edit && <button type="button" disabled={api.saving} onClick={() => void saveAbout(null, t("กลับไปใช้ข้อความของระบบแล้ว", "Back to the system text"))} className="ml-auto h-8 px-3 rounded-full text-[12.5px] text-slate-600 hover:bg-slate-100 disabled:opacity-50">{t("ใช้ข้อความของระบบ", "Use system text")}</button>}
          </div>
        </div>
      ) : (
        <dl className="space-y-2">
          {STEP_ABOUT_FIELDS.map((f) => (
            <div key={f} className="flex gap-2">
              <dt className="shrink-0 mt-0.5 h-6 w-6 rounded-md bg-white border border-amber-100 inline-flex items-center justify-center text-amber-700" title={t(label[f][0], label[f][1])}><Icon value={label[f][2]} size={13} /></dt>
              <dd className="min-w-0">
                <div className="text-[11.5px] font-medium text-slate-500">{t(label[f][0], label[f][1])}{a.edited[f] && <span className="ml-1.5 rounded px-1 bg-sky-50 text-sky-700 text-[10.5px]">{t("แก้โดยแอดมิน", "edited")}</span>}</div>
                <div className="whitespace-pre-line break-words text-slate-700">{a[f]}</div>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

const cardCls = "rounded-xl border border-slate-200 p-3 space-y-2";

/** การ์ดแจ้งเตือน: N กฎ · ช่องทาง → ป๊อปตั้งค่าแจ้งเตือนตัวเต็ม (เลือกเอกสารของขั้นไว้แล้ว) · ลิสต์กฎ แก้/ลบ */
function AlertsCard({ id, api, ruleLine, chName }: { id: string; api: FlowStepsApi; ruleLine: (r: FlowRule) => string; chName: (key: string) => string | undefined }) {
  const t = useT();
  const list = api.scene.rules.filter((r) => r.step === id && !r.deleted_at);
  const liveN = list.filter((r) => r.auto.status === "live").length;
  const chans = [...new Set(list.flatMap((r) => r.auto.acts.map((a) => chName(a.key ?? "")).filter((x): x is string => !!x)))];
  const [pop, setPop] = useState<FlowRule | "new" | null>(null);
  const [full, setFull] = useState(false);
  useEffect(() => { setPop(null); setFull(false); }, [id]);
  const doc = STEP_DOC[id];
  const trash = (r: FlowRule) => api.save({ ...api.scene, rules: api.scene.rules.map((x) => (x.id === r.id ? { ...x, deleted_at: new Date().toISOString() } : x)) }, t("ย้ายแจ้งเตือนไปถังขยะแล้ว", "Alert moved to trash"));
  return (
    <section className={cardCls}>
      <div className="flex items-center gap-2">
        <span className="h-8 w-8 rounded-lg bg-amber-50 text-amber-700 inline-flex items-center justify-center"><Icon value="i:bell" size={16} /></span>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-semibold text-slate-700">{t("แจ้งเตือน", "Alerts")}</div>
          <div className="text-[11.5px] text-slate-500 truncate">{list.length ? t(`${list.length} กฎ · เปิด ${liveN}${chans.length ? ` · ${chans.join(", ")}` : ""}`, `${list.length} rules · ${liveN} on${chans.length ? ` · ${chans.join(", ")}` : ""}`) : t("ยังไม่มีแจ้งเตือน", "No alerts yet")}</div>
        </div>
      </div>
      {list.length > 0 && (
        <div className="space-y-1">
          {list.slice(0, 5).map((r) => {
            const meta = AUTO_STATUS_META[r.auto.status], ev = isDocEventTrigger(r.auto.when?.key);
            return (
              <div key={r.id} className="flex items-start gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 text-[12px]">
                <span className="flex-1 min-w-0 text-slate-700 break-words">{ev ? <>{r.title}<span className="block text-[11px] text-slate-500">{evSummary(r.ev, t)}</span></> : ruleLine(r)}</span>
                <span className={`shrink-0 px-1.5 rounded border text-[10.5px] ${meta.cls}`}>{t(meta.th, meta.en)}</span>
                {api.canEdit && <>
                  <button type="button" onClick={() => (ev ? setPop(r) : setFull(true))} aria-label={t("แก้", "Edit")} className="shrink-0 text-slate-400 hover:text-slate-700"><Icon value="i:pencil" size={13} /></button>
                  <button type="button" onClick={() => void trash(r)} aria-label={t("ลบ", "Delete")} className="shrink-0 text-slate-400 hover:text-rose-600"><Icon value="i:trash" size={13} /></button>
                </>}
              </div>
            );
          })}
          {list.length > 5 && <div className="text-[11.5px] text-slate-400">{t(`…และอีก ${list.length - 5} กฎ`, `…and ${list.length - 5} more`)}</div>}
        </div>
      )}
      {api.canEdit ? (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setPop("new")} className="h-8 px-3 inline-flex items-center gap-1 rounded-full bg-amber-500 text-white text-[12.5px] hover:bg-amber-600"><Icon value="i:plus" size={13} />{t("ตั้งแจ้งเตือน", "Set up an alert")}</button>
          <button type="button" onClick={() => setFull((v) => !v)} aria-expanded={full} className="text-[12px] text-amber-800 hover:underline">{full ? t("ซ่อนกฎแบบละเอียด", "Hide detailed rules") : t("กฎแบบละเอียด (เงื่อนไข · สร้างงาน · ประวัติ) ›", "Detailed rules (conditions · tasks · history) ›")}</button>
        </div>
      ) : <div className="text-[11.5px] text-slate-400">{t("เพิ่ม/แก้แจ้งเตือนได้เฉพาะแอดมิน", "Only admins can add or edit alerts")}</div>}
      {full && <div className="rounded-lg border border-amber-100 p-2"><FlowStepRules step={id} stepLabel={FLOW_NODES[id]?.label ?? id} api={api} /></div>}
      {pop && <AlertRulePopup open onClose={() => setPop(null)} step={id} api={api} rule={pop === "new" ? null : pop} doc={doc} />}
    </section>
  );
}

/** การ์ดระบบอัตโนมัติ: N กฎ · เปิดกี่ตัว · กดกฎ/เพิ่มกฎ = ป๊อปตัวแก้ซ้อนในป๊อปนี้ (ไม่ไปหน้าอื่น) */
function AutomationCard({ id, api, onAll }: { id: string; api: FlowStepsApi; onAll: () => void }) {
  const t = useT();
  const doc = STEP_DOC[id];
  const { chains } = stepRules(api.scene, id);
  const on = chains.filter((c) => c.on).length;
  const [pop, setPop] = useState<string | null>(null);
  useEffect(() => { setPop(null); }, [id]);
  return (
    <section className={cardCls}>
      <div className="flex items-center gap-2">
        <span className="h-8 w-8 rounded-lg bg-sky-50 text-sky-700 inline-flex items-center justify-center"><Icon value="i:bolt" size={16} /></span>
        <div className="flex-1 min-w-0">
          <div className="text-[13px] font-semibold text-slate-700">{t("ระบบอัตโนมัติ", "Automation")}</div>
          <div className="text-[11.5px] text-slate-500 truncate">{chains.length ? t(`${chains.length} กฎ · เปิดใช้ ${on}`, `${chains.length} rules · ${on} on`) : t("ยังไม่มีกฎ", "No rules yet")}</div>
        </div>
      </div>
      <div className="text-[12px] text-slate-500">
        {doc ? t(`เมื่อ${EV_DOCS[doc].th}เปลี่ยน → ให้ระบบทำต่อเอง (เปลี่ยนสถานะใบที่ผูก · เปิดเอกสารร่าง · สร้างงาน · แจ้งเตือน)`, `When a ${EV_DOCS[doc].en.toLowerCase()} changes → let the system follow up (linked status · draft documents · tasks · alerts)`)
          : t("ให้ระบบทำต่อเองเมื่อเอกสารเปลี่ยน", "Let the system follow up when documents change")}
      </div>
      {chains.slice(0, 3).map((c) => (
        <button key={c.id} type="button" onClick={() => setPop(c.id)} className="w-full flex items-center gap-1.5 rounded-lg bg-slate-50 px-2 py-1.5 text-left text-[12px] hover:bg-sky-50">
          <span className={`h-2 w-2 shrink-0 rounded-full ${c.on ? "bg-emerald-500" : "bg-slate-300"}`} aria-hidden />
          <span className="flex-1 min-w-0 truncate text-slate-700">{c.title ? t(c.title, c.title_en || c.title) : `${startLabels(c, t).join(t(" หรือ ", " or "))} → ${c.then.map((x) => actionLabel(x, t)).join(", ")}`}</span>
          <Icon value="i:pencil" size={12} className="shrink-0 text-slate-400" />
        </button>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        {api.canEdit && <button type="button" onClick={() => setPop("new")} className="h-8 px-3 inline-flex items-center gap-1 rounded-full bg-sky-600 text-white text-[12.5px] hover:bg-sky-700"><Icon value="i:plus" size={13} />{t("เพิ่มกฎอัตโนมัติ", "Add automation rule")}</button>}
        {chains.length > 3 && <button type="button" onClick={onAll} className="text-[12px] text-sky-800 hover:underline">{t(`ดูทั้งหมด ${chains.length} กฎ ›`, `See all ${chains.length} rules ›`)}</button>}
      </div>
      {pop && <ChainRulePopup rule={pop} doc={doc} api={api} onClose={() => setPop(null)} />}
    </section>
  );
}

/** สิ่งที่ระบบทำเองอยู่แล้วของเอกสารขั้นนี้ (ดูอย่างเดียว) */
const builtinsOf = (doc?: EvDoc) => (doc ? BUILTIN_AUTOMATIONS.filter((b) => b.docs.includes(doc)) : []);

/** บรรทัดสรุปบนหน้าภาพรวม: แจ้งเตือน N · อัตโนมัติ N · ระบบทำเอง N → แท็บกฎ */
function RuleCounts({ id, api, onOpen }: { id: string; api: FlowStepsApi; onOpen: () => void }) {
  const t = useT();
  const r = stepRules(api.scene, id), b = builtinsOf(STEP_DOC[id]).length;
  const chip = (icon: string, label: string, n: number, cls: string) => (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] ${cls}`}><Icon value={icon} size={13} />{label} <b className="font-semibold tabular-nums">{n}</b></span>
  );
  return (
    <button type="button" onClick={onOpen} className="w-full flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-left hover:bg-slate-50">
      {chip("i:bell", t("แจ้งเตือน", "Alerts"), r.alerts.length, "bg-amber-50 text-amber-800")}
      {chip("i:bolt", t("อัตโนมัติ", "Automation"), r.chains.length, "bg-sky-50 text-sky-800")}
      {chip("i:robot", t("ระบบทำเอง", "Built in"), b, "bg-slate-100 text-slate-600")}
      <span className="ml-auto text-[12px] text-slate-500 inline-flex items-center gap-0.5">{t("ดูกฎ", "See rules")}<Icon value="i:chevron-right" size={13} /></span>
    </button>
  );
}

/** แท็บ ภาพรวม / กฎที่ตั้งไว้ (N) — 0 กฎ = แท็บจาง ไม่มีตัวเลข */
function StepTabs({ id, api, tab, setTab }: { id: string; api: FlowStepsApi; tab: "ov" | "rules"; setTab: (v: "ov" | "rules") => void }) {
  const t = useT();
  const r = stepRules(api.scene, id), n = r.alerts.length + r.chains.length + builtinsOf(STEP_DOC[id]).length;
  const items: ["ov" | "rules", string, boolean][] = [["ov", t("ภาพรวม", "Overview"), false], ["rules", n ? t(`กฎที่ตั้งไว้ (${n})`, `Rules (${n})`) : t("กฎที่ตั้งไว้", "Rules"), !n]];
  return (
    <ScrollTabs activeKey={tab} className="mb-3 border-b border-amber-100">
      {items.map(([k, label, dim]) => (
        <button key={k} type="button" data-tab-key={k} onClick={() => setTab(k)}
          className={`h-10 px-3 text-[13px] whitespace-nowrap border-b-2 ${tab === k ? "border-amber-500 text-amber-800 font-medium" : dim ? "border-transparent text-slate-400 hover:text-slate-600" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{label}</button>
      ))}
    </ScrollTabs>
  );
}

const fmtWhen = (iso: string, en: boolean) => new Date(iso).toLocaleString(en ? "en-GB" : "th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** แท็บกฎ 3 กลุ่ม (เจ้าของเลือก 2026-12-13): แจ้งเตือน (ส่งข้อความหาคน) · อัตโนมัติ (เปลี่ยนสถานะ/ทำงานต่อ) · ระบบทำเอง (ดูอย่างเดียว)
 *   สวิตช์เปิด/ปิดในรายการ (ย้อนกลับได้จากแจ้งผลมุมจอ) · กดแก้กฎอัตโนมัติ = ป๊อปตัวแก้ซ้อน ไม่ไปหน้าอื่น */
/** เปิด/ปิดกฎ (ของกลาง · ใช้ใน StepRulesTab + แท็บแจ้งเตือน/อัตโนมัติ หน้า /tasks/workflow) · onChainProblem = เปิดตัวแก้กฎที่เปิดไม่ได้ */
export function useRuleToggles(api: FlowStepsApi, onChainProblem: (id: string) => void) {
  const t = useT();
  const toast = useToast();
  const setChainPop = onChainProblem;
  // เปิด/ปิดกฎแจ้งเตือน (ใช้งานอยู่ ↔ ปิดไว้) — กฎที่ยังเป็นแผน/กำลังทำ ไม่มีสวิตช์
  const toggleAlert = (r: FlowRule, on: boolean) => api.save({ ...api.scene, rules: api.scene.rules.map((x) => (x.id === r.id ? { ...x, auto: { ...x.auto, status: on ? "live" : "off" }, updated_at: new Date().toISOString() } : x)) },
    on ? t("เปิดแจ้งเตือนแล้ว", "Alert turned on") : t("ปิดแจ้งเตือนแล้ว", "Alert turned off"));
  // เปิด/ปิดกฎอัตโนมัติ — เปิดได้เมื่อกฎไม่มีปัญหา · กฎที่อาจวนกัน เตือนแล้วให้ไปเปิดในตัวแก้
  const toggleChain = (c: ChainRule, on: boolean) => {
    const all = api.scene.chains ?? [];
    if (on) {
      const bad = chainProblems(c, all, t);
      if (bad.length) { toast.error(t(`เปิดไม่ได้: ${bad[0]}`, `Can't turn on: ${bad[0]}`)); setChainPop(c.id); return; }
      if (chainLoop(all.map((x) => (x.id === c.id ? { ...x, on: true } : x))).length) { toast.error(t("กฎนี้อาจวนกับกฎอื่น — เปิดในตัวแก้เพื่อดูรายละเอียด", "This rule may loop with others — open it to review")); setChainPop(c.id); return; }
    }
    void api.save({ ...api.scene, chains: all.map((x) => (x.id === c.id ? { ...x, on, updated_at: new Date().toISOString() } : x)) }, on ? t("เปิดกฎอัตโนมัติแล้ว", "Automation rule on") : t("ปิดกฎอัตโนมัติแล้ว", "Automation rule off"));
  };
  return { toggleAlert, toggleChain };
}

export function StepRulesTab({ id, api, ruleLine, chName, status }: {
  id: string; api: FlowStepsApi; ruleLine: (r: FlowRule) => string; chName: (key: string) => string | undefined;
  /** กรองเฉพาะกฎที่เกี่ยวกับสถานะนี้ (ป๊อป Workflow งาน) — ตั้งแจ้งเตือนใหม่ = เลือก "เปลี่ยนสถานะเป็น…" ไว้ให้ */
  status?: string;
}) {
  const t = useT();
  const toast = useToast();
  const all = stepRules(api.scene, id);
  // กล่องสถานะ: แจ้งเตือนของสถานะนี้ + แจ้งเตือนที่ไม่ผูกสถานะ (สร้างใหม่ · แก้ไข · เกินกำหนด …) — เดิมซ่อน ทำให้เพิ่มจากกล่องแล้วเปลี่ยนเหตุการณ์ = บันทึกแล้วแต่หายจากจอ (บั๊กที่เจ้าของเจอ 2026-12-14)
  const anyStatus = (r: FlowRule) => !!r.ev && r.ev.kind !== "status";
  const alerts = status ? all.alerts.filter((r) => r.ev?.to === status || r.ev?.from === status || anyStatus(r)) : all.alerts;
  const chains = status ? all.chains.filter((c) => c.when.some((w) => w.to === status || w.from === status) || c.then.some((a) => a.type === "move" && a.status === status)) : all.chains;
  const doc = STEP_DOC[id];
  const builtins = status ? [] : builtinsOf(doc);
  const [pop, setPop] = useState<FlowRule | "new" | null>(null);
  const [chainPop, setChainPop] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  useEffect(() => { setPop(null); setChainPop(null); setFull(false); }, [id]);
  const runText = (rid: string) => { const r = api.runs[rid]; return r ? t(`ทำงานล่าสุด ${fmtWhen(r.last, false)} · 7 วัน ${r.n7 ?? 0} ครั้ง`, `Last ran ${fmtWhen(r.last, true)} · ${r.n7 ?? 0} in 7 days`) : t("ยังไม่เคยทำงาน (90 วัน)", "Hasn't run (90 days)"); };
  const pill = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]";
  const editBtn = "h-7 px-2.5 inline-flex items-center gap-1 rounded-full border border-slate-200 text-[12px] text-slate-700 hover:bg-slate-50";
  const chainText = (c: ChainRule) => {
    const w = startLabels(c, t).join(t(" หรือ ", " or "));
    const iff = c.if.items.map((x) => condLabel(x, c.when[0]?.doc ?? c.time?.doc, t)).join(c.if.join === "and" ? t(" และ ", " and ") : t(" หรือ ", " or "));
    const th = c.then.map((a, i) => `${i + 1}) ${actionLabel(a, t)}`).join(" ");
    return { w, iff, th };
  };
  const { toggleAlert, toggleChain } = useRuleToggles(api, setChainPop);
  const head = (icon: string, title: string, tag: string, tagCls: string, add?: () => void, addLabel?: string) => (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[13px] font-semibold text-slate-700 flex items-center gap-1.5"><Icon value={icon} size={15} />{title}</span>
      <span className={`${pill} ${tagCls}`}>{tag}</span>
      {add && api.canEdit && <button type="button" onClick={add} className={`${editBtn} ml-auto`}><Icon value="i:plus" size={12} />{addLabel}</button>}
    </div>
  );
  return (
    <div className="space-y-4 text-[13px]">
      <section className="space-y-2">
        {head("i:bell", t(`แจ้งเตือน (${alerts.length})`, `Alerts (${alerts.length})`), t("ส่งข้อความหาคน", "Messages people"), "bg-amber-50 text-amber-800", () => setPop("new"), t("เพิ่มแจ้งเตือน", "Add alert"))}
        {alerts.map((r) => {
          const meta = AUTO_STATUS_META[r.auto.status], ev = isDocEventTrigger(r.auto.when?.key);
          const chans = [...new Set(r.auto.acts.map((a) => chName(a.key ?? "")).filter((x): x is string => !!x))];
          const canToggle = api.canEdit && (r.auto.status === "live" || r.auto.status === "off");
          return (
            <div key={r.id} className="rounded-xl border border-slate-200 p-3 space-y-1.5">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0 font-medium text-slate-800 break-words">{r.title || ruleLine(r)}</div>
                {canToggle && <ToggleSwitch on={r.auto.status === "live"} onChange={(v) => void toggleAlert(r, v)} label={t("เปิดใช้", "On")} size="sm" />}
              </div>
              <div className="text-[12.5px] text-slate-600 break-words">{ev ? evSummary(r.ev, t) : ruleLine(r)}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {status && anyStatus(r) && <span className={`${pill} border border-violet-200 bg-violet-50 text-violet-700`} title={t("ไม่ผูกสถานะ — โชว์ในทุกกล่อง", "Not tied to a status — shown on every box")}>{t("ทุกสถานะ", "Any status")}</span>}
                {!canToggle && <span className={`${pill} border ${meta.cls}`}>{t(meta.th, meta.en)}</span>}
                {chans.length > 0 && <span className={`${pill} bg-slate-100 text-slate-600`}>{t("ทาง", "Via")} {chans.join(", ")}</span>}
                <span className={`${pill} bg-slate-50 text-slate-500`}>{runText(r.id)}</span>
                {api.canEdit && <button type="button" onClick={() => (ev ? setPop(r) : setFull(true))} className={`${editBtn} ml-auto`}><Icon value="i:pencil" size={12} />{t("แก้", "Edit")}</button>}
              </div>
            </div>
          );
        })}
        {!alerts.length && <div className="text-[12px] text-slate-400">{t("ยังไม่มีแจ้งเตือน", "No alerts yet")}</div>}
        {full && <div className="rounded-lg border border-amber-100 p-2"><FlowStepRules step={id} stepLabel={FLOW_NODES[id]?.label ?? id} api={api} /></div>}
      </section>

      <section className="space-y-2">
        {head("i:bolt", t(`อัตโนมัติ (${chains.length})`, `Automation (${chains.length})`), t("เปลี่ยนสถานะ / ทำงานต่อให้", "Changes status / follows up"), "bg-sky-50 text-sky-800", () => setChainPop("new"), t("เพิ่มกฎอัตโนมัติ", "Add automation rule"))}
        {chains.map((c) => {
          const x = chainText(c), auto = c.then.filter((a) => a.mode === "auto").length, conf = c.then.length - auto;
          return (
            <div key={c.id} className="rounded-xl border border-slate-200 p-3 space-y-1.5">
              <div className="flex items-start gap-2">
                <div className="flex-1 min-w-0 font-medium text-slate-800 break-words">{c.title ? t(c.title, c.title_en || c.title) : x.th}</div>
                {api.canEdit ? <ToggleSwitch on={c.on} onChange={(v) => toggleChain(c, v)} label={t("เปิดใช้", "On")} size="sm" />
                  : <span className={`${pill} ${c.on ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{c.on ? t("เปิดใช้", "On") : t("ปิดอยู่", "Off")}</span>}
              </div>
              <div className="text-[12.5px] text-slate-600 break-words space-y-0.5">
                <div><b className="font-medium text-sky-800">{t("เมื่อ", "When")}</b> {x.w}</div>
                {x.iff && <div><b className="font-medium text-sky-800">{t("ถ้า", "If")}</b> {x.iff}</div>}
                <div><b className="font-medium text-sky-800">{t("ให้ทำ", "Then")}</b> {x.th}</div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {conf > 0 && <span className={`${pill} bg-amber-100 text-amber-800`}>{t(`รอยืนยัน ${conf}`, `${conf} to confirm`)}</span>}
                {auto > 0 && <span className={`${pill} bg-emerald-50 text-emerald-700`}>{t(`ทำเลย ${auto}`, `${auto} automatic`)}</span>}
                <span className={`${pill} bg-slate-50 text-slate-500`}>{runText(c.id)}</span>
                {c.owner && <span className={`${pill} text-slate-400`}>{t(`ตั้งโดย ${c.owner.name}`, `Set by ${c.owner.name}`)}</span>}
                <button type="button" onClick={() => setChainPop(c.id)} className={`${editBtn} ml-auto`}><Icon value="i:pencil" size={12} />{api.canEdit ? t("แก้", "Edit") : t("ดู", "View")}</button>
              </div>
            </div>
          );
        })}
        {!chains.length && <div className="text-[12px] text-slate-400">{t("ยังไม่มีกฎอัตโนมัติ", "No automation rules yet")}</div>}
      </section>

      <section className="space-y-2">
        {status ? null : head("i:robot", t(`ระบบทำเอง (${builtins.length})`, `Built in (${builtins.length})`), t("ดูอย่างเดียว · ไม่ต้องตั้ง", "View only · nothing to set"), "bg-slate-100 text-slate-600")}
        {builtins.map((b) => (
          <div key={b.th} className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[12.5px] text-slate-600">
            <Icon value="i:lock" size={13} className="mt-0.5 shrink-0 text-slate-400" />
            <span className="min-w-0 break-words">{t(b.th, b.en)}</span>
          </div>
        ))}
        {!builtins.length && !status && <div className="text-[12px] text-slate-400">{t("ขั้นนี้ระบบยังไม่ได้ทำอะไรเอง", "Nothing built in for this step")}</div>}
      </section>

      {!api.canEdit && <div className="text-[11.5px] text-slate-400">{t("ตั้งกฎได้เฉพาะแอดมิน", "Only admins can set rules")}</div>}
      {pop && <AlertRulePopup open onClose={() => setPop(null)} step={id} api={api} rule={pop === "new" ? null : pop} doc={doc} ev={status && doc ? { doc, kind: "status", to: status } : undefined} />}
      {chainPop && <ChainRulePopup rule={chainPop} doc={doc} api={api} onClose={() => setChainPop(null)} />}
    </div>
  );
}
