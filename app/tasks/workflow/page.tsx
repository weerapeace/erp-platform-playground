"use client";
/**
 * 🗺 หน้าแคนวาสวางแผน Workflow — /tasks/workflow?flow=task|post|pt[&step=<สถานะ>]
 *   (เจ้าของเลือก 2026-12-14 รอบแรก แบบ A แผงขวา + ข้อ 1,2,3,4,5,7 · รอบ 2 "แคนวาสวางแผน" ข้อ 1-9 + แจ้งเตือนแบบ A + แผนที่ย่อแบบ WorkStage)
 *   ซ้าย = แคนวาสกลาง (components/workflow-canvas · stage = พื้นที่งานกลาง WorkStage แคนวาสอยู่กับที่ สูงพอดีจอ)
 *     ตัวละครเต็มตัว + เส้นรับผิดชอบ (ไม่ผูกกับงาน) · การ์ดแจ้งเตือน/อัตโนมัติใต้กล่อง · งานลงสินค้า → รอลงร้านแยกแพลตฟอร์ม → จบงานจริง
 *   ขวา (เลื่อนในตัวเอง) = คนที่เลือก / ร้านที่เลือก + แท็บ "ขั้นนี้" (StatusPanel ตัวเดียวกับป๊อป ตั้งค่า Workflow) · "แผนงาน" (แผนงานทีมเดิม ผูกกับกล่อง)
 *   📋 แผนงานบนแคนวาส (เจ้าของเลือก 2026-12-14 รอบ 3 แบบ A ข้อ 1-6): แคนวาสไม่มีขอบ · การ์ดแผนงานวางบนแคนวาส (ใกล้กล่อง = ผูกขั้น · ทับคน = มอบหมาย)
 *     · ถาดแผนงาน (PlanTray ตัวเดียวกับหน้าแผนงาน) ลาก/กดวาง · กรอบจัดกลุ่ม · แผนงานชุดเดียวกับแผงขวา + หน้า /tasks/plan
 *   🔔⚡ แท็บ "แจ้งเตือน" / "อัตโนมัติ" (เจ้าของเลือก 2026-12-14 ข้อ 1-7): แถวย่อ + สวิตช์ (components/task-workflow/rule-rows) · ลาก/หมุดลงแคนวาส = การ์ดแถวเดียว (lay.pins)
 *     · อัตโนมัติติดบนลูกศรของกฎได้ · ดับเบิลคลิกข้างกล่อง = ตั้งแจ้งเตือนใหม่ของขั้นนั้น · กดการ์ด/แถว = ตัวแก้กฎเดิม (AlertRulePopup / ChainRulePopup)
 *   มือถือ = แคนวาสบน แผงล่าง
 *   ข้อมูล: /api/creative-tasks/workflow?people=1&crew=… (+ ?listing=1 ทางแยกรอลงสินค้า) · ค่าจัดวาง /api/creative-tasks/workflow-canvas · กฎ = useFlowSteps
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth";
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
import { LISTING_SHOPS, SHOP_LABEL } from "@/lib/task-listing-check";
import { TW_STEP, layoutStatuses, twItemHref, twLabel, type TwData, type TwTask } from "@/lib/task-workflow";
import { EMPTY_WF_LAYOUT, WF_PLAN_KIND, wfDefaultIcon, wfDefaultPos, wfEdges, wfPeopleAt, wfPlanTarget, type WfLayout } from "@/lib/workflow-canvas";
import { WorkflowCanvas, type WfCanvasApi, type WfNode, type WfPerson, type WfPlanCard, type WfZone } from "@/components/workflow-canvas";
import { useFlowSteps } from "@/components/flow-map/steps/use-flow-steps";
import { StatusPanel, UNIT, statusRuleCount, statusRules } from "@/components/task-workflow";
import { useReviewFlowBadge } from "@/components/task-workflow/review-flow-card";
import { FlowRuleRows, wfRuleItems } from "@/components/task-workflow/rule-rows";
import { BuiltinAlerts, useBuiltinAlertState } from "@/components/task-workflow/builtin-alerts";
import { builtinLineBoxes } from "@/lib/builtin-alerts";
import { useRuleToggles } from "@/components/flow-map/steps/step-popup";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { TASKS_SETTINGS_PERM } from "@/lib/creative-perms";
import { FLOW_NODES } from "@/lib/flow-map";
import { STEP_DOC } from "@/lib/flow-step-about";
import type { EvDoc } from "@/lib/doc-events";
import type { FlowRule } from "@/lib/flow-steps";
import { PlanScopeList, type PlanScopeStore } from "@/components/team-plan/scope-list";
import { PlanTray, type TrayTab } from "@/components/team-plan/plan-tray";
import { listPlanItems, patchPlanItem } from "@/lib/team-plan-client";
import { EV_DOCS } from "@/lib/doc-events";
import { dueLabel, isOverdue, isPlanDone, planTargetOf, type PlanItem } from "@/lib/team-plan";
import dynamic from "next/dynamic";

// ป๊อป/แผงที่เปิดเมื่อกดเท่านั้น → โหลดตอนเปิด (ตัวแก้กฎแจ้งเตือนดึงตัวแก้การ์ด Discord/รูป GIF/ตัวเลือกข้อมูล ~หลายร้อย KB)
const AllSystemAlerts = dynamic(() => import("@/components/task-workflow/all-alerts").then((m) => m.AllSystemAlerts), { ssr: false });
const AlertRulePopup = dynamic(() => import("@/components/flow-map/steps/alert-popup").then((m) => m.AlertRulePopup), { ssr: false });
const ChainRulePopup = dynamic(() => import("@/components/flow-map/steps/chain-popup").then((m) => m.ChainRulePopup), { ssr: false });
const FlowStepRules = dynamic(() => import("@/components/flow-map/steps/rules").then((m) => m.FlowStepRules), { ssr: false });
const PlanEditModal = dynamic(() => import("@/components/team-plan/edit-modal").then((m) => m.PlanEditModal), { ssr: false });

type Flow = "task" | "post" | "pt";
const isFlow = (v: string | null): v is Flow => v === "task" || v === "post" || v === "pt";
type Data = TwData & { people?: Record<string, WfPerson[]>; crew?: Record<string, WfPerson> };
type Lane = { total: number; checked: number; shops: { shop: string; label: string; n: number; tasks: { id: string; no: string | null; title: string }[] }[] };
type Tab = "step" | "plan" | "alert" | "auto";
type RulePop = { kind: "alert"; rule: FlowRule | null; status?: string } | { kind: "auto"; id: string } | { kind: "full" };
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
  const { user, can } = useAuth();
  const canPlanEdit = can("tasks.edit");
  const canvasApi = useRef<WfCanvasApi | null>(null);
  const [editing, setEditing] = useState<PlanItem | null>(null);
  // แผนงานทีม (ชุดเดียวกับแผงขวา + หน้าแผนงาน) — หน้านี้ถือเอง แชร์ให้แคนวาส/ถาด/รายการ
  const [planItems, setPlanItems] = useState<PlanItem[] | null>(null);
  const [planErr, setPlanErr] = useState(false);
  const loadPlan = useCallback(() => { setPlanErr(false); listPlanItems().then(setPlanItems).catch(() => { setPlanErr(true); setPlanItems([]); }); }, []);
  useEffect(() => { loadPlan(); }, [loadPlan]);
  const planStore: PlanScopeStore = useMemo(() => ({ items: planItems, setItems: setPlanItems, reload: loadPlan, err: planErr }), [planItems, loadPlan, planErr]);
  const upsertPlan = useCallback((list: PlanItem[]) => setPlanItems((c) => { const m = new Map((c ?? []).map((x) => [x.id, x])); for (const x of list) m.set(x.id, x); return [...m.values()]; }), []);
  const reviewBadge = useReviewFlowBadge(flow === "task");
  // 🔔 แจ้งเตือนที่ระบบส่งเอง (LINE ฯลฯ) — ป้าย LINE บนกล่อง + โหมดแท็บแจ้งเตือน (เส้นทางนี้ / ทุกระบบ) · เจ้าของเลือก 2026-12-15 แบบ A
  const builtin = useBuiltinAlertState();
  const [alertScope, setAlertScope] = useState<"flow" | "all">("flow");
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
  // โหลดตัวเลข/สถานะใหม่ โดยไม่แตะผังบนแคนวาส (หลังเพิ่ม/ลบสถานะหรือเส้นทาง)
  const reloadData = useCallback(async () => {
    const r = await fetchData(cur).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => null) : null;
    if (j?.data) setData(j.data as Data);
  }, [fetchData, cur]);

  // 🔒 แก้ของจริงจากแคนวาส (เจ้าของเลือก 2026-12-16): เฉพาะเส้นทางงาน (Task) ที่ตั้งได้จากฐานข้อมูล + คนมีสิทธิ์ตั้งค่าแอปงาน
  //   API เดิมของหน้าตั้งค่าสถานะ (/api/creative-statuses) — บันทึกประวัติที่ API · ลบสถานะ = ปิดใช้ (กู้คืนได้) · ทุกอย่างมีปุ่มย้อนกลับ
  const canSteps = flow === "task" && can(TASKS_SETTINGS_PERM);
  const [ask, setAsk] = useState<{ kind: "route"; a: string; b: string } | { kind: "step"; key: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const stepsApi = useCallback(async () => {
    const j = await apiFetch("/api/creative-statuses").then((r) => r.json()).catch(() => null);
    return { statuses: (j?.statuses ?? []) as { id: string; key: string; label: string }[], transitions: (j?.transitions ?? []) as { id: string; from_key: string; to_key: string; label: string; kind: string }[] };
  }, []);
  const callJson = async (url: string, init?: RequestInit) => {
    const r = await apiFetch(url, init);
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(j?.error || t("บันทึกไม่สำเร็จ", "Couldn't save"));
    return j;
  };
  const postRoute = (body: { from_key: string; to_key: string; label?: string; kind?: string }) => callJson("/api/creative-statuses/transitions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const onTransitionAdd = async (a: string, b: string) => {
    try {
      await postRoute({ from_key: a, to_key: b });
      await reloadData();
      toast.undo(t(`เพิ่มเส้นทาง ${name(a)} → ${name(b)} แล้ว`, `Added route ${name(a)} → ${name(b)}`), async () => {
        const { transitions } = await stepsApi(); const tr = transitions.find((x) => x.from_key === a && x.to_key === b);
        if (tr) { await callJson(`/api/creative-statuses/transitions?id=${encodeURIComponent(tr.id)}`, { method: "DELETE" }); await reloadData(); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เพิ่มเส้นทางไม่สำเร็จ", "Couldn't add the route")); }
  };
  const doDeleteRoute = async (a: string, b: string) => {
    const { transitions } = await stepsApi();
    const tr = transitions.find((x) => x.from_key === a && x.to_key === b);
    if (!tr) { toast.info(t("เส้นนี้เป็นการย้ายงานที่เกิดขึ้นจริง ไม่ใช่กติกา — ไม่มีอะไรให้ลบ", "This line shows real moves, not a rule — nothing to delete")); return; }
    await callJson(`/api/creative-statuses/transitions?id=${encodeURIComponent(tr.id)}`, { method: "DELETE" });
    await reloadData();
    toast.undo(t(`ลบเส้นทาง ${name(a)} → ${name(b)} แล้ว`, `Deleted route ${name(a)} → ${name(b)}`), async () => { await postRoute({ from_key: a, to_key: b, label: tr.label, kind: tr.kind }); await reloadData(); });
  };
  const onStatusAdd = async (label: string): Promise<string | null> => {
    try {
      const j = await callJson("/api/creative-statuses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ label }) });
      const row = j?.data as { id: string; key: string } | undefined;
      await reloadData();
      if (row) toast.undo(t(`เพิ่มสถานะ “${label}” แล้ว`, `Added step “${label}”`), async () => { await callJson(`/api/creative-statuses/${row.id}`, { method: "DELETE" }); await reloadData(); });
      return row?.key ?? null;
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เพิ่มสถานะไม่สำเร็จ", "Couldn't add the step")); return null; }
  };
  const onStatusDelete = (key: string) => {
    const n = data?.counts[key]?.n ?? 0;
    if (n > 0) { toast.error(t(`ลบ “${name(key)}” ไม่ได้ — ยังมีงานค้างในสถานะนี้ ${n} ${u} ย้ายงานออกก่อน`, `Can't delete “${name(key)}” — ${n} ${uEn} are still in this step. Move them first`)); return; }
    setAsk({ kind: "step", key });
  };
  const doDeleteStep = async (key: string) => {
    const { statuses } = await stepsApi();
    const row = statuses.find((x) => x.key === key);
    if (!row) { toast.error(t("หาสถานะนี้ไม่เจอ ลองรีเฟรชหน้า", "Couldn't find this step — refresh the page")); return; }
    await callJson(`/api/creative-statuses/${row.id}`, { method: "DELETE" });
    if (sel === key) setSel(null);
    await reloadData();
    toast.undo(t(`ลบสถานะ “${row.label}” แล้ว`, `Deleted step “${row.label}”`), async () => { await callJson(`/api/creative-statuses/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_active: true }) }); await reloadData(); });
  };
  const runAsk = async () => {
    if (!ask) return;
    setAsking(true);
    try { if (ask.kind === "route") await doDeleteRoute(ask.a, ask.b); else await doDeleteStep(ask.key); setAsk(null); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("ลบไม่สำเร็จ", "Couldn't delete")); }
    finally { setAsking(false); }
  };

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
  const lineBoxes = useMemo(() => (builtin.st && data ? builtinLineBoxes(flow, builtin.st, data.statuses.find((x) => x.is_active)?.key ?? null, en) : {}), [builtin.st, data, flow, en]);
  const nodes: WfNode[] = useMemo(() => (data?.statuses ?? []).map((s) => ({
    key: s.key, label: twLabel(s, en, s.key), count: data!.counts[s.key]?.n ?? 0, overdue: data!.counts[s.key]?.overdue ?? 0,
    dot: statusColor(s.color).dot, icon: wfDefaultIcon(s.key, s.is_terminal), off: !s.is_active,
    badge: flow === "task" && s.key === "need_review" ? reviewBadge ?? undefined : undefined,
    lineBadge: lineBoxes[s.key]?.length ? (lineBoxes[s.key].length > 1 ? "LINE " + lineBoxes[s.key].length : "LINE") : undefined, lineTitle: lineBoxes[s.key]?.join(" · "),
    rules: step ? statusRuleCount(api.scene, step, s.key) : 0,
    pages: [EV_DOCS[flow].href],   // ทุกสถานะทำที่หน้าเดียวกัน → การ์ดหน้าได้เส้นเชื่อมอัตโนมัติ
  })), [data, en, flow, reviewBadge, step, api.scene, lineBoxes]);
  const edges = useMemo(() => (data ? wfEdges(data) : []), [data]);
  // 🔔⚡ กฎของเส้นทางนี้ (แถวในแท็บ + การ์ดบนแคนวาส ชุดเดียวกัน)
  const ruleItems = useMemo(() => (step && data ? wfRuleItems(api.scene, step, data.statuses.map((s) => s.key), edges, t, en) : []), [step, data, api.scene, edges, t, en]);
  const [rulePop, setRulePop] = useState<RulePop | null>(null);
  const { toggleAlert, toggleChain } = useRuleToggles(api, (id) => setRulePop({ kind: "auto", id }));
  const ruleDoc = step ? (STEP_DOC[step] as EvDoc | undefined) : undefined;
  const openRule = (pid: string) => {
    const [k, id] = [pid.slice(0, 1), pid.slice(2)];
    if (k === "c") { setRulePop({ kind: "auto", id }); return; }
    const r = api.scene.rules.find((x) => x.id === id);
    if (r) setRulePop(r.ev ? { kind: "alert", rule: r } : { kind: "full" });
  };
  const toggleRule = (pid: string, on: boolean) => {
    const id = pid.slice(2);
    if (pid.startsWith("c:")) { const c = (api.scene.chains ?? []).find((x) => x.id === id); if (c) toggleChain(c, on); return; }
    const r = api.scene.rules.find((x) => x.id === id); if (r) void toggleAlert(r, on);
  };
  const pinned = useMemo(() => new Set(cur.pins.map((p) => p.id)), [cur.pins]);
  const nAlert = ruleItems.filter((x) => x.kind === "alert").length, nAuto = ruleItems.length - nAlert;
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
  // ── การ์ดแผนงานบนแคนวาส ──
  const planIds = useMemo(() => planTargets.map((x) => x.id), [planTargets]);
  const stepOfItem = useCallback((it: PlanItem): string | null => { const id = planTargetOf(it, WF_PLAN_KIND, planIds); return id ? id.slice(flow.length + 1) || null : null; }, [planIds, flow]);
  const inFlow = useCallback((it: PlanItem) => planTargetOf(it, WF_PLAN_KIND, planIds) !== null, [planIds]);
  const planCards: WfPlanCard[] = useMemo(() => (planItems ?? []).map((it) => ({
    id: it.id.toLowerCase(), title: it.title, done: isPlanDone(it), step: stepOfItem(it), who: it.assigned_to ? it.assigned_to.toLowerCase() : null,
    whoName: it.assigned_name, due: it.due_at ? dueLabel(it.due_at) : null, late: !isPlanDone(it) && isOverdue(it.due_at),
  })), [planItems, stepOfItem]);
  const itemById = useMemo(() => new Map((planItems ?? []).map((it) => [it.id.toLowerCase(), it])), [planItems]);
  const onCardToggle = async (id: string) => {
    const it = itemById.get(id); if (!it || !canPlanEdit) return;
    const to = isPlanDone(it) ? "open" : "resolved";
    try {
      const r = await patchPlanItem(it.id, { status: to }); upsertPlan([r.item, ...(r.next ? [r.next] : [])]);
      if (to === "resolved") toast.undo(t("ติ๊กเสร็จแล้ว", "Marked done"), async () => { const b = await patchPlanItem(it.id, { status: "open" }); upsertPlan([b.item]); });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
  };
  const onCardStep = async (id: string, key: string | null) => {
    const it = itemById.get(id); if (!it || !canPlanEdit) return;
    const prev = it.plan.linked;
    // เลิกผูก = ผูกกับ "ทั้งเส้นทาง" (ยังอยู่ในแผนงานของเส้นทางนี้ แต่ไม่ติดขั้นไหน)
    const target = wfPlanTarget(flow, key);
    const linked = [...prev.filter((x) => x.kind !== WF_PLAN_KIND), { kind: WF_PLAN_KIND, id: target, label: key ? name(key) : t("ทั้งเส้นทาง", "Whole flow") }];
    try {
      const r = await patchPlanItem(it.id, { linked }); upsertPlan([r.item]);
      toast.undo(key ? t(`ผูกกับขั้น “${name(key)}” แล้ว`, `Linked to “${name(key)}”`) : t("เลิกผูกขั้นแล้ว", "Unlinked from the step"),
        async () => { const b = await patchPlanItem(it.id, { linked: prev }); upsertPlan([b.item]); });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ผูกไม่สำเร็จ", "Couldn't link")); }
  };
  const onCardAssign = async (id: string, pid: string | null) => {
    const it = itemById.get(id); if (!it || !canPlanEdit) return;
    const prev = it.assigned_to ?? null;
    const who = pid ? cur.crew.find((c) => c.id === pid)?.name ?? "" : "";
    try {
      const r = await patchPlanItem(it.id, { assigned_to: pid }); upsertPlan([r.item]);
      toast.undo(pid ? t(`มอบให้ ${who} แล้ว`, `Assigned to ${who}`) : t("เลิกมอบหมายแล้ว", "Unassigned"),
        async () => { const b = await patchPlanItem(it.id, { assigned_to: prev }); upsertPlan([b.item]); });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("มอบหมายไม่สำเร็จ", "Couldn't assign")); }
  };
  // ถาด: งานที่ยังไม่อยู่บนแคนวาส (ยังไม่เสร็จ)
  const onCanvas = useMemo(() => new Set(cur.cards.map((c) => c.id)), [cur.cards]);
  const trayItems = useMemo(() => (planItems ?? []).filter((it) => !isPlanDone(it) && !onCanvas.has(it.id.toLowerCase())), [planItems, onCanvas]);
  const trayTabs: TrayTab<PlanItem>[] = useMemo(() => [
    { key: "flow", label: t("เส้นทางนี้", "This flow"), filter: (it) => inFlow(it) },
    { key: "all", label: t("ทั้งหมด", "All"), filter: () => true },
  ], [t, inFlow]);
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
            <div ref={gridRef} className="flex flex-col gap-4 lg:flex-row lg:gap-3" style={isLg && fillH ? { height: fillH } : undefined}>
              <div className="min-w-0 flex-1 space-y-1.5">
                <WorkflowCanvas key={flow} nodes={nodes} edges={edges} defaultPos={defaultPos} layout={layout} canEdit={canEdit} onSave={onSave}
                  people={people} sel={sel} onPick={(k) => { pickStep(k); setTab("step"); }} onPersonPick={(p) => { setWho(p); setCrewSel(null); }}
                  unit={[u, uEn]} prefKey="workflow_canvas_toolbox" height={canvasH} stage
                  crewInfo={crewAll} crewSel={crewSel} onCrewPick={(id) => { setCrewSel(id); setWho(null); if (id) setTab("plan"); }}
                  rulePins={step ? ruleItems : undefined} onRuleOpen={openRule}
                  onRuleNew={api.canEdit && step ? (k) => { setTab("alert"); setRulePop({ kind: "alert", rule: null, status: k ?? undefined }); } : undefined}
                  zones={zones} zoneSel={shop} onZonePick={(_, k) => setShop((v) => (v === k ? null : k))} planCount={planCountByKey}
                  planCards={planItems ? planCards : undefined} onCardToggle={canPlanEdit ? (id) => void onCardToggle(id) : undefined}
                  onCardOpen={(id) => { const it = itemById.get(id); if (it) setEditing(it); }}
                  onCardStep={(id, k) => void onCardStep(id, k)} onCardAssign={(id, p) => void onCardAssign(id, p)} apiRef={canvasApi}
                  onStatusAdd={canSteps ? onStatusAdd : undefined} onStatusDelete={canSteps ? onStatusDelete : undefined}
                  onTransitionAdd={canSteps ? (a, b) => void onTransitionAdd(a, b) : undefined} onTransitionDelete={canSteps ? (a, b) => setAsk({ kind: "route", a, b }) : undefined} />
                <div className="truncate text-[11.5px] text-slate-500">{t("ลากจุดส้มจากตัวละครไปที่กล่อง = รับผิดชอบ · กดตัวละคร = ดูขั้นของเขา · Ctrl+ลูกกลิ้ง = ซูม · Space ค้าง + ลาก = เลื่อน", "Drag a person's orange dot to a step = responsible · click a person = their steps · Ctrl+wheel = zoom · hold Space + drag = pan")}</div>
              </div>
              <div className="min-w-0 space-y-3 lg:w-[340px] lg:shrink-0 lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
                {crewPerson && <CrewPanel person={crewPerson} info={crewAll[crewPerson.id]} lay={cur} name={name} onStep={(k) => { pickStep(k); }} onClose={() => setCrewSel(null)} />}
                {who && sel && <PersonTasks flow={flow} status={sel} who={who} statusName={name(sel)} onClose={() => setWho(null)} onOpenTask={onOpenTask} />}
                {shop && typeof lane === "object" && lane && <ShopPanel lane={lane} shop={shop} onClose={() => setShop(null)} />}
                <ScrollTabs activeKey={tab}>
                  {([["step", sel ? t(`ขั้น: ${name(sel)}`, `Step: ${name(sel)}`) : t("ขั้นนี้", "This step"), null], ["plan", t("แผนงาน", "Plan"), null],
                    ...(step ? [["alert", t("แจ้งเตือน", "Alerts"), nAlert], ["auto", t("อัตโนมัติ", "Automation"), nAuto]] : [])] as [Tab, string, number | null][]).map(([k, label, n]) => (
                    <button key={k} type="button" data-tab-key={k} onClick={() => setTab(k)}
                      className={`h-9 px-3 inline-flex items-center gap-1 text-[13px] whitespace-nowrap border-b-2 ${tab === k ? "border-violet-500 text-violet-800 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
                      {k === "alert" && <Icon value="i:bell" size={13} />}{k === "auto" && <Icon value="i:bolt" size={13} />}{label}
                      {n !== null && <span className="rounded-full bg-slate-100 px-1.5 text-[11px] font-normal text-slate-500 tabular-nums">{n}</span>}
                    </button>
                  ))}
                </ScrollTabs>
                {tab === "step" && sel && st.get(sel) && <StatusPanel key={`${flow}:${sel}`} flow={flow} s={st.get(sel)!} data={data} name={name} api={api} onPick={pickStep} onOpenTask={onOpenTask} />}
                {tab === "alert" && step && (
                  <div className="flex gap-1">
                    {([["flow", t("เส้นทางนี้", "This flow")], ["all", t("ทุกระบบ", "All systems")]] as const).map(([k, l]) => (
                      <button key={k} type="button" onClick={() => setAlertScope(k)} className={`h-7 rounded-full border px-3 text-[12px] ${alertScope === k ? "border-violet-300 bg-violet-50 text-violet-800 font-medium" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{l}</button>
                    ))}
                  </div>
                )}
                {tab === "alert" && step && alertScope === "all" && <AllSystemAlerts />}
                {(tab === "auto" || (tab === "alert" && alertScope === "flow")) && step && (api.loading ? <div className="text-[12px] text-slate-400">{t("กำลังโหลดกฎ…", "Loading rules…")}</div> : (
                  <FlowRuleRows items={ruleItems} kind={tab} canEdit={api.canEdit} pinned={pinned} name={name} saving={api.saving}
                    onOpen={openRule} onToggle={toggleRule} onPin={(pid) => canvasApi.current?.placeRule(pid)}
                    onNew={() => setRulePop(tab === "alert" ? { kind: "alert", rule: null, status: sel ?? undefined } : { kind: "auto", id: "new" })} />
                ))}
                {tab === "alert" && step && alertScope === "flow" && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5"><span className="text-[12px] text-slate-500">{t("ระบบส่งให้อยู่แล้ว", "Sent by the system")}</span><span className="text-[11px] text-slate-400">{t("· สวิตช์เดียวกับหน้าตั้งค่าเดิม", "· same switches as the old settings")}</span></div>
                    <BuiltinAlerts flow={flow} compact hideHead onChanged={() => void builtin.load()} />
                  </div>
                )}
                {/* แผนงานโหลดไว้ตลอด (ป้ายจำนวนบนกล่อง) · ซ่อนเมื่ออยู่แท็บขั้น */}
                <div className={tab === "plan" ? "space-y-3" : "hidden"}>
                  {/* ถาดแผนงาน (งานที่ยังไม่อยู่บนแคนวาส) — ย้ายเข้าแท็บนี้ 2026-12-16 · กด = วางบนแคนวาส · ลากลงแคนวาสได้ */}
                  <PlanTray<PlanItem> items={trayItems} tabs={trayTabs} title={t("ถาดแผนงาน · ยังไม่อยู่บนแคนวาส", "Plan tray · not on the canvas yet")} height="300px" inline
                    onPick={(it) => { if (!canEdit) { setEditing(it); return; } canvasApi.current?.placeCard(it.id.toLowerCase()); }}
                    canDrag={() => canEdit} mobileOpen={false} onMobileClose={() => {}}
                    emptyText={t("ทุกงานอยู่บนแคนวาสแล้ว", "Everything is on the canvas")}
                    footer={canEdit ? t("กด = วางบนแคนวาส · ลากลงแคนวาส = วางตรงที่ปล่อย", "Click = place on canvas · drag onto the canvas = drop there") : t("ดูอย่างเดียว", "View only")} />
                  <PlanScopeList kind={WF_PLAN_KIND} targets={planTargets} focus={crewSel ? null : sel ? wfPlanTarget(flow, sel) : null}
                    person={crewPerson ? { id: crewPerson.id, name: crewPerson.name } : null} onCounts={setPlanCount} store={planStore} />
                </div>
              </div>
            </div>
          )}
      </div>
      {rulePop?.kind === "alert" && step && (
        <AlertRulePopup open onClose={() => setRulePop(null)} step={step} api={api} rule={rulePop.rule} doc={ruleDoc}
          ev={!rulePop.rule && rulePop.status && ruleDoc ? { doc: ruleDoc, kind: "status", to: rulePop.status } : undefined} />
      )}
      {rulePop?.kind === "auto" && <ChainRulePopup rule={rulePop.id} doc={ruleDoc} api={api} onClose={() => setRulePop(null)} />}
      {rulePop?.kind === "full" && step && (
        <ERPModal open onClose={() => setRulePop(null)} title={t("กฎแจ้งเตือนของขั้นนี้", "Alert rules for this step")} size="lg">
          <FlowStepRules step={step} stepLabel={FLOW_NODES[step]?.label ?? step} api={api} />
        </ERPModal>
      )}
      <ConfirmDialog open={!!ask} onClose={() => !asking && setAsk(null)} onConfirm={() => void runAsk()} loading={asking} variant="danger"
        title={ask?.kind === "route" ? t("ลบเส้นทางจริง?", "Delete this real route?") : t("ลบสถานะงาน?", "Delete this work step?")}
        message={ask?.kind === "route" ? t(`หลังลบ งานจะย้ายจาก “${name(ask.a)}” ไป “${name(ask.b)}” ไม่ได้อีก (มีผลกับทุกคน) · ย้อนกลับได้จากแจ้งเตือนมุมจอ`, `After this, work can't move from “${name(ask.a)}” to “${name(ask.b)}” (affects everyone) · undo from the corner notice`)
          : ask ? t(`สถานะ “${name(ask.key)}” จะถูกปิดใช้ (ไม่มีงานค้างแล้ว) · กู้คืนได้จากปุ่มย้อนกลับ หรือหน้าตั้งค่าสถานะ`, `Step “${name(ask.key)}” will be turned off (no open work) · restore with undo or in step settings`) : ""}
        confirmText={t("ลบ", "Delete")} />
      {editing && (
        <PlanEditModal item={(planItems ?? []).find((x) => x.id === editing.id) ?? editing} canEdit={canPlanEdit} me={user?.id ?? ""}
          onClose={() => setEditing(null)} onSaved={(list) => upsertPlan(list)}
          onDeleted={(id) => { setPlanItems((c) => (c ?? []).filter((x) => x.id !== id)); setEditing(null); }} />
      )}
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
