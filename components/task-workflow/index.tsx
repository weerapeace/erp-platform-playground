"use client";
/**
 * 🧭 ป๊อป "ตั้งค่า Workflow" ของหน้างาน (/tasks) — เจ้าของเลือก 2026-12-14: แบบ A ป๊อปอัป + ข้อ 1, 2, 3, 5 · รอบ 2: แท็บ งาน · คอนเทนต์ (โพสต์+อัลบั้ม) · ช่าง Pattern + จำแท็บล่าสุด
 *   แท็บ เส้นทางงาน: ผังสถานะ (กล่อง = งานที่เปิดอยู่ + เกินกำหนด · ลูกศร = ย้ายขั้นใน 60 วัน) · กดกล่อง = แผงขวา (มือถือ = ใต้ผัง)
 *     แผง: มาจาก/ไปต่อ · รายการงานในขั้น (เกินกำหนดก่อน · กดเปิดงาน) · แบบกฎสำเร็จรูป · กฎแจ้งเตือน/อัตโนมัติของสถานะนี้
 *   แท็บ กฎทั้งหมด: กฎทุกข้อของงาน + สิ่งที่ระบบทำเอง · แท็บ รอยืนยัน: การ์ดของกฎแบบ "รอยืนยัน" (กล่องเดียวกับฝ่ายผลิต)
 *   ระบบกฎ = ตัวเดียวกับเส้นทางงานฝ่ายผลิต (useFlowSteps · AlertRulePopup · ChainRulePopup · StepRulesTab) ห้ามทำชุดที่ 2
 *     → แก้/ปิด/ลบ(ถังขยะ)/ย้อนกลับได้ + ประวัติ audit ผ่าน /api/flow-map/steps เหมือนเดิม · ตั้งกฎได้เฉพาะแอดมิน (canEdit)
 *   สถานะ/เส้นทางจริงแก้ที่ /tasks/settings?tab=status (ผังนี้อ่านจากที่นั่น) · ตัวเลข = /api/creative-tasks/workflow · กติกา lib/task-workflow
 *   แท็บ บอทไลน์ (Ref) + กล่องจากไลน์ = components/task-workflow/line-ref-bot.tsx (docs/line-ref-bot.md)
 *   ใช้ของกลาง: ERPModal · ScrollTabs · Icon · useT · FlowInbox · StepRulesTab · ChainRulePopup · statusColor
 */
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { statusColor } from "@/lib/creative-status-colors";
import { automationHref, templatesFor, type ChainRule } from "@/lib/automation-chain";
import type { EvDoc } from "@/lib/doc-events";
import { stepRules } from "@/lib/flow-step-about";
import { TW_SETTINGS_HREF, TW_STEP, layoutStatuses, twItemHref, twLabel, type TwData, type TwFlow, type TwStatus, type TwTask } from "@/lib/task-workflow";
import { useFlowSteps } from "@/components/flow-map/steps/use-flow-steps";
import { StepRulesTab } from "@/components/flow-map/steps/step-popup";
import { FlowInbox } from "@/components/flow-map/steps/inbox";
import { ReviewFlowCard, useReviewFlowBadge } from "./review-flow-card";
import { BuiltinAlerts } from "./builtin-alerts";
import { CH, ruleLine } from "@/components/flow-map/steps";
import dynamic from "next/dynamic";

// แท็บ/ป๊อปที่เปิดเมื่อกดเท่านั้น → โหลดตอนเปิด (หน้าแคนวาส /tasks/workflow เบาลง)
const LineRefBotSettings = dynamic(() => import("./line-ref-bot").then((m) => m.LineRefBotSettings), { ssr: false });
const LineRefInbox = dynamic(() => import("./line-ref-bot").then((m) => m.LineRefInbox), { ssr: false });
const ChainRulePopup = dynamic(() => import("@/components/flow-map/steps/chain-popup").then((m) => m.ChainRulePopup), { ssr: false });

const fmt = (n: number) => n.toLocaleString("th-TH");
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
/** คำเรียกของแต่ละเส้นทาง [ไทย, อังกฤษ] */
export const UNIT: Record<TwFlow, [string, string]> = { task: ["งาน", "tasks"], post: ["โพสต์", "posts"], album: ["อัลบั้ม", "albums"], pt: ["ตั๋ว", "tickets"] };
type Tab = "task" | "content" | "pt" | "rules" | "inbox" | "linebot" | "lineinbox";
const TAB_KEY = "task-workflow-tab";   // จำแท็บล่าสุด (ต่อเครื่อง/คน) — ข้อ 3
const isTab = (v: unknown): v is Tab => typeof v === "string" && ["task", "content", "pt", "rules", "inbox", "linebot", "lineinbox"].includes(v);

export function TaskWorkflowPopup({ onClose, onOpenTask }: { onClose: () => void; onOpenTask: (id: string) => void }) {
  const t = useT();
  const api = useFlowSteps();
  const [tab, setTabRaw] = useState<Tab>(() => { try { const v = localStorage.getItem(TAB_KEY); return isTab(v) ? v : "task"; } catch { return "task"; } });
  const setTab = (v: Tab) => { setTabRaw(v); try { localStorage.setItem(TAB_KEY, v); } catch { /* โหมดส่วนตัว */ } };
  const [lineCount, setLineCount] = useState(0);
  const nRules = (["task", "post", "pt"] as const).reduce((a, k) => { const r = stepRules(api.scene, k); return a + r.alerts.length + r.chains.length; }, 0);
  const settingsHref = tab === "content" ? TW_SETTINGS_HREF.post : tab === "pt" ? TW_SETTINGS_HREF.pt : TW_SETTINGS_HREF.task;
  const tabs: [Tab, string][] = [
    ["task", t("งาน (Task)", "Tasks")], ["content", t("คอนเทนต์", "Content")], ["pt", t("ช่าง Pattern", "Pattern")],
    ["rules", nRules ? t(`กฎทั้งหมด (${nRules})`, `All rules (${nRules})`) : t("กฎทั้งหมด", "All rules")], ["inbox", t("รอยืนยัน", "To confirm")],
    ["linebot", t("บอทไลน์ (Ref)", "LINE bot (Ref)")], ["lineinbox", lineCount ? t(`กล่องจากไลน์ (${lineCount})`, `LINE inbox (${lineCount})`) : t("กล่องจากไลน์", "LINE inbox")],
  ];

  return (
    <ERPModal open onClose={onClose} size="xl" storageKey="task-workflow-popup"
      title={t("ตั้งค่า Workflow", "Workflow settings")}
      description={t("ผังเส้นทางสถานะ งาน · คอนเทนต์ · ช่าง Pattern + ตั้งแจ้งเตือนและกฎอัตโนมัติ (ระบบเดียวกับฝ่ายผลิต)", "Status flows for tasks, content and pattern work + alerts and automation (same system as production)")}
      headerActions={
        <div className="flex items-center gap-1">
          <Link href={`/tasks/workflow?flow=${tab === "content" ? "post" : tab === "pt" ? "pt" : "task"}`} className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-[12px] text-violet-700 hover:bg-violet-50" title={t("เปิดผังแบบแคนวาส (จัดกล่อง · ไอคอน · พนักงาน)", "Open the canvas page (arrange · icons · staff)")}>
            <Icon value="i:map" size={13} /><span className="hidden sm:inline">{t("หน้าแคนวาส", "Canvas page")}</span>
          </Link>
          {tab !== "rules" && tab !== "inbox" && tab !== "linebot" && tab !== "lineinbox" && (
            <Link href={settingsHref} className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-[12px] text-slate-600 hover:bg-slate-100" title={tab === "task" ? t("เพิ่ม/แก้สถานะและเส้นทางที่ย้ายได้", "Add or edit statuses and allowed moves") : t("เปิดหน้าของเส้นทางนี้", "Open this flow's page")}>
              <Icon value={tab === "task" ? "i:settings" : "i:external-link"} size={13} /><span className="hidden sm:inline">{tab === "task" ? t("แก้สถานะ/เส้นทาง", "Edit statuses") : t("เปิดหน้า", "Open page")}</span>
            </Link>
          )}
          <Link href="/tasks/mail-rules" className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-[12px] text-slate-600 hover:bg-slate-100" title={t("เมลจากแพลตฟอร์ม → สร้างงานเตือนอัตโนมัติ", "Platform emails become reminder tasks")}>
            <Icon value="i:mail" size={13} /><span className="hidden sm:inline">{t("อีเมลเป็นงาน", "Email to task")}</span>
          </Link>
          <Link href={automationHref("task")} className="h-8 px-2.5 inline-flex items-center gap-1 rounded-lg text-[12px] text-slate-600 hover:bg-slate-100">
            <Icon value="i:bolt" size={13} /><span className="hidden sm:inline">{t("ระบบอัตโนมัติ", "Automation")}</span>
          </Link>
        </div>
      }>
      <ScrollTabs activeKey={tab} className="mb-3 border-b border-slate-200">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" data-tab-key={k} onClick={() => setTab(k)}
            className={`h-10 px-3 text-[13px] whitespace-nowrap border-b-2 ${tab === k ? "border-violet-500 text-violet-800 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{label}</button>
        ))}
      </ScrollTabs>

      {tab === "rules" ? (
        api.loading ? <Loading /> : (
          <div className="space-y-5">
            {([["task", t("งาน (Task)", "Tasks")], ["post", t("โพสต์คอนเทนต์", "Content posts")], ["pt", t("ตั๋วงานช่าง Pattern", "Pattern tickets")]] as const).map(([k, label]) => (
              <section key={k} className="space-y-2">
                <div className="text-[13px] font-semibold text-slate-700">{label}</div>
                <BuiltinAlerts flow={k} />
                <div className="text-[12.5px] font-medium text-slate-700 pt-1">{t("กฎที่ตั้งเอง", "Your rules")}</div>
                <StepRulesTab id={k} api={api} ruleLine={(r) => ruleLine(r, t)} chName={(x) => CH(t)[x]} />
              </section>
            ))}
            <section className="space-y-2">
              <div className="text-[13px] font-semibold text-slate-700">{t("แจ้งเตือน LINE ฝ่ายอื่น", "LINE alerts for other teams")}</div>
              <BuiltinAlerts flow="line" />
            </section>
          </div>
        )
      ) : tab === "inbox" ? (
        <FlowInbox />
      ) : tab === "linebot" ? (
        <LineRefBotSettings />
      ) : tab === "lineinbox" ? (
        <LineRefInbox onOpenTask={onOpenTask} onCount={setLineCount} />
      ) : tab === "content" ? (
        <div className="space-y-6">
          <FlowView flow="post" api={api} onOpenTask={onOpenTask} caption={t("โพสต์ในปฏิทินคอนเทนต์", "Posts in the content calendar")} />
          <FlowView flow="album" api={api} onOpenTask={onOpenTask} caption={t("อัลบั้ม Contents — สถานะคิดจากโพสต์ที่ผูก (ดูผัง/ตัวเลขได้ ตั้งกฎตามสถานะไม่ได้)", "Content albums — status comes from linked posts (view only, no status rules)")} />
        </div>
      ) : (
        <FlowView key={tab} flow={tab} api={api} onOpenTask={onOpenTask} />
      )}
    </ERPModal>
  );
}

/** ผัง + ตัวเลข + แผงของเส้นทางเดียว */
function FlowView({ flow, api, onOpenTask, caption }: { flow: TwFlow; api: ReturnType<typeof useFlowSteps>; onOpenTask: (id: string) => void; caption?: string }) {
  const t = useT();
  const en = useLang().lang === "en";
  const [data, setData] = useState<TwData | null>(null);
  const [err, setErr] = useState<null | "fail" | "perm">(null);
  const [sel, setSel] = useState<string | null>(null);
  const step = TW_STEP[flow];
  const [u, uEn] = UNIT[flow];
  const reviewBadge = useReviewFlowBadge(flow === "task");   // ป้ายบนกล่อง "รอตรวจ" (ส่งตรวจผ่าน Discord / ในระบบ)

  const load = useCallback(() => {
    setErr(null);
    apiFetch(`/api/creative-tasks/workflow?flow=${flow}`).then(async (r) => {
      if (r.status === 401 || r.status === 403) { setErr("perm"); return; }
      const j = await r.json();
      if (j?.error || !j?.data) { setErr("fail"); return; }
      const d = j.data as TwData;
      setData(d);
      // เปิดมาเลือกขั้นที่เกินกำหนดมากสุด (ไม่มี = ขั้นที่มีของมากสุดที่ยังไม่จบ)
      const open = d.statuses.filter((s) => !s.is_terminal);
      setSel((s) => s ?? ([...open].sort((a, b) => (d.counts[b.key]?.overdue ?? 0) - (d.counts[a.key]?.overdue ?? 0) || (d.counts[b.key]?.n ?? 0) - (d.counts[a.key]?.n ?? 0))[0]?.key ?? d.statuses[0]?.key ?? null));
    }).catch(() => setErr("fail"));
  }, [flow]);
  useEffect(() => { load(); }, [load]);

  const st = useMemo(() => new Map((data?.statuses ?? []).map((s) => [s.key, s])), [data]);
  const name = useCallback((k: string) => twLabel(st.get(k), en, k), [st, en]);
  const sum = useMemo(() => {
    if (!data) return null;
    const open = data.statuses.filter((s) => !s.is_terminal).reduce((a, s) => a + (data.counts[s.key]?.n ?? 0), 0);
    const overdue = Object.values(data.counts).reduce((a, c) => a + c.overdue, 0);
    const done = data.statuses.filter((s) => s.is_terminal && s.key !== "cancelled" && s.key !== "closed").reduce((a, s) => a + (data.counts[s.key]?.n ?? 0), 0);
    return { open, overdue, done, moves: data.moves.reduce((a, m) => a + m.n, 0) };
  }, [data]);

  if (err === "perm") return <div className="py-6 text-center text-[13px] text-slate-500">{caption && <div className="mb-1 font-medium text-slate-700">{caption}</div>}{t("คุณไม่มีสิทธิ์ดูส่วนนี้", "You don't have access to this section")}</div>;
  if (err) return (
    <div className="py-10 text-center text-[13px] text-slate-500 space-y-2">
      <div>{t("โหลดข้อมูลเส้นทางไม่สำเร็จ", "Couldn't load this flow")}</div>
      <button type="button" onClick={load} className="h-8 px-3 rounded-lg border border-slate-200 text-[12.5px] hover:bg-slate-50">{t("ลองใหม่", "Try again")}</button>
    </div>
  );
  if (!data || !sum) return <Loading />;
  return (
    <div className="space-y-3">
      {caption && <div className="text-[13px] font-semibold text-slate-700">{caption}</div>}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Metric label={t(`${u}ที่ยังไม่จบ`, `Open ${uEn}`)} value={fmt(sum.open)} />
        <Metric label={t("เกินกำหนด", "Overdue")} value={fmt(sum.overdue)} bad={sum.overdue > 0} />
        <Metric label={t("จบแล้ว", "Finished")} value={fmt(sum.done)} />
        <Metric label={t(`ย้ายขั้น ${data.days} วัน`, `Moves in ${data.days} days`)} value={flow === "album" ? "—" : fmt(sum.moves)} />
      </div>
      {data.statuses.length === 0 ? (
        <div className="py-8 text-center text-[13px] text-slate-500">{t("ยังไม่มีสถานะ", "No statuses yet")}</div>
      ) : (
        <div className="grid gap-3 2xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-1.5">
            <FlowGraph data={data} sel={sel} onPick={setSel} name={name} unit={[u, uEn]} badges={reviewBadge ? { need_review: reviewBadge } : undefined} rulesOf={(k) => (step ? statusRuleCount(api.scene, step, k) : 0)} />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-500">
              {flow !== "album" && <span className="inline-flex items-center gap-1"><span className="inline-block w-5 border-t-2 border-slate-400" />{t(`ตัวเลขบนลูกศร = ${u}ที่ย้ายใน ${data.days} วัน`, `Arrow number = moves in ${data.days} days`)}</span>}
              <span className="inline-flex items-center gap-1"><span className="inline-block w-5 border-t-2 border-dashed border-slate-300" />{flow === "album" ? t("ลำดับขั้น", "Stage order") : t("ย้ายได้ แต่ยังไม่มีการย้าย", "Allowed, no moves yet")}</span>
              {flow !== "album" && <span>{t("ยกเลิก / เปิดใหม่ ทำได้จากหลายขั้น — โชว์เส้นเฉพาะที่เคยเกิด", "Cancel / reopen work from many steps — lines show only when used")}</span>}
            </div>
          </div>
          {sel && st.get(sel) && <StatusPanel key={`${flow}:${sel}`} flow={flow} s={st.get(sel)!} data={data} name={name} api={api} onPick={setSel} onOpenTask={onOpenTask} />}
        </div>
      )}
    </div>
  );
}

const Loading = () => { const t = useT(); return <div className="py-10 text-center text-[13px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>; };
function Metric({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <div className="text-[11.5px] text-slate-500">{label}</div>
      <div className={`text-[20px] font-semibold tabular-nums leading-tight ${bad ? "text-rose-600" : "text-slate-800"}`}>{value}</div>
    </div>
  );
}

/** กฎที่เกี่ยวกับสถานะนี้ (ตัวเลขมุมกล่อง) — เกณฑ์เดียวกับ StepRulesTab status=… */
/** กฎของสถานะหนึ่ง: แจ้งเตือนที่เกิดตอนเข้า/ออกสถานะนี้ + อัตโนมัติที่เริ่มจาก/ย้ายมาที่สถานะนี้ (การ์ดใต้กล่องบนแคนวาสวางแผน) */
export function statusRules(scene: Parameters<typeof stepRules>[0], step: string, k: string) {
  const r = stepRules(scene, step);
  return {
    alerts: r.alerts.filter((x) => x.ev?.to === k || x.ev?.from === k),
    chains: r.chains.filter((c) => c.when.some((w) => w.to === k || w.from === k) || c.then.some((a) => a.type === "move" && a.status === k)),
  };
}
export function statusRuleCount(scene: Parameters<typeof stepRules>[0], step: string, k: string): number {
  const r = statusRules(scene, step, k);
  return r.alerts.length + r.chains.length;
}

/** ผัง: PC = ทางหลักแถวบน (ซ้าย→ขวา) + ทางแยกแถวล่าง · จอแคบ = ทางหลักลงล่างคอลัมน์ซ้าย ทางแยกคอลัมน์ขวา */
function FlowGraph({ data, sel, onPick, name, rulesOf, unit, badges }: { data: TwData; sel: string | null; onPick: (k: string) => void; name: (k: string) => string; rulesOf: (k: string) => number; unit: [string, string]; badges?: Record<string, string> }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const slots = useMemo(() => layoutStatuses(data.statuses, data.transitions), [data]);
  const cols = Math.max(1, ...slots.map((s) => s.col + 1));
  // แนวนอนต้องมีช่องว่างระหว่างกล่อง ≥ 40px ให้ลูกศร+ตัวเลขโผล่ · ไม่พอ = แนวตั้ง
  const GAP = 40, fitBW = (w - 24 - (cols - 1) * GAP) / cols;
  const narrow = w > 0 && fitBW < 84;
  const BW = narrow ? Math.min(150, w * 0.42) : Math.min(124, fitBW), BH = 74;
  const step = narrow ? 104 : cols > 1 ? (w - BW - 24) / (cols - 1) : 0;   // ระยะกล่องติดกัน
  const pos = useMemo(() => {
    const m = new Map<string, [number, number]>();
    for (const s of slots) {
      if (narrow) m.set(s.key, [s.row ? w * 0.76 : w * 0.27, 50 + s.col * 104 + (s.row ? 52 : 0)]);
      else { const gx = cols > 1 ? (w - BW - 24) / (cols - 1) : 0; m.set(s.key, [12 + BW / 2 + s.col * gx, s.row ? 178 : 54]); }
    }
    return m;
  }, [slots, narrow, w, cols, BW]);
  const h = narrow ? 50 + (cols - 1) * 104 + 52 + 60 : slots.some((s) => s.row) ? 228 : 110;
  const movesOf = (a: string, b: string) => data.moves.find((m) => m.from === a && m.to === b)?.n ?? 0;
  const term = new Set(data.statuses.filter((s) => s.is_terminal).map((s) => s.key));
  // เส้นที่วาด: ทางตามตั้งค่า (ไม่นับ ยกเลิก/เปิดใหม่ที่ยังไม่เคยเกิด) + การย้ายจริงที่ข้ามขั้น (ย้ายแบบข้ามขั้น โดยแอดมิน)
  const edges = useMemo(() => {
    const out: { a: string; b: string; n: number; allowed: boolean }[] = [];
    const seen = new Set<string>();
    for (const tr of data.transitions) {
      const n = movesOf(tr.from_key, tr.to_key);
      if ((tr.to_key === "cancelled" || term.has(tr.from_key)) && !n) continue;
      if (!pos.has(tr.from_key) || !pos.has(tr.to_key)) continue;
      seen.add(`${tr.from_key}>${tr.to_key}`); out.push({ a: tr.from_key, b: tr.to_key, n, allowed: true });
    }
    for (const m of data.moves) if (!seen.has(`${m.from}>${m.to}`) && pos.has(m.from) && pos.has(m.to)) out.push({ a: m.from, b: m.to, n: m.n, allowed: false });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, pos]);
  const maxN = Math.max(1, ...edges.map((e) => e.n));
  const maxC = Math.max(1, ...data.statuses.map((s) => data.counts[s.key]?.n ?? 0));

  return (
    <div ref={ref} className="relative rounded-2xl border border-slate-200 bg-slate-50/60 overflow-hidden" style={{ height: w ? h : 220 }} role="group" aria-label={t("ผังสถานะงาน", "Task status flow")}>
      {w > 0 && (<>
        <svg className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
          <defs>
            <marker id="tw-ar" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#94a3b8" /></marker>
            <marker id="tw-ar2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#7c3aed" /></marker>
          </defs>
          {edges.map((e) => {
            const [x1, y1] = pos.get(e.a)!, [x2, y2] = pos.get(e.b)!;
            const back = edges.some((o) => o.a === e.b && o.b === e.a);
            const lit = sel === e.a || sel === e.b;
            // ตัดปลายเส้นที่ขอบกล่อง · เส้นสวน = โค้งออกข้าง · ขั้นที่ไม่ติดกันในแถวเดียว = โค้งข้ามด้านบน/ข้าง
            const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
            const cut = (Math.abs(dx) / L > Math.abs(dy) / L ? BW / 2 : BH / 2) + 4;
            const sx = x1 + (dx / L) * cut, sy = y1 + (dy / L) * cut, ex = x2 - (dx / L) * cut, ey = y2 - (dy / L) * cut;
            const sameRow = Math.abs(dy) < 1 && !narrow, sameCol = Math.abs(dx) < 1 && narrow;
            const far = (sameRow && Math.abs(dx) > step * 1.5) || (sameCol && Math.abs(dy) > step * 1.5);
            const bend = back ? 16 : far ? (sameRow ? -46 : 60) : 0;
            const mx = (sx + ex) / 2 + (bend ? (-dy / L) * bend : 0), my = (sy + ey) / 2 + (bend ? (dx / L) * bend : 0);
            const d = bend ? `M${sx} ${sy} Q${mx} ${my} ${ex} ${ey}` : `M${sx} ${sy} L${ex} ${ey}`;
            const sw = e.n ? 1.5 + (e.n / maxN) * 2.5 : 1.2;
            return (
              <g key={`${e.a}>${e.b}`}>
                <path d={d} fill="none" stroke={lit ? "#7c3aed" : e.n ? "#94a3b8" : "#cbd5e1"} strokeWidth={sw} strokeDasharray={e.n ? undefined : "4 4"} markerEnd={lit ? "url(#tw-ar2)" : "url(#tw-ar)"} opacity={e.allowed ? 1 : 0.7} />
                {e.n > 0 && (() => {
                  const lx = bend ? (sx + 2 * mx + ex) / 4 : mx, ly = bend ? (sy + 2 * my + ey) / 4 : my;
                  return (<>
                    <rect x={lx - 13} y={ly - 9} width={26} height={18} rx={9} fill="white" stroke={lit ? "#c4b5fd" : "#e2e8f0"} />
                    <text x={lx} y={ly + 4} textAnchor="middle" fontSize={11} fill={lit ? "#5b21b6" : "#475569"} fontWeight={600}>{e.n}</text>
                  </>);
                })()}
              </g>
            );
          })}
        </svg>
        {data.statuses.map((s) => {
          const p = pos.get(s.key); if (!p) return null;
          const c = data.counts[s.key] ?? { n: 0, overdue: 0 }, on = s.key === sel, col = statusColor(s.color), rc = rulesOf(s.key);
          return (
            <button key={s.key} type="button" onClick={() => onPick(s.key)} aria-pressed={on}
              aria-label={t(`${name(s.key)} ${c.n} ${unit[0]}${c.overdue ? ` เกินกำหนด ${c.overdue}` : ""}`, `${name(s.key)} ${c.n} ${unit[1]}${c.overdue ? `, ${c.overdue} overdue` : ""}`)}
              style={{ left: p[0] - BW / 2, top: p[1] - BH / 2, width: BW, height: BH }}
              className={`absolute rounded-xl border bg-white px-2 py-1.5 text-left shadow-sm transition ${on ? "border-violet-500 ring-2 ring-violet-200" : c.overdue ? "border-rose-200 hover:border-rose-300" : "border-slate-200 hover:border-slate-300"}`}>
              {badges?.[s.key] && <span className="absolute -left-1.5 -top-2 inline-flex items-center gap-0.5 rounded-full border border-sky-200 bg-white px-1.5 h-5 text-[10px] text-sky-800 shadow-sm max-w-[150px] truncate" title={badges[s.key]}><Icon value="i:send" size={10} />{badges[s.key]}</span>}
              {rc > 0 && <span className="absolute -right-1.5 -top-2 inline-flex items-center gap-0.5 rounded-full border border-amber-200 bg-white px-1.5 h-5 text-[10.5px] font-medium text-amber-800 shadow-sm" title={t(`มีกฎ ${rc} ข้อ`, `${rc} rules`)}><Icon value="i:bell" size={10} />{rc}</span>}
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`h-2 w-2 shrink-0 rounded-full ${col.dot}`} aria-hidden />
                <span className={`truncate text-[11.5px] ${on ? "text-violet-900 font-medium" : "text-slate-600"}`}>{name(s.key)}</span>
                {!s.is_active && <span className="shrink-0 text-[10px] text-slate-400">{t("(ปิดใช้)", "(off)")}</span>}
              </div>
              <div className="mt-0.5 text-[19px] font-semibold tabular-nums leading-none text-slate-800">{fmt(c.n)}</div>
              <div className={`mt-0.5 text-[10.5px] leading-tight truncate ${c.overdue ? "text-rose-600" : "text-transparent"}`}>{c.overdue ? t(`เกินกำหนด ${c.overdue}`, `${c.overdue} overdue`) : "-"}</div>
              <div className="absolute left-2 right-2 bottom-1 h-0.5 rounded-full bg-slate-100 overflow-hidden" aria-hidden>
                <div className={`h-full ${col.dot}`} style={{ width: `${c.n ? Math.max(6, Math.round((c.n / maxC) * 100)) : 0}%`, opacity: 0.6 }} />
              </div>
            </button>
          );
        })}
      </>)}
    </div>
  );
}

/** แผงของสถานะที่เลือก: มาจาก/ไปต่อ · รายการงาน · แบบกฎสำเร็จรูป · กฎของสถานะนี้ */
export function StatusPanel({ flow, s, data, name, api, onPick, onOpenTask }: {
  flow: TwFlow; s: TwStatus; data: TwData; name: (k: string) => string; api: ReturnType<typeof useFlowSteps>; onPick: (k: string) => void; onOpenTask: (id: string) => void;
}) {
  const t = useT();
  const step = TW_STEP[flow];
  const doc = step as EvDoc | null;   // task/post/pt = ชนิดเอกสารเดียวกับ step
  const [u, uEn] = UNIT[flow];
  const c = data.counts[s.key] ?? { n: 0, overdue: 0 };
  const from = data.transitions.filter((x) => x.to_key === s.key).map((x) => x.from_key);
  const to = data.transitions.filter((x) => x.from_key === s.key).map((x) => x.to_key);
  const [tasks, setTasks] = useState<TwTask[] | null>(null);
  const [total, setTotal] = useState(0);
  const [all, setAll] = useState(false);
  const [chainPop, setChainPop] = useState<string | null>(null);
  useEffect(() => {
    if (!c.n) { setTasks([]); return; }
    let off = false;
    apiFetch(`/api/creative-tasks/workflow?flow=${flow}&status=${encodeURIComponent(s.key)}`).then((r) => r.json()).then((j) => {
      if (off) return;
      setTasks((j?.data?.tasks ?? []) as TwTask[]); setTotal(Number(j?.data?.total) || 0);
    }).catch(() => { if (!off) setTasks([]); });
    return () => { off = true; };
  }, [flow, s.key, c.n]);

  // แบบกฎสำเร็จรูป: กด = สร้างกฎ (ปิดไว้ก่อน) แล้วเปิดตัวแก้ให้ตรวจ/เปิดใช้ · ย้อนได้จากแจ้งผลมุมจอ
  const tpls = doc ? templatesFor(doc).filter((x) => x.docs?.includes(doc)) : [];
  const relevant = tpls.filter((x) => { const m = x.make(doc!); return m.when.some((w) => w.to === s.key) || m.then.some((a) => a.type === "move" && a.status === s.key) || (!m.when.some((w) => w.kind === "status") && !s.is_terminal); });
  const applyTpl = async (id: string) => {
    const x = tpls.find((y) => y.id === id); if (!x) return;
    const m = x.make(doc!);
    const rule: ChainRule = { id: newId(), on: false, ...m, updated_at: new Date().toISOString() };
    if (await api.save({ ...api.scene, chains: [...(api.scene.chains ?? []), rule] }, t("สร้างกฎจากแบบแล้ว (ยังปิดอยู่) — ตรวจแล้วกดเปิดใช้", "Rule created from template (off) — review and turn it on"))) setChainPop(rule.id);
  };
  const chip = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px]";
  const shown = all ? tasks ?? [] : (tasks ?? []).slice(0, 6);

  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 p-3 space-y-3 text-[13px]">
      <div>
        <div className="flex items-baseline gap-2">
          <span className="text-[15px] font-semibold text-slate-800">{name(s.key)}</span>
          <span className="text-slate-500">{t(`${fmt(c.n)} ${u}`, `${fmt(c.n)} ${uEn}`)}</span>
          {c.overdue > 0 && <span className={`${chip} bg-rose-50 text-rose-700`}>{t(`เกินกำหนด ${c.overdue}`, `${c.overdue} overdue`)}</span>}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[11.5px] text-slate-500">
          <span>{t("มาจาก", "From")}:</span>
          {from.length ? from.map((k) => <button key={k} type="button" onClick={() => onPick(k)} className={`${chip} bg-slate-100 text-slate-600 hover:bg-slate-200`}>{name(k)}</button>) : <span>—</span>}
          <Icon value="i:arrow-right" size={12} className="mx-0.5 text-slate-400" />
          <span>{t("ไปต่อ", "To")}:</span>
          {to.length ? to.map((k) => <button key={k} type="button" onClick={() => onPick(k)} className={`${chip} bg-slate-100 text-slate-600 hover:bg-slate-200`}>{name(k)}</button>) : <span>—</span>}
        </div>
      </div>

      <section className="space-y-1">
        <div className="text-[12px] font-medium text-slate-600">{t(`${u}ในขั้นนี้`, `${uEn[0].toUpperCase()}${uEn.slice(1)} in this step`)}</div>
        {tasks == null ? <div className="text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>
          : !tasks.length ? <div className="text-[12px] text-slate-400">{t(`ไม่มี${u}ในขั้นนี้`, `No ${uEn} here`)}</div>
          : (
            <div className="rounded-xl border border-slate-100 divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {shown.map((x) => {
                const href = twItemHref(flow, x.id);
                const body = (<>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] text-slate-800">{x.title}</span>
                    <span className="block truncate text-[11px] text-slate-400">{[x.task_no, x.assignee].filter(Boolean).join(" · ") || "—"}</span>
                  </span>
                  {x.overdue_days > 0 ? <span className="shrink-0 text-[11px] text-rose-600">{t(`เกิน ${x.overdue_days} วัน`, `${x.overdue_days}d late`)}</span>
                    : x.due_date ? <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">{x.due_date.slice(5, 10).split("-").reverse().join("/")}</span> : null}
                </>);
                return href
                  ? <Link key={x.id} href={href} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left hover:bg-slate-50">{body}</Link>
                  : <button key={x.id} type="button" onClick={() => onOpenTask(x.id)} className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left hover:bg-slate-50">{body}</button>;
              })}
            </div>
          )}
        {tasks && tasks.length > 6 && <button type="button" onClick={() => setAll((v) => !v)} className="text-[12px] text-violet-700 hover:underline">{all ? t("ย่อ", "Show less") : t(`ดูทั้งหมด ${fmt(total)} ${u}`, `See all ${fmt(total)}`)}</button>}
        {total > (tasks?.length ?? 0) && all && <div className="text-[11px] text-slate-400">{t(`โชว์ ${tasks?.length} ${u}แรก (เกินกำหนดก่อน)`, `Showing first ${tasks?.length} (overdue first)`)}</div>}
      </section>

      {flow === "task" && s.key === "need_review" && <ReviewFlowCard />}

      {api.canEdit && relevant.length > 0 && (
        <section className="space-y-1">
          <div className="text-[12px] font-medium text-slate-600">{t("แบบกฎสำเร็จรูป (กดเดียวได้กฎ แก้ต่อได้)", "Ready-made rules (one tap, then edit)")}</div>
          <div className="flex flex-wrap gap-1.5">
            {relevant.map((x) => (
              <button key={x.id} type="button" disabled={api.saving} onClick={() => void applyTpl(x.id)} className="h-7 px-2.5 inline-flex items-center gap-1 rounded-full border border-sky-200 bg-white text-[12px] text-sky-900 hover:bg-sky-50 disabled:opacity-50">
                <Icon value="i:plus" size={11} />{t(x.th, x.en)}
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="border-t border-slate-100 pt-3">
        {!step ? <div className="text-[12px] text-slate-400">{t("อัลบั้มไม่ได้เก็บสถานะ (คิดจากโพสต์) — ตั้งแจ้งเตือนที่แท็บโพสต์แทน · อัลบั้มค้างนาน/ใกล้ครบกำหนด ระบบเตือนเองอยู่แล้ว", "Albums don't store a status (it comes from posts) — set alerts on posts instead · stale / due-soon albums are already reminded automatically")}</div>
          : api.loading ? <div className="text-[12px] text-slate-400">{t("กำลังโหลดกฎ…", "Loading rules…")}</div>
          : <StepRulesTab id={step} status={s.key} api={api} ruleLine={(r) => ruleLine(r, t)} chName={(k) => CH(t)[k]} />}
      </div>
      {chainPop && doc && <ChainRulePopup rule={chainPop} doc={doc} api={api} onClose={() => setChainPop(null)} />}
    </div>
  );
}
