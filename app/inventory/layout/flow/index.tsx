"use client";

/**
 * 🧵 โหมด Workflow ของคลัง 3D (เจ้าของเลือก 2026-12-24: แบบ A + ข้อเสนอ 1-6) — คู่มือ docs/warehouse-flow.md
 *   ภาพ 3D เต็มกว้าง → แถบขั้นตอน → แผงแก้ขั้นที่เลือก · 1 แบบกระเป๋า = 1 เส้นทาง
 *   แก้แล้วยังไม่ลงจริงจนกดบันทึก (ย้อน/ทำซ้ำได้) · "ลองเป็นร่าง" = ผังจริงไม่เปลี่ยนจนกด "ใช้ร่างนี้"
 *   รอบ 2: เมนูคลิกขวา (มือถือแตะค้าง) · เครื่องจริง · พนักงานประจำขั้น · คน 2D/3D/ซ่อน · ยืดขนาด · ผูกกับโต๊ะในผังจริง
 *   รอบ 3: กระดานโฟลว์แยก/รวมทาง (./flow-board) · กดคน/ที่ว่างในภาพ = เลือกคน · เก้าอี้+ที่ถอย · สีแยกส่วน · แผงแก้อยู่ข้างภาพ (มือถือใต้ภาพ)
 *   ตัวคำนวณ = lib/warehouse-flow + lib/warehouse-flow-station · ภาพ = ./flow-model · ข้อมูล = /api/inventory/layout/flows
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Warehouse3D } from "@/components/warehouse-3d";
import type { StageTool } from "@/components/warehouse-3d/engine";
import { BoardToolbox, type BoardToolGroup } from "@/components/board-kit";
import { useWh3dView, Wh3dViewBar } from "@/components/warehouse-3d/view-bar";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { Choice } from "@/components/choice";
import { SearchableMultiSelect, SearchableSelect } from "@/components/searchable-select";
import { StepInput } from "@/components/step-input";
import { SaveButton } from "@/components/save-button";
import { ERPModal } from "@/components/modal";
import { askConfirm, askLeaveUnsaved } from "@/components/modal/ask-dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { useMediaQuery } from "@/lib/use-media-query";
import { useUserPref } from "@/lib/use-user-pref";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { itemDisplayName } from "@/lib/warehouse-library";
import { assignPeople, isSit, linkable, machineOf, naturalSize, resolveSteps, seatFixed, sizeForWorkers, stepRot } from "@/lib/warehouse-flow-station";
import { MachinePicker, MachineThumb } from "./machine-picker";
import { PeopleField } from "./people-field";
import { FlowBoardView, type InsertAt } from "./flow-board";
import { LookField } from "./look-field";
import { SeatPersonPicker } from "@/components/seat-map";
import { connect, disconnect, dropStep, insertStep, linksOf, nextOf, prevOf, swapSteps } from "@/lib/warehouse-flow-graph";
import type { WhLayoutTree, WhStockZone } from "@/lib/warehouse-layout";
import {
  arrangeSteps, buildingOf, cleanSteps, floorsOf, flowCapacity, flowRoute, freeSpot, starterSteps, stepCenter, stepFits, stepLoad, stepRate,
  seatClashes, FLOW_KINDS, MAX_STEPS, STEP_D, STEP_W, newStep, withSpot, type FlowKind, type FlowResponse, type FlowStep, type WhFlow,
} from "@/lib/warehouse-flow";
import { flowStageModel, parsePick, fmtRate, type PeopleLook } from "./flow-model";

type Buf = { id: string; name: string; name_en: string; steps: FlowStep[] };
const toBuf = (f: WhFlow): Buf => ({ id: f.id, name: f.name, name_en: f.name_en, steps: f.steps });
const same = (a: Buf, b: Buf) => JSON.stringify(a) === JSON.stringify(b);
const API = "/api/inventory/layout/flows";
async function call<T>(url: string, body?: unknown): Promise<T> {
  const r = await apiFetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error ?? "network");
  return j as T;
}
const btn = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";

/** สำเนาเส้นทาง: เลขขั้นใหม่ทั้งชุด (เส้นที่ต่อกันชี้ไปเลขใหม่ตาม) */
const copySteps = (list: FlowStep[]): FlowStep[] => { const m = new Map(list.map((s) => [s.id, crypto.randomUUID() as string])); return cleanSteps(list.map((s) => ({ ...s, id: m.get(s.id)!, next: s.next?.map((x) => m.get(x)!) ?? null }))); };

export type FlowGuard = { current: (() => Promise<boolean>) | null };

export function FlowView({ tree, siteId, floorId, onSite, stockZones, zoneColors, guard, onLayout }: {
  tree: WhLayoutTree; siteId: string; /** ชั้นที่เปิดอยู่ก่อนเข้าโหมดนี้ */ floorId: string | null; onSite: (id: string) => void;
  stockZones: WhStockZone[]; zoneColors: Record<string, string>;
  /** ไปโหมดจัดผังของชั้นนี้ (null = ภาพทุกตึก) */ onLayout?: (floorId: string | null) => void;
  /** หน้าแม่เรียกก่อนสลับโหมด — คืน false = ผู้ใช้ขออยู่ต่อ (มีของที่ยังไม่บันทึก) */ guard: FlowGuard;
}) {
  const t = useT(), toast = useToast(), view3d = useWh3dView(), fs = useFullscreenStage("wh_flow_fullscreen", { phoneAlways: false }), phone = useMediaQuery("(max-width: 767px)");
  const [data, setData] = useState<FlowResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [buf, setBuf] = useState<Buf | null>(null);
  const [past, setPast] = useState<Buf[]>([]);
  const [future, setFuture] = useState<Buf[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [view, setView] = useState<string>(floorId && buildingOf(tree, floorId)?.site_id === siteId ? floorId : "all");
  const [run, setRun] = useState(true);
  const [compare, setCompare] = useState(true);
  const [look, setLook] = useUserPref<PeopleLook>("wh_flow_people", "2d", (v) => (v === "2d" || v === "3d" || v === "none" ? v : null));
  const [names, setNames] = useUserPref<boolean>("wh_flow_names", true, (v) => (typeof v === "boolean" ? v : null));
  /** เครื่องมือบนภาพ: place = วางขั้นใหม่ (คลิกพื้น) · link = แตะ 2 ขั้นเพื่อลากเส้น · ที่เหลือ = ของกลาง Warehouse3D */
  const [tool, setTool] = useState<StageTool | "place" | "link">("select");
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const placeRef = useRef<{ x: number; y: number } | null>(null);
  const resizing = tool === "resize", setResizing = (on: boolean) => setTool(on ? "resize" : "select");
  const [machineFor, setMachineFor] = useState<string | null>(null);
  /** ที่นั่งที่กำลังเลือกคน (ขั้น + ที่นั่งที่ k) */
  const [seatFor, setSeatFor] = useState<{ step: string; seat: number } | null>(null);
  const [tab, setTab] = useState<"people" | "look" | "detail">("people");
  const ctx = useContextMenu(), panel = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  const [nameForm, setNameForm] = useState<{ mode: "new" | "rename"; name: string; name_en: string; from: "starter" | "copy" | "blank" } | null>(null);
  const [history, setHistory] = useState<WhFlow[] | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const flows = useMemo(() => data?.flows ?? [], [data]);
  const lives = useMemo(() => flows.filter((f) => f.kind === "live"), [flows]);
  const open = flows.find((f) => f.id === openId) ?? null;
  const live = open?.kind === "draft" ? flows.find((f) => f.id === open.live_id) ?? null : open;
  const drafts = live ? flows.filter((f) => f.kind === "draft" && f.live_id === live.id) : [];
  const canEdit = !!data?.canEdit, dirty = !!(open && buf && !same(buf, toBuf(open)));

  const show = useCallback((f: WhFlow | null) => { setOpenId(f?.id ?? null); setBuf(f ? toBuf(f) : null); setPast([]); setFuture([]); setSelId(null); }, []);
  /** งานอยู่ชั้นเดียว = เปิดชั้นนั้นเลย (ลากได้ทันที) · หลายชั้น = ภาพรวม */
  const viewFor = (f: WhFlow | null) => { const ids = [...new Set((f?.steps ?? []).map((s) => s.floor_id))].filter((id) => buildingOf(tree, id)); if (ids.length) setView(ids.length === 1 ? ids[0] : "all"); };
  const viewForRef = useRef(viewFor); viewForRef.current = viewFor;
  const load = useCallback(async (keep?: string) => {
    setError(null);
    try {
      const j = await call<FlowResponse>(`${API}?site=${siteId}`);
      const f = j.flows.find((x) => x.id === keep) ?? j.flows.find((x) => x.kind === "live") ?? null;
      setData(j); show(f); if (!keep) viewForRef.current(f);
    } catch (e) { setError(e instanceof Error && e.message !== "network" ? e.message : t("โหลดเส้นทางไม่ได้ ลองใหม่อีกครั้ง", "Could not load the workflow. Try again.")); }
  }, [siteId, show, t]);
  // โหลดใหม่เฉพาะตอนเปลี่ยนสาขา (load เปลี่ยนตามภาษา ไม่ต้องโหลดทับของที่แก้ค้าง)
  const loadRef = useRef(load); loadRef.current = load;
  useEffect(() => { setData(null); void loadRef.current(); }, [siteId]);

  const mayLeave = useCallback(async () => !dirty || (await askLeaveUnsaved()), [dirty]);
  useEffect(() => { guard.current = mayLeave; return () => { guard.current = null; }; }, [guard, mayLeave]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);
  const fail = (e: unknown) => toast.error(e instanceof Error && e.message !== "network" ? e.message : t("ทำรายการไม่ได้ ลองใหม่อีกครั้ง", "That didn't work. Try again."));

  // ── แก้ไข + ย้อน/ทำซ้ำ ──
  const change = (next: Buf) => { if (!buf || same(next, buf)) return; setPast((p) => [...p.slice(-59), buf]); setFuture([]); setBuf(next); };
  /** แก้แล้วแจ้งผลพร้อมปุ่มย้อนกลับ */
  const changeUndo = (steps: FlowStep[], msg: string, onUndo?: () => void) => {
    const before = buf; if (!before) return; setSteps(steps);
    toast.undo(msg, () => { setBuf((cur) => { if (!cur || cur.id !== before.id) return cur; setPast((p) => [...p, cur]); return before; }); onUndo?.(); });
  };
  const setSteps = (steps: FlowStep[]) => { if (buf) change({ ...buf, steps }); };
  const patch = (id: string, p: Partial<FlowStep>) => { if (buf) setSteps(steps.map((s) => (s.id === id ? { ...s, ...p } : s))); };
  const undo = () => { const p = past[past.length - 1]; if (!p || !buf) return; setPast(past.slice(0, -1)); setFuture([buf, ...future]); setBuf(p); };
  const redo = () => { const n = future[0]; if (!n || !buf) return; setFuture(future.slice(1)); setPast([...past, buf]); setBuf(n); };
  const keys = useRef<{ undo: () => void; redo: () => void; dup?: () => void; del?: () => void; esc?: () => void }>({ undo, redo }); keys.current = { undo, redo };
  useEffect(() => {
    if (!canEdit) return;
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true],[role=dialog]")) return;
      const k = shortcutKey(e), pop = !!document.querySelector("[role='dialog'][aria-modal='true']");
      if (!(e.ctrlKey || e.metaKey)) {
        if (pop || e.altKey) return;
        if (k === "delete" && keys.current.del) { e.preventDefault(); keys.current.del(); } else if (k === "escape") keys.current.esc?.();
        return;
      }
      if (k === "d" && !pop && keys.current.dup) { e.preventDefault(); keys.current.dup(); return; }
      if (k === "z" && !e.shiftKey) { e.preventDefault(); keys.current.undo(); } else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); keys.current.redo(); }
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, [canEdit]);

  // ── คำนวณ ──
  // ขั้นที่ผูกกับของในผังจริง → ใช้ที่/ขนาดของชิ้นนั้นเสมอ
  const steps = useMemo(() => resolveSteps(tree, buf?.steps ?? []), [tree, buf]);
  const people = useMemo(() => new Map((data?.people ?? []).map((p) => [p.id, p])), [data]);
  const loads = useMemo(() => data?.loads ?? [], [data]);
  const cap = useMemo(() => flowCapacity(steps), [steps]);
  const route = useMemo(() => flowRoute(tree, steps), [tree, steps]);
  // ตัวเทียบ: ร่าง ↔ ผังจริง · ผังจริงที่กำลังแก้ ↔ ที่บันทึกไว้
  const baseFlow = open?.kind === "draft" ? live : dirty ? open : null;
  const baseSteps = useMemo(() => (baseFlow ? resolveSteps(tree, baseFlow.steps) : null), [tree, baseFlow]);
  const oldRoute = useMemo(() => (baseSteps ? flowRoute(tree, baseSteps) : null), [tree, baseSteps]);
  const oldCap = useMemo(() => (baseSteps ? flowCapacity(baseSteps) : null), [baseSteps]);
  const clash = useMemo(() => seatClashes(tree, steps), [tree, steps]);
  const baseModel = useMemo(() => flowStageModel({ tree, clash, siteId, view, steps, capacity: cap, loads, route, oldRoute: compare ? oldRoute : null, oldSteps: compare ? baseSteps : null, people, look, names, selected: selId, run, editable: canEdit, stockZones, zoneColors, flags: view3d.modelFlags }),
    [tree, clash, siteId, view, steps, cap, loads, route, compare, oldRoute, baseSteps, people, look, names, selId, run, canEdit, stockZones, zoneColors, view3d.modelFlags.fullWalls, view3d.modelFlags.solidWalls, view3d.modelFlags.tinyWalls, view3d.modelFlags.hideLabels]); // eslint-disable-line react-hooks/exhaustive-deps
  const siteFloors = useMemo(() => tree.buildings.filter((b) => b.site_id === siteId).sort((a, b) => a.sort - b.sort).flatMap((b) => floorsOf(tree, b.id).map((f) => ({ id: f.id, label: `${b.name} · ${t("ชั้น", "Floor")} ${f.name}` }))), [tree, siteId, t]);
  const nameOf = (s: FlowStep) => t(s.name, s.name_en || s.name);
  const byId = (id: string) => steps.find((s) => s.id === id);
  const sel = selId ? byId(selId) ?? null : null, selIdx = sel ? steps.indexOf(sel) : -1;

  // วางขั้นใหม่ = เงาติดเมาส์ (ไม่ให้ลากขั้นเดิมไปด้วย) · ลากเส้น = แตะอย่างเดียว
  const placing = tool === "place" && canEdit && view !== "all", linking = tool === "link" && canEdit;
  const model = useMemo(() => (placing ? { ...baseModel, draggables: [], handles: null, placing: { w: STEP_W, d: STEP_D, h: 0.9 } } : linking ? { ...baseModel, draggables: [], handles: null } : baseModel), [baseModel, placing, linking]);

  // ── คำสั่ง ──
  const pickStep = (id: string | null) => { setSelId(id); const s = id ? byId(id) : null; if (s && view !== "all" && s.floor_id !== view && buildingOf(tree, s.floor_id)) setView(s.floor_id); };
  const switchTo = async (id: string) => { if (id === openId || !(await mayLeave())) return; show(flows.find((f) => f.id === id) ?? null); };
  /** เปลี่ยนลำดับงาน + บอกระยะเดินก่อน → หลัง */
  const changeFlow = (next: FlowStep[], msg: string) => { const r = flowRoute(tree, resolveSteps(tree, next)); changeUndo(next, `${msg} · ${t("เดิน", "walk")} ${route.meters.toFixed(0)} → ${r.meters.toFixed(0)} ${t("ม.", "m")}`); };
  const swap = (a: string, b: string) => { const A = byId(a), B = byId(b); if (A && B) changeFlow(swapSteps(steps, a, b), t(`สลับ “${A.name}” กับ “${B.name}” แล้ว`, `Swapped “${nameOf(A)}” and “${nameOf(B)}”`)); };
  const join = (a: string, b: string) => { const next = connect(steps, a, b); if (!next) { toast.info(t("ต่อเส้นนี้ไม่ได้ เพราะต่ออยู่แล้วหรืองานจะวนกลับ", "Can't connect: already connected, or the work would loop back.")); return; } changeFlow(next, t("ต่อเส้นแล้ว", "Connected")); };
  /** exact = วางตรงจุดนี้พอดี (เช็กแล้วว่าว่าง) · ไม่ใส่ = หาที่ว่างใกล้สุดให้ */
  const addStep = (p?: { floor: string; x: number; y: number; exact?: boolean }, into?: InsertAt) => {
    if (!buf) return;
    if (steps.length >= MAX_STEPS) { toast.warning(t(`ใส่ได้ไม่เกิน ${MAX_STEPS} ขั้น`, `Up to ${MAX_STEPS} steps`)); return; }
    const ref = into ? byId("after" in into ? into.after : "beside" in into ? into.beside : into.between.from) : null, at = ref ?? sel ?? steps[steps.length - 1], fid = p ? p.floor : view !== "all" ? view : at && buildingOf(tree, at.floor_id) ? at.floor_id : siteFloors[0]?.id; if (!fid) return;
    const s: FlowStep = { ...newStep(crypto.randomUUID(), fid, "other"), name: t("ขั้นใหม่", "New step"), name_en: "" };
    const spot = p?.exact ? stepAt(p.x, p.y) : freeSpot(tree, steps, s, p ?? (at?.floor_id === fid ? stepCenter(at) : undefined));
    if (!spot) { toast.warning(t("ชั้นนี้ไม่มีที่ว่างพอสำหรับจุดงานใหม่", "No free space for a new step on this floor")); return; }
    setSteps(insertStep(steps, withSpot(s, spot), into ?? (at ? { after: at.id } : null))); setSelId(s.id); setTab("detail");
  };
  /** กรอบขั้นใหม่ที่มีจุดกลางตรงนี้ (ปัดทีละ 10 ซม.) */
  const stepAt = (cx: number, cy: number) => ({ pos_x: Math.round((cx - STEP_W / 2) * 10) / 10, pos_y: Math.round((cy - STEP_D / 2) * 10) / 10, width: STEP_W, depth: STEP_D });
  const stepAtFits = (cx: number, cy: number) => stepFits(tree, steps, { ...newStep("new", view, "other"), ...stepAt(cx, cy) });
  const placeStep = (x: number, y: number, more: boolean) => {
    if (!stepAtFits(x, y)) { toast.warning(t("ตรงนี้วางไม่ได้ ชนผนัง บันได หรือจุดงานอื่น", "Can't place here: it hits a wall, stairs or another step")); return; }
    addStep({ floor: view, x, y, exact: true }); if (!more) setTool("select");
  };
  const startPlace = () => {
    if (view === "all") { const fid = sel?.floor_id ?? steps[steps.length - 1]?.floor_id ?? siteFloors[0]?.id; if (!fid || !buildingOf(tree, fid)) return; setView(fid); }
    placeRef.current = null; setTool("place");
  };
  /** ลากเส้น: แตะขั้นแรก → ขั้นถัดไป · ต่ออยู่แล้ว = ถามว่าจะตัดไหม */
  const linkTap = (id: string | null) => {
    if (!id) { setLinkFrom(null); setSelId(null); return; }
    if (!linkFrom || !byId(linkFrom)) { setLinkFrom(id); setSelId(id); return; }
    if (id === linkFrom) { setLinkFrom(null); setSelId(null); return; }
    const a = linkFrom; setLinkFrom(null); setSelId(id);
    if (nextOf(steps, a).includes(id)) { toast.action(t("สองขั้นนี้ต่อกันอยู่แล้ว", "These steps are already connected"), t("ตัดเส้นนี้", "Remove line"), () => changeFlow(disconnect(steps, a, id), t("ตัดเส้นแล้ว", "Disconnected"))); return; }
    join(a, id);
  };
  const removeStep = (s: FlowStep) => { changeUndo(dropStep(steps, s.id), t(`ลบขั้น “${s.name}” แล้ว`, `Removed “${nameOf(s)}”`)); setSelId(null); };
  /** ย้ายชั้น/เปลี่ยนขนาด: ถ้าที่เดิมวางไม่ได้ หาที่ว่างใกล้สุดให้ */
  const refit = (s: FlowStep, p: Partial<FlowStep>) => {
    const n = { ...s, ...p }; if (stepFits(tree, steps, n)) { patch(s.id, p); return; }
    const spot = freeSpot(tree, steps, n, stepCenter(n)); if (!spot) { toast.warning(t("ไม่มีที่ว่างพอ", "Not enough free space")); return; }
    patch(s.id, { ...p, ...withSpot(n, spot) });
  };
  const rotOf = (s: FlowStep) => stepRot(s, buildingOf(tree, s.floor_id));
  /** หมุนทีละ 90° (ผูกกับของในผัง = หมุนที่โหมดจัดผัง) */
  const rotate = (s: FlowStep) => { if (!s.item_id) refit(s, { width: s.depth, depth: s.width, rot: (rotOf(s) + 1) % 4 }); };
  const moveTo = (s: FlowStep, fid: string) => {
    if (fid === s.floor_id) return;
    const n = { ...s, floor_id: fid, item_id: null }, near = byId(prevOf(steps, s.id)[0] ?? ""), c = near?.floor_id === fid ? stepCenter(near) : undefined;
    const spot = freeSpot(tree, steps, n, c); if (!spot) { toast.warning(t("ชั้นนั้นไม่มีที่ว่างพอ", "Not enough free space on that floor")); return; }
    changeUndo(steps.map((x) => (x.id === s.id ? withSpot(n, spot) : x)), t(`ย้าย “${s.name}” ไป ${siteFloors.find((f) => f.id === fid)?.label ?? ""} แล้ว`, `Moved “${nameOf(s)}” to ${siteFloors.find((f) => f.id === fid)?.label ?? ""}`), () => setView(view));
    setSelId(s.id); if (view !== "all") setView(fid);
  };
  const setMachine = (s: FlowStep, key: string) => { const rot = rotOf(s); refit({ ...s, item_id: null }, { machine: key, item_id: null, rot, ...naturalSize(key, s.workers, rot) }); };
  /** จำนวนคนเปลี่ยน → เครื่องคนละตัวเพิ่ม/ลดตาม · ที่ไม่พอ = เพิ่มคนได้ แต่วางเครื่องเท่าที่มีที่ */
  const fitWorkers = (list: FlowStep[], id: string, was: FlowStep): FlowStep[] => {
    const s = list.find((x) => x.id === id)!, rot = rotOf(was), size = sizeForWorkers(was, s.workers, rot); if (!size) return list;
    const n = { ...s, ...size, rot }, spot = stepFits(tree, list, n) ? null : freeSpot(tree, list, n, stepCenter(was));
    if (!spot && !stepFits(tree, list, n)) { toast.info(t("ที่ไม่พอวางเครื่องครบทุกคน วาดเท่าที่วางได้", "Not enough room for one machine each. Showing as many as fit.")); return list; }
    return list.map((x) => (x.id === id ? (spot ? withSpot(n, spot) : n) : x));
  };
  const setWorkers = (s: FlowStep, v: number) => {
    const w = Math.max(1, s.employee_ids.length, Math.min(100, Math.round(v)));
    if (v < s.employee_ids.length) toast.info(t(`มีชื่อประจำอยู่ ${s.employee_ids.length} คน เอาชื่อออกก่อนจึงลดได้`, `${s.employee_ids.length} people are assigned. Remove a name first.`));
    setSteps(fitWorkers(steps.map((x) => (x.id === s.id ? { ...x, workers: w } : x)), s.id, s));
  };
  const setPeople = (s: FlowStep, ids: string[]) => {
    const r = assignPeople(steps, s.id, ids); setSteps(fitWorkers(r.steps, s.id, s));
    if (r.moved.length) toast.info(t(`ย้าย ${r.moved.map((x) => people.get(x)?.nickname || people.get(x)?.name || "").join(", ")} มาขั้นนี้แล้ว`, `Moved ${r.moved.length} here from another step`));
  };
  /** เลือกคนให้ที่นั่งที่ k (null = เอาออก) */
  const setSeat = (s: FlowStep, k: number, id: string | null) => {
    const ids = [...s.employee_ids]; if (id && ids.includes(id)) return;
    if (id) ids[Math.min(k, ids.length)] = id; else ids.splice(k, 1);
    setPeople(s, ids);
  };
  const seatStep = seatFor ? byId(seatFor.step) ?? null : null, seatPerson = seatStep && seatFor ? people.get(seatStep.employee_ids[seatFor.seat] ?? "") ?? null : null;
  const spreadColors = (s: FlowStep, ids: string[]) => changeUndo(steps.map((x) => (ids.includes(x.id) ? { ...x, colors: s.colors } : x)), t(`ใช้สีนี้กับอีก ${ids.length} ขั้นแล้ว`, `Applied these colours to ${ids.length} more steps`));
  const addDept = (s: FlowStep) => {
    if (!s.department_ids.length) { toast.info(t("เลือกแผนกของขั้นนี้ก่อน", "Pick this step's department first")); setSelId(s.id); return; }
    const all = [...people.values()].filter((p) => p.department_id && s.department_ids.includes(p.department_id)), busy = all.filter((p) => steps.some((x) => x.id !== s.id && x.employee_ids.includes(p.id)));
    const add = all.filter((p) => !busy.includes(p) && !s.employee_ids.includes(p.id));
    const rest = busy.length ? t(` · ${busy.length} คนอยู่ขั้นอื่นแล้ว ไม่ได้ย้าย`, ` · ${busy.length} already in other steps, left there`) : "";
    if (!add.length) { toast.info(t("ไม่มีคนเพิ่มจากแผนกนี้", "No one else to add from this department") + rest); return; }
    const r = assignPeople(steps, s.id, [...s.employee_ids, ...add.map((p) => p.id)]);
    changeUndo(fitWorkers(r.steps, s.id, s), t(`ใส่ ${add.length} คนแล้ว`, `Added ${add.length} people`) + rest);
  };
  /** ของในผังชั้นนี้ที่ผูกเป็นจุดงานได้ (ใกล้สุดก่อน) */
  const linkOptions = (s: FlowStep) => { const c = stepCenter(s); return (tree.items ?? []).filter((x) => x.floor_id === s.floor_id && linkable(x) && !steps.some((o) => o.id !== s.id && o.item_id === x.id))
    .map((x) => ({ x, label: x.label ? `${x.label} · ${itemDisplayName(x, t)}` : itemDisplayName(x, t), far: Math.hypot(x.pos_x + x.width / 2 - c.x, x.pos_y + x.depth / 2 - c.y) })).sort((a, b) => a.far - b.far); };
  const link = (s: FlowStep, itemId: string) => { setResizing(false); const next = resolveSteps(tree, steps.map((x) => (x.id === s.id ? { ...x, item_id: itemId } : x))); changeUndo(next, t("ผูกกับของในผังแล้ว ย้ายชิ้นนั้นในโหมดจัดผัง จุดงานจะตามไปเอง", "Linked. Move the item in layout mode and this step follows it.")); };
  const unlink = (s: FlowStep) => { const n = { ...s, item_id: null }, spot = freeSpot(tree, steps, n, stepCenter(s)); patch(s.id, spot ? withSpot(n, spot) : n); };
  const duplicate = (s: FlowStep) => {
    if (steps.length >= MAX_STEPS) { toast.warning(t(`ใส่ได้ไม่เกิน ${MAX_STEPS} ขั้น`, `Up to ${MAX_STEPS} steps`)); return; }
    const n: FlowStep = { ...s, id: crypto.randomUUID(), name: `${s.name} 2`.slice(0, 60), name_en: s.name_en ? `${s.name_en} 2`.slice(0, 60) : "", employee_ids: [], item_id: null, locked: false }, spot = freeSpot(tree, steps, n, stepCenter(s));
    if (!spot) { toast.warning(t("ไม่มีที่ว่างพอ", "Not enough free space")); return; }
    setSteps(insertStep(steps, withSpot(n, spot), { after: s.id })); setSelId(n.id);
  };
  const startResize = (s: FlowStep) => { setSelId(s.id); if (view !== s.floor_id) setView(s.floor_id); setResizing(true); };
  const stepMenu = (s: FlowStep, seat: number | null = null): ContextMenuItem[] => {
    const links = linkOptions(s).slice(0, 12), it = !!s.item_id;
    return [
      { key: "edit", label: t("แก้รายละเอียดขั้นนี้", "Edit this step"), icon: "i:edit", onSelect: () => { setSelId(s.id); setTab("detail"); setTimeout(() => panel.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60); } },
      { key: "person", label: t("เลือกคนนั่งตรงนี้", "Choose who works here"), icon: "i:user", onSelect: () => { setSelId(s.id); setSeatFor({ step: s.id, seat: Math.min(seat ?? s.employee_ids.length, s.workers) }); } },
      { type: "toggle", key: "sit", label: t("นั่งทำ (มีเก้าอี้)", "Seated (with chair)"), icon: "i:armchair", on: isSit(s), disabled: seatFixed(s), onSelect: () => patch(s.id, { sit: !isSit(s) }) },
      { type: "submenu", key: "move", label: t("ย้ายไปตึก / ชั้น", "Move to building / floor"), icon: "i:building", items: siteFloors.map((f) => ({ type: "radio" as const, key: f.id, label: f.label, checked: f.id === s.floor_id, onSelect: () => moveTo(s, f.id) })) },
      { key: "machine", label: t("เปลี่ยนเครื่อง / โต๊ะ", "Change machine / table"), icon: "i:needle-thread", hint: t(machineOf(s).th, machineOf(s).en), onSelect: () => { setSelId(s.id); setMachineFor(s.id); } },
      { key: "size", label: t("ยืดขนาดด้วยเมาส์", "Resize by dragging"), icon: "i:dimensions", disabled: it, onSelect: () => startResize(s) },
      { key: "rot", label: t("หมุน 90°", "Rotate 90°"), icon: "i:ve-rotate-right", disabled: it, onSelect: () => rotate(s) },
      { key: "dept", label: t("ดึงคนทั้งแผนกมาใส่", "Add whole department"), icon: "i:users", onSelect: () => addDept(s) },
      it ? { key: "unlink", label: t("เลิกผูกกับของในผัง", "Unlink from layout item"), icon: "i:link", onSelect: () => unlink(s) }
        : { type: "submenu", key: "link", label: t("ผูกกับโต๊ะ/เครื่องในผังจริง", "Link to a real table / machine"), icon: "i:link", disabled: !links.length, hint: links.length ? undefined : t("ชั้นนี้ไม่มี", "none here"), items: links.map((l) => ({ key: l.x.id, label: l.label, hint: `${l.far.toFixed(1)} ${t("ม.", "m")}`, onSelect: () => link(s, l.x.id) })) },
      { type: "divider", key: "d1" },
      { key: "copy", label: t("ทำสำเนา", "Duplicate"), icon: "i:copy", onSelect: () => duplicate(s) },
      { type: "toggle", key: "lock", label: t("ล็อกที่ไว้", "Lock in place"), icon: "i:lock", on: s.locked, onSelect: () => patch(s.id, { locked: !s.locked }) },
      { key: "del", label: t("ลบขั้นนี้", "Delete this step"), icon: "i:trash", danger: true, onSelect: () => removeStep(s) },
    ];
  };
  const openMenu = (pick: string | null, clientX: number, clientY: number, at: { x: number; y: number } | null, reset: () => void) => {
    const hit = parsePick(pick), s = hit ? byId(hit.step) : null, cam: ContextMenuItem = { key: "cam", label: t("จัดมุมกล้องใหม่", "Reset camera"), icon: "i:maximize", onSelect: reset };
    if (s && canEdit) { setSelId(s.id); ctx.open({ clientX, clientY }, stepMenu(s, hit?.seat ?? null), { title: `${steps.indexOf(s) + 1}. ${nameOf(s)}` }); return; }
    ctx.open({ clientX, clientY }, [...(canEdit && view !== "all" && at ? [{ key: "add", label: t("เพิ่มขั้นตรงนี้", "Add a step here"), icon: "i:plus", onSelect: () => addStep({ floor: view, ...at }) } as ContextMenuItem] : []), cam]);
  };
  keys.current = { undo, redo, dup: sel ? () => duplicate(sel) : undefined, del: sel ? () => removeStep(sel) : undefined, esc: () => { if (tool !== "select") setTool("select"); else setSelId(null); setLinkFrom(null); } };
  const pickTool = (k: typeof tool) => { setLinkFrom(null); setTool(k); };
  const toolGroups: BoardToolGroup[] = [
    { key: "tool", label: t("เครื่องมือ", "Tools"), tools: [
      { key: "select", icon: "i:pointer", label: canEdit ? t("เลือก / ย้าย", "Select / move") : t("เลือก", "Select"), hotkey: "V", active: tool === "select", onClick: () => pickTool("select") },
      { key: "hand", icon: "i:hand-stop", label: t("มือ เลื่อนภาพ", "Hand, pan view"), hotkey: "H", hint: t("Space ค้าง", "Hold Space"), active: tool === "hand", onClick: () => pickTool("hand") },
      { key: "orbit", icon: "i:cube", label: t("หมุนมุมมอง", "Orbit view"), hotkey: "O", active: tool === "orbit", onClick: () => pickTool("orbit") },
      ...(canEdit ? [{ key: "resize", icon: "i:dimensions", label: t("ปรับขนาดขั้น", "Resize step"), hotkey: "S", active: resizing, onClick: () => { setLinkFrom(null); const s = sel ?? steps.find((x) => x.floor_id === view && !x.item_id); if (s) startResize(s); else setTool("resize"); } }] : []),
      { key: "measure", icon: "i:ruler-measure", label: t("วัดระยะ", "Measure"), hotkey: "M", active: tool === "measure", onClick: () => pickTool("measure") },
    ] },
    ...(canEdit ? [{ key: "flow", label: t("ขั้นตอน", "Steps"), tools: [
      { key: "place", icon: "i:square-plus", label: t("วางขั้นใหม่", "New step"), hotkey: "N", hint: t("คลิกพื้น", "Click the floor"), active: tool === "place", onClick: () => { setLinkFrom(null); startPlace(); } },
      { key: "link", icon: "i:route", label: t("ลากเส้นทาง", "Connect steps"), hotkey: "L", hint: t("แตะ 2 ขั้น", "Tap 2 steps"), active: tool === "link", disabled: steps.length < 2, onClick: () => { setSelId(null); pickTool("link"); } },
    ] }, { key: "obj", label: t("ขั้นที่เลือก", "Selected step"), tools: [
      { key: "rotate", icon: "i:refresh", label: t("หมุน 90°", "Rotate 90°"), hotkey: "R", disabled: !sel || !!sel.item_id, onClick: () => { if (sel) rotate(sel); } },
      { key: "dup", icon: "i:copy", label: t("ทำสำเนา", "Duplicate"), hint: "Ctrl+D", disabled: !sel, onClick: () => { if (sel) duplicate(sel); } },
      { key: "del", icon: "i:trash", label: t("ลบขั้นนี้", "Delete step"), hint: "Delete", disabled: !sel, onClick: () => { if (sel) removeStep(sel); } },
    ] }, { key: "hist", label: t("ประวัติ", "History"), tools: [
      { key: "undo", icon: "i:arrow-back-up", label: t("ย้อน", "Undo"), hint: "Ctrl+Z", disabled: !past.length, onClick: undo },
      { key: "redo", icon: "i:arrow-forward-up", label: t("ทำซ้ำ", "Redo"), hint: "Ctrl+Y", disabled: !future.length, onClick: redo },
    ] }, ...(onLayout ? [{ key: "go", label: t("ผัง", "Layout"), tools: [
      { key: "layout", icon: "i:wall", label: view === "all" ? t("ไปจัดผังทุกตึก", "Edit all buildings") : t("จัดผังชั้นนี้", "Edit this floor's layout"), onClick: () => onLayout(view === "all" ? null : view) },
    ] }] : [])] : []),
  ];
  const bar = "flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-white/95 px-2 py-1.5 text-xs text-slate-700 shadow-sm", barX = <button type="button" onClick={() => pickTool("select")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 hover:bg-slate-50"><Icon name="x" />{t("เสร็จ", "Done")}</button>;
  const from = linkFrom ? byId(linkFrom) ?? null : null;
  const autoArrange = () => {
    setBusy(true);
    setTimeout(() => {   // ให้ปุ่มขึ้น "กำลังจัด" ก่อนเริ่มคิด
      try {
        const next = arrangeSteps(tree, steps);
        if (!next) { toast.info(t("ผังตอนนี้เดินสั้นสุดเท่าที่หาได้แล้ว", "This layout already has the shortest walk found")); return; }
        const r = flowRoute(tree, next); setSteps(next);
        toast.action(t(`จัดให้แล้ว เดิน ${route.meters.toFixed(0)} → ${r.meters.toFixed(0)} ม.`, `Arranged: walk ${route.meters.toFixed(0)} → ${r.meters.toFixed(0)} m`), t("ย้อนกลับ", "Undo"), () => keys.current.undo());
      } finally { setBusy(false); }
    }, 30);
  };
  const guarded = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); } };
  const put = (f: WhFlow) => { setData((d) => (d ? { ...d, flows: d.flows.some((x) => x.id === f.id) ? d.flows.map((x) => (x.id === f.id ? f : x)) : [...d.flows, f] } : d)); };
  const save = async () => {
    if (!buf || !open) return;
    try { const { flow } = await call<{ flow: WhFlow }>(API, { action: "save", base: open.updated_at, flow: { ...buf, steps, site_id: siteId } }); put(flow); setBuf(toBuf(flow)); setPast([]); setFuture([]); toast.success(t("บันทึกแล้ว", "Saved")); }
    catch (e) { fail(e); }
  };
  const makeDraft = () => guarded(async () => { if (!live || !buf) return; const { flow } = await call<{ flow: WhFlow }>(API, { action: "create_draft", live_id: live.id, steps }); put(flow); show(flow); setCompare(true); toast.success(t("กำลังแก้ร่าง ผังจริงยังไม่เปลี่ยน", "Editing a draft. The live plan is unchanged.")); });
  const applyDraft = () => guarded(async () => {
    if (!open || !live || dirty) return;
    if (!(await askConfirm({ title: t("ใช้ร่างนี้แทนผังจริง?", "Use this draft as the live plan?"), message: t("ผังเดิมจะเก็บไว้ในประวัติ กู้กลับได้", "The current plan is kept in history and can be restored."), confirmText: t("ใช้ร่างนี้", "Use draft") }))) return;
    await call(API, { action: "apply_draft", id: open.id }); await load(live.id); toast.success(t("ใช้ร่างแล้ว ผังเดิมอยู่ในประวัติ", "Draft applied. The old plan is in history."));
  });
  const remove = () => guarded(async () => {
    if (!open) return; const f = open, isDraft = f.kind === "draft";
    if (!(await askConfirm({ title: isDraft ? t("ทิ้งร่างนี้?", "Discard this draft?") : t(`ลบเส้นทาง “${f.name}”?`, `Delete “${f.name_en || f.name}”?`), message: t("กู้คืนได้จากประวัติ/ถังขยะ", "You can restore it from History / trash."), variant: "danger", confirmText: isDraft ? t("ทิ้งร่าง", "Discard") : t("ลบ", "Delete") }))) return;
    await call(API, { action: "delete", id: f.id }); await load(isDraft ? live?.id : undefined);
    toast.undo(isDraft ? t("ทิ้งร่างแล้ว", "Draft discarded") : t("ลบเส้นทางแล้ว", "Workflow deleted"), async () => { try { await call(API, { action: "restore", id: f.id }); await loadRef.current(f.id); } catch (e) { fail(e); } });
  });
  const restore = (f: WhFlow, action: "restore" | "restore_version") => guarded(async () => {
    if (!(await mayLeave())) return;
    await call(API, { action, id: f.id }); setHistoryOpen(false); await load(action === "restore" ? f.id : f.live_id ?? undefined); toast.success(t("กู้คืนแล้ว", "Restored"));
  });
  const openHistory = () => { setHistoryOpen(true); setHistory(null); if (live) call<{ versions: WhFlow[] }>(`${API}?versions=${live.id}`).then((j) => setHistory(j.versions)).catch((e) => { setHistory([]); fail(e); }); else setHistory([]); };
  const openNew = async () => { if (await mayLeave()) setNameForm({ mode: "new", name: "", name_en: "", from: live ? "copy" : "starter" }); };
  const submitName = async () => {
    const v = nameForm; if (!v || !v.name.trim()) return;
    if (v.mode === "rename") { if (buf) change({ ...buf, name: v.name.trim(), name_en: v.name_en.trim() }); setNameForm(null); return; }
    const fid = view !== "all" ? view : siteFloors[0]?.id; if (!fid) { toast.warning(t("สาขานี้ยังไม่มีชั้น สร้างในโหมดจัดผังก่อน", "This site has no floors yet. Add one in layout mode first.")); return; }
    const list = v.from === "starter" ? starterSteps(tree, fid, () => crypto.randomUUID()) : v.from === "copy" ? copySteps(live?.steps ?? []) : [];
    try {
      const { flow } = await call<{ flow: WhFlow }>(API, { action: "save", flow: { id: crypto.randomUUID(), site_id: siteId, name: v.name, name_en: v.name_en, steps: list } });
      put(flow); show(flow); viewFor(flow); setNameForm(null); toast.success(t("สร้างเส้นทางแล้ว", "Workflow created"));
    } catch (e) { fail(e); }
  };

  if (error && !data) return <ErrorState title={t("เปิดโหมด Workflow ไม่ได้", "Could not open Workflow mode")} hint={error} onRetry={() => void load()} />;
  if (!data) return <LoadingState variant="cards" label={t("กำลังโหลดเส้นทาง…", "Loading workflow…")} />;

  // ── คำแนะนำ ──
  const slow = cap.bottlenecks.map(byId).filter((s): s is FlowStep => !!s);
  const legNames = (w: string) => route.legs.filter((l) => (l.warn as string[]).includes(w)).map((l) => `${steps.findIndex((s) => s.id === l.from) + 1}→${steps.findIndex((s) => s.id === l.to) + 1}`).join(", ");
  const lost = steps.filter((s) => !buildingOf(tree, s.floor_id));
  const tips: { tone: "bad" | "warn" | "info"; text: string; onClick?: () => void }[] = [];
  if (slow.length === 1 && cap.rate != null) tips.push({ tone: "bad", onClick: () => pickStep(slow[0].id), text: t(`คอขวดคือ “${slow[0].name}” ทำได้ ${fmtRate(cap.rate)} ใบ/ชม.`, `“${nameOf(slow[0])}” is the bottleneck at ${fmtRate(cap.rate)} pcs/h.`) + (cap.plusOne && cap.plusOne > cap.rate + 0.05 ? t(` เพิ่มอีก 1 คน ทั้งไลน์ได้ราว ${fmtRate(cap.plusOne)} ใบ/ชม.`, ` One more person lifts the line to about ${fmtRate(cap.plusOne)} pcs/h.`) : "") });
  if (slow.length > 1) tips.push({ tone: "bad", text: t(`ช้าเท่ากัน ${slow.length} ขั้น: ${slow.map((s) => s.name).join(", ")}`, `${slow.length} steps are equally slow: ${slow.map(nameOf).join(", ")}`) });
  if (cap.missing.length) tips.push({ tone: "info", onClick: () => pickStep(cap.missing[0]), text: t(`ยังไม่ใส่นาทีต่อใบ ${cap.missing.length} ขั้น จับเวลาจริงแล้วกรอก คอขวดจึงจะแม่น`, `${cap.missing.length} steps have no minutes yet. Time them to get an accurate bottleneck.`) });
  if (lost.length) tips.push({ tone: "warn", onClick: () => pickStep(lost[0].id), text: t(`${lost.length} ขั้นอยู่บนชั้นที่ถูกลบไปแล้ว เลือกชั้นใหม่ให้ก่อนบันทึก`, `${lost.length} steps are on a deleted floor. Pick a new floor before saving.`) });
  if (legNames("blocked")) tips.push({ tone: "warn", text: t(`ช่วง ${legNames("blocked")} ทางเดินถูกขวาง ระยะที่เห็นเป็นเส้นตรงโดยประมาณ`, `Path ${legNames("blocked")} is blocked. The distance shown is a straight-line estimate.`) });
  if (legNames("no_stairs")) tips.push({ tone: "warn", text: t(`ช่วง ${legNames("no_stairs")} ข้ามชั้นแต่ผังยังไม่มีบันไดหรือลิฟต์`, `Path ${legNames("no_stairs")} changes floors but the plan has no stairs or lift.`) });
  if (legNames("no_exit")) tips.push({ tone: "warn", text: t(`ช่วง ${legNames("no_exit")} ข้ามตึกแต่ผังยังไม่มีประตูออก`, `Path ${legNames("no_exit")} changes buildings but the plan has no exit door.`) });
  const loose = steps.length > 1 ? steps.filter((s) => !prevOf(steps, s.id).length && !nextOf(steps, s.id).length) : [];
  if (loose.length) tips.push({ tone: "warn", onClick: () => pickStep(loose[0].id), text: t(`“${loose[0].name}” ยังไม่ต่อกับขั้นไหน ต่อเส้นที่กระดานลำดับงาน`, `“${nameOf(loose[0])}” is not connected. Join it on the order board.`) });
  const HIT = { edge: ["ขอบตึก", "the building edge"], wall: ["ผนัง/บันได", "a wall or stairs"], item: ["ของในผัง", "an item in the layout"], step: ["จุดงานข้าง ๆ", "a nearby step"] } as const, tight = steps.filter((s) => clash[s.id]);
  for (const s of tight.slice(0, 3)) tips.push({ tone: "warn", onClick: () => pickStep(s.id), text: isSit(s) ? t(`“${s.name}” ถอยเก้าอี้แล้วชน${clash[s.id].map((k) => HIT[k][0]).join(" และ")}`, `“${nameOf(s)}”: the chair hits ${clash[s.id].map((k) => HIT[k][1]).join(" and ")}`) : t(`“${s.name}” ที่ยืนชน${clash[s.id].map((k) => HIT[k][0]).join(" และ")}`, `“${nameOf(s)}”: standing room hits ${clash[s.id].map((k) => HIT[k][1]).join(" and ")}`) });
  if (tight.length > 3) tips.push({ tone: "warn", text: t(`อีก ${tight.length - 3} ขั้นที่คนแคบแบบเดียวกัน (พื้นแดงในภาพ)`, `${tight.length - 3} more steps are just as tight (red floor in the view)`) });
  if (route.busy.length) tips.push({ tone: "warn", text: t("พื้นสีส้มคือทางเดินที่มี 3 ช่วงขึ้นไปใช้ร่วมกัน เสี่ยงติดขัด", "Orange floor marks aisles shared by 3 or more paths, where people may get stuck.") });

  const linkedName = (s: FlowStep) => { const x = tree.items?.find((v) => v.id === s.item_id); return x ? x.label || itemDisplayName(x, t) : ""; };
  const kpi = (label: string, value: string, unit: string, old?: { v: number; now: number; lowerBetter: boolean; fmt: (n: number) => string } | null, bad = false) => (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={`truncate text-lg font-semibold ${bad ? "text-red-700" : "text-slate-800"}`} title={value}>{value} <span className="text-xs font-normal text-slate-500">{unit}</span></div>
      {old && old.fmt(old.v) !== old.fmt(old.now) && <div className={`text-xs ${(old.now < old.v) === old.lowerBetter ? "text-emerald-700" : "text-red-700"}`}>{t("เดิม", "was")} {old.fmt(old.v)}</div>}
    </div>
  );
  const n0 = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 0 }), secs = (n: number) => (n < 60 ? `${Math.round(n)} ${t("วินาที", "s")}` : `${(n / 60).toFixed(1)} ${t("นาที", "min")}`);
  const field = (label: string, node: ReactNode, cls = "") => <div className={`min-w-0 text-xs text-slate-600 ${cls}`}><div className="mb-1">{label}</div>{node}</div>;
  const inp = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-slate-800 disabled:bg-slate-50";
  const pickedView = steps.length > 0 && view !== "all" ? steps.filter((s) => s.floor_id === view).length : null;

  return (
    // มือถือ: ภาพ 3D ขึ้นก่อน แล้วค่อยตัวเลข/ร่าง/ขั้นตอน (ลำดับ order-*)
    <div className="flex flex-col gap-3">
      {/* เส้นทาง + คำสั่ง */}
      <div className="flex flex-wrap items-center gap-2">
        {tree.sites.length > 1 && <SearchableSelect className="w-40" value={siteId} options={tree.sites.map((s) => ({ value: s.id, label: s.name }))} onChange={async (v) => { if (v && v !== siteId && (await mayLeave())) onSite(v); }} />}
        {lives.length > 0 && <Choice use="one" options={lives.map((f) => ({ key: f.id, label: f.name, label_en: f.name_en }))} value={live?.id ?? null} onChange={(id) => void switchTo(id)} />}
        {canEdit && <button type="button" className={btn} onClick={() => void openNew()}><Icon name="plus" />{t("เส้นทางใหม่", "New workflow")}</button>}
        {live && <button type="button" className={btn} onClick={openHistory} aria-label={t("ประวัติ / ถังขยะ", "History / trash")}><Icon value="i:history" /><span className="hidden sm:inline">{t("ประวัติ / ถังขยะ", "History / trash")}</span></button>}
        {!live && data.trash.length > 0 && <button type="button" className={btn} onClick={openHistory}><Icon name="trash" />{t("ถังขยะ", "Trash")}</button>}
        {live && <a className={btn} href={`/inventory/layout/flow-print?site=${siteId}&id=${openId}`} target="_blank" rel="noopener" title={dirty ? t("พิมพ์จากที่บันทึกล่าสุด (ที่แก้ค้างไว้ยังไม่รวม)", "Prints the last saved version") : undefined} aria-label={t("พิมพ์", "Print")}><Icon name="printer" /><span className="hidden sm:inline">{t("พิมพ์", "Print")}</span></a>}
        {open && canEdit && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <button type="button" className={`${btn} w-9 !px-0`} disabled={!past.length} onClick={undo} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อนกลับ", "Undo")}><Icon name="arrow-back-up" /></button>
            <button type="button" className={`${btn} w-9 !px-0`} disabled={!future.length} onClick={redo} title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")} aria-label={t("ทำซ้ำ", "Redo")}><Icon name="arrow-forward-up" /></button>
            <SaveButton onSave={save} disabled={!dirty || busy} label={open.kind === "draft" ? t("บันทึกร่าง", "Save draft") : t("บันทึก", "Save")} />
          </div>
        )}
      </div>

      {!open || !buf ? (
        <EmptyState icon={<Icon value="i:route" />} title={t("ยังไม่มีเส้นทางงานของสาขานี้", "No workflow for this site yet")}
          hint={canEdit ? t("เริ่มจากขั้นตอนตัดเย็บกระเป๋ามาตรฐาน 8 ขั้น แล้วลากวางให้ตรงกับหน้างาน", "Start from the 8 standard bag-making steps, then drag them to match your floor.") : t("ให้ผู้ที่มีสิทธิ์จัดผังเป็นคนสร้าง", "Ask someone with layout permission to create one.")}
          action={canEdit ? { label: t("สร้างเส้นทางแรก", "Create the first workflow"), onClick: () => void openNew() } : undefined} />
      ) : (
        <>
          {/* ร่าง / เทียบก่อน-หลัง */}
          {(drafts.length > 0 || canEdit) && (
            <div className={`order-3 flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm md:order-none ${open.kind === "draft" ? "border-violet-200 bg-violet-50" : "border-slate-200 bg-slate-50"}`}>
              {drafts.length > 0 && <Choice use="one" options={[{ key: live!.id, label: "ผังจริง", label_en: "Live plan" }, ...drafts.map((d, i) => ({ key: d.id, label: `ร่าง ${i + 1}`, label_en: `Draft ${i + 1}` }))]} value={open.id} onChange={(id) => void switchTo(id)} />}
              {open.kind === "draft" ? (
                <>
                  <span className="text-violet-800">{t("กำลังลองผังใหม่ ผังจริงยังไม่เปลี่ยน", "Trying a new plan. The live plan is unchanged.")}</span>
                  {canEdit && <button type="button" className={btn} disabled={busy || dirty} title={dirty ? t("บันทึกร่างก่อน", "Save the draft first") : undefined} onClick={() => void applyDraft()}><Icon name="check" />{t("ใช้ร่างนี้", "Use draft")}</button>}
                  {canEdit && <button type="button" className={btn} disabled={busy} onClick={() => void remove()}><Icon name="trash" />{t("ทิ้งร่าง", "Discard")}</button>}
                </>
              ) : canEdit && <button type="button" className={btn} disabled={busy} onClick={() => void makeDraft()}><Icon value="i:flask" />{t("ลองผังใหม่เป็นร่าง", "Try a new plan as a draft")}</button>}
              {baseFlow && <label className="flex cursor-pointer items-center gap-1.5 text-slate-700"><input type="checkbox" className="h-4 w-4" checked={compare} onChange={(e) => setCompare(e.target.checked)} />{t("เทียบกับเดิม (เส้นเทา)", "Compare with before (grey)")}</label>}
              {open.kind === "live" && canEdit && (
                <span className="ml-auto flex gap-2">
                  <button type="button" className={btn} onClick={() => setNameForm({ mode: "rename", name: buf.name, name_en: buf.name_en, from: "blank" })}><Icon name="edit" />{t("เปลี่ยนชื่อ", "Rename")}</button>
                  <button type="button" className={btn} disabled={busy} onClick={() => void remove()}><Icon name="trash" />{t("ลบเส้นทาง", "Delete")}</button>
                </span>
              )}
            </div>
          )}

          <div className="order-2 grid grid-cols-2 gap-2 md:order-none md:grid-cols-4">
            {kpi(t("ผลิตได้", "Output"), cap.rate == null ? "—" : fmtRate(cap.rate), cap.rate == null ? t("ยังไม่ใส่นาที", "no minutes yet") : t("ใบ/ชม.", "pcs/h"), cap.rate != null && oldCap?.rate != null ? { v: oldCap.rate, now: cap.rate, lowerBetter: false, fmt: fmtRate } : null)}
            {kpi(t("เดินต่อรอบ", "Walk per round"), n0(route.meters), `${t("ม.", "m")} · ~${secs(route.seconds)}`, oldRoute ? { v: oldRoute.meters, now: route.meters, lowerBetter: true, fmt: (n) => `${n0(n)} ${t("ม.", "m")}` } : null)}
            {kpi(t("เส้นทางตัดกัน", "Crossings"), n0(route.crossings.length), t("จุด", "spots"), oldRoute ? { v: oldRoute.crossings.length, now: route.crossings.length, lowerBetter: true, fmt: n0 } : null)}
            {kpi(t("คอขวด", "Bottleneck"), slow.length ? slow.map(nameOf).join(", ") : "—", "", null, slow.length > 0)}
          </div>

          <div className="order-1 grid gap-3 md:order-none lg:grid-cols-[minmax(0,1fr)_340px]"><FullscreenStage fs={fs} className="">
            <div className={`flex flex-col gap-2 ${fs.on ? "min-h-0 flex-1" : ""}`}>
              <div className="flex flex-wrap items-center gap-2">
                <Choice use="one" options={[{ key: "all", label: "รวมทุกชั้น", label_en: "All floors" }, ...siteFloors.map((f) => ({ key: f.id, label: f.label, count: steps.filter((s) => s.floor_id === f.id).length || null }))]} value={view} onChange={setView} collapseAtMobile={2} />
                <Choice use="one" options={[{ key: "2d", label: "จิบิ 2D", label_en: "Chibi 2D" }, { key: "3d", label: "ตัว 3D", label_en: "3D people" }, { key: "none", label: "ซ่อนคน", label_en: "Hide" }]} value={look} onChange={(v) => setLook(v as PeopleLook)} />
                {look !== "none" && <label className="flex h-9 cursor-pointer items-center gap-1.5 text-sm text-slate-700"><input type="checkbox" className="h-4 w-4" checked={names} onChange={(e) => setNames(e.target.checked)} />{t("ชื่อ", "Names")}</label>}
                <span className="flex-1" />
                {canEdit && resizing && <button type="button" className={`${btn} !border-blue-500 !text-blue-700`} aria-pressed onClick={() => setResizing(false)}><Icon name="check" />{t("ยืดขนาดเสร็จ", "Done resizing")}</button>}
                {canEdit && <button type="button" className={btn} onClick={() => addStep()}><Icon name="plus" />{t("เพิ่มขั้น", "Add step")}</button>}
                {canEdit && <button type="button" className={btn} disabled={busy || steps.length < 2} onClick={autoArrange}><Icon name="wand" />{busy ? t("กำลังจัด…", "Working…") : t("ช่วยจัดผังให้", "Arrange for me")}</button>}
                <button type="button" className={btn} aria-pressed={run} onClick={() => setRun(!run)}><Icon value={run ? "i:player-pause" : "i:player-play"} />{run ? t("หยุด", "Pause") : t("เล่น", "Play")}</button>
              </div>
              <Warehouse3D model={model} onPick={(p) => { const h = parsePick(p); if (linking) { linkTap(h?.step ?? null); return; } pickStep(h?.step ?? null); if (h?.seat != null && canEdit && !resizing) setSeatFor({ step: h.step, seat: h.seat }); }}
                canPlace={(id, x, y) => { const s = byId(parsePick(id)?.step ?? ""); return !!s && stepFits(tree, steps, { ...s, pos_x: x, pos_y: y }); }}
                onDragEnd={(id, x, y) => { const s = parsePick(id)?.step; if (!s) return; patch(s, { pos_x: Math.round(x * 100) / 100, pos_y: Math.round(y * 100) / 100 }); setSelId(s); }}
                tool={tool === "place" || tool === "link" || (resizing && !canEdit) ? "select" : tool}
                placeAt={(cx, cy) => { const r = stepAt(cx, cy); return { rect: { x: r.pos_x, y: r.pos_y, w: r.width, d: r.depth }, ok: stepAtFits(cx, cy), h: 0.9 }; }}
                onPlace={(x, y, m) => placeStep(x, y, m.shift)} onPlaceMove={(x, y) => { placeRef.current = { x, y }; }} onPlaceCancel={() => setTool("select")}
                toolbox={<BoardToolbox prefKey="warehouse_flow_toolbox" dir="row" center groups={phone ? [...toolGroups.filter((g) => g.key === "flow"), ...toolGroups.filter((g) => g.key !== "flow")] : toolGroups} />}
                bottomBar={placing ? (
                  <div className={bar}><span className="hidden md:inline">{t("คลิกพื้นตรงที่จะวาง · Shift+คลิก = วางต่อ", "Click the floor to place · Shift+click to keep placing")}</span><span className="md:hidden">{t("แตะพื้นตรงที่จะวาง", "Tap the floor")}</span>
                    <button type="button" onClick={() => { const a = placeRef.current; if (a) placeStep(a.x, a.y, false); else toast.info(t("แตะพื้นก่อน", "Tap the floor first")); }} className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600 px-2.5 text-white hover:bg-blue-700 md:hidden"><Icon name="check" />{t("วางตรงนี้", "Place here")}</button>{barX}</div>
                ) : linking ? (
                  <div className={bar}><span>{from ? t(`จาก “${from.name}” → แตะขั้นถัดไป`, `From “${nameOf(from)}” → tap the next step`) : t("แตะขั้นแรกที่จะเริ่มเส้น", "Tap the step the line starts from")}</span>{barX}</div>
                ) : undefined}
                onContext={(p, x, y, at, cam) => openMenu(p, x, y, at, cam.reset)}
                canResize={(id, r) => { const s = byId(parsePick(id)?.step ?? ""); return !!s && stepFits(tree, steps, { ...s, pos_x: r.x, pos_y: r.y, width: r.w, depth: r.d }); }}
                onResize={(id, r) => { const s = byId(parsePick(id)?.step ?? ""); if (s) patch(s.id, { pos_x: r.x, pos_y: r.y, width: Math.min(20, r.w), depth: Math.min(20, r.d), rot: rotOf(s), machine: machineOf(s).key }); }}
                onRotate={(id) => { const s = byId(parsePick(id)?.step ?? ""); if (s) rotate(s); }}
                corner={<Wh3dViewBar view={view3d} fs={fs} walls={!phone} />} className={fs.on ? "min-h-0 flex-1" : "h-[52vh] min-h-[320px] lg:h-[62vh]"}>
                {pickedView === 0 && <div className="rounded-lg bg-white/95 px-3 py-1.5 text-xs text-slate-600 shadow-sm">{t("ชั้นนี้ยังไม่มีขั้นตอน", "No steps on this floor")}</div>}
              </Warehouse3D>
            </div>
          </FullscreenStage>
          <section ref={panel} className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-3 lg:max-h-[calc(62vh+3rem)] lg:overflow-y-auto" aria-label={t("แก้ขั้นที่เลือก", "Edit step")}>
            {!sel ? <p className="py-6 text-center text-sm text-slate-500">{canEdit ? t("กดจุดงานในภาพหรือบนกระดานเพื่อแก้ กดที่ตัวคนหรือจิบิสีเทาเพื่อเลือกว่าใครนั่ง", "Click a step to edit it. Click a person or a grey chibi to choose who works there.") : t("กดจุดงานเพื่อดูรายละเอียด", "Click a step to see its details.")}</p> : (
              <div className="space-y-3">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Icon value={FLOW_KINDS[sel.kind].icon} /><span className="min-w-0 truncate">{selIdx + 1}. {nameOf(sel)}</span><button type="button" className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-50" aria-label={t("ปิดแผงนี้", "Close panel")} onClick={() => pickStep(null)}><Icon value="i:x" /></button></h2>
                <Choice use="section" options={[{ key: "people", label: "คน / เครื่อง", label_en: "People / machine" }, { key: "look", label: "เก้าอี้ / สี", label_en: "Chair / colour" }, { key: "detail", label: "รายละเอียด", label_en: "Details" }]} value={tab} onChange={setTab} />
                {tab === "people" && <>
                  {field(t("พนักงานประจำขั้น", "People at this step"), <PeopleField step={sel} steps={steps} people={people} departments={data.departments} canEdit={canEdit} onChange={(v) => setPeople(sel, v)} onDept={() => addDept(sel)} />)}
                  {field(t("จำนวนคน", "People"), <StepInput className="h-9 w-full" value={sel.workers} disabled={!canEdit} min={1} max={100} integer onChange={(v) => setWorkers(sel, v ?? 1)} />)}
                  <div className="flex gap-3 rounded-lg border border-slate-200 p-2">
                  <MachineThumb machine={machineOf(sel).key} className="h-20 w-24 shrink-0" />
                  <div className="min-w-0 flex-1 text-sm">
                    <div className="font-medium text-slate-800">{sel.item_id ? linkedName(sel) : t(machineOf(sel).th, machineOf(sel).en)}</div>
                    <div className="text-xs text-slate-500">{sel.item_id ? t("ผูกกับของในผังจริง ย้าย/ปรับขนาดที่โหมดจัดผัง", "Linked to a real item. Move or resize it in layout mode.") : sel.machine ? "" : t("เลือกให้ตามประเภทงาน", "Chosen from the step type")}</div>
                    {canEdit && <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <button type="button" className={btn} onClick={() => setMachineFor(sel.id)}><Icon value="i:needle-thread" />{t("เปลี่ยนเครื่อง", "Change")}</button>
                      {sel.item_id ? <button type="button" className={btn} onClick={() => unlink(sel)}><Icon value="i:link" />{t("เลิกผูก", "Unlink")}</button>
                        : <button type="button" className={btn} onClick={() => startResize(sel)}><Icon value="i:dimensions" />{t("ยืดขนาด", "Resize")}</button>}
                    </div>}
                  </div>
                </div>
                </>}
                {tab === "look" && <LookField step={sel} steps={steps} canEdit={canEdit} onSeat={(v) => patch(sel.id, v === "none" ? { sit: false } : { sit: true, seat: v })} onColors={(colors) => patch(sel.id, { colors })} onSpread={(ids) => spreadColors(sel, ids)} />}
                {tab === "detail" && (
                  <div className="grid grid-cols-2 gap-3">
                    {field(t("ชื่อขั้น", "Step name"), <input key={`n${sel.id}${sel.name}`} className={inp} disabled={!canEdit} maxLength={60} defaultValue={sel.name} onBlur={(e) => { const v = e.target.value.trim(); if (v) patch(sel.id, { name: v }); else e.target.value = sel.name; }} />)}
                    {field(t("ชื่ออังกฤษ", "English name"), <input key={`e${sel.id}${sel.name_en}`} className={inp} disabled={!canEdit} maxLength={60} defaultValue={sel.name_en} onBlur={(e) => patch(sel.id, { name_en: e.target.value.trim() })} />)}
                    {field(t("นาทีต่อใบ (1 คนทำ 1 ใบ)", "Minutes per piece (1 person)"), <StepInput className="h-9 w-full" value={sel.minutes} disabled={!canEdit} min={0} step={0.5} placeholder={t("จับเวลาแล้วกรอก", "Time it")} onChange={(v) => patch(sel.id, { minutes: v && v > 0 ? Math.min(1000, v) : null })} />)}
                    {field(t("ประเภทงาน", "Type"), <SearchableSelect value={sel.kind} disabled={!canEdit} options={(Object.keys(FLOW_KINDS) as FlowKind[]).map((k) => ({ value: k, label: t(FLOW_KINDS[k].label, FLOW_KINDS[k].label_en) }))} onChange={(v) => { if (v) patch(sel.id, { kind: v as FlowKind }); }} />)}
                    {field(t("อยู่ชั้นไหน", "Floor"), <SearchableSelect value={sel.floor_id} disabled={!canEdit} options={siteFloors.map((f) => ({ value: f.id, label: f.label }))} onChange={(v) => { if (v) moveTo(sel, v); }} />, "col-span-2")}
                    {field(t("แผนก/โต๊ะที่ทำ (ดึงงานค้าง)", "Department (for pending work)"), <SearchableMultiSelect values={sel.department_ids} disabled={!canEdit} options={data.departments.map((d) => { const l = loads.find((x) => x.department_id === d.id); return { value: d.id, label: t(d.name, d.name_en || d.name), sub: l ? `${t("ค้าง", "Pending")} ${n0(l.pieces)}` : undefined }; })} onChange={(v) => patch(sel.id, { department_ids: v })} />, "col-span-2")}
                    {field(t("กว้าง × ลึก (เมตร)", "Width × depth (m)"), <div className="flex gap-1.5"><StepInput compact className="h-9 w-full" value={sel.width} disabled={!canEdit || !!sel.item_id} step={0.1} onChange={(v) => { if (v && v >= 0.5 && v <= 20) refit(sel, { width: v, rot: rotOf(sel), machine: machineOf(sel).key }); }} /><StepInput compact className="h-9 w-full" value={sel.depth} disabled={!canEdit || !!sel.item_id} step={0.1} onChange={(v) => { if (v && v >= 0.5 && v <= 20) refit(sel, { depth: v, rot: rotOf(sel), machine: machineOf(sel).key }); }} /></div>, "col-span-2")}
                    {field(t("ผูกกับโต๊ะ/เครื่องที่วางในผังจริง", "Link to a table / machine in the layout"), <SearchableSelect value={sel.item_id ?? ""} disabled={!canEdit} placeholder={linkOptions(sel).length ? t("ไม่ผูก", "Not linked") : t("ชั้นนี้ไม่มีของให้ผูก", "Nothing to link on this floor")} options={linkOptions(sel).map((l) => ({ value: l.x.id, label: l.label, sub: `${l.far.toFixed(1)} ${t("ม.", "m")}` }))} onChange={(v) => { if (v) { if (v !== sel.item_id) link(sel, v); } else if (sel.item_id) unlink(sel); }} />, "col-span-2")}
                    <label className="col-span-2 flex cursor-pointer items-center gap-2 self-end pb-2 text-sm text-slate-700"><input type="checkbox" className="h-4 w-4" disabled={!canEdit} checked={sel.locked} onChange={(e) => patch(sel.id, { locked: e.target.checked })} />{t("ล็อกที่ไว้ (ย้ายไม่ได้จริง เช่น โต๊ะตัดใหญ่) ตัวช่วยจัดผังจะไม่ย้าย", "Lock in place (cannot really be moved). Auto-arrange will leave it.")}</label>
                  </div>
                )}
                {canEdit && <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                  <button type="button" className={btn} disabled={!prevOf(steps, sel.id).length} onClick={() => swap(sel.id, prevOf(steps, sel.id)[0])}><Icon name="chevron-left" />{t("ทำก่อน", "Earlier")}</button>
                  <button type="button" className={btn} disabled={!nextOf(steps, sel.id).length} onClick={() => swap(sel.id, nextOf(steps, sel.id)[0])}>{t("ทำทีหลัง", "Later")}<Icon name="chevron-right" /></button>
                  <button type="button" className={btn} disabled={!!sel.item_id} onClick={() => rotate(sel)}><Icon name="refresh" />{t("หมุน", "Rotate")}</button>
                  <button type="button" className={btn} onClick={() => removeStep(sel)}><Icon name="trash" />{t("ลบขั้น", "Delete step")}</button>
                </div>}
              </div>
            )}
          </section></div>
          <p className="order-5 text-xs text-slate-500 md:order-none">{canEdit ? (view === "all" ? t("ภาพรวมดูอย่างเดียว เลือกชั้นก่อนถ้าจะลากย้ายจุดงาน", "Overview is view-only. Pick a floor to move steps.") : t("ลากเพื่อย้าย คลิกขวาที่จุดงาน (มือถือแตะค้าง) เพื่อย้ายตึก เปลี่ยนเครื่อง ปรับขนาด เส้นทางคิดใหม่ให้ทันที อ้อมผนังและลอดประตูตามผังจริง", "Drag a step to move it. Right-click (long-press on a phone) to change floor, machine or size. Paths re-route around walls and through doors.")) : ""} {t("กล่องลัง = งานค้างจริงจากใบจ่ายงาน (1 กล่อง ≈ 50 ใบ) เวลาเดินเป็นค่าประมาณ", "Boxes are real pending work orders (1 box ≈ 50 pcs). Walking time is an estimate.")}</p>

          {tips.length > 0 && (
            <ul className="order-6 space-y-1.5 md:order-none">
              {tips.map((x, i) => {
                const cls = `flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-sm ${x.tone === "bad" ? "bg-red-50 text-red-800" : x.tone === "warn" ? "bg-amber-50 text-amber-900" : "bg-blue-50 text-blue-800"}`;
                const inner = <><Icon value={x.tone === "info" ? "i:clock" : "i:alert-triangle"} className="mt-0.5 shrink-0" /><span>{x.text}</span></>;
                return <li key={i}>{x.onClick ? <button type="button" className={cls} onClick={x.onClick}>{inner}</button> : <div className={cls}>{inner}</div>}</li>;
              })}
            </ul>
          )}

          {/* กระดานลำดับงาน */}
          <section className="order-4 rounded-xl border border-slate-200 bg-white p-3 md:order-none" aria-label={t("ลำดับงาน", "Work order")}>
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800"><Icon value="i:route" />{t("ลำดับงาน", "Work order")}</h2>
              <span className="text-sm text-slate-600">{t("เดินรวม", "Total walk")} <b className="font-semibold text-slate-800">{n0(route.meters)} {t("ม.", "m")}</b>{oldRoute && n0(oldRoute.meters) !== n0(route.meters) && <span className={route.meters < oldRoute.meters ? "text-emerald-700" : "text-red-700"}> ({open.kind === "draft" ? t("ผังจริง", "live plan") : t("ที่บันทึกไว้", "saved")} {n0(oldRoute.meters)} {t("ม.", "m")})</span>}</span>
              {linksOf(steps).some((l, _, all) => all.filter((x) => x.from === l.from).length > 1) && <span className="text-xs text-slate-500">{t("ทางที่แยก = ทำคนละส่วนของใบเดียวกันพร้อมกัน แล้วมาประกอบ", "Split paths = different parts of the same bag made at the same time, then joined")}</span>}
            </div>
            <FlowBoardView steps={steps} capacity={cap} route={route} loads={loads} people={people} selected={selId} canEdit={canEdit} vertical={phone} floorLabel={new Set(steps.map((s) => s.floor_id)).size > 1 ? (s) => siteFloors.find((f) => f.id === s.floor_id)?.label ?? t("ชั้นถูกลบ", "Floor deleted") : null}
              onSelect={pickStep} onSwap={swap} onConnect={join} onDisconnect={(a, b) => changeFlow(disconnect(steps, a, b), t("ลบเส้นแล้ว", "Path removed"))} onInsert={(at) => addStep(undefined, at)} onRemove={removeStep} />
          </section>

        </>
      )}

      {ctx.element}
      <SeatPersonPicker open={!!seatStep} onClose={() => setSeatFor(null)} deptFilter title={seatStep ? `${t("ใครทำ", "Who works at")} “${nameOf(seatStep)}”` : undefined}
        people={[...people.values()].map((p) => ({ ...p, chibi: p.chibi ?? undefined }))} departments={data.departments.map((d) => ({ id: d.id, name: t(d.name, d.name_en || d.name) }))}
        noteOf={(p) => { const i = steps.findIndex((s) => s.employee_ids.includes(p.id)); return i < 0 ? { text: t("ว่าง", "Free"), on: false } : { text: steps[i].id === seatStep?.id ? t("ขั้นนี้", "This step") : t(`อยู่ขั้น ${i + 1}`, `In step ${i + 1}`), on: true }; }}
        onPick={(p) => { if (seatStep && seatFor) setSeat(seatStep, seatFor.seat, p.id); }}
        footer={seatPerson && seatStep && seatFor ? <button type="button" className={btn} onClick={() => { setSeat(seatStep, seatFor.seat, null); setSeatFor(null); }}><Icon value="i:x" />{t(`เอา ${seatPerson.nickname || seatPerson.name} ออก`, `Remove ${seatPerson.nickname || seatPerson.name}`)}</button> : undefined} />
      <MachinePicker open={!!machineFor && !!byId(machineFor)} current={machineFor && byId(machineFor) ? machineOf(byId(machineFor)!).key : null} onClose={() => setMachineFor(null)} onPick={(key) => { const s = machineFor ? byId(machineFor) : null; setMachineFor(null); if (s) setMachine(s, key); }} />

      <ERPModal open={!!nameForm} onClose={() => setNameForm(null)} size="sm" title={nameForm?.mode === "rename" ? t("เปลี่ยนชื่อเส้นทาง", "Rename workflow") : t("เส้นทางใหม่", "New workflow")} hasUnsavedChanges={!!nameForm && nameForm.mode === "new" && !!(nameForm.name || nameForm.name_en)}
        footer={<SaveButton onSave={submitName} disabled={!nameForm?.name.trim()} label={nameForm?.mode === "rename" ? t("ใช้ชื่อนี้", "Use this name") : t("สร้าง", "Create")} />}>
        {nameForm && (
          <div className="space-y-3">
            {field(t("ชื่อแบบกระเป๋า / เส้นทาง", "Bag type / workflow name"), <input autoFocus className={inp} maxLength={80} value={nameForm.name} placeholder={t("เช่น กระเป๋าสตางค์", "e.g. Wallet")} onChange={(e) => setNameForm({ ...nameForm, name: e.target.value })} />)}
            {field(t("ชื่ออังกฤษ (ไม่บังคับ)", "English name (optional)"), <input className={inp} maxLength={80} value={nameForm.name_en} onChange={(e) => setNameForm({ ...nameForm, name_en: e.target.value })} />)}
            {nameForm.mode === "new" && <Choice use="one" label={t("เริ่มจาก", "Start from")} options={[...(live ? [{ key: "copy" as const, label: `สำเนา “${live.name}”`, label_en: `Copy of “${live.name_en || live.name}”` }] : []), { key: "starter" as const, label: "ขั้นมาตรฐาน 8 ขั้น", label_en: "8 standard steps" }, { key: "blank" as const, label: "ว่าง", label_en: "Blank" }]} value={nameForm.from} onChange={(from) => setNameForm({ ...nameForm, from })} />}
          </div>
        )}
      </ERPModal>

      <ERPModal open={historyOpen} onClose={() => setHistoryOpen(false)} size="md" title={t("ประวัติ / ถังขยะ", "History / trash")}>
        {!history ? <LoadingState /> : (
          <div className="space-y-4 text-sm">
            {([[t("ผังก่อนหน้า", "Earlier plans"), history, "restore_version"], [t("ถังขยะ", "Trash"), data.trash, "restore"]] as const).map(([label, list, action]) => (
              <div key={action}>
                <div className="mb-1 font-medium text-slate-800">{label}</div>
                {!list.length && <p className="text-slate-500">{t("ไม่มีรายการ", "Nothing here")}</p>}
                {list.map((f) => (
                  <div key={f.id} className="flex items-center gap-2 border-b border-slate-100 py-2">
                    <div className="min-w-0 flex-1"><div className="truncate text-slate-800">{t(f.name, f.name_en || f.name)}{f.kind === "draft" ? ` (${t("ร่าง", "draft")})` : ""} · {f.steps.length} {t("ขั้น", "steps")}</div>
                      <div className="text-xs text-slate-500">{new Date(f.updated_at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" })} {f.updated_by_name ?? ""}</div></div>
                    {canEdit && <button type="button" className={btn} disabled={busy} onClick={() => void restore(f, action)}><Icon name="arrow-back-up" />{t("กู้คืน", "Restore")}</button>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </ERPModal>
    </div>
  );
}
