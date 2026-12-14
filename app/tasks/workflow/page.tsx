"use client";
/**
 * 🗺 หน้าแคนวาสวางแผน Workflow — /tasks/workflow?flow=task|post|pt[&step=<สถานะ>]
 *   (เจ้าของเลือก 2026-12-14 รอบแรก แบบ A แผงขวา + ข้อ 1,2,3,4,5,7 · รอบ 2 "แคนวาสวางแผน" ข้อ 1-9 + แจ้งเตือนแบบ A + แผนที่ย่อแบบ WorkStage)
 *   ซ้าย = แคนวาสกลาง (components/workflow-canvas · stage = พื้นที่งานกลาง WorkStage แคนวาสอยู่กับที่ สูงพอดีจอ)
 *     ตัวละครเต็มตัว + เส้นรับผิดชอบ (ไม่ผูกกับงาน) · การ์ดแจ้งเตือน/อัตโนมัติใต้กล่อง · งานลงสินค้า → รอลงร้านแยกแพลตฟอร์ม → จบงานจริง
 *   ขวา (เลื่อนในตัวเอง) = คนที่เลือก / ร้านที่เลือก + แท็บ "ขั้นนี้" (StatusPanel ตัวเดียวกับป๊อป ตั้งค่า Workflow) · "แผนงาน" (แผนงานทีมเดิม ผูกกับกล่อง)
 *   มือถือ = แคนวาสบน แผงล่าง
 *   ข้อมูล: /api/creative-tasks/workflow?people=1&crew=… (+ ?listing=1 ทางแยกรอลงสินค้า) · ค่าจัดวาง /api/creative-tasks/workflow-canvas · กฎ = useFlowSteps
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StandaloneShell } from "@/components/standalone-shell";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useFillHeight } from "@/components/work-stage";
import { PersonFigure } from "@/components/seat-map";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { statusColor } from "@/lib/creative-status-colors";
import { stepRules } from "@/lib/flow-step-about";
import { LISTING_SHOPS, SHOP_LABEL } from "@/lib/task-listing-check";
import { TW_STEP, layoutStatuses, twItemHref, twLabel, type TwData, type TwTask } from "@/lib/task-workflow";
import { EMPTY_WF_LAYOUT, WF_PLAN_KIND, wfDefaultIcon, wfDefaultPos, wfEdges, wfPeopleAt, wfPlanTarget, type WfLayout } from "@/lib/workflow-canvas";
import { WorkflowCanvas, type WfNode, type WfPerson, type WfRuleCard, type WfZone } from "@/components/workflow-canvas";
import { useFlowSteps } from "@/components/flow-map/steps/use-flow-steps";
import { StatusPanel, UNIT, statusRuleCount, statusRules } from "@/components/task-workflow";
import { useReviewFlowBadge } from "@/components/task-workflow/review-flow-card";
import { PlanScopeList } from "@/components/team-plan/scope-list";

type Flow = "task" | "post" | "pt";
const isFlow = (v: string | null): v is Flow => v === "task" || v === "post" || v === "pt";
type Data = TwData & { people?: Record<string, WfPerson[]>; crew?: Record<string, WfPerson> };
type Lane = { total: number; checked: number; shops: { shop: string; label: string; n: number; tasks: { id: string; no: string | null; title: string }[] }[] };
type Tab = "step" | "plan";
const ACT_LABEL: Record<string, [string, string]> = {
  notify_discord: ["Discord", "Discord"], notify_line: ["LINE", "LINE"], notify_app: ["แอป", "App"], send_email: ["อีเมล", "Email"], notify_tv: ["ทีวี", "TV"],
  create_task: ["สร้างงาน", "Create task"], set_status: ["ย้ายสถานะ", "Move status"], assign: ["มอบหมาย", "Assign"], create_doc: ["สร้างเอกสาร", "Create doc"],
};

function WorkflowCanvasPage() {
  const t = useT();
  const en = useLang().lang === "en";
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const flow: Flow = isFlow(sp.get("flow")) ? (sp.get("flow") as Flow) : "task";
  const stepQ = sp.get("step");
  const api = useFlowSteps();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<null | "fail" | "perm">(null);
  const [layout, setLayout] = useState<WfLayout>(EMPTY_WF_LAYOUT);
  const [cur, setCur] = useState<WfLayout>(EMPTY_WF_LAYOUT);   // ค่าล่าสุดบนแคนวาส (ใช้ในแผงขวา) — layout = ค่าตั้งต้นตอนโหลด
  const [crewInfo, setCrewInfo] = useState<Record<string, WfPerson>>({});
  const [canEdit, setCanEdit] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [who, setWho] = useState<WfPerson | null>(null);
  const [crewSel, setCrewSel] = useState<string | null>(null);
  const [shop, setShop] = useState<string | null>(null);
  const [lane, setLane] = useState<Lane | "loading" | "fail" | null>(null);
  const [tab, setTab] = useState<Tab>(stepQ ? "plan" : "step");
  const [planCount, setPlanCount] = useState<Record<string, number>>({});
  const reviewBadge = useReviewFlowBadge(flow === "task");
  const [u, uEn] = UNIT[flow];
  const isLg = useMediaQuery("(min-width: 1024px)");
  const gridRef = useRef<HTMLDivElement>(null);
  const fillH = useFillHeight(gridRef, { min: 520, enabled: isLg && !!data });

  const fetchData = useCallback((lay: WfLayout) => {
    const crewQ = lay.crew.map((c) => c.id).join(",");
    return apiFetch(`/api/creative-tasks/workflow?flow=${flow}&people=1${crewQ ? `&crew=${crewQ}` : ""}`);
  }, [flow]);
  const load = useCallback(async () => {
    setErr(null); setData(null); setSel(null); setWho(null); setCrewSel(null); setShop(null);
    try {
      const c = await apiFetch(`/api/creative-tasks/workflow-canvas?flow=${flow}`).then((r) => r.json()).catch(() => null);
      const lay: WfLayout = c?.data?.layout ?? EMPTY_WF_LAYOUT;
      const r = await fetchData(lay);
      if (r.status === 401 || r.status === 403) { setErr("perm"); return; }
      const j = await r.json();
      if (!j?.data) { setErr("fail"); return; }
      const d = j.data as Data;
      setData(d); setLayout(lay); setCur(lay); setCanEdit(!!c?.data?.canEdit); setCrewInfo(d.crew ?? {});
      const open = d.statuses.filter((s) => !s.is_terminal);
      const want = stepQ && d.statuses.some((s) => s.key === stepQ) ? stepQ : null;
      setSel(want ?? [...open].sort((a, b) => (d.counts[b.key]?.overdue ?? 0) - (d.counts[a.key]?.overdue ?? 0) || (d.counts[b.key]?.n ?? 0) - (d.counts[a.key]?.n ?? 0))[0]?.key ?? d.statuses[0]?.key ?? null);
    } catch { setErr("fail"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow, fetchData]);
  useEffect(() => { void load(); }, [load]);

  // ทางแยก "รอลงสินค้า" (งานเท่านั้น) — โหลดทีหลัง ไม่ถ่วงผัง
  useEffect(() => {
    if (flow !== "task") { setLane(null); return; }
    let off = false; setLane("loading");
    apiFetch("/api/creative-tasks/workflow?flow=task&listing=1").then((r) => r.json()).then((j) => { if (!off) setLane(j?.data ?? "fail"); }).catch(() => { if (!off) setLane("fail"); });
    return () => { off = true; };
  }, [flow]);

  const st = useMemo(() => new Map((data?.statuses ?? []).map((s) => [s.key, s])), [data]);
  const name = useCallback((k: string) => twLabel(st.get(k), en, k), [st, en]);
  const step = TW_STEP[flow];
  const nodes: WfNode[] = useMemo(() => (data?.statuses ?? []).map((s) => ({
    key: s.key, label: twLabel(s, en, s.key), count: data!.counts[s.key]?.n ?? 0, overdue: data!.counts[s.key]?.overdue ?? 0,
    dot: statusColor(s.color).dot, icon: wfDefaultIcon(s.key, s.is_terminal), off: !s.is_active,
    badge: flow === "task" && s.key === "need_review" ? reviewBadge ?? undefined : undefined,
    rules: step ? statusRuleCount(api.scene, step, s.key) : 0,
  })), [data, en, flow, reviewBadge, step, api.scene]);
  // การ์ดแจ้งเตือน (กระดิ่ง) / อัตโนมัติ (สายฟ้า) ใต้กล่อง — แบบ A
  const ruleCards = useMemo(() => {
    if (!step || !data) return undefined;
    void stepRules;
    const out: Record<string, WfRuleCard[]> = {};
    for (const s of data.statuses) {
      const r = statusRules(api.scene, step, s.key);
      const list: WfRuleCard[] = [
        ...r.alerts.map((x) => ({ id: x.id, kind: "alert" as const, title: (en ? x.title_en : "") || x.title, sub: [...new Set((x.auto?.acts ?? []).map((a) => ACT_LABEL[a.key ?? ""]?.[en ? 1 : 0]).filter(Boolean))].join(" + ") || undefined })),
        ...r.chains.map((c) => ({ id: c.id, kind: "auto" as const, title: (en ? c.title_en : "") || c.title, sub: c.on ? undefined : t("ปิดอยู่", "off") })),
      ];
      if (list.length) out[s.key] = list;
    }
    return out;
  }, [step, data, api.scene, en, t]);
  const edges = useMemo(() => (data ? wfEdges(data) : []), [data]);
  const defaultPos = useMemo(() => (data ? wfDefaultPos(layoutStatuses(data.statuses, data.transitions)) : {}), [data]);
  const people = useMemo(() => (data?.people ? wfPeopleAt(data.people, data.statuses.map((s) => s.key)) : undefined), [data]);
  // คนบนแคนวาส: ข้อมูลจาก ?crew= + คนที่ถืองานอยู่ (มีรูป/จิบิแล้ว)
  const crewAll = useMemo(() => {
    const m: Record<string, WfPerson> = {};
    for (const list of Object.values(data?.people ?? {})) for (const p of list) { const id = p.id.toLowerCase(); m[id] = { ...p, n: (m[id]?.n ?? 0) + p.n }; }
    return { ...m, ...crewInfo };
  }, [data, crewInfo]);

  // ทางแยกรอลงสินค้า → จบงานจริง
  const zones: WfZone[] | undefined = useMemo(() => {
    if (flow !== "task" || !data || lane === null) return undefined;
    const from = st.has("in_progress") ? "in_progress" : data.statuses.find((s) => !s.is_terminal)?.key;
    if (!from) return undefined;
    const doneKeys = data.statuses.filter((s) => s.is_terminal && !/cancel|reject|void/.test(s.key)).map((s) => s.key);
    const L = typeof lane === "object" ? lane : null;
    return [{
      id: "listing", from, title: t("งานลงสินค้า · รอลงร้าน", "Listing jobs · waiting per shop"), hint: t("งานลงสินค้า", "Listing jobs"),
      items: L ? L.shops.map((s) => ({ key: s.shop, label: s.label, count: s.n })) : LISTING_SHOPS.map((s) => ({ key: s, label: SHOP_LABEL[s], count: 0 })),
      end: { label: t("จบงานจริง", "Truly done"), count: doneKeys.reduce((a, k) => a + (data.counts[k]?.n ?? 0), 0) },
      loading: lane === "loading",
      note: lane === "fail" ? t("เช็กร้านไม่สำเร็จ", "Couldn't check shops") : L ? (L.checked < L.total ? t(`${L.total} งานรอลง · เช็ก ${L.checked} งานล่าสุด`, `${L.total} waiting · checked latest ${L.checked}`) : t(`${L.total} งานรอลง`, `${L.total} waiting`)) : undefined,
    }];
  }, [flow, data, lane, st, t]);

  const onSave = useCallback(async (next: WfLayout) => {
    setCur(next);
    const r = await apiFetch("/api/creative-tasks/workflow-canvas", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flow, layout: next }) });
    if (!r.ok) { toast.error(t("บันทึกผังไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save the layout — try again")); return false; }
    // คนที่เพิ่งวางยังไม่มีรูป/ตัวละคร → โหลดข้อมูลคนเพิ่ม (เบื้องหลัง)
    if (next.crew.some((c) => !crewAll[c.id])) fetchData(next).then((x) => x.json()).then((j) => { if (j?.data?.crew) setCrewInfo(j.data.crew); }).catch(() => {});
    return true;
  }, [flow, toast, t, crewAll, fetchData]);
  const onOpenTask = (id: string) => router.push(`/tasks?task=${encodeURIComponent(id)}`);
  const sum = data ? {
    open: data.statuses.filter((s) => !s.is_terminal).reduce((a, s) => a + (data.counts[s.key]?.n ?? 0), 0),
    overdue: Object.values(data.counts).reduce((a, c) => a + c.overdue, 0),
    people: Object.values(people ?? {}).reduce((a, l) => a + l.length, 0),
    unowned: data.statuses.filter((s) => !s.is_terminal && !cur.links.some((l) => l.k === s.key)).length,
  } : null;
  const tabs: [Flow, string][] = [["task", t("งาน (Task)", "Tasks")], ["post", t("คอนเทนต์ (โพสต์)", "Content (posts)")], ["pt", t("ช่าง Pattern", "Pattern")]];
  const planTargets = useMemo(() => [{ id: wfPlanTarget(flow), label: t("ทั้งเส้นทาง", "Whole flow") }, ...(data?.statuses ?? []).map((s) => ({ id: wfPlanTarget(flow, s.key), label: twLabel(s, en, s.key) }))], [data, flow, en, t]);
  const planCountByKey = useMemo(() => Object.fromEntries(Object.entries(planCount).map(([id, n]) => [id.slice(flow.length + 1), n])), [planCount, flow]);
  const crewPerson = crewSel ? cur.crew.find((c) => c.id === crewSel) ?? null : null;
  const pickStep = (k: string) => { setSel(k); setWho(null); setShop(null); };
  const canvasH = isLg ? Math.max(480, (fillH ?? 640) - 24) : 440;

  return (
    <StandaloneShell title={t("แคนวาสวางแผน Workflow", "Workflow planning canvas")} icon="i:map" accent="violet">
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 pt-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-1.5"><Icon value="i:map" />{t("แคนวาสวางแผน Workflow", "Workflow planning canvas")}</h1>
            <p className="text-[13px] text-slate-500 mt-0.5">{t("วางคนรับผิดชอบแต่ละขั้น · เห็นแจ้งเตือน/อัตโนมัติบนผัง · ติ๊กแผนงานของแต่ละขั้นได้ในแผงขวา", "Place who's responsible for each step · see alerts and automations on the map · tick plan items per step on the right")}</p>
          </div>
          <div className="flex items-center gap-2 text-[12.5px]">
            {sum && <span className="text-slate-500">{t(`${u}ค้าง ${sum.open}`, `${sum.open} open`)} · <span className={sum.overdue ? "text-rose-600" : ""}>{t(`เกินกำหนด ${sum.overdue}`, `${sum.overdue} overdue`)}</span>{sum.unowned > 0 && <> · <span className="text-amber-700">{t(`${sum.unowned} ขั้นยังไม่มีคนรับผิดชอบ`, `${sum.unowned} steps have no owner`)}</span></>}</span>}
            <Link href="/tasks" className="h-9 px-3 inline-flex items-center text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">← {t("งาน", "Tasks")}</Link>
          </div>
        </div>
        <ScrollTabs activeKey={flow} className="mt-2">
          {tabs.map(([k, label]) => (
            <button key={k} type="button" data-tab-key={k} onClick={() => router.replace(`/tasks/workflow?flow=${k}`)}
              className={`h-10 px-3 text-[13px] whitespace-nowrap border-b-2 ${flow === k ? "border-violet-500 text-violet-800 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{label}</button>
          ))}
        </ScrollTabs>
      </div>
      <div className="px-3 sm:px-6 py-4">
        {err === "perm" ? <div className="py-10 text-center text-[13px] text-slate-500">{t("คุณไม่มีสิทธิ์ดูส่วนนี้", "You don't have access to this section")}</div>
          : err ? (
            <div className="py-10 text-center text-[13px] text-slate-500 space-y-2">
              <div>{t("โหลดข้อมูลเส้นทางไม่สำเร็จ", "Couldn't load this flow")}</div>
              <button type="button" onClick={() => void load()} className="h-8 px-3 rounded-lg border border-slate-200 text-[12.5px] hover:bg-slate-50">{t("ลองใหม่", "Try again")}</button>
            </div>
          ) : !data ? <div className="h-[560px] rounded-2xl border border-slate-200 bg-slate-50 animate-pulse" aria-label={t("กำลังโหลด…", "Loading…")} />
          : (
            <div ref={gridRef} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]" style={isLg && fillH ? { height: fillH } : undefined}>
              <div className="min-w-0 space-y-1.5">
                <WorkflowCanvas key={flow} nodes={nodes} edges={edges} defaultPos={defaultPos} layout={layout} canEdit={canEdit} onSave={onSave}
                  people={people} sel={sel} onPick={(k) => { pickStep(k); setTab("step"); }} onPersonPick={(p) => { setWho(p); setCrewSel(null); }}
                  unit={[u, uEn]} prefKey="workflow_canvas_toolbox" height={canvasH} stage
                  crewInfo={crewAll} crewSel={crewSel} onCrewPick={(id) => { setCrewSel(id); setWho(null); if (id) setTab("plan"); }}
                  ruleCards={ruleCards} onRulePick={(k) => { pickStep(k); setTab("step"); }}
                  zones={zones} zoneSel={shop} onZonePick={(_, k) => setShop((v) => (v === k ? null : k))} planCount={planCountByKey} />
                <div className="truncate text-[11.5px] text-slate-500">{t("ลากจุดส้มจากตัวละครไปที่กล่อง = รับผิดชอบ · กดตัวละคร = ดูขั้นของเขา · Ctrl+ลูกกลิ้ง = ซูม · Space ค้าง + ลาก = เลื่อน", "Drag a person's orange dot to a step = responsible · click a person = their steps · Ctrl+wheel = zoom · hold Space + drag = pan")}</div>
              </div>
              <div className="min-w-0 space-y-3 lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
                {crewPerson && <CrewPanel person={crewPerson} info={crewAll[crewPerson.id]} lay={cur} name={name} onStep={(k) => { pickStep(k); }} onClose={() => setCrewSel(null)} />}
                {who && sel && <PersonTasks flow={flow} status={sel} who={who} statusName={name(sel)} onClose={() => setWho(null)} onOpenTask={onOpenTask} />}
                {shop && typeof lane === "object" && lane && <ShopPanel lane={lane} shop={shop} onClose={() => setShop(null)} />}
                <ScrollTabs activeKey={tab}>
                  {([["step", sel ? t(`ขั้น: ${name(sel)}`, `Step: ${name(sel)}`) : t("ขั้นนี้", "This step")], ["plan", t("แผนงาน", "Plan")]] as [Tab, string][]).map(([k, label]) => (
                    <button key={k} type="button" data-tab-key={k} onClick={() => setTab(k)}
                      className={`h-9 px-3 text-[13px] whitespace-nowrap border-b-2 ${tab === k ? "border-violet-500 text-violet-800 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{label}</button>
                  ))}
                </ScrollTabs>
                {tab === "step" && sel && st.get(sel) && <StatusPanel key={`${flow}:${sel}`} flow={flow} s={st.get(sel)!} data={data} name={name} api={api} onPick={pickStep} onOpenTask={onOpenTask} />}
                {/* แผนงานโหลดไว้ตลอด (ป้ายจำนวนบนกล่อง) · ซ่อนเมื่ออยู่แท็บขั้น */}
                <div className={tab === "plan" ? "" : "hidden"}>
                  <PlanScopeList kind={WF_PLAN_KIND} targets={planTargets} focus={crewSel ? null : sel ? wfPlanTarget(flow, sel) : null}
                    person={crewPerson ? { id: crewPerson.id, name: crewPerson.name } : null} onCounts={setPlanCount} />
                </div>
              </div>
            </div>
          )}
      </div>
    </StandaloneShell>
  );
}

/** คนที่กดบนแคนวาส: ขั้นที่รับผิดชอบ (หลัก/สำรอง) */
function CrewPanel({ person, info, lay, name, onStep, onClose }: { person: { id: string; name: string }; info?: WfPerson; lay: WfLayout; name: (k: string) => string; onStep: (k: string) => void; onClose: () => void }) {
  const t = useT();
  const links = lay.links.filter((l) => l.p === person.id);
  return (
    <div className="rounded-2xl border border-orange-200 bg-orange-50/40 p-3">
      <div className="flex items-start gap-2">
        <PersonFigure p={{ id: person.id, name: person.name, photo: info?.photo ?? null, chibi: info?.chibi }} busy={info?.n ?? 0} />
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold text-slate-800 truncate">{person.name}</div>
          <div className="text-[12px] text-slate-500">{t(`ถืองานค้าง ${info?.n ?? 0}`, `${info?.n ?? 0} open items`)} · {t(`รับผิดชอบ ${links.length} ขั้น`, `${links.length} steps`)}</div>
          <div className="mt-2 flex flex-wrap gap-1">
            {links.length ? links.map((l) => (
              <button key={l.k} type="button" onClick={() => onStep(l.k)} className={`h-7 rounded-full border px-2.5 text-[12px] ${l.role === "backup" ? "border-dashed border-orange-300 bg-white text-orange-700" : "border-orange-300 bg-white text-orange-900"}`}>
                {name(l.k)}{l.role === "backup" && <span className="ml-1 text-[10.5px] opacity-70">{t("สำรอง", "backup")}</span>}
              </button>
            )) : <span className="text-[12px] text-amber-700">{t("ยังไม่ได้ผูกขั้น — ลากจุดส้มไปที่กล่อง หรือใช้เครื่องมือ “ผูกคน” (L)", "No steps yet — drag the orange dot to a step, or use the Link tool (L)")}</span>}
          </div>
        </div>
        <button type="button" onClick={onClose} className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-white" aria-label={t("ปิด", "Close")}><Icon value="i:x" size={13} /></button>
      </div>
    </div>
  );
}

/** ร้านที่กดในทางแยกรอลงสินค้า: งานที่ยังไม่ลงร้านนี้ */
function ShopPanel({ lane, shop, onClose }: { lane: Lane; shop: string; onClose: () => void }) {
  const t = useT();
  const s = lane.shops.find((x) => x.shop === shop);
  if (!s) return null;
  return (
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3">
      <div className="flex items-center gap-2">
        <Icon value="i:building-store" size={14} className="text-emerald-700" />
        <span className="text-[13.5px] font-semibold text-slate-800">{t(`รอลง ${s.label}`, `Waiting for ${s.label}`)}</span>
        <span className="text-[12px] text-slate-500">· {s.n}</span>
        <button type="button" onClick={onClose} className="ml-auto h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-white" aria-label={t("ปิด", "Close")}><Icon value="i:x" size={13} /></button>
      </div>
      <div className="mt-2 space-y-1">
        {s.tasks.length === 0 ? <div className="text-[12px] text-emerald-700">{t("ลงครบทุกงานแล้ว", "Every job is listed here")}</div>
          : s.tasks.map((x) => (
            <Link key={x.id} href={`/tasks?task=${encodeURIComponent(x.id)}`} className="flex items-center gap-2 rounded-lg border border-slate-100 bg-white px-2.5 py-1.5 text-[12.5px] text-slate-700 hover:bg-emerald-50">
              <span className="truncate">{x.title}</span><span className="ml-auto shrink-0 text-[11px] text-slate-400">{x.no}</span>
            </Link>
          ))}
      </div>
    </div>
  );
}

/** งานของคนที่กด (ในขั้นที่เลือก) */
function PersonTasks({ flow, status, who, statusName, onClose, onOpenTask }: { flow: Flow; status: string; who: WfPerson; statusName: string; onClose: () => void; onOpenTask: (id: string) => void }) {
  const t = useT();
  const [rows, setRows] = useState<TwTask[] | null>(null);
  useEffect(() => {
    let off = false; setRows(null);
    apiFetch(`/api/creative-tasks/workflow?flow=${flow}&status=${encodeURIComponent(status)}&who=${encodeURIComponent(who.id)}`).then((r) => r.json()).then((j) => { if (!off) setRows((j?.data?.tasks ?? []) as TwTask[]); }).catch(() => { if (!off) setRows([]); });
    return () => { off = true; };
  }, [flow, status, who.id]);
  return (
    <div className="rounded-2xl border border-violet-200 bg-violet-50/40 p-3">
      <div className="flex items-center gap-2">
        <span className="text-[13.5px] font-semibold text-slate-800 truncate">{t(`งานของ ${who.name}`, `${who.name}'s work`)}</span>
        <span className="text-[12px] text-slate-500">· {statusName} · {who.n}</span>
        <button type="button" onClick={onClose} className="ml-auto h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-white" aria-label={t("ปิด", "Close")}><Icon value="i:x" size={13} /></button>
      </div>
      <div className="mt-2 space-y-1">
        {rows === null ? <div className="text-[12px] text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>
          : rows.length === 0 ? <div className="text-[12px] text-slate-500">{t("ไม่พบงาน", "No items")}</div>
          : rows.map((r) => {
            const href = twItemHref(flow, r.id);
            const body = (<><span className="truncate">{r.title}</span><span className="ml-auto shrink-0 text-[11px] text-slate-400">{r.task_no}</span>{r.overdue_days > 0 && <span className="shrink-0 text-[11px] text-rose-600">{t(`เกิน ${r.overdue_days} วัน`, `${r.overdue_days}d late`)}</span>}</>);
            const cls = "w-full flex items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-left text-[12.5px] text-slate-700 hover:bg-violet-50 border border-slate-100";
            return href ? <Link key={r.id} href={href} className={cls}>{body}</Link> : <button key={r.id} type="button" onClick={() => onOpenTask(r.id)} className={cls}>{body}</button>;
          })}
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={null}><WorkflowCanvasPage /></Suspense>;
}
