"use client";

/**
 * ⚡ ระบบอัตโนมัติ — /master/automation (เจ้าของเลือก 2026-12-12 แบบ A หน้าเต็มในเมนู + ข้อเสนอ 1-5)
 *   ศูนย์รวมกฎที่เดียว:
 *     กฎอัตโนมัติ  = เมื่อ (หลายเหตุการณ์) → ถ้า (หลายเงื่อนไข) → ให้ทำ (เปลี่ยนสถานะใบที่ผูก/แจ้งเตือน/สร้างงาน/ความเห็น · รอยืนยัน/ทำเลย รายอย่าง) — components/automation/chain-rules (2026-12-13)
 *     กฎแจ้งเตือน/งาน = กฎเดิมของเส้นทางงาน แยกตามขั้น (ตัวแก้เดียวกับป๊อปในแดชบอร์ดผลิต)
 *     รอยืนยัน     = การ์ดที่รอคนกด (ตัวเดียวกับป๊อป)
 *     ระบบทำเอง   = สิ่งที่โค้ดทำให้อยู่แล้ว (ดูอย่างเดียว จะได้ไม่ตั้งซ้ำ)
 *     ประวัติ      = ทุกอย่างที่ระบบทำ + ย้อนกลับ (สถานะ: ถ้าประตูย้อนได้ · สร้างงาน: ปิดงาน)
 *   กฎเก็บที่ /api/flow-map/steps · ตัวทำงาน /api/cron/automation ทุก 5 นาที · กติกา lib/automation-chain · คู่มือ docs/automation.md
 */
import { useCallback, useEffect, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { BUILTIN_AUTOMATIONS, CHAIN_ACT_TYPES, CHAIN_DOCS, isChainDoc, type ChainActType } from "@/lib/automation-chain";
import { EV_DOCS, isEvDoc } from "@/lib/doc-events";
import { FLOW_STEP_IDS, FLOW_STEP_SHORT } from "@/lib/flow-steps";
import { FLOW_NODES } from "@/lib/flow-map";
import { useFlowSteps } from "@/components/flow-map/steps/use-flow-steps";
import { FlowStepRules } from "@/components/flow-map/steps/rules";
import { FlowInbox, useFlowInboxCount } from "@/components/flow-map/steps/inbox";
import { ChainRules } from "@/components/automation/chain-rules";

type Hist = { id: string; at: string; rule: string; mode: string; type: string; doc: string; no: string; src: string; from: string; to: string; text: string; failed: string | null; revert: boolean; undone: boolean; by: string | null };
type Info = { ready: boolean; pending: number; history: Hist[] };
type Tab = "chains" | "rules" | "inbox" | "builtin" | "history";

export default function AutomationPage() {
  const t = useT();
  const canView = usePermission("products.view");
  if (!canView) return <PlaygroundShell><AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์ดูข้อมูลการผลิต (products.view)", "This page needs products.view")} /></PlaygroundShell>;
  return <PlaygroundShell><Automation /></PlaygroundShell>;
}

function Automation() {
  const t = useT();
  const toast = useToast();
  const api = useFlowSteps();
  const inboxCount = useFlowInboxCount();
  const [inboxN, setInboxN] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>("chains");
  const [info, setInfo] = useState<Info | null>(null);
  const [infoErr, setInfoErr] = useState(false);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState<string>(FLOW_STEP_IDS[0]);

  const load = useCallback(async () => {
    try {
      const j = await apiFetch("/api/automation").then((r) => r.json());
      if (j?.error) throw new Error(j.error);
      setInfo(j.data as Info); setInfoErr(false);
    } catch { setInfoErr(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const runNow = async () => {
    setRunning(true);
    try {
      const j = await apiFetch("/api/automation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "run" }) }).then((r) => r.json());
      if (j?.error) throw new Error(j.error);
      const d = j.data as { events: number; stopped: number; rules: { cards: number; done: number; failed: number }[] };
      const cards = d.rules.reduce((a, r) => a + r.cards, 0), done = d.rules.reduce((a, r) => a + r.done, 0), failed = d.rules.reduce((a, r) => a + r.failed, 0);
      toast.success(t(`ตรวจ ${d.events} เหตุการณ์ · การ์ดใหม่ ${cards} · ทำให้ ${done}${failed ? ` · ไม่สำเร็จ ${failed}` : ""}${d.stopped ? ` · หยุดกันวน ${d.stopped}` : ""}`, `Checked ${d.events} events · ${cards} new cards · ${done} done${failed ? ` · ${failed} failed` : ""}${d.stopped ? ` · ${d.stopped} stopped (loop guard)` : ""}`));
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ทำไม่สำเร็จ", "Failed")); }
    finally { setRunning(false); }
  };
  const undo = async (h: Hist) => {
    try {
      const j = await apiFetch("/api/automation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "undo", id: h.id }) }).then((r) => r.json());
      if (j?.error) throw new Error(j.error);
      toast.success(t(`ย้อน ${h.no} กลับแล้ว`, `${h.no} reverted`)); void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนไม่สำเร็จ", "Undo failed")); }
  };

  const nInbox = inboxN ?? inboxCount;
  const chainsN = (api.scene.chains ?? []).filter((c) => !c.deleted_at).length;
  const rulesN = api.scene.rules.filter((r) => !r.deleted_at).length;
  const stepName = (id: string) => { const s = FLOW_STEP_SHORT[id]; return s ? t(s.th, s.en) : FLOW_NODES[id]?.label ?? id; };
  const stName = (d: string, s: string) => { const x = isChainDoc(d) ? CHAIN_DOCS[d].statuses[s] : undefined; return x ? t(x.th, x.en) : s; };
  const docName = (d: string) => (isEvDoc(d) ? t(EV_DOCS[d].th, EV_DOCS[d].en) : d);
  const histLine = (h: Hist) => h.type === "status" ? `${docName(h.doc)} ${h.no}: ${stName(h.doc, h.from)} → ${stName(h.doc, h.to)}`
    : `${t(CHAIN_ACT_TYPES[h.type as ChainActType]?.th ?? h.type, CHAIN_ACT_TYPES[h.type as ChainActType]?.en ?? h.type)} · ${docName(h.doc)} ${h.no}${h.text ? ` · ${h.text}` : ""}`;

  return (
    <div className="mx-auto max-w-[1400px] p-3 sm:p-5 space-y-3">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="flex items-center gap-2 text-lg font-semibold text-slate-800"><Icon value="i:bolt" size={20} className="text-amber-500" />{t("ระบบอัตโนมัติ", "Automation")}</h1>
          <p className="text-[13px] text-slate-500">{t("เมื่อเอกสารหนึ่งเปลี่ยนสถานะ → เอกสารที่เกี่ยวข้องเปลี่ยนตาม · รวมกฎแจ้งเตือน/สร้างงานทั้งหมดไว้ที่เดียว", "When one document changes status → related documents follow · all alert/task rules in one place")}</p>
        </div>
        {api.canEdit && (
          <button type="button" onClick={() => void runNow()} disabled={running || info?.ready === false}
            className="h-9 px-3 inline-flex items-center gap-1 rounded-lg border border-amber-300 text-amber-800 text-[13px] hover:bg-amber-50 disabled:opacity-50">
            <Icon value="i:refresh" size={14} />{running ? t("กำลังตรวจ…", "Checking…") : t("ตรวจตอนนี้", "Check now")}{info?.pending ? ` (${info.pending})` : ""}
          </button>
        )}
      </div>
      {info?.ready === false && (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">{t("ยังไม่ได้เปิดตัวจดการเปลี่ยนสถานะในฐานข้อมูล — ตั้งกฎไว้ก่อนได้ แต่ยังไม่ทำงานจนกว่าจะเปิด", "Status-change logging isn't switched on in the database yet — you can set rules, they start once it's on")}</div>
      )}
      {(api.error || infoErr) && <div className="text-[12px] text-amber-700">{api.error ?? t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load")} · <button type="button" className="underline" onClick={() => { void api.reload(); void load(); }}>{t("ลองใหม่", "Retry")}</button></div>}
      {!api.canEdit && !api.loading && <div className="text-[12px] text-slate-500">{t("ดูได้อย่างเดียว — แก้กฎได้เฉพาะผู้ดูแลระบบ", "View only — admins can edit rules")}</div>}

      <ScrollTabs activeKey={tab} onChange={(k) => setTab(k as Tab)} items={[
        { key: "chains", label: t("กฎอัตโนมัติ", "Automation rules"), count: chainsN },
        { key: "rules", label: t("กฎแจ้งเตือน/งาน", "Alert & task rules"), count: rulesN },
        { key: "inbox", label: t("รอยืนยัน", "To confirm"), count: nInbox || undefined },
        { key: "builtin", label: t("ระบบทำเอง", "Built in") },
        { key: "history", label: t("ประวัติ", "History") },
      ]} />

      {api.loading ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 rounded-xl bg-slate-100 animate-pulse" />)}</div>
      ) : tab === "chains" ? (
        <ChainRules api={api} />
      ) : tab === "rules" ? (
        <div className="space-y-2">
          <ScrollTabs activeKey={step} onChange={setStep} items={FLOW_STEP_IDS.map((id) => ({ key: id, label: stepName(id), count: api.scene.rules.filter((r) => r.step === id && !r.deleted_at).length || undefined }))} />
          <div className="rounded-xl border border-slate-200 bg-white p-3"><FlowStepRules key={step} step={step} stepLabel={stepName(step)} api={api} /></div>
        </div>
      ) : tab === "inbox" ? (
        <div className="rounded-xl border border-slate-200 bg-white p-3"><FlowInbox onCount={setInboxN} /></div>
      ) : tab === "builtin" ? (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          <div className="px-3 py-2 text-[12.5px] text-slate-500">{t("สิ่งที่ระบบทำให้อยู่แล้ว — ไม่ต้องตั้งกฎซ้ำ (ดูอย่างเดียว)", "What the system already does — no need to add rules (view only)")}</div>
          {BUILTIN_AUTOMATIONS.map((b) => (
            <div key={b.th} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-[13px]">
              <Icon value="i:lock" size={14} className="text-slate-400" /><span className="text-slate-700">{t(b.th, b.en)}</span>
              <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500">{t("ระบบทำเอง", "Built in")}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {!info ? <div className="p-4 text-[13px] text-slate-500">{t("กำลังโหลด…", "Loading…")}</div>
            : info.history.length === 0 ? <div className="p-6 text-center text-[13px] text-slate-500">{t("ยังไม่มีอะไรที่ระบบอัตโนมัติทำ", "Nothing done by automation yet")}</div>
            : info.history.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-[12.5px]">
                <span className="text-slate-400 tabular-nums">{new Date(h.at).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${h.failed ? "bg-rose-100 text-rose-800" : h.mode === "auto" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{h.failed ? t("ไม่สำเร็จ", "Failed") : h.mode === "auto" ? t("ทำให้แล้ว", "Done") : t("ขึ้นการ์ด", "Card")}</span>
                <span className="text-slate-700 min-w-0 break-words">{histLine(h)}</span>
                {h.failed && <span className="text-rose-700">· {h.failed}</span>}
                <span className="text-slate-400">· {h.rule}</span>
                {h.undone ? <span className="ml-auto text-[11px] text-slate-400">{t("ย้อนแล้ว", "Undone")}</span>
                  : api.canEdit && h.mode === "auto" && h.revert ? <button type="button" onClick={() => void undo(h)} className="ml-auto h-7 px-2 rounded-md border border-slate-200 hover:bg-slate-50">{t("ย้อนกลับ", "Undo")}</button>
                  : h.mode === "auto" && !h.failed && h.type === "status" ? <span className="ml-auto text-[11px] text-slate-400">{t("ย้อนเองที่เอกสาร", "Undo in the document")}</span> : null}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
