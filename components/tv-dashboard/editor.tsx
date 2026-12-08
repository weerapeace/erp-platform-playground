"use client";
/**
 * 🧩 ตัวจัดจอทีวีแบบลากวาง (ของกลาง) — /admin/tv/editor
 *   ตาราง 16×9 ช่อง (ข้อเสนอ 1) · เห็นเหมือนทีวีจริงด้วยข้อมูลจริง (TvStage + TvWidgetBody ตัวเดียวกับทีวี)
 *   PC: ลากกล่องเพื่อย้าย · ลากมุมขวาล่างเพื่อปรับขนาด · ติดช่องเอง · วางทับ/ล้นจอ = เด้งกลับที่เดิม
 *   มือถือ (ข้อเสนอ 3): แตะกล่องเพื่อเลือก แล้วกดปุ่มลูกศร ย้าย/ขยาย/ย่อ
 *   แก้ไข · ย้อนกลับ (Ctrl+Z / Ctrl+Shift+Z · ปุ่มย้อนกลับในแจ้งผล) · ลบ (กล่อง) ได้ครบ
 *   บันทึกร่าง (SaveButton · Ctrl+S) → เผยแพร่ (ทีวีเห็นในรอบดึงข้อมูลถัดไป ≤1 นาที) · ประวัติเวอร์ชัน + ย้อนกลับ
 *   คัดลอกจากจออื่น · แม่แบบตั้งต้น (ข้อเสนอ 2) · ทิ้งร่าง (ย้อนได้)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { askConfirm, askText } from "@/components/modal/ask-dialog";
import { SaveButton } from "@/components/save-button";
import { LoadingState, ErrorState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { DEPARTMENTS, deptByKey, type DeptKey, type DeptSummary } from "@/lib/dept-status";
import {
  TV_COLS, TV_ROWS, WIDGET_DEFS, WIDGET_TYPES, METRIC_LABEL, COLOR_LABEL, TV_GOAL_SOURCES,
  clampWidget, findSpot, layoutProblems, newWidgetId, overlaps, templateFor,
  type TvLayout, type TvWidget, type TvWidgetType, type TvMetric, type TvColor, type TvGoalSource,
} from "@/lib/tv-dashboard";
import type { TvBrand, TvFeed } from "@/lib/tv-dashboard-server";
import { TvTopBar } from "./top-bar";
import { TvHeadControls } from "./head-controls";
import { TvStage, TvHeader, TvWidgetBody, TvLookProvider, TvLookStyles, GridLayer, ScanLayer, tickerTextOf, tvPageBg, cellBox, CELL_W, CELL_H, HEAD_H } from "./screen";
import { DEFAULT_TV_HEAD, DEFAULT_TV_LOOK, TV_ANIM_LABEL, TV_LOOK_TOGGLES, lookFlags, mergeLook, type TvAnimMode, type TvHead, type TvLook, type TvLookToggle, type TvSettings } from "@/lib/tv-dashboard";
import { TvPopCard, type TvPopItem } from "./overlays";
import { playTvSound } from "./tv-sound";
import { absoluteUrl } from "@/lib/app-url";

type Version = { id: string; version: number; layout: TvLayout; published_by: string | null; published_at: string; note: string | null };
type LayoutInfo = { draft: TvLayout | null; published: TvLayout | null; version: number; published_at: string | null; published_by: string | null; versions: Version[] };
type Drag = { id: string; mode: "move" | "resize"; sx: number; sy: number; orig: TvWidget; cur: TvWidget };

const same = (a: TvLayout | null | undefined, b: TvLayout | null | undefined) => JSON.stringify(a?.widgets ?? []) === JSON.stringify(b?.widgets ?? []);
const fmtTime = (s: string | null) => (s ? new Date(s).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }) : "-");

export function TvLayoutEditor({ initialDept }: { initialDept: DeptKey }) {
  const toast = useToast();
  const [dept, setDept] = useState<DeptKey>(initialDept);
  const [info, setInfo] = useState<LayoutInfo | null>(null);
  const [summary, setSummary] = useState<DeptSummary | null>(null);
  /** หน้าตาจอจากค่าตั้งทีวี (ธีมเดียวกับทีวี แต่นิ่ง) */
  const [lookSet, setLookSet] = useState<TvLook | null>(null);
  /** โลโก้/ชื่อบริษัทบนหัวจอกลาง (จากฟีดดูตัวอย่าง) */
  const [brand, setBrand] = useState<TvBrand | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [layout, setLayout] = useState<TvLayout>({ widgets: [] });
  const [saved, setSaved] = useState<TvLayout>({ widgets: [] });
  const [past, setPast] = useState<TvLayout[]>([]);
  const [future, setFuture] = useState<TvLayout[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [scale, setScale] = useState(0.5);
  const [tvLook, setTvLook] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showVersions, setShowVersions] = useState(false);
  const [now, setNow] = useState(() => new Date());
  /** ▶ ดูแอนิเมชัน (ค่าเริ่ม = หยุด จัดวางง่าย) · แผงตั้งค่าแอนิเมชัน · ค่าตั้งทีวี (ที่บันทึก + ร่างที่กำลังลอง) */
  const [playAnim, setPlayAnim] = useState(false);
  const [animPanel, setAnimPanel] = useState(false);
  const [tvSet, setTvSet] = useState<TvSettings | null>(null);
  const [animDraft, setAnimDraft] = useState<TvSettings | null>(null);
  const [demoPop, setDemoPop] = useState<TvPopItem | null>(null);
  const dirty = !same(layout, saved);
  const animDirty = !!tvSet && !!animDraft && JSON.stringify(tvSet) !== JSON.stringify(animDraft);
  const def = deptByKey(dept)!;

  useEffect(() => { const t = setInterval(() => setNow(new Date()), playAnim ? 1000 : 30_000); return () => clearInterval(t); }, [playAnim]);
  useEffect(() => { if (!demoPop) return; const t = setTimeout(() => setDemoPop(null), (animDraft?.popup.seconds ?? 8) * 1000); return () => clearTimeout(t); }, [demoPop, animDraft]);

  // ค่าตั้งทีวี (ใช้ชุดเดียวกับหน้า /admin/tv แท็บ หน้าตาจอ)
  const loadTvSet = useCallback(async () => {
    const r = await apiFetch("/api/tv/admin", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.settings) { setTvSet(j.settings); setAnimDraft(j.settings); }
  }, []);
  useEffect(() => { void loadTvSet(); }, [loadTvSet]);

  /** หน้าตาของจอนี้: ร่างค่าตั้ง (เห็นผลทันทีก่อนบันทึก) · กด ▶ = ขยับเหมือนทีวี · ไม่กด = นิ่ง */
  const own = animDraft?.playlist.find((p) => p.dept === dept);
  const baseLook: TvLook = mergeLook(animDraft?.look ?? lookSet ?? DEFAULT_TV_LOOK, own?.look);
  const shownLook = { ...lookFlags(baseLook, playAnim ? (own?.anim ?? baseLook.mode) : "off"), frozen: !playAnim };
  /** หัวจอกลาง: ชิ้นที่โชว์ (ร่างค่าตั้ง) + รายชื่อจอในรอบ (จอนี้อยู่ในรอบเสมอ ให้เห็นตำแหน่ง) */
  const head: TvHead = animDraft?.head ?? DEFAULT_TV_HEAD;
  const rotation = (animDraft?.playlist ?? []).filter((p) => p.on || p.dept === dept).map((p) => ({ dept: p.dept, label: deptByKey(p.dept)?.label ?? p.dept }));

  const saveAnim = async (): Promise<boolean> => {
    if (!animDraft || !tvSet) return false;
    const before = tvSet;
    const r = await apiFetch("/api/tv/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: animDraft }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "บันทึกไม่สำเร็จ"); return false; }
    setTvSet(j.settings); setAnimDraft(j.settings); setLookSet(j.settings.look);
    toast.undo("บันทึกแอนิเมชันแล้ว (ทีวีเปลี่ยนภายใน 1 นาที)", async () => {
      const rr = await apiFetch("/api/tv/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: before }) });
      const jj = await rr.json().catch(() => ({}));
      if (rr.ok) { setTvSet(jj.settings); setAnimDraft(jj.settings); setLookSet(jj.settings.look); }
    });
    return true;
  };

  const tryPop = () => {
    const row = summary?.cards.find((c) => c.hasData && c.rows.length)?.rows[0] ?? null;
    setDemoPop({ id: `demo${Date.now()}`, kind: "new", dept, deptLabel: def.label, deptIcon: def.icon, row, text: row ? undefined : "ตัวอย่างจอแจ้งเตือน" });
    playTvSound("new", dept, animDraft?.sound.volume ?? 60);
  };

  // ── โหลด layout + ข้อมูลจริงของแผนก ──
  const load = useCallback(async (d: DeptKey) => {
    setLoadErr(null); setInfo(null);
    try {
      const [lr, fr] = await Promise.all([
        apiFetch(`/api/tv/layouts/${d}`, { cache: "no-store" }),
        apiFetch(`/api/tv/preview?draft=1&dept=${d}`, { cache: "no-store" }),
      ]);
      const lj = await lr.json().catch(() => ({}));
      if (!lr.ok) throw new Error(lj.error ?? "โหลด layout ไม่สำเร็จ");
      const fj = await fr.json().catch(() => ({}));
      const feed = fj.data as TvFeed | undefined;
      const sum = feed?.screens.find((s) => s.dept === d)?.summary ?? null;
      setSummary(sum);
      setLookSet(feed?.settings?.look ?? null);
      setBrand(feed?.brand ?? null);
      const start: TvLayout = lj.draft ?? lj.published ?? templateFor(d, sum);
      setInfo(lj as LayoutInfo);
      setLayout(start); setSaved(lj.draft ?? lj.published ?? { widgets: [] });
      setPast([]); setFuture([]); setSel(null);
    } catch (e) { setLoadErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(dept); }, [dept, load]);

  // เตือนก่อนปิดหน้า ถ้ายังไม่บันทึก
  useEffect(() => {
    if (!dirty && !animDirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty, animDirty]);

  // ── แก้ + ย้อนกลับ ──
  const commit = useCallback((next: TvLayout) => {
    setPast((p) => [...p.slice(-49), layout]);
    setFuture([]);
    setLayout(next);
  }, [layout]);
  const undo = useCallback(() => {
    setPast((p) => {
      if (!p.length) return p;
      setFuture((f) => [layout, ...f]);
      setLayout(p[p.length - 1]);
      return p.slice(0, -1);
    });
  }, [layout]);
  const redo = useCallback(() => {
    setFuture((f) => {
      if (!f.length) return f;
      setPast((p) => [...p, layout]);
      setLayout(f[0]);
      return f.slice(1);
    });
  }, [layout]);

  const selected = layout.widgets.find((w) => w.id === sel) ?? null;
  const problems = useMemo(() => layoutProblems(layout), [layout]);
  const blocking = problems.filter((p) => p.blocking);

  const patchWidget = useCallback((id: string, patch: Partial<TvWidget>) => {
    commit({ widgets: layout.widgets.map((w) => (w.id === id ? clampWidget({ ...w, ...patch }) : w)) });
  }, [commit, layout]);

  /** ย้าย/ปรับขนาดแบบปุ่ม (มือถือ + ลูกศรคีย์บอร์ด) — ชนกล่องอื่น = ไม่ขยับ */
  const nudge = useCallback((id: string, dx: number, dy: number, dw: number, dh: number) => {
    const w = layout.widgets.find((x) => x.id === id);
    if (!w) return;
    const next = clampWidget({ ...w, x: w.x + dx, y: w.y + dy, w: w.w + dw, h: w.h + dh });
    if (layout.widgets.some((o) => o.id !== id && overlaps(o, next))) { toast.warning("ชนกล่องอื่น — ย้ายกล่องนั้นออกก่อน"); return; }
    if (next.x === w.x && next.y === w.y && next.w === w.w && next.h === w.h) return;
    commit({ widgets: layout.widgets.map((x) => (x.id === id ? next : x)) });
  }, [commit, layout, toast]);

  const addWidget = (type: TvWidgetType) => {
    const d = WIDGET_DEFS[type];
    let size: [number, number] = d.def;
    let spot = findSpot(layout, size[0], size[1]);
    if (!spot) { size = d.min; spot = findSpot(layout, size[0], size[1]); }
    if (!spot) { toast.warning("จอเต็มแล้ว — ย่อหรือลบกล่องอื่นก่อน"); return; }
    const firstCard = summary?.cards.find((c) => c.hasData)?.key ?? null;
    const w: TvWidget = clampWidget({
      id: newWidgetId(), type, x: spot.x, y: spot.y, w: size[0], h: size[1], title: d.label,
      ...(d.data ? { card: firstCard } : {}),
      ...(type === "kpi" ? { metric: "open" as TvMetric, color: "blue" as TvColor } : {}),
      ...(type === "chart" ? { chart: "pie" as const } : {}),
      ...(type === "list" || type === "ready" ? { limit: 6 } : {}),
      ...(type === "calendar" ? { calMode: "month" as const } : {}),
      ...(type === "text" ? { text: "ข้อความประกาศ" } : {}),
    });
    commit({ widgets: [...layout.widgets, w] });
    setSel(w.id);
  };

  const removeWidget = (id: string) => {
    const before = layout;
    const w = layout.widgets.find((x) => x.id === id);
    commit({ widgets: layout.widgets.filter((x) => x.id !== id) });
    setSel(null);
    toast.undo(`ลบ "${w?.title || (w ? WIDGET_DEFS[w.type].label : "")}" แล้ว`, () => { setLayout(before); });
  };

  const duplicate = (id: string) => {
    const w = layout.widgets.find((x) => x.id === id);
    if (!w) return;
    const spot = findSpot(layout, w.w, w.h);
    if (!spot) { toast.warning("ไม่มีที่ว่างพอสำหรับกล่องขนาดนี้"); return; }
    const c = { ...w, id: newWidgetId(), ...spot };
    commit({ widgets: [...layout.widgets, c] });
    setSel(c.id);
  };

  // ── ลากด้วยเมาส์/นิ้ว (PC) ──
  const onPointerDown = (e: React.PointerEvent, w: TvWidget, mode: Drag["mode"]) => {
    if (tvLook) return;
    e.stopPropagation();
    setSel(w.id); setAnimPanel(false);   // คลิกกล่อง = แผงขวาเป็นค่าของกล่องนั้น
    if (e.pointerType === "touch") return;   // มือถือใช้ปุ่มลูกศร (ลากนิ้วบนจอเล็กพลาดง่าย)
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setDrag({ id: w.id, mode, sx: e.clientX, sy: e.clientY, orig: w, cur: w });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const dx = Math.round((e.clientX - drag.sx) / scale / CELL_W);
    const dy = Math.round((e.clientY - drag.sy) / scale / CELL_H);
    const o = drag.orig;
    const cur = clampWidget(drag.mode === "move" ? { ...o, x: o.x + dx, y: o.y + dy } : { ...o, w: o.w + dx, h: o.h + dy });
    if (cur.x !== drag.cur.x || cur.y !== drag.cur.y || cur.w !== drag.cur.w || cur.h !== drag.cur.h) setDrag({ ...drag, cur });
  };
  const onPointerUp = () => {
    if (!drag) return;
    const { id, orig, cur } = drag;
    setDrag(null);
    if (cur.x === orig.x && cur.y === orig.y && cur.w === orig.w && cur.h === orig.h) return;
    if (layout.widgets.some((o) => o.id !== id && overlaps(o, cur))) { toast.warning("วางทับกล่องอื่นไม่ได้ — เด้งกลับที่เดิม"); return; }
    commit({ widgets: layout.widgets.map((x) => (x.id === id ? cur : x)) });
  };
  const dragHits = drag ? layout.widgets.some((o) => o.id !== drag.id && overlaps(o, drag.cur)) : false;

  // ── คีย์ลัด ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable]")) return;
      const k = shortcutKey(e).toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); return; }
      if (!sel) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); removeWidget(sel); return; }
      if (e.key === "Escape") { setSel(null); return; }
      const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const a = arrows[e.key];
      if (a) { e.preventDefault(); if (e.shiftKey) nudge(sel, 0, 0, a[0], a[1]); else nudge(sel, a[0], a[1], 0, 0); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ── บันทึก / เผยแพร่ / เวอร์ชัน ──
  const saveDraft = async (): Promise<boolean> => {
    if (blocking.length) { toast.error(`บันทึกไม่ได้: ${blocking[0].msg}`); return false; }
    const r = await apiFetch(`/api/tv/layouts/${dept}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layout }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "บันทึกร่างไม่สำเร็จ"); return false; }
    setSaved(j.draft); setLayout(j.draft);
    setInfo((i) => (i ? { ...i, draft: j.draft } : i));
    toast.success("บันทึกร่างแล้ว (ทีวียังเห็นแบบเดิมจนกว่าจะกดเผยแพร่)");
    return true;
  };

  const post = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await apiFetch(`/api/tv/layouts/${dept}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error ?? "ทำรายการไม่สำเร็จ"); return null; }
      return j;
    } finally { setBusy(false); }
  };

  const publish = async () => {
    if (dirty && !(await saveDraft())) return;
    const note = await askText({ title: `เผยแพร่จอ "${def.label}" ขึ้นทีวี`, message: "ทีวีจะเปลี่ยนภายใน 1 นาที · ย้อนกลับเวอร์ชันเดิมได้จากปุ่ม ประวัติ", placeholder: "บันทึกสั้น ๆ ว่าเปลี่ยนอะไร (ไม่ใส่ก็ได้)", confirmText: "เผยแพร่" });
    if (note === null) return;
    const j = await post({ action: "publish", note: note || null });
    if (!j) return;
    toast.success(`เผยแพร่แล้ว (เวอร์ชัน ${j.version})`);
    void load(dept);
  };

  const rollback = async (v: Version) => {
    if (!(await askConfirm({ title: `ย้อนจอ "${def.label}" กลับไปเวอร์ชัน ${v.version}?`, message: "ทีวีจะเปลี่ยนเป็นแบบนั้นภายใน 1 นาที · ระบบเก็บแบบปัจจุบันไว้เป็นเวอร์ชันใหม่ ย้อนกลับมาได้อีก", confirmText: "ย้อนกลับ" }))) return;
    const j = await post({ action: "rollback", version: v.version });
    if (!j) return;
    toast.success(`ย้อนกลับแล้ว (เป็นเวอร์ชัน ${j.version})`);
    setShowVersions(false);
    void load(dept);
  };

  const copyFrom = async (from: DeptKey) => {
    if (!(await askConfirm({ title: `คัดลอก layout จาก "${deptByKey(from)?.label}" มาทับร่างจอนี้?`, message: "เปลี่ยนแค่ร่าง (ทีวียังไม่เปลี่ยน) · กดย้อนกลับในแจ้งผลได้", confirmText: "คัดลอก" }))) return;
    const before = layout;
    const j = await post({ action: "copy_from", from });
    if (!j) return;
    setLayout(j.draft); setSaved(j.draft); setPast((p) => [...p, before]);
    toast.undo("คัดลอกมาแล้ว", async () => {
      if (j.previousDraft) await apiFetch(`/api/tv/layouts/${dept}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layout: j.previousDraft }) });
      setLayout(before); setSaved(j.previousDraft ?? { widgets: [] });
    });
  };

  const useTemplate = () => {
    commit(templateFor(dept, summary));
    setSel(null);
    toast.undo("ใส่แม่แบบตั้งต้นแล้ว (ยังไม่บันทึก)", () => undo());
  };

  const discard = async () => {
    if (!(await askConfirm({ title: "ทิ้งร่าง กลับไปเป็นแบบที่ทีวีเห็นตอนนี้?", message: "กดย้อนกลับในแจ้งผลได้", confirmText: "ทิ้งร่าง", variant: "danger" }))) return;
    const before = layout;
    const j = await post({ action: "discard" });
    if (!j) return;
    setLayout(j.draft); setSaved(j.draft); setPast([]); setFuture([]);
    toast.undo("ทิ้งร่างแล้ว", async () => {
      await apiFetch(`/api/tv/layouts/${dept}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layout: before }) });
      setLayout(before); setSaved(before);
    });
  };

  const switchDept = async (d: DeptKey) => {
    if (d === dept) return;
    if (dirty && !(await askConfirm({ title: "ยังไม่ได้บันทึกร่าง", message: "เปลี่ยนจอโดยไม่บันทึก?", confirmText: "เปลี่ยนจอ", variant: "danger" }))) return;
    setDept(d);
    const u = new URL(window.location.href); u.searchParams.set("dept", d); history.replaceState(null, "", u.toString());
  };

  if (loadErr) return <ErrorState title="โหลดจอทีวีไม่สำเร็จ" hint={loadErr} onRetry={() => void load(dept)} />;
  if (!info) return <LoadingState label="กำลังโหลดจอทีวี…" />;

  const draftDiffersFromTv = !same(saved, info.published);
  const cards = (summary?.cards ?? []).filter((c) => c.hasData);

  return (
    <div className="space-y-3">
      {/* แถบบน: เลือกจอ + สถานะ + ปุ่ม */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <select value={dept} onChange={(e) => void switchDept(e.target.value as DeptKey)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">
          {DEPARTMENTS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
        </select>
        <span className={`rounded-full px-2.5 py-1 text-xs ${dirty ? "bg-amber-100 text-amber-900" : draftDiffersFromTv ? "bg-blue-100 text-blue-800" : "bg-emerald-100 text-emerald-800"}`}>
          {dirty ? "ยังไม่บันทึก" : draftDiffersFromTv ? "บันทึกร่างแล้ว · ยังไม่เผยแพร่" : info.version ? `ทีวีเห็นแบบนี้ (เวอร์ชัน ${info.version})` : "ยังไม่เคยเผยแพร่ (ทีวีใช้แม่แบบ)"}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <IconBtn icon="i:arrow-back-up" label="ย้อนกลับ (Ctrl+Z)" onClick={undo} disabled={!past.length} />
          <IconBtn icon="i:arrow-forward-up" label="ทำซ้ำ (Ctrl+Shift+Z)" onClick={redo} disabled={!future.length} />
          <button type="button" onClick={() => setTvLook((v) => !v)} className={`rounded-lg border px-3 py-2 text-sm ${tvLook ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300 bg-white"}`}>
            <Icon value="i:device-tv" size={16} className="mr-1" />ดูแบบทีวี
          </button>
          <button type="button" onClick={() => setPlayAnim((v) => !v)} title="ให้จอขยับเหมือนทีวีจริง (ยังลากวางได้)" className={`rounded-lg border px-3 py-2 text-sm ${playAnim ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 bg-white"}`}>
            <Icon value={playAnim ? "i:player-pause" : "i:player-play"} size={16} className="mr-1" />{playAnim ? "หยุดแอนิเมชัน" : "ดูแอนิเมชัน"}
          </button>
          <button type="button" onClick={() => { setAnimPanel((v) => !v); if (!animPanel) setPlayAnim(true); }} className={`rounded-lg border px-3 py-2 text-sm ${animPanel ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 bg-white"}`}>
            <Icon value="i:adjustments" size={16} className="mr-1" />แอนิเมชัน{animDirty ? " •" : ""}
          </button>
          <button type="button" onClick={tryPop} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <Icon value="i:bell" size={16} className="mr-1" />ลองจอเด้ง
          </button>
          <Menu label="เพิ่มเติม" icon="i:settings" items={[
            { label: "ใช้แม่แบบตั้งต้น", icon: "i:refresh", onClick: useTemplate },
            ...DEPARTMENTS.filter((d) => d.key !== dept).map((d) => ({ label: `คัดลอกจาก "${d.label}"`, icon: "i:copy", onClick: () => void copyFrom(d.key) })),
            { label: "ทิ้งร่าง (กลับเป็นแบบที่ทีวีเห็น)", icon: "i:trash", onClick: () => void discard(), danger: true },
          ]} />
          <button type="button" onClick={() => setShowVersions((v) => !v)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <Icon value="i:history" size={16} className="mr-1" />ประวัติ ({info.versions.length})
          </button>
          <SaveButton onSave={async () => { await saveDraft(); }} disabled={!dirty || busy} label="บันทึกร่าง" />
          <button type="button" onClick={() => void publish()} disabled={busy || !!blocking.length || (!dirty && !draftDiffersFromTv && info.version > 0)}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            เผยแพร่ขึ้นทีวี
          </button>
        </div>
      </div>

      {showVersions && (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-2 text-sm font-semibold text-slate-700">เวอร์ชันที่เคยเผยแพร่ (20 ล่าสุด)</div>
          {!info.versions.length && <div className="text-sm text-slate-500">ยังไม่เคยเผยแพร่จอนี้</div>}
          <div className="divide-y divide-slate-100">
            {info.versions.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-semibold">v{v.version}</span>
                <span className="text-slate-500">{fmtTime(v.published_at)} · {v.published_by ?? "-"}</span>
                <span className="text-slate-600">{v.note ?? ""}</span>
                <span className="text-xs text-slate-400">{v.layout.widgets.length} กล่อง</span>
                {v.version === info.version
                  ? <span className="ml-auto rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">ทีวีใช้อยู่</span>
                  : <button type="button" disabled={busy} onClick={() => void rollback(v)} className="ml-auto rounded-lg border border-slate-300 px-2.5 py-1 text-xs">ย้อนกลับไปแบบนี้</button>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[180px_minmax(0,1fr)_300px]">
        {/* คลังกล่อง */}
        {!tvLook && (
          <div className="rounded-xl border border-slate-200 bg-white p-2 lg:self-start">
            <div className="px-1 pb-1 text-xs font-semibold text-slate-500">กดเพื่อเพิ่มกล่อง</div>
            <div className="grid grid-cols-3 gap-1.5 lg:grid-cols-1">
              {WIDGET_TYPES.map((t) => (
                <button key={t} type="button" onClick={() => addWidget(t)} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-2 text-left text-xs hover:border-blue-400 hover:bg-blue-50 lg:text-sm">
                  <Icon value={WIDGET_DEFS[t].icon} size={18} className="shrink-0 text-slate-500" />
                  <span className="truncate">{WIDGET_DEFS[t].label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* จอ */}
        <div className={`${tvLook ? "lg:col-span-3" : ""} min-w-0`}>
          <div className="overflow-hidden rounded-xl border border-slate-300 bg-slate-900 shadow-sm" onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => setDrag(null)}>
            <TvStage onScale={setScale}>
              <TvLookProvider look={shownLook}>
              <div className="absolute inset-0 overflow-hidden" style={{ background: tvPageBg(shownLook) }} onPointerDown={() => setSel(null)}>
                <TvLookStyles />
                {shownLook.grid && <GridLayer />}
                {head.on ? (
                  <TvTopBar look={shownLook} head={head} brand={brand} now={now} cur={{ dept, label: def.label, icon: def.icon }}
                    screens={rotation} nextIn={own?.seconds ?? 30} updatedAt={summary?.generatedAt}
                    ticker={shownLook.ticker ? tickerTextOf(summary) : null} qr={shownLook.qr ? absoluteUrl(`/status/${dept}`) : null} />
                ) : (
                  <TvHeader title={def.label} icon={def.icon} updatedAt={summary?.generatedAt} now={now}
                    ticker={shownLook.ticker ? tickerTextOf(summary) : null} qr={shownLook.qr ? absoluteUrl(`/status/${dept}`) : null} />
                )}
                {!tvLook && !playAnim && <GridLines />}
                {layout.widgets.map((w) => {
                  const live = drag?.id === w.id ? drag.cur : w;
                  const isSel = sel === w.id && !tvLook;
                  return (
                    <div key={w.id} style={cellBox(live)} onPointerDown={(e) => onPointerDown(e, w, "move")}
                      className={`${tvLook ? "" : "cursor-move"} ${isSel ? (drag?.id === w.id && dragHits ? "outline outline-[8px] outline-red-500" : "outline outline-[8px] outline-blue-500") : ""} rounded-3xl`}>
                      <div className="pointer-events-none h-full w-full"><TvWidgetBody w={live} summary={summary} now={now} /></div>
                      {isSel && (
                        <div onPointerDown={(e) => onPointerDown(e, w, "resize")} className="absolute -bottom-4 -right-4 h-14 w-14 cursor-nwse-resize rounded-full border-[6px] border-white bg-blue-500 shadow-lg" title="ลากเพื่อปรับขนาด" />
                      )}
                    </div>
                  );
                })}
                {!layout.widgets.length && (
                  <div className="absolute inset-0 flex items-center justify-center text-slate-500" style={{ top: HEAD_H, fontSize: 40 }}>จอว่าง — กดกล่องทางซ้ายเพื่อเพิ่ม หรือ เพิ่มเติม › ใช้แม่แบบตั้งต้น</div>
                )}
                {shownLook.scan && <ScanLayer />}
                {demoPop && (
                  <div onPointerDown={(e) => { e.stopPropagation(); setDemoPop(null); }}>
                    <TvPopCard item={demoPop} look={shownLook} qrUrl={shownLook.qr && demoPop.row?.href ? absoluteUrl(demoPop.row.href) : null} />
                  </div>
                )}
              </div>
              </TvLookProvider>
            </TvStage>
          </div>
          {!tvLook && <p className="mt-1.5 text-xs text-slate-500">ลากกล่องเพื่อย้าย · ลากจุดน้ำเงินมุมขวาล่างเพื่อปรับขนาด · ลูกศร = ย้าย · Shift+ลูกศร = ขยาย/ย่อ · Delete = ลบ · มือถือ: แตะกล่องแล้วใช้ปุ่มลูกศรด้านล่าง</p>}

          {/* ปัญหา */}
          {problems.length > 0 && !tvLook && (
            <div className="mt-2 space-y-1">
              {problems.map((p, i) => (
                <button key={i} type="button" onClick={() => setSel(p.id)} className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${p.blocking ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
                  <Icon value="i:alert-triangle" size={16} className="shrink-0" />{p.msg}{p.blocking && <span className="ml-auto text-xs">ต้องแก้ก่อนบันทึก</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* แผงตั้งค่ากล่อง */}
        {!tvLook && (
          <div className="rounded-xl border border-slate-200 bg-white p-3 lg:self-start">
            {animPanel ? (
              <AnimPanel dept={dept} deptLabel={def.label} draft={animDraft} dirty={animDirty} onChange={setAnimDraft}
                onReset={() => setAnimDraft(tvSet)} onSave={saveAnim} onClose={() => setAnimPanel(false)} />
            ) : !selected ? (
              <div className="text-sm text-slate-500">
                <div className="mb-1 font-semibold text-slate-700">ตั้งค่ากล่อง</div>
                กดกล่องบนจอเพื่อแก้ชื่อ ข้อมูล สี และกฎสีแดง
                <div className="mt-3 text-xs text-slate-400">ข้อมูลบนจอเป็นตัวเลขจริงตอนนี้ (ชุดเดียวกับหน้า /status และที่ทีวีเห็น)</div>
              </div>
            ) : (
              <WidgetPanel key={selected.id} w={selected} cards={cards} summary={summary}
                onPatch={(p) => patchWidget(selected.id, p)} onNudge={(dx, dy, dw, dh) => nudge(selected.id, dx, dy, dw, dh)}
                onRemove={() => removeWidget(selected.id)} onDuplicate={() => duplicate(selected.id)} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function GridLines() {
  const cells = [];
  for (let y = 0; y < TV_ROWS; y++) for (let x = 0; x < TV_COLS; x++) cells.push(<div key={`${x}-${y}`} style={{ ...cellBox({ x, y, w: 1, h: 1 }) }} className="rounded-xl border-2 border-dashed border-slate-300/80" />);
  return <div className="pointer-events-none absolute inset-0">{cells}</div>;
}

function IconBtn({ icon, label, onClick, disabled }: { icon: string; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled} className="rounded-lg border border-slate-300 bg-white p-2 disabled:opacity-35">
      <Icon value={icon} size={16} />
    </button>
  );
}

function Menu({ label, icon, items }: { label: string; icon: string; items: { label: string; icon: string; onClick: () => void; danger?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
        <Icon value={icon} size={16} className="mr-1" />{label}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 max-h-80 w-64 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          {items.map((it, i) => (
            <button key={i} type="button" onClick={() => { setOpen(false); it.onClick(); }} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 ${it.danger ? "text-red-700" : ""}`}>
              <Icon value={it.icon} size={16} />{it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const inputCls = "w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm";
function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-slate-400">{hint}</span>}
    </label>
  );
}

/** แผงตั้งค่ากล่องที่เลือก (ชื่อ · ข้อมูล · สี · กฎสีแดง · ตำแหน่ง/ขนาดแบบปุ่ม) */
function WidgetPanel({ w, cards, summary, onPatch, onNudge, onRemove, onDuplicate }: {
  w: TvWidget; cards: { key: string; label: string; counts: { key: string; label: string }[] }[]; summary: DeptSummary | null;
  onPatch: (p: Partial<TvWidget>) => void; onNudge: (dx: number, dy: number, dw: number, dh: number) => void; onRemove: () => void; onDuplicate: () => void;
}) {
  const d = WIDGET_DEFS[w.type];
  const [title, setTitle] = useState(w.title ?? "");
  const [text, setText] = useState(w.text ?? "");
  const [imgs, setImgs] = useState((w.images ?? []).join("\n"));
  const card = cards.find((c) => c.key === w.card) ?? null;
  const statuses = (card ?? cards[0])?.counts ?? [];
  const brands = useMemo(() => {
    const c = summary?.cards.find((x) => x.key === w.card);
    return [...new Set((c?.rows ?? []).map((r) => r.brand).filter(Boolean) as string[])].slice(0, 30);
  }, [summary, w.card]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Icon value={d.icon} size={18} className="text-slate-500" />
        <span className="font-semibold text-slate-800">{d.label}</span>
        <span className="ml-auto text-xs text-slate-400">{w.w}×{w.h} ช่อง</span>
      </div>

      <Field label="ชื่อบนกล่อง">
        <input className={inputCls} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== (w.title ?? "") && onPatch({ title })} />
      </Field>

      {d.data && (
        <Field label="ใช้ข้อมูลจากหน้า" hint={!cards.length ? "แผนกนี้ยังไม่มีหน้าที่ส่งตัวเลขได้" : undefined}>
          <select className={inputCls} value={w.card ?? ""} onChange={(e) => onPatch({ card: e.target.value || null, status: null, brand: null })}>
            {w.type === "kpi" && <option value="">ทั้งแผนก (รวมทุกหน้า)</option>}
            {cards.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </Field>
      )}

      {w.type === "kpi" && (
        <>
          <Field label="นับอะไร">
            <select className={inputCls} value={w.metric ?? "open"} onChange={(e) => onPatch({ metric: e.target.value as TvMetric })}>
              {(Object.keys(METRIC_LABEL) as TvMetric[]).filter((m) => m !== "status" || !!w.card).map((m) => <option key={m} value={m}>{METRIC_LABEL[m]}</option>)}
            </select>
          </Field>
          {w.metric === "status" && (
            <Field label="สถานะ">
              <select className={inputCls} value={w.status ?? ""} onChange={(e) => onPatch({ status: e.target.value || null })}>
                <option value="">— เลือก —</option>
                {statuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </Field>
          )}
          <Field label="สีตัวเลข">
            <div className="flex flex-wrap gap-1">
              {(Object.keys(COLOR_LABEL) as TvColor[]).map((c) => (
                <button key={c} type="button" onClick={() => onPatch({ color: c })} className={`rounded-full border px-2.5 py-1 text-xs ${w.color === c ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300"}`}>{COLOR_LABEL[c]}</button>
              ))}
            </div>
          </Field>
        </>
      )}

      {w.type === "chart" && (
        <Field label="แบบกราฟ">
          <div className="flex gap-1">
            {(["pie", "bar"] as const).map((c) => (
              <button key={c} type="button" onClick={() => onPatch({ chart: c })} className={`rounded-lg border px-3 py-1.5 text-sm ${(w.chart ?? "pie") === c ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300"}`}>{c === "pie" ? "วงกลม" : "แท่ง"}</button>
            ))}
          </div>
        </Field>
      )}

      {(w.type === "list" || w.type === "ready") && (
        <>
          <Field label="จำนวนแถว">
            <input type="number" min={1} max={20} className={inputCls} value={w.limit ?? 8} onChange={(e) => onPatch({ limit: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} />
          </Field>
          {w.type === "list" && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!w.overdueOnly} onChange={(e) => onPatch({ overdueOnly: e.target.checked })} />แสดงเฉพาะงานเลยกำหนด</label>
          )}
          <Field label="กรองสถานะ">
            <select className={inputCls} value={w.status ?? ""} onChange={(e) => onPatch({ status: e.target.value || null })}>
              <option value="">ทุกสถานะ</option>
              {statuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </Field>
          {brands.length > 0 && (
            <Field label="กรองแบรนด์">
              <select className={inputCls} value={w.brand ?? ""} onChange={(e) => onPatch({ brand: e.target.value || null })}>
                <option value="">ทุกแบรนด์</option>
                {brands.map((b) => <option key={b} value={b}>{b}</option>)}
              </select>
            </Field>
          )}
        </>
      )}

      {w.type === "calendar" && (
        <div className="space-y-2">
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-600">แสดงแบบ (เริ่มวันจันทร์)</span>
            <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm">
              {([["month", "ทั้งเดือน"], ["week", "สัปดาห์เดียว"]] as const).map(([k, label]) => {
                const on = (w.calMode ?? "month") === k;
                return <button key={k} type="button" onClick={() => onPatch({ calMode: k })} className={`flex-1 px-2 py-1.5 ${on ? "bg-sky-600 font-medium text-white" : "bg-white text-slate-600 hover:bg-slate-50"}`}>{label}</button>;
              })}
            </div>
            <span className="block text-[11px] text-slate-400">{(w.calMode ?? "month") === "month" ? "ตาราง 1 – สิ้นเดือน · ข้ามเดือนเปลี่ยนเอง · ควรสูงอย่างน้อย 5 ช่อง" : "7 ช่องเรียงแถวเดียว จันทร์ – อาทิตย์ ของสัปดาห์นี้ · รูปใหญ่กว่า"}</span>
          </div>
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-600">ใต้รูปสินค้า (รูป + จำนวน โชว์เสมอ)</span>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!w.showCode} onChange={(e) => onPatch({ showCode: e.target.checked || undefined })} />โชว์รหัส</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!w.showName} onChange={(e) => onPatch({ showName: e.target.checked || undefined })} />โชว์ชื่อสินค้า</label>
          </div>
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-600">แอนิเมชันปฏิทิน</span>
            <select className={inputCls} value={w.calAnim ?? "spot"} onChange={(e) => onPatch({ calAnim: e.target.value as "spot" | "none" })}>
              <option value="spot">ขยายเด่นทีละวันที่มีงาน (ทุก 3 วิ)</option>
              <option value="none">ไม่มี (ปฏิทินนิ่ง)</option>
            </select>
            <span className="block text-[11px] text-slate-400">กด ▶ ดูแอนิเมชัน ด้านบนเพื่อดูผล · วนครบทุกวันแล้วพักโชว์ปฏิทินเต็ม 6 วิ</span>
          </div>
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-600">ขนาด</span>
            <label className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0">รูปสินค้า</span>
              <input type="range" min={50} max={150} step={5} value={w.calImg ?? 100} onChange={(e) => onPatch({ calImg: Number(e.target.value) })} className="min-w-0 flex-1" /><span className="w-10 text-right text-xs tabular-nums">{w.calImg ?? 100}%</span></label>
            <label className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0">ตัวเลขจำนวน</span>
              <input type="range" min={40} max={150} step={5} value={w.calQty ?? 70} onChange={(e) => onPatch({ calQty: Number(e.target.value) })} className="min-w-0 flex-1" /><span className="w-10 text-right text-xs tabular-nums">{w.calQty ?? 70}%</span></label>
            <span className="block text-[11px] text-slate-400">รูปใหญ่ขึ้น = งานต่อช่องลดลง (เกินแสดง +N)</span>
          </div>
        </div>
      )}

      {w.type === "text" && (
        <Field label="ข้อความ">
          <textarea className={inputCls} rows={3} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== (w.text ?? "") && onPatch({ text })} />
        </Field>
      )}

      {w.type === "countdown" && (
        <Field label="นับถอยหลังถึง (เวลาไทย)">
          <input type="datetime-local" className={inputCls} value={w.target ?? ""} onChange={(e) => onPatch({ target: e.target.value || null })} />
        </Field>
      )}

      {w.type === "goal" && (
        <>
          <Field label="นับอะไร (ตั้งแต่เที่ยงคืนวันนี้)" hint="นับจากที่พนักงานบันทึกในระบบ — ยังไม่มีใครบันทึก = 0">
            <select className={inputCls} value={w.goalSource ?? "mo_finished"} onChange={(e) => onPatch({ goalSource: e.target.value as TvGoalSource })}>
              {(Object.keys(TV_GOAL_SOURCES) as TvGoalSource[]).map((k) => <option key={k} value={k}>{TV_GOAL_SOURCES[k].label} ({TV_GOAL_SOURCES[k].unit})</option>)}
            </select>
          </Field>
          <Field label="เป้าวันนี้" hint="ถึงเป้า = จอฉลอง (เด้งครั้งเดียวต่อวัน)">
            <input type="number" min={1} className={inputCls} value={w.goalTarget ?? ""} placeholder="เช่น 300"
              onChange={(e) => onPatch({ goalTarget: e.target.value === "" ? undefined : Math.max(1, Number(e.target.value) || 1) })} />
          </Field>
        </>
      )}

      {w.type === "photos" && (
        <Field label="ลิงก์รูป (บรรทัดละ 1 รูป · วนทุก 8 วิ)">
          <textarea className={inputCls} rows={3} value={imgs} onChange={(e) => setImgs(e.target.value)}
            onBlur={() => onPatch({ images: imgs.split(/\s+/).map((s) => s.trim()).filter((s) => /^https:\/\//.test(s) || s.startsWith("/")).slice(0, 12) })} />
        </Field>
      )}

      <Field label="แอนิเมชันกล่องนี้" hint="ว่าง = ตามจอ · ปิด = กล่องนี้นิ่ง แม้จอขยับ">
        <select className={inputCls} value={w.anim ?? ""} onChange={(e) => onPatch({ anim: (e.target.value || undefined) as TvAnimMode | undefined })}>
          <option value="">ตามจอ</option>
          {(Object.keys(TV_ANIM_LABEL) as TvAnimMode[]).map((m) => <option key={m} value={m}>{TV_ANIM_LABEL[m]}</option>)}
        </select>
      </Field>

      {d.data && (
        <Field label="เป็นสีแดงเมื่อ…" hint="แดง = ขึ้นแถบเตือนตัวใหญ่บนทีวีด้วย">
          <select className={inputCls} value={w.alertOver == null ? "" : String(w.alertOver)} onChange={(e) => onPatch({ alertOver: e.target.value === "" ? null : Number(e.target.value) })}>
            <option value="">ไม่เตือน</option>
            <option value="0">มีงานเลยกำหนดแม้ 1 งาน</option>
            {[2, 5, 10, 20].map((n) => <option key={n} value={n}>{w.type === "kpi" ? `ตัวเลขเกิน ${n}` : `เลยกำหนดเกิน ${n} งาน`}</option>)}
          </select>
        </Field>
      )}

      {/* ปุ่มย้าย/ขนาด — มือถือใช้ตัวนี้แทนการลาก (ข้อเสนอ 3) */}
      <div className="rounded-lg bg-slate-50 p-2">
        <div className="mb-1 text-xs font-medium text-slate-600">ย้าย / ขนาด</div>
        <div className="flex items-start gap-4">
          <Pad label="ย้าย" onMove={(dx, dy) => onNudge(dx, dy, 0, 0)} />
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-1">กว้าง <SmallBtn onClick={() => onNudge(0, 0, -1, 0)}>−</SmallBtn><span className="w-5 text-center tabular-nums">{w.w}</span><SmallBtn onClick={() => onNudge(0, 0, 1, 0)}>+</SmallBtn></div>
            <div className="flex items-center gap-1">สูง&nbsp;&nbsp; <SmallBtn onClick={() => onNudge(0, 0, 0, -1)}>−</SmallBtn><span className="w-5 text-center tabular-nums">{w.h}</span><SmallBtn onClick={() => onNudge(0, 0, 0, 1)}>+</SmallBtn></div>
            <div className="text-[11px] text-slate-400">ช่วงที่ยอม {d.min[0]}×{d.min[1]} – {d.max[0]}×{d.max[1]}</div>
          </div>
        </div>
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={onDuplicate} className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"><Icon value="i:copy" size={14} className="mr-1" />ทำซ้ำ</button>
        <button type="button" onClick={onRemove} className="flex-1 rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-700"><Icon value="i:trash" size={14} className="mr-1" />ลบกล่อง</button>
      </div>
    </div>
  );
}

function SmallBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className="h-8 w-8 rounded-lg border border-slate-300 bg-white text-base leading-none">{children}</button>;
}
function Pad({ label, onMove }: { label: string; onMove: (dx: number, dy: number) => void }) {
  const b = "h-9 w-9 rounded-lg border border-slate-300 bg-white text-sm";
  return (
    <div className="grid grid-cols-3 gap-1" aria-label={label}>
      <span /><button type="button" className={b} onClick={() => onMove(0, -1)} aria-label="ขึ้น">▲</button><span />
      <button type="button" className={b} onClick={() => onMove(-1, 0)} aria-label="ซ้าย">◀</button><span />
      <button type="button" className={b} onClick={() => onMove(1, 0)} aria-label="ขวา">▶</button>
      <span /><button type="button" className={b} onClick={() => onMove(0, 1)} aria-label="ลง">▼</button><span />
    </div>
  );
}

/** แผงแอนิเมชันในหน้าจัดจอ — ใช้ค่าตั้งชุดเดียวกับ /admin/tv แท็บ หน้าตาจอ · ติ๊กแล้วจอเปลี่ยนทันที (ยังไม่บันทึก) */
function AnimPanel({ dept, deptLabel, draft, dirty, onChange, onReset, onSave, onClose }: {
  dept: DeptKey; deptLabel: string; draft: TvSettings | null; dirty: boolean;
  onChange: (s: TvSettings) => void; onReset: () => void; onSave: () => Promise<boolean>; onClose: () => void;
}) {
  if (!draft) return <div className="text-sm text-slate-500">กำลังโหลดค่าตั้งทีวี…</div>;
  const i = draft.playlist.findIndex((p) => p.dept === dept);
  const own = i >= 0 ? draft.playlist[i] : null;
  const setLook = (patch: Partial<TvLook>) => onChange({ ...draft, look: { ...draft.look, ...patch } });
  const setOwn = (patch: Partial<TvSettings["playlist"][number]>) => {
    if (i < 0) return;
    onChange({ ...draft, playlist: draft.playlist.map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  };
  const setOwnToggle = (k: TvLookToggle, v: "" | "on" | "off") => {
    const next = { ...(own?.look ?? {}) };
    if (v === "") delete next[k]; else next[k] = v === "on";
    setOwn({ look: Object.keys(next).length ? next : undefined });
  };
  const pill = (on: boolean) => `rounded-lg border px-2.5 py-1 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 hover:bg-slate-50"}`;
  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center justify-between">
        <div className="font-semibold text-slate-700">แอนิเมชันจอ {deptLabel}</div>
        <button type="button" onClick={onClose} className="text-xs text-slate-500 hover:text-slate-800">ปิดแผง</button>
      </div>
      <div>
        <div className="mb-1 text-xs text-slate-500">หน้าตา (ทุกจอ)</div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={pill(draft.look.theme === "digital")} onClick={() => setLook({ theme: "digital" })}>ดิจิทัลมืด</button>
          <button type="button" className={pill(draft.look.theme === "classic")} onClick={() => setLook({ theme: "classic" })}>ขาวแบบเดิม</button>
        </div>
      </div>
      <div>
        <div className="mb-1 text-xs text-slate-500">ระดับแอนิเมชัน — ค่าหลัก (ทุกจอ)</div>
        <div className="flex flex-wrap gap-1.5">
          {(Object.keys(TV_ANIM_LABEL) as TvAnimMode[]).map((m) => <button key={m} type="button" className={pill(draft.look.mode === m)} onClick={() => setLook({ mode: m })}>{TV_ANIM_LABEL[m]}</button>)}
        </div>
        <div className="mb-1 mt-2 text-xs text-slate-500">ระดับแอนิเมชัน — จอนี้</div>
        <select value={own?.anim ?? ""} onChange={(e) => setOwn({ anim: (e.target.value || undefined) as TvAnimMode | undefined })} className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
          <option value="">ตามค่าหลัก ({TV_ANIM_LABEL[draft.look.mode]})</option>
          {(Object.keys(TV_ANIM_LABEL) as TvAnimMode[]).map((m) => <option key={m} value={m}>{TV_ANIM_LABEL[m]}</option>)}
        </select>
      </div>
      <div>
        <div className="mb-1 flex text-xs text-slate-500"><span className="flex-1">ทีละอย่าง</span><span className="w-12 text-center">ทุกจอ</span><span className="w-24 text-center">จอนี้</span></div>
        <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {TV_LOOK_TOGGLES.map(([k, label]) => {
            const ov = own?.look?.[k];
            return (
              <div key={k} className="flex items-center gap-1 px-2 py-1">
                <span className="min-w-0 flex-1 truncate text-xs" title={label}>{label.split(" (")[0]}</span>
                <span className="w-12 text-center"><input type="checkbox" aria-label={`${label} ทุกจอ`} checked={draft.look[k] === true} onChange={(e) => setLook({ [k]: e.target.checked } as Partial<TvLook>)} /></span>
                <select aria-label={`${label} จอนี้`} value={ov === undefined ? "" : ov ? "on" : "off"} onChange={(e) => setOwnToggle(k, e.target.value as "" | "on" | "off")}
                  className={`w-24 rounded border px-1 py-0.5 text-xs ${ov === undefined ? "border-slate-200 text-slate-500" : "border-blue-400 text-blue-800"}`}>
                  <option value="">ตามทุกจอ</option><option value="on">เปิด</option><option value="off">ปิด</option>
                </select>
              </div>
            );
          })}
        </div>
      </div>
      <TvHeadControls head={draft.head} onChange={(head) => onChange({ ...draft, head })} compact />
      <div className="flex items-center justify-end gap-2">
        {dirty && <span className="mr-auto text-xs text-amber-700">ลองอยู่ ยังไม่บันทึก</span>}
        <button type="button" disabled={!dirty} onClick={onReset} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs disabled:opacity-40">คืนค่า</button>
        <SaveButton onSave={async () => { await onSave(); }} disabled={!dirty} label="บันทึก" />
      </div>
      <div className="text-xs text-slate-400">ค่าชุดเดียวกับหน้า ตั้งค่าทีวี › หน้าตาจอ · บันทึกแล้วย้อนได้จากแจ้งผล</div>
    </div>
  );
}
