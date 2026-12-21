"use client";
/**
 * 🧭 ผังวางแผนระบบ (ของกลาง) — แท็บแผนก + ผัง + การ์ดรายละเอียด + "ยังไม่มีในระบบ" + "งานที่ทำจากผังนี้"
 *   ใช้ 2 ที่ (เนื้อหาเดียวกัน แก้ที่นี่ที่เดียว):
 *     • หน้า /tasks/system-map (app/tasks/system-map/page.tsx · variant="page")
 *     • แท็บ "ผังวางแผนระบบ" ในหน้าแผนงาน /tasks/plan (components/team-plan · variant="embed" · โหลดเฉพาะตอนเปิดแท็บ)
 *   (เจ้าของเลือก 2026-12-20 แบบ A + ข้อ 1-6 · แท็บในแผนงาน = แบบ B + ข้อ 1-3)
 *   คุยกับผู้ช่วย (Claude / ChatGPT · ประตู MCP lib/mcp/erp-system-plan-tools-server) → ผู้ช่วยวาดลงผังนี้ จอเปลี่ยนสด
 *     (lib/board-live · ตัวฟังกลางอยู่ที่ components/screen-open-listener ใน app/layout → ใช้ได้ทุกหน้า)
 *   สี: เขียว = มีแล้วในระบบ (กล่องหน้า = ลิงก์ไปหน้าจริง) · เหลือง = ยังไม่มี/ไอเดีย · กำลังทำ/เสร็จ = สถานะงาน
 *   กดเส้น/กล่อง → การ์ดรายละเอียด "มีจริงหรือยัง · ทำงานยังไง" (app/tasks/system-map/detail-card) · เส้นประ = ยังไม่มีจริง
 *   แผนก: ?dept= ในลิงก์ชนะ → ไม่งั้นใช้แผนกล่าสุดที่คนนี้เปิด (useUserPref "system_map_dept" · ใช้ร่วมกันทั้งหน้าและแท็บ) → ไม่งั้นแผนกแรก
 *   คนบนผัง: ตัวละครพนักงาน + เส้นรับผิดชอบหลัก/สำรอง (app/tasks/system-map/people · ชนิดกล่อง person ใน FlowchartBoard)
 *   ใช้ของกลาง: FlowchartBoard (กระดาน · ย้อน Ctrl+Z + ประวัติเวอร์ชัน) · ScrollTabs · ERPModal · UserPicker · DateInput · Choice · useUserPref
 *   ข้อมูล: กระดาน /api/canvas-sketch (entity system_plan/<แผนก>) · ผังตั้งต้น /api/system-plan/starter · งาน /api/system-plan/task
 */
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ERPModal } from "@/components/modal";
import { UserPicker, type UserPickerValue } from "@/components/pickers/master";
import { DateInput } from "@/components/date-input";
import { Choice } from "@/components/choice";
import { LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { useUserPref } from "@/lib/use-user-pref";
import { parseFlowScene, shownFlowLabel, type FlowScene } from "@/lib/flowchart";
import { BOARD_CHANGED_DOM, type BoardChangedPayload } from "@/lib/board-live";
import type { ContextMenuItem, FlowBoardDetailApi, FlowBoardItem, FlowContextTarget } from "@/components/flowchart-board";
import { SystemMapDetailCard } from "@/app/tasks/system-map/detail-card";
import { AddPersonModal, BoxOwners, PersonCard, usePlanPeople } from "@/app/tasks/system-map/people";
import { useMapAlerts } from "./alerts";
import { OWNED_KINDS } from "@/lib/flowchart";
import { unownedNodes } from "@/lib/system-plan-people";
import { STATE_META, STARTER_DEPTS, SYSTEM_MAP_DEPT_PREF, SYSTEM_PLAN_DEPTS, SYSTEM_PLAN_ENTITY, countStates, isSystemPlanDept, plannedNodes, resolveSystemMapDept } from "@/lib/system-plan";

const FlowchartBoard = dynamic(() => import("@/components/flowchart-board").then((m) => m.FlowchartBoard), {
  ssr: false,
  loading: () => <LoadingState className="h-[60vh] rounded-xl border border-slate-200 text-sm" />,
});

type BoardTask = { id: string; title: string; status: string; node: string | null; assigned_name: string | null; due_at: string | null };
const STATE_DOT: Record<keyof typeof STATE_META, string> = { have: "bg-emerald-500", planned: "bg-amber-400", doing: "bg-blue-500", done: "bg-slate-400" };

const parseDept = (v: unknown): string | null => (isSystemPlanDept(v) ? v : null);

export type SystemMapViewProps = {
  /** page = เต็มหน้า (หน้า /tasks/system-map) · embed = ฝังเป็นแท็บในหน้าอื่น (มีกรอบ · ความสูงพอดีกับแถบเครื่องมือด้านบน) */
  variant?: "page" | "embed";
  /** สร้างงานจากผังสำเร็จ (เช่น แผนงานโหลดรายการงานใหม่) */
  onTaskCreated?: () => void;
};

export function SystemMapView({ variant = "page", onTaskCreated }: SystemMapViewProps) {
  const t = useT();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const toast = useToast();
  const { can } = useAuth();
  const [prefDept, setPrefDept] = useUserPref<string>(SYSTEM_MAP_DEPT_PREF, STARTER_DEPTS[0], parseDept);
  // รอ 1 จังหวะให้ค่าที่จำไว้ในเครื่องโหลดก่อน — กันกระดานเปิดแผนกแรกแล้วเด้งไปแผนกที่จำไว้ (โหลด 2 รอบ)
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);
  // วัดว่าผังเริ่มตรงไหนของจอจริง → ผังสูงเต็มจอที่เหลือพอดี (หัวหน้าเปลี่ยนสูงก็ไม่ต้องแก้ตัวเลข)
  const boardBoxRef = useRef<HTMLDivElement>(null);
  const [boardTop, setBoardTop] = useState<number | null>(null);
  useEffect(() => {
    const el = boardBoxRef.current; if (!el) return;
    const measure = () => setBoardTop(Math.round(el.getBoundingClientRect().top + window.scrollY));
    measure(); const late = setTimeout(measure, 400);
    window.addEventListener("resize", measure);
    return () => { clearTimeout(late); window.removeEventListener("resize", measure); };
  }, [ready]);
  const urlDept = sp.get("dept");
  const dept = resolveSystemMapDept(urlDept, prefDept);
  // เปิดจากลิงก์ ?dept= → จำเป็นแผนกล่าสุดด้วย (ลิงก์ชนะค่าที่จำไว้)
  useEffect(() => { if (isSystemPlanDept(urlDept) && urlDept !== prefDept) setPrefDept(urlDept); }, [urlDept, prefDept, setPrefDept]);
  const focusNode = sp.get("node");
  const embed = variant === "embed";
  const [canEdit, setCanEdit] = useState(false);
  const [editing, setEditing] = useState(true);
  const [scene, setScene] = useState<FlowScene | null>(null);
  const [tasks, setTasks] = useState<BoardTask[]>([]);
  const [taskFor, setTaskFor] = useState<{ id: string; label: string } | null>(null);
  const [showSide, setShowSide] = useState(true);
  const [item, setItem] = useState<FlowBoardItem | null>(null);     // กดเส้น/กล่อง → การ์ดรายละเอียด
  const [detailApi, setDetailApi] = useState<FlowBoardDetailApi | null>(null);
  const [addPerson, setAddPerson] = useState<{ change: string | null; at?: { x: number; y: number } } | null>(null);   // ป๊อปเพิ่มคน / เปลี่ยนคน (id กล่องคน) · at = คลิกขวา "เพิ่มคนตรงนี้"
  const people = usePlanPeople(scene);
  // 🔔 โหมดแจ้งเตือน (./alerts) — เปิด = เส้นที่ยังไม่มีกฎขึ้นป้าย "ยังไม่มีแจ้งเตือน +" · เส้นที่มีกฎขึ้นป้ายเสมอ
  const [alertMode, setAlertMode] = useState(false);
  const alerts = useMapAlerts({ dept, scene, showEmpty: alertMode, onOpenLine: useCallback((id: string) => setItem({ kind: "line", id }), []), onOpenBox: useCallback((id: string) => setItem({ kind: "box", id }), []) });

  /** เปลี่ยนแผนก = จำต่อคน + เขียน ?dept= ลงลิงก์ (คงพารามิเตอร์อื่นของหน้าไว้ เช่น ?view= ของแผนงาน) */
  const pickDept = (k: string) => {
    setPrefDept(k);
    const q = new URLSearchParams(sp.toString());
    q.set("dept", k);
    q.delete("node");
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  const loadTasks = useCallback(async () => {
    const r = await apiFetch(`/api/system-plan/task?dept=${dept}`).then((x) => x.json()).catch(() => null);
    setTasks(Array.isArray(r?.data) ? r.data : []);
  }, [dept]);
  useEffect(() => { setScene(null); setItem(null); void loadTasks(); }, [loadTasks]);
  // ผู้ช่วยทำเป็นงานจากแชต → รายการงานข้างผังอัปเดตด้วย
  useEffect(() => {
    const on = (ev: Event) => { const p = (ev as CustomEvent<Partial<BoardChangedPayload>>).detail; if (p?.entity_type === SYSTEM_PLAN_ENTITY && p.entity_id === dept) void loadTasks(); };
    window.addEventListener(BOARD_CHANGED_DOM, on);
    return () => window.removeEventListener(BOARD_CHANGED_DOM, on);
  }, [dept, loadTasks]);

  const seed = useCallback(async () => {
    const r = await apiFetch(`/api/system-plan/starter?dept=${dept}`).then((x) => x.json()).catch(() => null);
    return parseFlowScene(r?.data);
  }, [dept]);

  const counts = useMemo(() => (scene ? countStates(scene.nodes) : null), [scene]);
  const planned = useMemo(() => (scene ? plannedNodes(scene) : []), [scene]);
  const nPeople = useMemo(() => (scene ? scene.nodes.filter((n) => n.type === "person").length : 0), [scene]);
  const unowned = useMemo(() => (scene && nPeople ? unownedNodes(scene) : []), [scene, nPeople]);
  const itemNode = item?.kind === "box" && scene ? scene.nodes.find((n) => n.id === item.id) : undefined;
  const taskByNode = useMemo(() => new Map(tasks.filter((x) => x.node && x.status !== "done" && x.status !== "cancelled").map((x) => [x.node!, x])), [tasks]);

  const tabs = SYSTEM_PLAN_DEPTS.map((d) => ({ key: d.key, label: t(d.label, d.en), icon: d.icon }));
  const deptDef = SYSTEM_PLAN_DEPTS.find((d) => d.key === dept)!;
  const canTask = can("tasks.create");
  // ความสูงผัง = เต็มจอจากจุดที่ผังเริ่มจริงลงไป (อย่างน้อย 440px ให้มือถือยังวาดได้) · ก่อนวัดได้ใช้ค่าประมาณเดิม
  // 🖱️ คำสั่งคลิกขวาของผังระบบ (ต่อท้ายคำสั่งกระดานกลาง · เจ้าของเลือก 2026-12-20)
  const contextItems = (tg: FlowContextTarget): ContextMenuItem[] => {
    const ed = canEdit && editing;
    const n = tg.id ? scene?.nodes.find((x) => x.id === tg.id) : undefined;
    if (tg.kind === "box" && n) {
      const out: ContextMenuItem[] = [{ key: "sm-info", label: t("ดูรายละเอียด · ทำงานยังไง", "Details · how it works"), icon: "info-circle", onSelect: () => setItem({ kind: "box", id: n.id }) }];
      if (ed && OWNED_KINDS.includes(n.type)) out.push({ key: "sm-owner", label: t("กำหนดคนดูแล", "Assign owner"), icon: "user-plus", onSelect: () => { setItem({ kind: "box", id: n.id }); setAddPerson({ change: null }); } });
      if (canTask && planned.some((p) => p.id === n.id) && !taskByNode.has(n.id)) out.push({ key: "sm-task", label: t("ทำเป็นงาน", "Make a task"), icon: "checklist", onSelect: () => setTaskFor({ id: n.id, label: n.data.label }) });
      out.push(...alerts.boxMenu(n.id));   // 🔔 แจ้งเตือนที่กล่อง + เพิ่มแจ้งเตือน ▸ (2026-12-21)
      return out;
    }
    if (tg.kind === "person" && n) {
      const out: ContextMenuItem[] = [{ key: "sm-card", label: t("ดูการ์ดคน · งานที่ถือ", "Person card · their work"), icon: "id-badge-2", onSelect: () => setItem({ kind: "box", id: n.id }) }];
      if (ed) out.push({ key: "sm-change", label: t("เปลี่ยนคน", "Change person"), icon: "arrows-exchange", onSelect: () => setAddPerson({ change: n.id }) });
      return out;
    }
    if (tg.kind === "line" && tg.id) return alerts.lineMenu(tg.id);   // 🔔 เพิ่ม/แก้/เปิดปิด/ลบ แจ้งเตือนของเส้น (2026-12-21)
    if (tg.kind === "pane" && ed) return [{ key: "sm-person", label: t("เพิ่มคนตรงนี้", "Add person here"), icon: "user-plus", onSelect: () => { setItem(null); setAddPerson({ change: null, at: tg.at }); } }];
    return [];
  };
  const boardH = boardTop != null ? `max(440px, calc(100dvh - ${boardTop + 24}px))` : embed ? "max(440px, calc(100vh - 330px))" : "calc(100vh - 210px)";

  const side = (
    <div className="space-y-4 text-[13px]">
      <section>
        <h3 className="font-semibold text-slate-800 flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-400" />{t("ยังไม่มีในระบบ", "Not built yet")} <span className="text-slate-400 font-normal">{planned.length}</span></h3>
        {planned.length === 0 ? (
          <p className="text-slate-400 mt-1">{t("ยังไม่มีกล่องเหลือง — คุยกับผู้ช่วยหรือวาดกล่องสีเหลืองบนผัง", "No yellow boxes yet — talk to the assistant or draw an amber box")}</p>
        ) : (
          <ul className="mt-1.5 space-y-1">
            {planned.map((n) => {
              const has = taskByNode.get(n.id);
              return (
                <li key={n.id} className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-2 py-1.5">
                  <span className="flex-1 min-w-0 truncate text-slate-800" title={shownFlowLabel(n.data, t)}>{shownFlowLabel(n.data, t) || t("(ไม่มีชื่อ)", "(untitled)")}</span>
                  {has ? <span className="text-[11px] text-blue-700 whitespace-nowrap">{t("มีงานแล้ว", "Has task")}</span>
                    : canTask && <button type="button" onClick={() => setTaskFor({ id: n.id, label: n.data.label })} className="h-7 px-2 rounded-md bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 whitespace-nowrap text-[12px]"><Icon name="plus" /> {t("ทำเป็นงาน", "Make task")}</button>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section>
        <h3 className="font-semibold text-slate-800 flex items-center gap-1.5"><Icon value="i:list-check" />{t("งานที่ทำจากผังนี้", "Tasks from this map")} <span className="text-slate-400 font-normal">{tasks.length}</span></h3>
        {tasks.length === 0 ? <p className="text-slate-400 mt-1">{t("ยังไม่มีงาน", "No tasks yet")}</p> : (
          <ul className="mt-1.5 space-y-1">
            {tasks.map((x) => (
              <li key={x.id}>
                <Link href={`/tasks/plan?item=${encodeURIComponent(x.id)}`} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5 hover:bg-slate-50">
                  <span className={`w-2 h-2 rounded-full ${x.status === "done" ? "bg-slate-400" : "bg-blue-500"}`} />
                  <span className={`flex-1 min-w-0 truncate ${x.status === "done" ? "line-through text-slate-400" : "text-slate-800"}`}>{x.title}</span>
                  {x.assigned_name && <span className="text-[11px] text-slate-500 whitespace-nowrap">{x.assigned_name}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section>
        <h3 className="font-semibold text-slate-800 flex items-center gap-1.5"><Icon value="i:users" />{t("คนดูแล", "Owners")} <span className="text-slate-400 font-normal">{nPeople}</span></h3>
        {nPeople === 0 ? <p className="text-slate-400 mt-1">{t("ยังไม่มีคนบนผัง — กด \"เพิ่มคน\" แล้วลากเส้นไปกล่องที่เขาดูแล", "No people yet — use \"Add person\", then draw lines to the boxes they handle")}</p>
          : unowned.length === 0 ? <p className="text-emerald-700 mt-1">{t("ทุกกล่องมีคนดูแลแล้ว", "Every box has an owner")}</p>
          : (
            <ul className="mt-1.5 space-y-1">
              {unowned.slice(0, 30).map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => { detailApi?.focusBox(n.id); setItem({ kind: "box", id: n.id }); }} className="w-full flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50/60 px-2 py-1.5 text-left hover:bg-orange-50">
                    <Icon value="i:user-question" className="text-orange-600" /><span className="flex-1 min-w-0 truncate text-slate-800">{n.data.label || t("(ไม่มีชื่อ)", "(untitled)")}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </section>
      <section className="rounded-lg bg-violet-50 border border-violet-100 p-2.5 text-[12px] text-violet-900">
        <div className="font-semibold flex items-center gap-1"><Icon value="i:message-chatbot" />{t("คุยกับผู้ช่วยเพื่อวาดผังนี้", "Talk to the assistant to draw this map")}</div>
        <p className="mt-1 text-violet-800/90">{t(`เปิดแชตที่ต่อ ERP แล้ว แล้วพูดเช่น "แผนก ${deptDef.label} ต้องมีอะไรบ้าง วาดลงผังให้หน่อย" — ผังนี้จะเปลี่ยนให้เห็นทันที · พลาดสั่ง "ย้อนเมื่อกี้" ได้`,
          `In a chat connected to the ERP, say e.g. "What should ${deptDef.en} have? Draw it on the map" — this map changes live · say "undo that" to go back`)}</p>
      </section>
    </div>
  );

  return (
    <div className={embed ? "overflow-hidden rounded-xl border border-slate-200 bg-slate-50" : ""}>
      <div className={`bg-white border-b border-slate-200 pt-3 ${embed ? "px-3" : "px-3 sm:px-5"}`}>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="min-w-0">
            <h1 className={`${embed ? "text-base" : "text-lg"} font-bold text-slate-900 flex items-center gap-2`} title={t("วางแผนว่าแผนกนี้ระบบต้องมีอะไร ของเข้า/ออกทางไหน · บันทึกอัตโนมัติ · ไม่กระทบระบบจริง", "Plan what this department's system needs and how work flows in and out · saves automatically · doesn't change the live system")}><Icon value={deptDef.icon} />{t(`ผังระบบ · แผนก ${deptDef.label}`, `System map · ${deptDef.en}`)}</h1>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {counts && (
              <div className="flex items-center gap-2.5 flex-wrap text-[12px] text-slate-600">
                {(Object.keys(STATE_META) as (keyof typeof STATE_META)[]).map((k) => (
                  <span key={k} className="inline-flex items-center gap-1"><span className={`w-2.5 h-2.5 rounded-full ${STATE_DOT[k]}`} />{t(STATE_META[k].th, STATE_META[k].en)} <b className="text-slate-800">{counts[k]}</b></span>
                ))}
                <span className="inline-flex items-center gap-1 text-slate-500" title={t("กดเส้นหรือกล่องเพื่อดูว่าทำงานยังไง", "Tap a line or box to see how it works")}>
                  <svg width="22" height="6" aria-hidden><line x1="1" y1="3" x2="21" y2="3" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" /></svg>{t("เส้นประ = ยังไม่มีจริง", "Dashed = not built yet")}</span>
              </div>
            )}
            {alerts.loaded && (
              <button type="button" onClick={() => setAlertMode((v) => !v)} aria-pressed={alertMode}
                title={t("โหมดแจ้งเตือน — ดูว่าเส้นไหนมีแจ้งเตือนแล้ว และเพิ่มให้เส้นที่ยังไม่มี", "Alert mode — see which lines have alerts and add them to lines that don't")}
                className={`inline-flex items-center gap-1 h-8 px-2.5 text-[12px] rounded-lg border ${alertMode ? "border-amber-300 bg-amber-50 text-amber-800 font-medium" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                <Icon value="i:bell" />{t("แจ้งเตือน", "Alerts")}{alerts.total > 0 && <b className="text-slate-800">{alerts.total}</b>}
              </button>
            )}
            {canEdit && (
              <div className="inline-flex h-8 overflow-hidden rounded-lg border border-slate-200 text-[12px]">
                <button type="button" onClick={() => setEditing(false)} className={`px-2.5 ${!editing ? "bg-violet-50 text-violet-700 font-medium" : "text-slate-600 hover:bg-slate-50"}`}><Icon name="lock" /> {t("ดูอย่างเดียว", "View only")}</button>
                <button type="button" onClick={() => setEditing(true)} className={`px-2.5 border-l border-slate-200 ${editing ? "bg-violet-50 text-violet-700 font-medium" : "text-slate-600 hover:bg-slate-50"}`}><Icon name="edit" /> {t("แก้ไข", "Edit")}</button>
              </div>
            )}
            <button type="button" onClick={() => setShowSide((v) => !v)} className="hidden lg:inline-flex items-center gap-1 h-8 px-2.5 text-[12px] border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600">
              <Icon value="i:layout-sidebar-right" />{showSide ? t("ซ่อนแผงขวา", "Hide panel") : t("แสดงแผงขวา", "Show panel")}
            </button>
          </div>
        </div>
        <ScrollTabs className="mt-1" activeKey={dept} items={tabs} onChange={pickDept} ariaLabel={t("แผนก", "Departments")} />
      </div>

      <div className={`p-2 sm:p-3 grid gap-3 ${showSide ? "lg:grid-cols-[1fr_300px]" : ""}`}>
        <div ref={boardBoxRef} className="min-w-0 relative">
          {ready ? (
            <FlowchartBoard key={dept} entityType={SYSTEM_PLAN_ENTITY} entityId={dept} editable={editing} height={boardH}
              seed={seed} fileName={t(`ผังระบบ ${deptDef.label}`, `System map ${deptDef.en}`)} onCanEdit={setCanEdit} onSceneChange={setScene} focusNodeId={focusNode}
              onItemClick={setItem} onDetailApi={(a) => setDetailApi(() => a)} people={people.board} edgeBadge={alerts.edgeBadge} nodeBadge={alerts.nodeBadge}
              defaultTools="easy" contextItems={contextItems} fullscreenPanel={{ title: t("ข้อมูลผัง", "Map info"), content: side }}
              toolbarExtra={
                <button type="button" onClick={() => setAddPerson({ change: null })} className="inline-flex h-8 items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2 text-[12px] text-orange-800 hover:bg-orange-100"
                  title={t("เพิ่มพนักงานลงผัง แล้วลากเส้นไปกล่องที่เขาดูแล", "Add an employee to the map, then draw lines to the boxes they handle")}>
                  <Icon value="i:user-plus" />{t("เพิ่มคน", "Add person")}
                </button>
              }
              overlay={<>
                {item && scene && itemNode?.type === "person" && (
                  <PersonCard personId={itemNode.id} scene={scene} info={people.raw[itemNode.data.eid ? `e:${itemNode.data.eid}` : `u:${itemNode.data.uid}`] ?? null}
                    api={detailApi} editable={canEdit && editing} onClose={() => setItem(null)} onChangePerson={() => setAddPerson({ change: itemNode.id })} />
                )}
                {item && scene && itemNode?.type !== "person" && <SystemMapDetailCard item={item} scene={scene} api={detailApi} editable={canEdit && editing} onClose={() => setItem(null)}
                  extra={item.kind === "line" ? alerts.lineRows(item.id) : itemNode ? <>
                    {OWNED_KINDS.includes(itemNode.type) && <BoxOwners nodeId={itemNode.id} scene={scene} api={detailApi} editable={canEdit && editing} infoOf={people.infoOf} onOpenPerson={(id) => { detailApi?.focusBox(id); setItem({ kind: "box", id }); }} />}
                    {alerts.loaded && alerts.boxRows(itemNode.id)}
                  </> : undefined} />}
              </>} />
          ) : <LoadingState className="h-[60vh] rounded-xl border border-slate-200 text-sm" />}
          {alerts.popup}
        </div>
        {showSide && <aside style={{ "--sm-h": boardH } as CSSProperties} className={`lg:max-h-[var(--sm-h)] lg:overflow-y-auto rounded-xl border border-slate-200 bg-white p-3`}>{side}</aside>}
      </div>

      {addPerson && (
        <AddPersonModal change={addPerson.change ? scene?.nodes.find((n) => n.id === addPerson.change)?.data.label ?? null : null} onClose={() => setAddPerson(null)}
          onPick={(p) => {
            const change = addPerson.change;
            setAddPerson(null);
            if (!detailApi) return;
            if (change) { detailApi.setPersonWho(change, p); toast.undo(t(`เปลี่ยนเป็น ${p.name} แล้ว`, `Changed to ${p.name}`), () => detailApi.undo()); return; }
            const dup = scene?.nodes.find((n) => n.type === "person" && ((p.eid && n.data.eid === p.eid) || (p.uid && n.data.uid === p.uid)));
            if (dup) { detailApi.focusBox(dup.id); toast.info(t(`${p.name} อยู่บนผังแล้ว`, `${p.name} is already on the map`)); return; }
            const at = addPerson.at ?? null;
            const near = !at && itemNode && itemNode.type !== "person" ? itemNode.id : null;
            const id = detailApi.addPerson(p, near, at);
            if (near) detailApi.setPersonLink(id, near, "main");
            toast.undo(t(near ? `เพิ่ม ${p.name} เป็นคนดูแลกล่องนี้แล้ว` : `เพิ่ม ${p.name} บนผังแล้ว — ลากจุดข้างตัวไปกล่องที่ดูแล`, near ? `Added ${p.name} as this box's owner` : `Added ${p.name} — drag a dot to the boxes they handle`), () => detailApi.undo());
          }} />
      )}
      {taskFor && (
        <MakeTaskModal dept={dept} node={taskFor} onClose={() => setTaskFor(null)}
          onDone={(rev, title) => {
            setTaskFor(null);
            toast.success(t(`สร้างงาน "${title}" ในแผนงานทีมแล้ว`, `Created task "${title}" in the team plan`));
            void loadTasks();
            onTaskCreated?.();
            // ให้กระดานโหลดของล่าสุด (กล่องเปลี่ยนเป็น "กำลังทำ")
            window.dispatchEvent(new CustomEvent(BOARD_CHANGED_DOM, { detail: { entity_type: SYSTEM_PLAN_ENTITY, entity_id: dept, rev, changed: [taskFor.id], by: t("คุณ", "You"), at: Date.now() } }));
          }} />
      )}
    </div>
  );
}

function MakeTaskModal({ dept, node, onClose, onDone }: { dept: string; node: { id: string; label: string }; onClose: () => void; onDone: (rev: number, title: string) => void }) {
  const t = useT();
  const toast = useToast();
  const [person, setPerson] = useState<UserPickerValue | null>(null);
  const [due, setDue] = useState("");
  const [priority, setPriority] = useState("normal");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await apiFetch("/api/system-plan/task", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dept, node: node.id, assigned_to: person?.id ?? null, due_at: due ? `${due}T17:00:00+07:00` : null, priority, note: note.trim() || null }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) { toast.error(j.error || t("สร้างงานไม่สำเร็จ", "Couldn't create the task")); return; }
      onDone(Number(j.data?.rev ?? 0), String(j.data?.title ?? node.label));
    } finally { setBusy(false); }
  };
  const prios: [string, string, string][] = [["urgent", "ด่วนมาก", "Urgent"], ["high", "ด่วน", "High"], ["normal", "ปกติ", "Normal"], ["low", "ไม่ด่วน", "Low"]];
  return (
    <ERPModal open onClose={onClose} size="sm" title={t("ทำเป็นงานในแผนงานทีม", "Make a team plan task")} description={node.label}
      hasUnsavedChanges={!!(person || due || note.trim())}
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 px-3 rounded-lg border border-slate-200 text-[13px] hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={save} disabled={busy} className="h-9 px-4 rounded-lg bg-violet-600 text-white text-[13px] hover:bg-violet-700 disabled:opacity-60">{busy ? t("กำลังสร้าง…", "Creating…") : t("สร้างงาน", "Create task")}</button>
      </div>}>
      <div className="space-y-3 text-[13px]">
        <label className="block"><span className="text-slate-600">{t("มอบให้", "Assign to")}</span>
          <div className="mt-1"><UserPicker value={person} onChange={(u: UserPickerValue | null) => setPerson(u)} placeholder={t("เลือกคน (ว่างได้)", "Pick a person (optional)")} /></div></label>
        <label className="block"><span className="text-slate-600">{t("กำหนดเสร็จ", "Due")}</span>
          <div className="mt-1"><DateInput value={due} onChange={setDue} placeholder={t("ว่างได้", "Optional")} /></div></label>
        <Choice use="one" label={t("ความด่วน", "Priority")} value={priority} onChange={setPriority} collapseAt={false}
          options={prios.map(([key, label, label_en]) => ({ key, label, label_en }))} />
        <label className="block"><span className="text-slate-600">{t("โน้ต", "Note")}</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-[13px]" placeholder={t("รายละเอียดเพิ่ม (ว่างได้)", "More detail (optional)")} /></label>
        <p className="text-[12px] text-slate-500">{t("กล่องบนผังจะขึ้น \"กำลังทำ\" · ลบงานได้ในหน้าแผนงาน", "The box will show \"in progress\" · you can delete the task in the team plan")}</p>
      </div>
    </ERPModal>
  );
}
