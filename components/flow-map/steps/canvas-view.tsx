"use client";
/**
 * 🎨 เส้นทางงานฝ่ายผลิต แบบแคนวาส (เจ้าของเลือก 2026-12-14 ข้อ 5 — ใช้แคนวาสกลางตัวเดียวกับ /tasks/workflow)
 *   กล่อง = FLOW_STEP_IDS · ตัวเลข = ตัววัดแรกของขั้น (/api/flow-map/health) · เส้น = ขั้นถัดไป (จุดวิ่งตามปริมาณงานขั้นปลายทาง)
 *   ค่าจัดวาง (ลาก · ไอคอน · โน้ต) = /api/creative-tasks/workflow-canvas?flow=prod · ป๊อปเปิดจาก ./index (สลับ "ทางคดเคี้ยว / แคนวาส")
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { EMPTY_WF_LAYOUT, wfSnakePos, type WfLayout } from "@/lib/workflow-canvas";
import { WorkflowCanvas, type WfNode } from "@/components/workflow-canvas";
import { stepLook } from "./step-look";
import { FLOW_NODES } from "@/lib/flow-map";

export default function FlowStepsCanvasView({ ids, sel, onPick, countOf, nameOf, rulesOf }: {
  ids: string[]; sel: string; onPick: (id: string) => void;
  countOf: (id: string) => { text: string; n: number | null; bad: boolean; label?: string }; nameOf: (id: string) => string; rulesOf: (id: string) => { a: number; c: number };
}) {
  const t = useT();
  const toast = useToast();
  const [layout, setLayout] = useState<WfLayout | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  useEffect(() => {
    let off = false;
    apiFetch("/api/creative-tasks/workflow-canvas?flow=prod").then((r) => r.json()).then((j) => { if (!off) { setLayout(j?.data?.layout ?? EMPTY_WF_LAYOUT); setCanEdit(!!j?.data?.canEdit); } })
      .catch(() => { if (!off) setLayout(EMPTY_WF_LAYOUT); });
    return () => { off = true; };
  }, []);
  const nodes: WfNode[] = ids.map((id) => {
    const c = countOf(id), r = rulesOf(id);
    return { key: id, label: nameOf(id), count: c.n ?? 0, countText: c.text, overdue: 0, note: c.label ?? "", bad: c.bad, dot: c.bad ? "bg-rose-500" : "bg-amber-500", icon: stepLook(id).icon, rules: r.a + r.c, pages: FLOW_NODES[id]?.href ? [FLOW_NODES[id].href!] : [] };
  });
  const edges = useMemo(() => ids.slice(1).map((b, i) => ({ a: ids[i], b, n: countOf(b).n ?? 0, allowed: true })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids, nodes.map((n) => n.count).join()]);
  const defaultPos = useMemo(() => wfSnakePos(ids, 4), [ids]);
  const onSave = useCallback(async (next: WfLayout) => {
    const r = await apiFetch("/api/creative-tasks/workflow-canvas", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flow: "prod", layout: next }) });
    if (!r.ok) toast.error(t("บันทึกผังไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save the layout — try again"));
    return r.ok;
  }, [toast, t]);
  if (!layout) return <div className="h-[480px] rounded-2xl border border-amber-100 bg-amber-50/40 animate-pulse" aria-label={t("กำลังโหลด…", "Loading…")} />;
  return <WorkflowCanvas nodes={nodes} edges={edges} defaultPos={defaultPos} layout={layout} canEdit={canEdit} onSave={onSave} sel={sel} onPick={onPick} unit={["รายการ", "items"]} prefKey="flow_steps_canvas_toolbox" height={480} />;
}
