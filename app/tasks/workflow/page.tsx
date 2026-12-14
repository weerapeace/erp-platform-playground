"use client";
/**
 * 🎨 หน้า Workflow แบบแคนวาส — /tasks/workflow?flow=task|post|pt (เจ้าของเลือก 2026-12-14 แบบ A แผงขวา + ข้อ 1,2,3,4,5,7)
 *   ซ้าย = แคนวาสกลาง (components/workflow-canvas) · ขวา = แผงของสถานะที่เลือก (StatusPanel ตัวเดียวกับป๊อป ตั้งค่า Workflow)
 *   มือถือ = แคนวาสบน แผงล่าง · กดตัวละคร = งานของคนนั้นในขั้นนี้
 *   ข้อมูล: /api/creative-tasks/workflow?people=1 · ค่าจัดวาง /api/creative-tasks/workflow-canvas · กฎ = useFlowSteps (ระบบเดียวกับฝ่ายผลิต)
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { StandaloneShell } from "@/components/standalone-shell";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { statusColor } from "@/lib/creative-status-colors";
import { TW_STEP, layoutStatuses, twItemHref, twLabel, type TwData, type TwTask } from "@/lib/task-workflow";
import { EMPTY_WF_LAYOUT, wfDefaultIcon, wfDefaultPos, wfEdges, wfPeopleAt, type WfLayout } from "@/lib/workflow-canvas";
import { WorkflowCanvas, type WfNode, type WfPerson } from "@/components/workflow-canvas";
import { useFlowSteps } from "@/components/flow-map/steps/use-flow-steps";
import { StatusPanel, UNIT, statusRuleCount } from "@/components/task-workflow";
import { useReviewFlowBadge } from "@/components/task-workflow/review-flow-card";

type Flow = "task" | "post" | "pt";
const isFlow = (v: string | null): v is Flow => v === "task" || v === "post" || v === "pt";
type Data = TwData & { people?: Record<string, WfPerson[]> };

function WorkflowCanvasPage() {
  const t = useT();
  const en = useLang().lang === "en";
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const flow: Flow = isFlow(sp.get("flow")) ? (sp.get("flow") as Flow) : "task";
  const api = useFlowSteps();
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<null | "fail" | "perm">(null);
  const [layout, setLayout] = useState<WfLayout>(EMPTY_WF_LAYOUT);
  const [canEdit, setCanEdit] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [who, setWho] = useState<WfPerson | null>(null);
  const reviewBadge = useReviewFlowBadge(flow === "task");
  const [u, uEn] = UNIT[flow];

  const load = useCallback(() => {
    setErr(null); setData(null); setSel(null); setWho(null);
    Promise.all([
      apiFetch(`/api/creative-tasks/workflow?flow=${flow}&people=1`),
      apiFetch(`/api/creative-tasks/workflow-canvas?flow=${flow}`).then((r) => r.json()).catch(() => null),
    ]).then(async ([r, c]) => {
      if (r.status === 401 || r.status === 403) { setErr("perm"); return; }
      const j = await r.json();
      if (!j?.data) { setErr("fail"); return; }
      const d = j.data as Data;
      setData(d);
      setLayout(c?.data?.layout ?? EMPTY_WF_LAYOUT); setCanEdit(!!c?.data?.canEdit);
      const open = d.statuses.filter((s) => !s.is_terminal);
      setSel([...open].sort((a, b) => (d.counts[b.key]?.overdue ?? 0) - (d.counts[a.key]?.overdue ?? 0) || (d.counts[b.key]?.n ?? 0) - (d.counts[a.key]?.n ?? 0))[0]?.key ?? d.statuses[0]?.key ?? null);
    }).catch(() => setErr("fail"));
  }, [flow]);
  useEffect(() => { load(); }, [load]);

  const st = useMemo(() => new Map((data?.statuses ?? []).map((s) => [s.key, s])), [data]);
  const name = useCallback((k: string) => twLabel(st.get(k), en, k), [st, en]);
  const step = TW_STEP[flow];
  const nodes: WfNode[] = useMemo(() => (data?.statuses ?? []).map((s) => ({
    key: s.key, label: twLabel(s, en, s.key), count: data!.counts[s.key]?.n ?? 0, overdue: data!.counts[s.key]?.overdue ?? 0,
    dot: statusColor(s.color).dot, icon: wfDefaultIcon(s.key, s.is_terminal), off: !s.is_active,
    badge: flow === "task" && s.key === "need_review" ? reviewBadge ?? undefined : undefined,
    rules: step ? statusRuleCount(api.scene, step, s.key) : 0,
  })), [data, en, flow, reviewBadge, step, api.scene]);
  const edges = useMemo(() => (data ? wfEdges(data) : []), [data]);
  const defaultPos = useMemo(() => (data ? wfDefaultPos(layoutStatuses(data.statuses, data.transitions)) : {}), [data]);
  const people = useMemo(() => (data?.people ? wfPeopleAt(data.people, data.statuses.map((s) => s.key)) : undefined), [data]);

  const onSave = useCallback(async (next: WfLayout) => {
    const r = await apiFetch("/api/creative-tasks/workflow-canvas", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flow, layout: next }) });
    if (!r.ok) toast.error(t("บันทึกผังไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save the layout — try again"));
    return r.ok;
  }, [flow, toast, t]);
  const onOpenTask = (id: string) => router.push(`/tasks?task=${encodeURIComponent(id)}`);
  const sum = data ? {
    open: data.statuses.filter((s) => !s.is_terminal).reduce((a, s) => a + (data.counts[s.key]?.n ?? 0), 0),
    overdue: Object.values(data.counts).reduce((a, c) => a + c.overdue, 0),
    people: Object.values(people ?? {}).reduce((a, l) => a + l.length, 0),
  } : null;
  const tabs: [Flow, string][] = [["task", t("งาน (Task)", "Tasks")], ["post", t("คอนเทนต์ (โพสต์)", "Content (posts)")], ["pt", t("ช่าง Pattern", "Pattern")]];

  return (
    <StandaloneShell title={t("Workflow แคนวาส", "Workflow canvas")} icon="i:map" accent="violet">
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 pt-4">
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 flex items-center gap-1.5"><Icon value="i:map" />{t("Workflow แคนวาส", "Workflow canvas")}</h1>
            <p className="text-[13px] text-slate-500 mt-0.5">{t("ผังเส้นทางสถานะ · ลากจัดกล่อง ตั้งไอคอน วางโน้ต · พนักงานยืนที่ขั้นที่ถืองานมากสุด", "Status flow · drag boxes, set icons, add notes · staff stand where they hold most work")}</p>
          </div>
          <div className="flex items-center gap-2 text-[12.5px]">
            {sum && <span className="text-slate-500">{t(`${u}ค้าง ${sum.open}`, `${sum.open} open`)} · <span className={sum.overdue ? "text-rose-600" : ""}>{t(`เกินกำหนด ${sum.overdue}`, `${sum.overdue} overdue`)}</span> · {t(`${sum.people} คน`, `${sum.people} people`)}</span>}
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
              <button type="button" onClick={load} className="h-8 px-3 rounded-lg border border-slate-200 text-[12.5px] hover:bg-slate-50">{t("ลองใหม่", "Try again")}</button>
            </div>
          ) : !data ? <div className="h-[560px] rounded-2xl border border-slate-200 bg-slate-50 animate-pulse" aria-label={t("กำลังโหลด…", "Loading…")} />
          : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
              <div className="min-w-0 space-y-1.5">
                <WorkflowCanvas key={flow} nodes={nodes} edges={edges} defaultPos={defaultPos} layout={layout} canEdit={canEdit} onSave={onSave}
                  people={people} sel={sel} onPick={(k) => { setSel(k); setWho(null); }} onPersonPick={(p) => setWho(p)}
                  unit={[u, uEn]} prefKey="workflow_canvas_toolbox" height={typeof window !== "undefined" && window.innerWidth < 640 ? 440 : 600} />
                <div className="text-[11.5px] text-slate-500">{t(`ตัวเลขบนลูกศร = ${u}ที่ย้ายใน ${data.days} วัน · กดกล่อง = ดูรายละเอียด · กดตัวละคร = งานของคนนั้น`, `Arrow number = moves in ${data.days} days · click a box for details · click a character for their work`)}</div>
              </div>
              <div className="min-w-0 space-y-3">
                {who && sel && <PersonTasks flow={flow} status={sel} who={who} statusName={name(sel)} onClose={() => setWho(null)} onOpenTask={onOpenTask} />}
                {sel && st.get(sel) && <StatusPanel key={`${flow}:${sel}`} flow={flow} s={st.get(sel)!} data={data} name={name} api={api} onPick={(k) => { setSel(k); setWho(null); }} onOpenTask={onOpenTask} />}
              </div>
            </div>
          )}
      </div>
    </StandaloneShell>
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
