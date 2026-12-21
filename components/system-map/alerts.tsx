"use client";
/**
 * 🔔 โหมดแจ้งเตือนบนผังวางแผนระบบ (เจ้าของเลือก 2026-12-20 แบบ A + ข้อ 1-5) — ใช้ภายใน components/system-map
 *   แบบ A: เส้นที่มีกฎ = ป้ายกระดิ่งบนเส้น (ชื่อกฎ + ไอคอนช่องทาง + ส่งจริง/แผน/ปิด) · กดป้าย = เปิดตัวแก้กฎ (มีหลายกฎ = การ์ดเส้น)
 *   ข้อ 1: กฎชุดเดียว + ตัวแก้ตัวเดียวกับหน้า /tasks/workflow — useFlowSteps (/api/flow-map/steps) + AlertRulePopup (components/flow-map/steps)
 *          เลือกได้ครบ: เมื่อไร · ช่องทาง Discord/LINE/อีเมล/ในระบบ/ทีวี · ใครรับ · ข้อความ · เปิด/ปิด · ลบ (ถังขยะ กู้ได้ 30 วัน) · ทุกการบันทึกมีปุ่มย้อนกลับ
 *   ข้อ 2: เส้นที่ยังไม่มีกฎ (เปิดโหมดแจ้งเตือน) = ป้ายเทาเส้นประ "ยังไม่มีแจ้งเตือน +" → กฎใหม่เดาเอกสาร/เหตุการณ์จากกล่อง 2 ข้าง (lib/system-map-alerts guessLineEvent)
 *   ข้อ 3: การ์ดเส้น (SystemMapDetailCard extra) = แถวกฎ FlowRuleRows + สวิตช์เปิด/ปิด (useRuleToggles)
 *   ข้อ 5: ทุกแผนก — กฎผูกเส้นด้วย FlowRule.map { dept, edge } · สิทธิ์แก้กฎ = admin.users (เท่าหน้า workflow) · ดูได้ทุกคนที่โหลดกฎได้
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { BOARD_CHANGED_DOM, type BoardChangedPayload } from "@/lib/board-live";
import { SYSTEM_PLAN_ENTITY } from "@/lib/system-plan";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { useFlowSteps } from "@/components/flow-map/steps/use-flow-steps";
import { useRuleToggles } from "@/components/flow-map/steps/step-popup";
import { AlertRulePopup } from "@/components/flow-map/steps/alert-popup";
import { FlowRuleRows, type WfRuleItem } from "@/components/task-workflow/rule-rows";
import { EV_CHANNELS, evSummary, type EvSpec } from "@/lib/doc-events";
import type { FlowRule, FlowRuleMapRef } from "@/lib/flow-steps";
import type { FlowScene } from "@/lib/flowchart";
import { MAP_ALERT_STATE, boxLines, docStep, guessBoxEvent, guessLineEvent, mapAlertState, mapAlertsByEdge, mapAlertsByNode, ruleChannels, type MapAlertState } from "@/lib/system-map-alerts";
import type { ContextMenuItem } from "@/components/context-menu";

type Pop = { rule: FlowRule } | { edge: string; ev: EvSpec; title: string } | { node: string; ev: EvSpec; title: string };

const PILL: Record<MapAlertState, string> = {
  live: "border-emerald-300 bg-emerald-50 text-emerald-800",
  plan: "border-slate-300 bg-white text-slate-600",
  off: "border-slate-200 bg-slate-100 text-slate-400",
};
const BELL: Record<MapAlertState, string> = { live: "text-amber-500", plan: "text-slate-400", off: "text-slate-300" };

/** ป้ายกระดิ่งบนเส้น 1 เส้น */
function AlertPill({ rules, onOpen }: { rules: FlowRule[]; onOpen: () => void }) {
  const t = useT();
  const { lang } = useLang();
  const first = rules[0];
  // หลายกฎ = สีตามกฎที่ "ส่งจริง" ก่อน
  const st = rules.some((r) => mapAlertState(r) === "live") ? "live" : rules.some((r) => mapAlertState(r) === "plan") ? "plan" : "off";
  const chans = [...new Set(rules.flatMap(ruleChannels))];
  const name = (lang === "en" && first.title_en) || first.title;
  const meta = MAP_ALERT_STATE[st];
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }}
      title={`${rules.map((r) => r.title).join(" · ")} — ${t(meta.hint_th, meta.hint_en)}`}
      className={`inline-flex h-6 max-w-[220px] items-center gap-1 rounded-full border px-1.5 text-[11px] shadow-sm hover:brightness-95 ${PILL[st]}`}>
      <Icon value={st === "off" ? "i:bell-off" : "i:bell"} size={12} className={`shrink-0 ${BELL[st]}`} />
      <span className="min-w-0 truncate font-medium">{name}</span>
      {rules.length > 1 && <span className="shrink-0 rounded-full bg-white/80 px-1 text-[10px]">+{rules.length - 1}</span>}
      <span className="flex shrink-0 items-center gap-0.5 opacity-80">
        {chans.slice(0, 5).map((c) => <span key={c} aria-label={t(EV_CHANNELS[c].th, EV_CHANNELS[c].en)}><Icon value={EV_CHANNELS[c].icon} size={11} /></span>)}
      </span>
      <span className={`shrink-0 text-[10px] ${st === "live" ? "text-emerald-700" : ""}`}>{t(meta.th, meta.en)}</span>
    </button>
  );
}

/** ป้ายเทา "ยังไม่มีแจ้งเตือน +" (ข้อ 2) */
function EmptyPill({ onNew }: { onNew: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onNew(); }} title={t("สร้างแจ้งเตือนของเส้นนี้", "Create an alert for this line")}
      className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed border-slate-300 bg-white/90 px-1.5 text-[11px] text-slate-400 hover:border-amber-400 hover:text-amber-700">
      <Icon value="i:bell-plus" size={12} />{t("ยังไม่มีแจ้งเตือน", "No alert yet")}<Icon value="i:plus" size={10} />
    </button>
  );
}

/**
 * ตัวช่วยของผัง: ป้ายบนเส้น/ใต้กล่อง (ส่งให้ FlowchartBoard edgeBadge/nodeBadge) + แถวกฎในการ์ด + เมนูคลิกขวา + ตัวแก้กฎ
 *   showEmpty = โหมดแจ้งเตือนเปิด (เส้นที่ยังไม่มีกฎขึ้นป้ายเทา)
 *   เมนูคลิกขวา (เจ้าของเลือก 2026-12-21 ข้อ 1-5): เส้น = เพิ่ม/แก้/เปิดปิด/ลบ กฎของเส้น · กล่อง = เพิ่มแจ้งเตือน ▸ (ที่กล่องนี้ · หรือเลือกเส้นเข้า/ออก)
 *     ลบ = ถังขยะ (กู้ได้ 30 วัน) + ปุ่มย้อนกลับในแจ้งผล · คนแก้กฎไม่ได้ (admin.users) เห็นแค่ "ดู"
 */
export function useMapAlerts({ dept, scene, showEmpty, onOpenLine, onOpenBox }: { dept: string; scene: FlowScene | null; showEmpty: boolean; onOpenLine: (edgeId: string) => void; onOpenBox: (nodeId: string) => void }) {
  const t = useT();
  const { lang } = useLang();
  const en = lang === "en";
  const api = useFlowSteps();
  const [pop, setPop] = useState<Pop | null>(null);
  const { toggleAlert } = useRuleToggles(api, () => {});
  // ผู้ช่วยแก้แจ้งเตือนจากแชต (system_map_alert) → ส่งสัญญาณผังเปลี่ยน → โหลดกฎใหม่ ป้ายบนเส้นเปลี่ยนตาม
  const { reload } = api;
  useEffect(() => {
    const on = (ev: Event) => { const p = (ev as CustomEvent<Partial<BoardChangedPayload>>).detail; if (p?.entity_type === SYSTEM_PLAN_ENTITY && p.entity_id === dept) void reload(); };
    window.addEventListener(BOARD_CHANGED_DOM, on);
    return () => window.removeEventListener(BOARD_CHANGED_DOM, on);
  }, [dept, reload]);
  const byEdge = useMemo(() => mapAlertsByEdge(api.scene.rules, dept), [api.scene.rules, dept]);
  const byNode = useMemo(() => mapAlertsByNode(api.scene.rules, dept), [api.scene.rules, dept]);
  const edgeIds = useMemo(() => new Set((scene?.edges ?? []).map((e) => e.id)), [scene]);
  const nodeIds = useMemo(() => new Set((scene?.nodes ?? []).map((n) => n.id)), [scene]);
  const canEdit = api.canEdit;
  const total = useMemo(() =>
    [...byEdge.entries()].filter(([id]) => edgeIds.has(id)).reduce((n, [, l]) => n + l.length, 0)
    + [...byNode.entries()].filter(([id]) => nodeIds.has(id)).reduce((n, [, l]) => n + l.length, 0), [byEdge, byNode, edgeIds, nodeIds]);

  const openNew = useCallback((edge: string) => {
    if (!scene) return;
    const g = guessLineEvent(scene, edge, dept);
    setPop({ edge, ev: g.ev, title: g.title });
  }, [scene, dept]);
  const openNewBox = useCallback((node: string) => {
    if (!scene) return;
    const g = guessBoxEvent(scene, node, dept);
    setPop({ node, ev: g.ev, title: g.title });
  }, [scene, dept]);
  const openEdge = useCallback((edge: string) => {
    const list = byEdge.get(edge) ?? [];
    // คนแก้กฎไม่ได้ = เปิดการ์ดเส้น (ดูอย่างเดียว)
    if (list.length === 1 && canEdit) setPop({ rule: list[0] }); else onOpenLine(edge);
  }, [byEdge, onOpenLine, canEdit]);
  const openBox = useCallback((node: string) => {
    const list = byNode.get(node) ?? [];
    if (list.length === 1 && canEdit) setPop({ rule: list[0] }); else onOpenBox(node);
  }, [byNode, onOpenBox, canEdit]);

  const edgeBadge = useCallback((edgeId: string): ReactNode => {
    const list = byEdge.get(edgeId);
    if (list?.length) return <AlertPill rules={list} onOpen={() => openEdge(edgeId)} />;
    return showEmpty && canEdit ? <EmptyPill onNew={() => openNew(edgeId)} /> : null;
  }, [byEdge, showEmpty, canEdit, openEdge, openNew]);
  /** ป้ายใต้กล่อง = เฉพาะกล่องที่มีกฎผูกอยู่ (ไม่ขึ้นป้ายเทาทุกกล่อง กันผังรก) */
  const nodeBadge = useCallback((nodeId: string): ReactNode => {
    const list = byNode.get(nodeId);
    return list?.length ? <AlertPill rules={list} onOpen={() => openBox(nodeId)} /> : null;
  }, [byNode, openBox]);

  /** ลบกฎ = ถังขยะ (กู้ได้ 30 วัน) + ปุ่มย้อนกลับในแจ้งผล (api.save) */
  const trash = (r: FlowRule) => api.save({ ...api.scene, rules: api.scene.rules.map((x) => (x.id === r.id ? { ...x, deleted_at: new Date().toISOString() } : x)) },
    t("ย้ายแจ้งเตือนไปถังขยะแล้ว (กู้คืนได้ 30 วัน)", "Alert moved to trash (restorable for 30 days)"));
  const ruleName = (r: FlowRule) => (en && r.title_en) || r.title;

  /** แถวกฎในการ์ดเส้น/กล่อง (ข้อ 3 สวิตช์เปิด/ปิด) */
  const rowsFor = (list: FlowRule[], onNew: () => void, head: string, empty: string): ReactNode => {
    if (!list.length && !canEdit) return null;
    const items: WfRuleItem[] = list.map((r) => ({
      pid: `a:${r.id}`, id: r.id, kind: "alert", title: ruleName(r),
      chans: ruleChannels(r).map((c) => ({ icon: EV_CHANNELS[c].icon, label: t(EV_CHANNELS[c].th, EV_CHANNELS[c].en) })),
      on: r.auto.status === "live", canToggle: true, boxes: [], edge: null, sub: r.ev ? evSummary(r.ev, t) : "",
    }));
    const stOf = new Map(list.map((r) => [r.id, mapAlertState(r)]));
    return (
      <div className="border-t border-slate-100 pt-2">
        <div className="mb-1 flex items-center gap-1 text-[12px] font-medium text-slate-700"><Icon value="i:bell" />{head}</div>
        <FlowRuleRows items={items} kind="alert" canEdit={canEdit} pinned={new Set()} name={(k) => k} saving={api.saving}
          intro={t("กฎชุดเดียวกับหน้า Workflow — แก้ที่นี่ = แก้กฎจริง", "Same rules as the Workflow page — editing here edits the real rule")}
          empty={empty}
          subOf={(x) => { const s = MAP_ALERT_STATE[stOf.get(x.id) ?? "plan"]; return `${t(s.th, s.en)} · ${x.sub}`; }}
          onOpen={(pid) => { if (!canEdit) return; const r = list.find((x) => `a:${x.id}` === pid); if (r) setPop({ rule: r }); }}
          onToggle={(pid, on) => { const r = list.find((x) => `a:${x.id}` === pid); if (r) void toggleAlert(r, on); }}
          onNew={canEdit ? onNew : undefined} />
      </div>
    );
  };
  const lineRows = (edgeId: string) => rowsFor(byEdge.get(edgeId) ?? [], () => openNew(edgeId), t("แจ้งเตือนบนเส้นนี้", "Alerts on this line"), t("ยังไม่มีแจ้งเตือนบนเส้นนี้", "No alerts on this line yet"));
  const boxRows = (nodeId: string) => rowsFor(byNode.get(nodeId) ?? [], () => openNewBox(nodeId), t("แจ้งเตือนที่กล่องนี้", "Alerts on this box"), t("ยังไม่มีแจ้งเตือนที่กล่องนี้", "No alerts on this box yet"));

  /** กฎ 1 ตัวในเมนูคลิกขวา: แก้ได้ = เมนูย่อย (เปิดใช้ · แก้ไข · ลบ) · แก้ไม่ได้ = กดดูการ์ด */
  const ruleItems = (list: FlowRule[], view: () => void): ContextMenuItem[] => list.slice(0, 6).map((r): ContextMenuItem => {
    const st = mapAlertState(r);
    const label = `${ruleName(r)} · ${t(MAP_ALERT_STATE[st].th, MAP_ALERT_STATE[st].en)}`;
    if (!canEdit) return { key: `sm-r-${r.id}`, label, icon: st === "off" ? "bell-off" : "bell", onSelect: view };
    return { type: "submenu", key: `sm-r-${r.id}`, label, icon: st === "off" ? "bell-off" : "bell", items: [
      { type: "toggle", key: "on", label: t("เปิดใช้งาน (ส่งจริง)", "On (really sends)"), on: r.auto.status === "live", onSelect: () => void toggleAlert(r, r.auto.status !== "live") },
      { key: "edit", label: t("แก้ไขแจ้งเตือน…", "Edit alert…"), icon: "edit", onSelect: () => setPop({ rule: r }) },
      { type: "divider", key: "d" },
      { key: "del", label: t("ลบ (ไปถังขยะ)", "Delete (to trash)"), icon: "trash", danger: true, onSelect: () => void trash(r) },
    ] };
  });

  /** เมนูคลิกขวาที่เส้น (ข้อ 1 · 2 · 5) */
  const lineMenu = (edgeId: string): ContextMenuItem[] => {
    if (api.loading || api.error) return [];
    const list = byEdge.get(edgeId) ?? [];
    const out: ContextMenuItem[] = [{ key: "sm-alert", label: t("ดูการ์ดเส้น · แจ้งเตือนทั้งหมด", "Line card · all alerts"), icon: "info-circle", onSelect: () => onOpenLine(edgeId) }];
    if (!list.length && !canEdit) return out;
    out.push({ type: "section", key: "sm-al-h", label: t("แจ้งเตือนบนเส้นนี้", "Alerts on this line") }, ...ruleItems(list, () => onOpenLine(edgeId)));
    if (canEdit) out.push({ key: "sm-al-new", label: t("เพิ่มแจ้งเตือนเส้นนี้", "Add alert to this line"), icon: "bell-plus", onSelect: () => openNew(edgeId) });
    return out;
  };

  /** เมนูคลิกขวาที่กล่อง (ข้อ 3 · 4): แจ้งเตือนที่กล่อง + เพิ่มแจ้งเตือน ▸ (ที่กล่องนี้ / เส้นเข้า-ออก) */
  const boxMenu = (nodeId: string): ContextMenuItem[] => {
    if (api.loading || api.error || !scene) return [];
    const list = byNode.get(nodeId) ?? [];
    if (!list.length && !canEdit) return [];
    const out: ContextMenuItem[] = [{ type: "divider", key: "sm-bx-d" }];
    if (list.length) out.push({ type: "section", key: "sm-bx-h", label: t("แจ้งเตือนที่กล่องนี้", "Alerts on this box") }, ...ruleItems(list, () => onOpenBox(nodeId)));
    if (canEdit) {
      const lines = boxLines(scene, nodeId);
      const sub: ContextMenuItem[] = [{ key: "box", label: t("ที่กล่องนี้", "On this box"), icon: "square-rounded", onSelect: () => openNewBox(nodeId) }];
      if (lines.length) {
        sub.push({ type: "section", key: "lh", label: t("หรือเลือกเส้นที่เข้า/ออก", "Or pick a line in/out") });
        for (const l of lines.slice(0, 12)) {
          const n = byEdge.get(l.edge)?.length ?? 0;
          sub.push({ key: `l-${l.edge}`, label: `${l.dir === "out" ? "→" : "←"} ${l.other || t("(ไม่มีชื่อ)", "(untitled)")}`, icon: l.dir === "out" ? "arrow-right" : "arrow-left",
            hint: n ? t(`มีแล้ว ${n}`, `${n} set`) : undefined, onSelect: () => openNew(l.edge) });
        }
      }
      out.push({ type: "submenu", key: "sm-bx-new", label: t("เพิ่มแจ้งเตือน", "Add alert"), icon: "bell-plus", items: sub });
    }
    return out;
  };

  const popup = pop ? ("rule" in pop
    ? <AlertRulePopup key={pop.rule.id} open onClose={() => setPop(null)} step={pop.rule.step} api={api} rule={pop.rule} />
    : <AlertRulePopup key={"node" in pop ? `newb-${pop.node}` : `new-${pop.edge}`} open onClose={() => setPop(null)} step={docStep(pop.ev.doc)} api={api} rule={null} ev={pop.ev} doc={pop.ev.doc}
        mapRef={("node" in pop ? { dept, node: pop.node } : { dept, edge: pop.edge }) satisfies FlowRuleMapRef} titlePreset={pop.title || undefined} />) : null;

  return { edgeBadge, nodeBadge, lineRows, boxRows, lineMenu, boxMenu, popup, total, canEdit, loaded: !api.loading && !api.error };
}
