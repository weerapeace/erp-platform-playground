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
import { ScrollTabs } from "@/components/scroll-tabs";
import { StepInput } from "@/components/step-input";
import { SearchableSelect, SearchableMultiSelect } from "@/components/searchable-select";
import { Popover } from "@/components/popover";
import { ColorInput } from "@/components/color-picker";
import { LoadingState, ErrorState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { shortcutKey } from "@/lib/shortcut-key";
import { DEPARTMENTS, deptByKey, type DeptKey, type DeptSummary } from "@/lib/dept-status";
import {
  TV_COLS, TV_ROWS, WIDGET_DEFS, WIDGET_TYPES, METRIC_LABEL, COLOR_LABEL,
  DEFAULT_ROW_FIELDS, TV_FONT_SCALE, TV_ROW_SORT_LABEL,
  clampWidget, cleanLayout, findSpot, goalTitle, layoutProblems, newWidgetId, overlaps, templateFor,
  addPage, duplicatePage, layoutPages, movePage, moveWidgetToPage, pageOf, pageWidgets, patchPage, removePage, setRotate, setLayoutHead, headForLayout, tvPageCount, deptCycleSeconds,
  TV_PAGE_TRANSITION_LABEL, TV_PAGE_MIN_SEC, TV_PAGE_MAX_SEC, TV_MAX_PAGES, type TvPage, type TvPageTransition,
  type TvLayout, type TvWidget, type TvWidgetType, type TvMetric, type TvColor,
  type TvFontScale, type TvRowSort,
} from "@/lib/tv-dashboard";
import { ERPDateTime24 } from "@/components/form";
import type { TvBrand, TvFeed } from "@/lib/tv-dashboard-server";
import { TvTopBar } from "./top-bar";
import { TvHeadControls } from "./head-controls";
import { TvStage, TvHeader, TvWidgetBody, TvLookProvider, TvTodayProvider, TvGoalFeedProvider, TvLookStyles, GridLayer, ScanLayer, tickerTextOf, tvPageBg, cellBox, CELL_W, CELL_H, HEAD_H } from "./screen";
import { DEFAULT_TV_HEAD, DEFAULT_TV_LOOK, TV_ANIM_LABEL, TV_LOOK_TOGGLES, lookFlags, mergeLook, type TvAnimMode, type TvHead, type TvLook, type TvLookToggle, type TvSettings } from "@/lib/tv-dashboard";
import { TV_RADIUS_LABEL, TV_EDGE_LABEL, TV_ALIGN_LABEL, TV_BOX_ICONS, type TvRadius, type TvEdge, type TvAlign } from "@/lib/tv-dashboard";
import { TvPopCard, type TvPopItem } from "./overlays";
import { playTvSound } from "./tv-sound";
import { absoluteUrl } from "@/lib/app-url";
import { TvPageLayer } from "./page-layer";
import { TvClockEnvProvider } from "./clock-faces";
import { TvClockSettings } from "./clock-settings";
import { TvGoalSettings, TvGoalEditorProvider } from "./goal-settings";
import type { TvGoalFeed } from "@/lib/tv-goal";
import { DEFAULT_TV_SHIFT, type TvClock } from "@/lib/tv-clock";
import { useT } from "@/components/i18n";
import { TvRowCtxProvider } from "./screen";
import { CalendarAnimSettings, FlipSettings, RowFieldsEditor, type RowKit } from "./row-settings";
import { NEW_LIST_FIELDS, type TvRowPreset } from "@/lib/tv-dashboard";
import { TvCustomThemeEditor } from "./theme-editor";
import { seedOf, themeLabel, type TvCustomTheme, type TvThemeKey } from "@/lib/tv-themes";
import { TV_HO_MAX_COLORS, TV_HO_MAX_REFS, TV_HO_QUICK_COLORS, TV_HO_REF_PX, TV_HO_REFRESH, cleanHandoff, handoffHeader, handoffSpec, type TvHandoff } from "@/lib/tv-handoff";

type Version = { id: string; version: number; layout: TvLayout; published_by: string | null; published_at: string; note: string | null };
type LayoutInfo = { draft: TvLayout | null; published: TvLayout | null; version: number; published_at: string | null; published_by: string | null; versions: Version[];
  /** หน้าจากทุกแผนกที่กล่องดึงข้อมูลได้ (แบบ A 2026-12-20) */
  sourcePages?: { href: string; label: string }[] };
type Drag = { id: string; mode: "move" | "resize"; sx: number; sy: number; orig: TvWidget; cur: TvWidget };

/** เทียบ layout (กล่อง + หน้า + เปิด/ปิดวนหน้า) */
const sig = (l: TvLayout | null | undefined) => JSON.stringify([l?.widgets ?? [], l?.pages ?? null, l?.rotate ?? null, l?.head ?? null]);
const same = (a: TvLayout | null | undefined, b: TvLayout | null | undefined) => sig(a) === sig(b);
const fmtTime = (s: string | null) => (s ? new Date(s).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }) : "-");

export function TvLayoutEditor({ initialDept }: { initialDept: DeptKey }) {
  const toast = useToast();
  const [dept, setDept] = useState<DeptKey>(initialDept);
  const [info, setInfo] = useState<LayoutInfo | null>(null);
  const [summary, setSummary] = useState<DeptSummary | null>(null);
  // กล่องเป้า: ยอดวันนี้ + โพสต์/งานวันนี้ของร่าง → ตัวอย่างตรงกับทีวี (goal-styles)
  const [goalToday, setGoalToday] = useState<TvFeed["today"]>({});
  const [goalFeed, setGoalFeed] = useState<TvGoalFeed | null>(null);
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
  /** หลายหน้า: หน้าที่กำลังแก้ · เล่นทดลองเลื่อนหน้า (เร็ว 5 เท่า) + วินาทีที่เหลือของหน้านี้ · animKey เปลี่ยน = เล่นแอนิเมชันเข้า */
  const [pg, setPg] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [remain, setRemain] = useState(0);
  const [pageAnim, setPageAnim] = useState(false);
  /** แผงขวา "แต่งธีมเอง" · เพิ่งเผยแพร่ (ป้ายสถานะ "เผยแพร่แล้ว" จนกว่าจะแก้ต่อ) */
  const [themePanel, setThemePanel] = useState(false);
  /** แผงขวาตามที่คลิก (เจ้าของเลือก 2026-12-15): คลิกที่ว่าง/แท็บหน้า = "page" · คลิกหัวจอ = "head" · null = ปิด (มือถือ) — PC ไม่มีอะไรเลือก = ตั้งค่าหน้า */
  const [side, setSide] = useState<"page" | "head" | null>(null);
  const t = useT();
  const [justPublished, setJustPublished] = useState(false);
  const dirty = !same(layout, saved);
  useEffect(() => { if (dirty) setJustPublished(false); }, [dirty]);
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
  const mergedLook: TvLook = mergeLook(animDraft?.look ?? lookSet ?? DEFAULT_TV_LOOK, own?.look);
  /** ธีมของจอนี้ = ธีมที่ตั้งเฉพาะแผนก (รายการวน) ถ้ามี · ไม่มี = ธีมทุกแผนก (เหมือน lookForDept ของทีวี) */
  const baseLook: TvLook = own?.theme ? { ...mergedLook, theme: own.theme } : mergedLook;
  const shownLook = { ...lookFlags(baseLook, playAnim ? (own?.anim ?? baseLook.mode) : "off"), frozen: !playAnim };
  /** หัวจอกลาง: ชิ้นที่โชว์ (ร่างค่าตั้ง) + รายชื่อจอในรอบ (จอนี้อยู่ในรอบเสมอ ให้เห็นตำแหน่ง) */
  const globalHead: TvHead = animDraft?.head ?? DEFAULT_TV_HEAD;
  /** ค่าเฉพาะจอนี้ (layout.head) ทับค่ากลาง — แบบเดียวกับทีวี /tv */
  const head: TvHead = headForLayout(globalHead, layout);
  const headDirty = !!tvSet && !!animDraft && JSON.stringify(tvSet.head) !== JSON.stringify(animDraft.head);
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

  /** ค่าเริ่มต้นกล่องนาฬิกาใหม่ — บันทึกจากค่าตั้งที่บันทึกแล้ว (ไม่เอาร่างแอนิเมชันที่ยังไม่กดบันทึกไปด้วย) · audit ที่ API · ย้อนได้ */
  const saveClockDef = async (clockDef: TvClock | null): Promise<boolean> => {
    if (!tvSet) return false;
    const before = tvSet.clockDef ?? null;
    const put = async (v: TvClock | null) => {
      const r = await apiFetch("/api/tv/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: { ...tvSet, clockDef: v } }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error ?? "บันทึกไม่สำเร็จ"); return false; }
      setTvSet(j.settings); setAnimDraft((d) => (d ? { ...d, clockDef: j.settings.clockDef } : j.settings));
      return true;
    };
    if (!(await put(clockDef))) return false;
    toast.undo(clockDef ? "ตั้งเป็นค่าเริ่มต้นของกล่องนาฬิกาใหม่แล้ว" : "ล้างค่าเริ่มต้นกล่องนาฬิกาแล้ว", () => { void put(before); });
    return true;
  };
  /** บันทึกค่าตั้งทีวีบางส่วน (สีประเภทงาน · ชุดหน้าตาแถว) ทันที — ไม่ทับร่างธีม/แอนิเมชันที่ลองอยู่ · audit ที่ API · ย้อนกลับได้ */
  const saveSettingsPart = async (patch: { jobColors?: Record<string, string>; rowPresets?: TvRowPreset[]; head?: TvHead }, msg: string): Promise<boolean> => {
    if (!tvSet) return false;
    const keys = Object.keys(patch) as (keyof typeof patch)[];
    const prev = Object.fromEntries(keys.map((k) => [k, tvSet[k]])) as typeof patch;
    const put = async (p: typeof patch, base: TvSettings) => {
      const r = await apiFetch("/api/tv/admin", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ settings: { ...base, ...p } }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error ?? "บันทึกไม่สำเร็จ"); return null; }
      const s = j.settings as TvSettings;
      setTvSet(s);
      // เฉพาะช่องที่บันทึก — ร่างธีม/แอนิเมชันที่ลองอยู่ไม่ถูกทับ
      setAnimDraft((d) => (d ? { ...d, ...Object.fromEntries(Object.keys(p).map((k) => [k, s[k as keyof typeof p]])) } : s));
      return s;
    };
    const saved = await put(patch, tvSet);
    if (!saved) return false;
    toast.undo(msg, async () => { await put(prev, saved); });
    return true;
  };
  const rowKit: RowKit = {
    jobColors: tvSet?.jobColors, presets: tvSet?.rowPresets, saveSettings: saveSettingsPart,
    jobTypes: [...new Map((summary?.cards ?? []).flatMap((c) => c.rows).filter((r) => r.jobType).map((r) => [r.jobType!.key, r.jobType!])).values()],
  };

  const tryPop = () => {
    const row = summary?.cards.find((c) => c.hasData && c.rows.length)?.rows[0] ?? null;
    setDemoPop({ id: `demo${Date.now()}`, kind: "new", dept, deptLabel: def.label, deptIcon: def.icon, row, text: row ? undefined : "ตัวอย่างจอแจ้งเตือน" });
    playTvSound("new", dept, animDraft?.sound.volume ?? 60);
  };

  // ── โหลด layout + ข้อมูลจริงของแผนก ──
  const load = useCallback(async (d: DeptKey) => {
    setLoadErr(null); setInfo(null); setJustPublished(false);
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
      setGoalToday(feed?.today ?? {}); setGoalFeed(feed?.goal ?? null);
      const start: TvLayout = lj.draft ?? lj.published ?? templateFor(d, sum);
      setInfo(lj as LayoutInfo);
      setLayout(start); setSaved(lj.draft ?? lj.published ?? { widgets: [] });
      setPast([]); setFuture([]); setSel(null); setSide(null); setPg(0); setPlaying(false);
    } catch (e) { setLoadErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(dept); }, [dept, load]);
  // กล่องที่เพิ่งเลือกหน้าจากแผนกอื่น (ยังไม่มีในข้อมูลตัวอย่าง) → ดึงตัวอย่างใหม่พร้อมการ์ดนั้น
  const foreignKey = useMemo(() => {
    if (!summary) return "";
    const have = new Set(summary.cards.flatMap((c) => [c.key, c.href]));
    return [...new Set(layout.widgets.map((w) => w.card ?? "").filter((c) => c && !have.has(c)))].sort().join(",");
  }, [layout, summary]);
  useEffect(() => {
    if (!foreignKey) return;
    let off = false;
    void (async () => {
      const r = await apiFetch(`/api/tv/preview?draft=1&dept=${dept}&extra=${encodeURIComponent(foreignKey)}`, { cache: "no-store" }).catch(() => null);
      const j = r?.ok ? await r.json().catch(() => null) : null;
      const sum = (j?.data as TvFeed | undefined)?.screens.find((s) => s.dept === dept)?.summary ?? null;
      if (!off && sum) setSummary(sum);
    })();
    return () => { off = true; };
  }, [foreignKey, dept]);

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

  const pages = layoutPages(layout);
  const cp = Math.min(pg, pages.length - 1);
  const multiPage = pages.length > 1;
  const shown = pageWidgets(layout, cp);
  const sameWith = (w: Pick<TvWidget, "pg">) => (o: TvWidget) => pageOf(o) === pageOf(w);
  const selected = shown.find((w) => w.id === sel) ?? null;
  const problems = useMemo(() => layoutProblems(layout), [layout]);
  const blocking = problems.filter((p) => p.blocking);

  const patchWidget = useCallback((id: string, patch: Partial<TvWidget>) => {
    commit({ ...layout, widgets: layout.widgets.map((w) => (w.id === id ? clampWidget({ ...w, ...patch }) : w)) });
  }, [commit, layout]);

  /** ย้าย/ปรับขนาดแบบปุ่ม (มือถือ + ลูกศรคีย์บอร์ด) — ชนกล่องอื่น = ไม่ขยับ */
  const nudge = useCallback((id: string, dx: number, dy: number, dw: number, dh: number) => {
    const w = layout.widgets.find((x) => x.id === id);
    if (!w) return;
    const next = clampWidget({ ...w, x: w.x + dx, y: w.y + dy, w: w.w + dw, h: w.h + dh });
    if (layout.widgets.filter(sameWith(w)).some((o) => o.id !== id && overlaps(o, next))) { toast.warning("ชนกล่องอื่น — ย้ายกล่องนั้นออกก่อน"); return; }
    if (next.x === w.x && next.y === w.y && next.w === w.w && next.h === w.h) return;
    commit({ ...layout, widgets: layout.widgets.map((x) => (x.id === id ? next : x)) });
  }, [commit, layout, toast]);

  const addWidget = (type: TvWidgetType) => {
    const d = WIDGET_DEFS[type];
    let size: [number, number] = d.def;
    let spot = findSpot(layout, size[0], size[1], undefined, cp);
    if (!spot) { size = d.min; spot = findSpot(layout, size[0], size[1], undefined, cp); }
    if (!spot) { toast.warning(multiPage ? "หน้านี้เต็มแล้ว — ย่อ/ลบกล่อง หรือเพิ่มหน้าใหม่" : "จอเต็มแล้ว — ย่อหรือลบกล่องอื่นก่อน"); return; }
    const firstCard = summary?.cards.find((c) => c.hasData)?.key ?? null;
    const w: TvWidget = clampWidget({
      id: newWidgetId(), type, x: spot.x, y: spot.y, w: size[0], h: size[1], title: d.label,
      ...(d.data ? { card: firstCard } : {}),
      ...(type === "kpi" ? { metric: "open" as TvMetric, color: "blue" as TvColor } : {}),
      ...(type === "chart" ? { chart: "pie" as const } : {}),
      ...(type === "list" || type === "ready" ? { limit: 6 } : {}),
      // กล่องใหม่ (เจ้าของเลือก 2026-12-15): รายการ = รูป + ชื่องาน ไม่มีรหัส · ปฏิทิน = ไฮไลต์ในช่อง
      ...(type === "list" ? { cols: NEW_LIST_FIELDS } : {}),
      ...(type === "calendar" ? { calMode: "month" as const, calAnim: "glow" as const } : {}),
      ...(type === "text" ? { text: "ข้อความประกาศ" } : {}),
      ...(type === "clock" && tvSet?.clockDef ? { clk: tvSet.clockDef } : {}),
      ...(cp > 0 ? { pg: cp } : {}),
    });
    commit({ ...layout, widgets: [...layout.widgets, w] });
    setSel(w.id);
  };

  const removeWidget = (id: string) => {
    const before = layout;
    const w = layout.widgets.find((x) => x.id === id);
    commit({ ...layout, widgets: layout.widgets.filter((x) => x.id !== id) });
    setSel(null);
    toast.undo(`ลบ "${w?.title || (w ? WIDGET_DEFS[w.type].label : "")}" แล้ว`, () => { setLayout(before); });
  };

  const duplicate = (id: string) => {
    const w = layout.widgets.find((x) => x.id === id);
    if (!w) return;
    const spot = findSpot(layout, w.w, w.h, undefined, pageOf(w));
    if (!spot) { toast.warning("ไม่มีที่ว่างพอสำหรับกล่องขนาดนี้"); return; }
    const c = { ...w, id: newWidgetId(), ...spot };
    commit({ ...layout, widgets: [...layout.widgets, c] });
    setSel(c.id);
  };

  // ── ลากด้วยเมาส์/นิ้ว (PC) ──
  const onPointerDown = (e: React.PointerEvent, w: TvWidget, mode: Drag["mode"]) => {
    if (tvLook || playing) return;
    e.stopPropagation();
    setSel(w.id); setAnimPanel(false); setThemePanel(false);   // คลิกกล่อง = แผงขวาเป็นค่าของกล่องนั้น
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
    if (layout.widgets.filter(sameWith(orig)).some((o) => o.id !== id && overlaps(o, cur))) { toast.warning("วางทับกล่องอื่นไม่ได้ — เด้งกลับที่เดิม"); return; }
    commit({ ...layout, widgets: layout.widgets.map((x) => (x.id === id ? cur : x)) });
  };
  const dragHits = drag ? layout.widgets.filter(sameWith(drag.orig)).some((o) => o.id !== drag.id && overlaps(o, drag.cur)) : false;

  // ── หลายหน้า: เพิ่ม · ทำสำเนา · ลบ (ย้อนได้) · ตั้งชื่อ/วินาที/การเปลี่ยนหน้า · สลับลำดับ · ย้ายกล่อง · เล่นทดลอง ──
  const goPage = (i: number) => { setPlaying(false); setPageAnim(false); setPg(i); setSel(null); };
  /** แผงขวา: ตั้งค่าหน้านี้ / ตั้งค่าหัวจอ (ปิดแผงอื่น) */
  const openSide = (k: "page" | "head") => { if (playing) return; setSel(null); setAnimPanel(false); setThemePanel(false); setSide(k); };
  /** หัวจอ: ตั้งเฉพาะจอนี้ (คัดลอกค่ากลางเป็นจุดเริ่ม) / กลับไปใช้ค่ากลาง — อยู่ในร่างจอ ย้อนได้ (Ctrl+Z + แจ้งผล) */
  const setHeadScope = (own: boolean) => {
    if (own === !!layout.head) return;
    const before = layout;
    commit(setLayoutHead(layout, own ? globalHead : null));
    if (!own) toast.undo(t("กลับไปใช้หัวจอค่ากลางแล้ว (ยังไม่บันทึกร่าง)", "Back to the shared header (draft not saved yet)"), () => { commit(before); });
  };
  const setHead = (h: TvHead) => {
    if (layout.head) commit(setLayoutHead(layout, h));
    else if (animDraft) setAnimDraft({ ...animDraft, head: h });
  };
  const saveHead = () => (animDraft ? saveSettingsPart({ head: animDraft.head }, t("บันทึกหัวจอแล้ว (ทุกจอเปลี่ยนภายใน 1 นาที)", "Header saved (all screens update within 1 minute)")) : Promise.resolve(false));
  const pageAdd = () => {
    const next = addPage(layout);
    if (!next) { toast.warning(`มีได้สูงสุด ${TV_MAX_PAGES} หน้า`); return; }
    commit(next); goPage(layoutPages(next).length - 1);
    if (!multiPage) toast.info("จอนี้มีหลายหน้าแล้ว — ทีวีจะเลื่อนหน้าเองตามวินาทีของแต่ละหน้า แล้วค่อยไปแผนกถัดไป");
  };
  const pageDup = () => {
    const next = duplicatePage(layout, cp);
    if (!next) { toast.warning(`ทำสำเนาไม่ได้ — มีได้สูงสุด ${TV_MAX_PAGES} หน้า / 120 กล่อง`); return; }
    commit(next); goPage(cp + 1);
    toast.undo(`ทำสำเนา "${pages[cp].name}" แล้ว`, () => { commit(layout); goPage(cp); });
  };
  const pageDel = async () => {
    const n = shown.length;
    if (n && !(await askConfirm({ title: `ลบหน้า "${pages[cp].name}"?`, message: `กล่อง ${n} ใบในหน้านี้จะถูกลบด้วย · กดย้อนกลับในแจ้งผลได้ทันที`, confirmText: "ลบหน้า", variant: "danger" }))) return;
    const before = layout;
    const next = removePage(layout, cp);
    if (!next) return;
    commit(next); goPage(Math.max(0, cp - 1));
    toast.undo(`ลบหน้า "${pages[cp].name}" แล้ว`, () => { commit(before); goPage(cp); });
  };
  const pagePatch = (patch: Partial<TvPage>) => commit(patchPage(layout, cp, patch));
  /** "การเปลี่ยนหน้า" (ดีไซน์ = ค่าเดียวทั้งจอ) → ตั้งให้ทุกหน้าของจอนี้พร้อมกัน */
  const pageTransAll = (transition: TvPageTransition) => commit(pages.reduce((l, _, i) => patchPage(l, i, { transition }), layout));
  const pageMove = (dir: -1 | 1) => {
    const to = cp + dir;
    if (to < 0 || to >= pages.length) return;
    commit(movePage(layout, cp, to)); goPage(to);
  };
  const widgetToPage = (id: string, to: number) => {
    const next = moveWidgetToPage(layout, id, to);
    if (!next) { toast.warning(`"${pages[to]?.name}" ไม่มีที่ว่างพอ — ย่อหรือลบกล่องในหน้านั้นก่อน`); return; }
    const before = layout;
    commit(next); setSel(null);
    toast.undo(`ย้ายกล่องไป "${pages[to].name}" แล้ว`, () => { commit(before); });
  };
  // เล่นทดลอง: เร็ว 5 เท่า (15 วิ = 3 วิ) · วนทุกหน้าของจอนี้จนกดหยุด
  useEffect(() => {
    if (!playing) return;
    const t = setTimeout(() => {
      if (remain > 1) { setRemain(remain - 1); return; }
      const n = (cp + 1) % pages.length;
      setPageAnim(true); setPg(n); setRemain(pages[n].seconds);
    }, 200);
    return () => clearTimeout(t);
  }, [playing, remain, cp, pages]);
  const togglePlay = () => {
    if (playing) { setPlaying(false); return; }
    setSel(null); setAnimPanel(false); setRemain(pages[cp].seconds); setPlaying(true);
  };

  // ── คีย์ลัด ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable]")) return;
      const k = shortcutKey(e).toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === "y") { e.preventDefault(); redo(); return; }
      if (!sel) { if (e.key === "Escape" && side) setSide(null); return; }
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
    await load(dept);
    setJustPublished(true);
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

  /** คัดลอกกล่องนี้ (พร้อมค่าตั้งทั้งหมด) ไปร่างของจออื่น — วางที่ว่างแรก · ทีวีจอนั้นยังไม่เปลี่ยนจนกว่าจะเผยแพร่ · ย้อนได้ */
  const copyWidgetTo = async (to: DeptKey) => {
    const w = layout.widgets.find((x) => x.id === sel);
    if (!w) return;
    const toLabel = deptByKey(to)?.label ?? to;
    setBusy(true);
    try {
      const r = await apiFetch(`/api/tv/layouts/${to}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error ?? "โหลดจอปลายทางไม่สำเร็จ"); return; }
      const base: TvLayout = cleanLayout(j.draft ?? j.published ?? templateFor(to, null));
      const d = WIDGET_DEFS[w.type];
      let size: [number, number] = [w.w, w.h];
      let spot = findSpot(base, size[0], size[1]);
      if (!spot) { size = d.min; spot = findSpot(base, size[0], size[1]); }
      if (!spot) { toast.warning(`จอ "${toLabel}" ไม่มีที่ว่างพอ — ย่อหรือลบกล่องในจอนั้นก่อน`); return; }
      const copy = clampWidget({ ...w, id: newWidgetId(), x: spot.x, y: spot.y, w: size[0], h: size[1] });
      delete copy.pg;   // ลงหน้า 1 ของจอปลายทาง
      const pr = await apiFetch(`/api/tv/layouts/${to}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layout: { ...base, widgets: [...base.widgets, copy] } }) });
      const pj = await pr.json().catch(() => ({}));
      if (!pr.ok) { toast.error(pj.error ?? "คัดลอกไม่สำเร็จ"); return; }
      const sameCard = !d.data || !w.card;
      toast.undo(`คัดลอกไปร่างจอ "${toLabel}" แล้ว${size[0] !== w.w || size[1] !== w.h ? " (ย่อให้พอดีที่ว่าง)" : ""}${sameCard ? "" : " · ถ้าจอนั้นไม่มีหน้าข้อมูลเดียวกัน ให้เปิดจอนั้นแล้วเลือกข้อมูลใหม่"} — กดเผยแพร่ที่จอนั้นเพื่อขึ้นทีวี`, async () => {
        await apiFetch(`/api/tv/layouts/${to}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ layout: base }) });
      });
    } finally { setBusy(false); }
  };

  /** แม่แบบ: หน้าเดียว = แทนทั้งจอ (แบบเดิม) · หลายหน้า = แทนเฉพาะหน้าที่เปิดอยู่ */
  const useTemplate = () => {
    const t = templateFor(dept, summary).widgets.map((w) => ({ ...w, id: newWidgetId(), ...(cp > 0 ? { pg: cp } : {}) }));
    commit({ ...layout, widgets: [...layout.widgets.filter((w) => pageOf(w) !== cp), ...t] });
    setSel(null);
    toast.undo(multiPage ? `ใส่แม่แบบตั้งต้นใน "${pages[cp].name}" แล้ว (ยังไม่บันทึก)` : "ใส่แม่แบบตั้งต้นแล้ว (ยังไม่บันทึก)", () => undo());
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

  // ── ป้ายสถานะ (ตามดีไซน์: ไม่มีการแก้ไข · มีการแก้ · บันทึกร่างแล้ว · เผยแพร่แล้ว) ──
  const st: "dirty" | "saved" | "published" | "clean" = dirty ? "dirty" : justPublished ? "published" : draftDiffersFromTv ? "saved" : "clean";
  const statusText = { dirty: "มีการแก้ · ยังไม่บันทึก", saved: "บันทึกร่างแล้ว · ยังไม่เผยแพร่", published: "เผยแพร่แล้ว · ทีวีเปลี่ยนใน 1 นาที", clean: "ไม่มีการแก้ไข" }[st];
  const statusCls = { dirty: "bg-[#FEF3C7] text-[#92400E]", saved: "bg-[#DBEAFE] text-[#1E40AF]", published: "bg-[#DCFCE7] text-[#166534]", clean: "bg-[#F3F4F6] text-[#4B5563]" }[st];
  const statusTitle = info.version ? `ทีวีใช้เวอร์ชัน ${info.version} · เผยแพร่ ${fmtTime(info.published_at)}` : "ยังไม่เคยเผยแพร่ (ทีวีใช้แม่แบบ)";
  const canPublish = !busy && !blocking.length && (dirty || draftDiffersFromTv || info.version === 0);

  // ── ธีมของจอนี้ (ชุดธีมกลาง lib/tv-themes · ตั้งต่อแผนกในรายการวน หรือ "ทุกแผนก") ──
  const allTheme = !own?.theme;
  const curTheme: TvThemeKey = own?.theme ?? animDraft?.look.theme ?? lookSet?.theme ?? "digital";
  const setOwnTheme = (k: TvThemeKey | undefined) => {
    if (!animDraft) return;
    setAnimDraft({ ...animDraft, playlist: animDraft.playlist.map((p) => {
      if (p.dept !== dept) return p;
      const n = { ...p }; if (k) n.theme = k; else delete n.theme; return n;
    }) });
  };
  const pickTheme = (k: TvThemeKey) => {
    if (!animDraft) return;
    if (allTheme) setAnimDraft({ ...animDraft, look: { ...animDraft.look, theme: k } });
    else setOwnTheme(k);
  };
  const toggleAllTheme = () => {
    if (!animDraft || !own) return;
    if (allTheme) setOwnTheme(animDraft.look.theme);
    else setAnimDraft({ ...animDraft, look: { ...animDraft.look, theme: own.theme ?? animDraft.look.theme }, playlist: animDraft.playlist.map((p) => { if (p.dept !== dept) return p; const n = { ...p }; delete n.theme; return n; }) });
  };
  const openThemePanel = () => { setThemePanel(true); setAnimPanel(false); setSel(null); };
  /** มือถือ: แผ่นเลื่อนขึ้นเปิดเมื่อมีอะไรถูกเลือก (กล่อง · หัวจอ · ที่ว่าง/แท็บหน้า · ธีม · แอนิเมชัน) */
  const panelOpen = !!selected || animPanel || themePanel || side !== null;
  const sideNow: "page" | "head" = side ?? "page";

  const extraMenu = [
    { label: tvLook ? "กลับโหมดจัดวาง" : "ดูแบบทีวี (ซ่อนเส้นช่อง)", icon: "i:device-tv", onClick: () => setTvLook((v) => !v) },
    { label: "ตั้งค่าแอนิเมชันจอนี้", icon: "i:adjustments", onClick: () => { setAnimPanel(true); setThemePanel(false); setSel(null); setPlayAnim(true); } },
    { label: t("ตั้งค่าหัวจอ", "Header settings"), icon: "i:device-desktop", onClick: () => openSide("head") },
    { label: "ลองจอเด้ง", icon: "i:bell", onClick: tryPop },
    { label: `ประวัติเวอร์ชัน (${info.versions.length})`, icon: "i:history", onClick: () => setShowVersions((v) => !v) },
    { label: "ทำซ้ำ (Ctrl+Shift+Z)", icon: "i:arrow-forward-up", onClick: redo },
    { label: "ใช้แม่แบบตั้งต้น", icon: "i:refresh", onClick: useTemplate },
    ...DEPARTMENTS.filter((d) => d.key !== dept).map((d) => ({ label: `คัดลอกจาก "${d.label}"`, icon: "i:copy", onClick: () => void copyFrom(d.key) })),
    { label: "ทิ้งร่าง (กลับเป็นแบบที่ทีวีเห็น)", icon: "i:trash", onClick: () => void discard(), danger: true },
  ];

  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5E7EB] bg-[#F6F7F9] text-[#111827] max-lg:pb-[72px]">
      {/* ── แถบบน (ดีไซน์: ชื่อ + แท็บแผนก | สถานะ · ย้อนกลับ · ของกลางที่ใช้ · ดูแอนิเมชัน · บันทึกร่าง · เผยแพร่ขึ้นทีวี) ── */}
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 border-b border-[#E5E7EB] bg-white px-4 py-3 lg:min-h-16 lg:px-6">
        <div className="flex min-w-0 items-center gap-5 max-lg:w-full">
          <h1 className="m-0 shrink-0 text-lg font-semibold">จัดจอทีวี</h1>
          <span title={statusTitle} className={`rounded-full px-2.5 py-1 text-xs lg:hidden ${statusCls}`}>{statusText}</span>
          <div className="ml-auto flex items-center gap-2 lg:hidden">
            <IconBtn icon="i:arrow-back-up" label="ย้อนกลับ (Ctrl+Z)" onClick={undo} disabled={!past.length} />
            <button type="button" onClick={() => void publish()} disabled={!canPublish} className="h-10 rounded-[10px] bg-[#2563EB] px-4 text-sm font-semibold text-white disabled:opacity-40">เผยแพร่</button>
          </div>
          <div className="min-w-0 max-lg:hidden">
            <ScrollTabs ariaLabel="เลือกจอแผนก" activeKey={dept} onChange={(k) => void switchDept(k as DeptKey)} items={DEPARTMENTS.map((d) => ({ key: d.key, label: d.label }))} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 max-lg:hidden">
          <span title={statusTitle} className={`rounded-full px-3 py-1.5 text-[13px] ${statusCls}`}>{statusText}</span>
          <IconBtn icon="i:arrow-back-up" label="ย้อนกลับ (Ctrl+Z)" onClick={undo} disabled={!past.length} />
          <SharedPartsButton />
          <button type="button" onClick={() => setPlayAnim((v) => !v)} title="ให้จอขยับเหมือนทีวีจริง (ยังลากวางได้)"
            className={`h-10 rounded-[10px] border px-3.5 text-sm ${playAnim ? "border-[#2563EB] bg-[#EFF6FF] font-semibold text-[#1D4ED8]" : "border-[#E5E7EB] bg-white text-[#374151]"}`}>
            {playAnim ? "หยุดแอนิเมชัน" : "ดูแอนิเมชัน"}
          </button>
          <Menu label="เพิ่มเติม" icon="i:settings" items={extraMenu} />
          <SaveButton onSave={async () => { await saveDraft(); }} disabled={!dirty || busy} label="บันทึกร่าง" variant="subtle" noIcon className="h-10 rounded-[10px] px-3.5" />
          <button type="button" onClick={() => void publish()} disabled={!canPublish} className="h-10 rounded-[10px] bg-[#2563EB] px-[18px] text-sm font-semibold text-white disabled:opacity-40">
            เผยแพร่ขึ้นทีวี
          </button>
        </div>
        <div className="w-full lg:hidden">
          <ScrollTabs ariaLabel="เลือกจอแผนก" activeKey={dept} onChange={(k) => void switchDept(k as DeptKey)} items={DEPARTMENTS.map((d) => ({ key: d.key, label: d.label }))} />
        </div>
      </div>

      {showVersions && (
        <div className="border-b border-[#E5E7EB] bg-white p-3">
          <div className="mb-2 flex items-center text-sm font-semibold text-slate-700">เวอร์ชันที่เคยเผยแพร่ (20 ล่าสุด)
            <button type="button" onClick={() => setShowVersions(false)} aria-label="ปิดประวัติ" className="ml-auto rounded-lg p-1 text-slate-500 hover:bg-slate-100"><Icon value="i:x" size={16} /></button>
          </div>
          {!info.versions.length && <div className="text-sm text-slate-500">ยังไม่เคยเผยแพร่จอนี้</div>}
          <div className="divide-y divide-slate-100">
            {info.versions.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="font-semibold">v{v.version}</span>
                <span className="text-slate-500">{fmtTime(v.published_at)} · {v.published_by ?? "-"}</span>
                <span className="text-slate-600">{v.note ?? ""}</span>
                <span className="text-xs text-slate-400">{tvPageCount(v.layout) > 1 ? `${layoutPages(v.layout).length} หน้า · ` : ""}{v.layout.widgets.length} กล่อง</span>
                {v.version === info.version
                  ? <span className="ml-auto rounded-full bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">ทีวีใช้อยู่</span>
                  : <button type="button" disabled={busy} onClick={() => void rollback(v)} className="ml-auto rounded-lg border border-slate-300 px-2.5 py-1 text-xs">ย้อนกลับไปแบบนี้</button>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="lg:flex lg:min-h-[760px]">
        {/* ── ซ้าย: เพิ่มกล่อง (PC) ── */}
        {!tvLook && (
          <div className="flex w-[220px] flex-none flex-col gap-3 border-r border-[#E5E7EB] bg-white px-4 py-5 max-lg:hidden">
            <div className="text-[13px] font-semibold text-[#6B7280]">เพิ่มกล่อง · กดแล้วขึ้นบนจอ</div>
            <div className="flex flex-col gap-1.5">
              {WIDGET_TYPES.map((t) => (
                <button key={t} type="button" onClick={() => addWidget(t)} className="flex items-center gap-2.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-2.5 text-left text-sm text-[#111827] hover:border-[#93C5FD] hover:bg-[#F8FBFF]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]"><Icon value={WIDGET_DEFS[t].icon} size={16} /></span>
                  <span className="truncate">{WIDGET_DEFS[t].label}</span>
                </button>
              ))}
            </div>
            <div className="mt-auto rounded-[10px] bg-[#F9FAFB] p-3 text-[13px] leading-relaxed text-[#6B7280]">{t("คลิกกล่องบนจอเพื่อตั้งค่า · คลิกหัวจอ = ตั้งค่าหัวจอ · คลิกที่ว่าง = ตั้งค่าหน้า", "Click a box to set it up · header = header settings · empty space = page settings")}<br />ลากกล่องเพื่อย้าย · ลากจุดน้ำเงินมุมขวาล่างเพื่อปรับขนาด หรือใช้ปุ่มลูกศรในแท็บ ตำแหน่ง</div>
          </div>
        )}

        {/* ── กลาง: จอ ── */}
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-3 lg:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#6B7280]">
            <span className="flex items-center gap-3"><span>จอแผนก{def.label} · {TV_COLS}×{TV_ROWS} ช่อง</span></span>
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="whitespace-nowrap text-[#374151]">ธีม</span>
              <div className="flex max-w-[300px] gap-1.5 overflow-x-auto p-0.5">
                {THEME_DOTS.map((k) => {
                  const seed = seedOf(k, animDraft?.look.custom);
                  const on = k === curTheme;
                  return (
                    <button key={k} type="button" onClick={() => pickTheme(k)} disabled={!animDraft} aria-label={themeLabel(k)} title={themeLabel(k)} aria-pressed={on}
                      className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-clip-padding p-0"
                      style={{ background: seed.bg, border: on ? "3px solid #2563EB" : "1px solid #D1D5DB" }}>
                      <span className="block h-2.5 w-2.5 rounded-full" style={{ background: seed.accent }} />
                    </button>
                  );
                })}
              </div>
              <button type="button" onClick={toggleAllTheme} disabled={!animDraft || !own} title={allTheme ? "ทุกแผนกใช้ธีมนี้ · กดเพื่อตั้งธีมเฉพาะจอนี้" : "ธีมนี้ใช้เฉพาะจอนี้ · กดเพื่อใช้กับทุกแผนก"}
                className={`h-7 rounded-lg border px-2.5 text-xs ${allTheme ? "border-[#2563EB] bg-[#EFF6FF] font-semibold text-[#1D4ED8]" : "border-[#E5E7EB] bg-white text-[#374151]"}`}>ทุกแผนก</button>
              <button type="button" onClick={openThemePanel} disabled={!animDraft} className="h-7 rounded-lg border border-dashed border-[#93C5FD] bg-[#F8FBFF] px-2.5 text-xs text-[#1D4ED8]">+ แต่งธีมเอง</button>
            </span>
          </div>
          {animDirty && (
            <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-[#FEF3C7] px-3 py-2 text-[13px] text-[#92400E]">
              ธีม/แอนิเมชันที่ลองอยู่ยังไม่บันทึก — บันทึกแล้วทีวีเปลี่ยนภายใน 1 นาที (ไม่ต้องกดเผยแพร่)
              <span className="ml-auto flex gap-2">
                <button type="button" onClick={() => setAnimDraft(tvSet)} className="h-8 rounded-lg border border-[#E5E7EB] bg-white px-3 text-[13px] text-[#374151]">คืนค่า</button>
                <SaveButton onSave={async () => { await saveAnim(); }} label="บันทึกธีม" shortcut={false} />
              </span>
            </div>
          )}

          <PageBar pages={pages} cp={cp} counts={pages.map((_, i) => pageWidgets(layout, i).length)} rotate={layout.rotate !== false}
            playing={playing} remain={remain} playlistSec={own?.seconds ?? 30} cycleSec={deptCycleSeconds(layout, own?.seconds ?? 30)}
            onPick={goPage} onAdd={pageAdd} onPlay={togglePlay} onOpen={() => openSide("page")} pageOpen={!selected && !animPanel && !themePanel && side === "page"}>
            <div className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-slate-900" onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => setDrag(null)}>
              <TvStage onScale={setScale}>
                <TvClockEnvProvider value={{ shift: animDraft?.shift ?? DEFAULT_TV_SHIFT, logo: brand?.logo ?? null }}>
                <TvLookProvider look={shownLook}>
                <TvRowCtxProvider value={{ jobColors: animDraft?.jobColors ?? tvSet?.jobColors }}>
                <TvTodayProvider value={goalToday}><TvGoalFeedProvider value={goalFeed}>
                <div className="absolute inset-0 overflow-hidden" style={{ background: tvPageBg(shownLook) }} onPointerDown={() => { if (!tvLook) openSide("page"); }}>
                  <TvLookStyles />
                  {shownLook.grid && <GridLayer />}
                  {/* คลิกหัวจอ = แผงขวา "ตั้งค่าหัวจอ" (เจ้าของเลือก 2026-12-15) */}
                  <div className={tvLook ? "" : "cursor-pointer"} title={tvLook ? undefined : t("คลิกเพื่อตั้งค่าหัวจอ", "Click to set up the header")}
                    onPointerDown={(e) => { if (tvLook) return; e.stopPropagation(); openSide("head"); }}>
                  {head.on ? (
                    <TvTopBar look={shownLook} head={head} brand={brand} now={now} cur={{ dept, label: def.label, icon: def.icon }}
                      screens={rotation} nextIn={multiPage ? (playing ? remain : pages[cp].seconds) : own?.seconds ?? 30} updatedAt={summary?.generatedAt}
                      page={multiPage ? { at: cp + 1, total: pages.length, name: pages[cp].name } : null} nextLabel={multiPage && cp + 1 < pages.length ? pages[cp + 1].name : null}
                      ticker={shownLook.ticker ? tickerTextOf(summary) : null} qr={shownLook.qr ? absoluteUrl(`/status/${dept}`) : null} />
                  ) : (
                    <TvHeader title={def.label} icon={def.icon} updatedAt={summary?.generatedAt} now={now}
                      ticker={shownLook.ticker ? tickerTextOf(summary) : null} qr={shownLook.qr ? absoluteUrl(`/status/${dept}`) : null} />
                  )}
                  {!tvLook && side === "head" && !selected && !animPanel && !themePanel && (
                    <div className="pointer-events-none absolute inset-x-0 top-0 outline outline-[8px] -outline-offset-[8px] outline-blue-500" style={{ height: HEAD_H, zIndex: 6 }} />
                  )}
                  </div>
                  {!tvLook && !playAnim && !playing && <GridLines />}
                  <TvPageLayer pageKey={`${dept}|${cp}`} transition={pages[cp].transition} animate={playing && pageAnim}>
                  {shown.map((w) => {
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
                  {!shown.length && (
                    <div className="absolute inset-0 flex items-center justify-center text-slate-500" style={{ top: HEAD_H, fontSize: 40 }}>{multiPage ? `"${pages[cp].name}" ยังว่าง — กดกล่องทางซ้ายเพื่อเพิ่ม` : "จอว่าง — กดกล่องทางซ้ายเพื่อเพิ่ม หรือ เพิ่มเติม › ใช้แม่แบบตั้งต้น"}</div>
                  )}
                  </TvPageLayer>
                  {shownLook.scan && <ScanLayer />}
                  {demoPop && (
                    <div onPointerDown={(e) => { e.stopPropagation(); setDemoPop(null); }}>
                      <TvPopCard item={demoPop} look={shownLook} qrUrl={shownLook.qr && demoPop.row?.href ? absoluteUrl(demoPop.row.href) : null} />
                    </div>
                  )}
                </div>
                </TvGoalFeedProvider></TvTodayProvider>
                </TvRowCtxProvider>
                </TvLookProvider>
                </TvClockEnvProvider>
              </TvStage>
            </div>
          </PageBar>

          <div className="text-xs text-[#6B7280]">กล่องในจอ {shown.length} กล่อง · ลากกล่องเพื่อย้าย · ลากมุมเพื่อปรับขนาด · ลูกศร = ย้าย · Shift+ลูกศร = ขยาย/ย่อ · Delete = ลบ</div>

          {/* มือถือ: เพิ่มกล่อง (แถวเลื่อนแนวนอน) */}
          {!tvLook && (
            <div className="lg:hidden">
              <div className="mb-1.5 text-[13px] text-[#6B7280]">เพิ่มกล่อง</div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {WIDGET_TYPES.map((t) => (
                  <button key={t} type="button" onClick={() => addWidget(t)} className="h-10 flex-none whitespace-nowrap rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827]">+ {WIDGET_DEFS[t].label}</button>
                ))}
              </div>
              {!panelOpen && <div className="py-6 text-center text-[13px] leading-relaxed text-[#6B7280]">{t("แตะกล่อง · หัวจอ · ที่ว่าง หรือแท็บหน้า เพื่อตั้งค่า", "Tap a box, the header, empty space or a page tab to set it up")}<br />{t("แผงตั้งค่าจะเลื่อนขึ้นจากด้านล่าง", "Settings slide up from the bottom")}</div>}
            </div>
          )}

          {/* ปัญหา */}
          {problems.length > 0 && !tvLook && (
            <div className="space-y-1">
              {problems.map((p, i) => (
                <button key={i} type="button" onClick={() => { const w = layout.widgets.find((x) => x.id === p.id); if (w && pageOf(w) !== cp) goPage(pageOf(w)); setSel(p.id); }} className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${p.blocking ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>
                  <Icon value="i:alert-triangle" size={16} className="shrink-0" />{p.msg}{p.blocking && <span className="ml-auto text-xs">ต้องแก้ก่อนบันทึก</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* ── ขวา: แผงตั้งค่า — PC: คอลัมน์ 340px · มือถือ: แผ่นเลื่อนขึ้นจากล่าง ── */}
        {!tvLook && (
          <div className={`flex w-full flex-col gap-4 bg-white p-5 lg:sticky lg:top-0 lg:max-h-screen lg:w-[340px] lg:flex-none lg:self-start lg:overflow-y-auto lg:border-l lg:border-[#E5E7EB] ${
            panelOpen ? "max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[65vh] max-lg:overflow-y-auto max-lg:rounded-t-2xl max-lg:shadow-[0_-8px_30px_rgba(0,0,0,0.18)]" : "max-lg:hidden"} lg:min-h-[760px]`}>
            {panelOpen && <div className="mx-auto -mb-2 h-1.5 w-10 rounded-full bg-slate-300 lg:hidden" />}
            {themePanel && animDraft ? (
              <ThemePanel value={animDraft.look.custom} selected={curTheme === "custom"} dirty={animDirty}
                onChange={(custom) => { setAnimDraft({ ...animDraft, look: { ...animDraft.look, custom } }); if (curTheme !== "custom") pickTheme("custom"); }}
                onReset={() => setAnimDraft(tvSet)} onSave={saveAnim} onClose={() => setThemePanel(false)} />
            ) : animPanel ? (
              <AnimPanel dept={dept} deptLabel={def.label} draft={animDraft} dirty={animDirty} onChange={setAnimDraft}
                onReset={() => setAnimDraft(tvSet)} onSave={saveAnim} onClose={() => setAnimPanel(false)} />
            ) : !selected && sideNow === "head" ? (
              <HeadPanel head={head} own={!!layout.head} deptLabel={def.label} ready={!!animDraft} dirty={headDirty}
                onChange={setHead} onScope={setHeadScope} onReset={() => { if (animDraft && tvSet) setAnimDraft({ ...animDraft, head: tvSet.head }); }}
                onSave={saveHead} onClose={() => setSide(null)} />
            ) : !selected ? (
              <PagePanel pages={pages} cp={cp} widgets={shown} rotate={layout.rotate !== false} playing={playing}
                playlistSec={own?.seconds ?? 30} cycleSec={deptCycleSeconds(layout, own?.seconds ?? 30)}
                onPatch={pagePatch} onTransAll={pageTransAll} onRotate={(on) => commit(setRotate(layout, on))}
                onDup={pageDup} onDel={() => void pageDel()} onMove={pageMove}
                onPickBox={(id) => { setSel(id); setSide("page"); }} onClose={() => setSide(null)} />
            ) : (
              <TvGoalEditorProvider value={goalFeed}><WidgetPanel onBack={() => { setSel(null); setSide("page"); }} key={selected.id} kit={rowKit} w={selected} dept={dept} deptLabel={def.label} cards={cards} sourcePages={info.sourcePages ?? []} summary={summary} layout={layout}
                onPatch={(p) => patchWidget(selected.id, p)} onNudge={(dx, dy, dw, dh) => nudge(selected.id, dx, dy, dw, dh)}
                onRemove={() => removeWidget(selected.id)} onDuplicate={() => duplicate(selected.id)}
                pages={pages} onMovePage={(to) => widgetToPage(selected.id, to)}
                onCopyTo={(d) => void copyWidgetTo(d)} onClose={() => setSel(null)}
                clock={{ shift: animDraft?.shift ?? null, clockDef: tvSet?.clockDef ?? null, saveDef: tvSet ? saveClockDef : undefined }} /></TvGoalEditorProvider>
            )}
          </div>
        )}
      </div>

      {/* มือถือ: แถบล่าง บันทึกร่าง · เผยแพร่ขึ้นทีวี */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-[#E5E7EB] bg-white p-3 lg:hidden">
        <SaveButton onSave={async () => { await saveDraft(); }} disabled={!dirty || busy} label="บันทึกร่าง" variant="subtle" noIcon shortcut={false} className="h-12 flex-1 rounded-[10px]" />
        <button type="button" onClick={() => void publish()} disabled={!canPublish} className="h-12 flex-1 rounded-[10px] bg-[#2563EB] text-sm font-semibold text-white disabled:opacity-40">เผยแพร่ขึ้นทีวี</button>
      </div>
    </div>
  );
}

/** ลำดับจุดธีมตามดีไซน์: ขาวสะอาด · มินิมอล · มืดทันสมัย · แฟนตาซี · นีออน · หนัง · วินเทจ · พิกซี่ · อวกาศ · แร็กนาร็อก · ธีมแต่งเอง */
const THEME_DOTS: TvThemeKey[] = ["classic", "minimal", "digital", "fantasy", "neon", "leather", "vintage", "pixie", "space", "ragnarok", "custom"];

/** ปุ่ม "ของกลางที่ใช้" — รายชื่อชิ้นส่วนกลางที่หน้านี้ประกอบขึ้นมา (ทะเบียนเต็ม = /admin/plugins) */
const SHARED_PARTS: [string, string][] = [
  ["ScrollTabs", "แท็บแผนก · แท็บหน้า · แท็บตั้งค่ากล่อง"],
  ["StepInput", "วินาทีต่อหน้า · ขนาดกล่อง"],
  ["SearchableSelect", "เลือกข้อมูล · ไอคอน · กรองหลายตัว"],
  ["Popover", "เมนูเพิ่มเติม · คัดลอกไปจออื่น"],
  ["ColorInput", "สีพื้น/ตัวหนังสือกล่อง · สีธีม (ส่งต่อ)"],
  ["SaveButton", "บันทึกร่าง · บันทึกธีม (Ctrl+S)"],
  ["Toast", "แจ้งผล + ปุ่มย้อนกลับ"],
  ["askConfirm / askText", "ยืนยันลบหน้า · เผยแพร่ · ย้อนเวอร์ชัน"],
  ["ชุดธีมกลาง (lib/tv-themes)", "จุดธีม · แต่งธีมเอง"],
];
function SharedPartsButton() {
  return (
    <Popover align="right" panelClassName="w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl"
      trigger={(toggle) => (
        <button type="button" onClick={toggle} className="h-10 rounded-[10px] border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 text-sm text-[#166534]">ของกลางที่ใช้</button>
      )}>
      {() => (
        <div className="space-y-2 text-sm">
          <div className="font-semibold text-slate-800">ของกลางที่หน้านี้ใช้</div>
          <div className="divide-y divide-slate-100">
            {SHARED_PARTS.map(([n, use]) => (
              <div key={n} className="py-1.5"><div className="font-medium text-slate-700">{n}</div><div className="text-xs text-slate-500">{use}</div></div>
            ))}
          </div>
          <a href="/admin/plugins" className="block text-xs text-blue-700 underline">ดูทะเบียนของกลางทั้งหมด</a>
        </div>
      )}
    </Popover>
  );
}

/** แผงขวา "แต่งธีมเอง" — ใช้ตัวแต่งธีมกลาง (theme-editor) · ค่าเดียวกับหน้า ตั้งค่าทีวี › หน้าตาจอ */
function ThemePanel({ value, selected, dirty, onChange, onReset, onSave, onClose }: {
  value: TvCustomTheme; selected: boolean; dirty: boolean;
  onChange: (t: TvCustomTheme) => void; onReset: () => void; onSave: () => Promise<boolean>; onClose: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex items-start justify-between">
        <div><div className="text-xs text-[#6B7280]">แต่งธีมจอ · เห็นผลบนจอทันที</div><div className="text-base font-semibold">ธีมของเรา</div></div>
        <button type="button" aria-label="ปิดแผงแต่งธีม" onClick={onClose} className="h-8 w-8 rounded-lg bg-[#F3F4F6] text-base text-[#4B5563]">×</button>
      </div>
      {!selected && <div className="rounded-[10px] bg-[#F9FAFB] px-3 py-2 text-xs text-[#4B5563]">แก้ค่าแล้วจอนี้จะเปลี่ยนเป็น &quot;ธีมแต่งเอง&quot; ทันที</div>}
      <TvCustomThemeEditor value={value} onChange={onChange} />
      <div className="mt-auto flex items-center justify-end gap-2">
        {dirty && <span className="mr-auto text-xs text-amber-700">ลองอยู่ ยังไม่บันทึก</span>}
        <button type="button" disabled={!dirty} onClick={onReset} className="h-10 rounded-[10px] border border-[#E5E7EB] px-3 text-sm disabled:opacity-40">คืนค่า</button>
        <SaveButton onSave={async () => { await onSave(); }} disabled={!dirty} label="บันทึกธีม" shortcut={false} />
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

function Menu({ label, icon, items, up }: { label: string; icon: string; up?: boolean; items: { label: string; icon: string; onClick: () => void; danger?: boolean }[] }) {
  void up;   // Popover เลือกขึ้น/ลงเองตามที่ว่างของจอ
  return (
    <Popover align="right" panelClassName="w-64 rounded-xl border border-slate-200 bg-white p-1 shadow-xl"
      trigger={(toggle) => (
        <button type="button" onClick={toggle} className="h-10 rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 text-sm text-[#374151]">
          <Icon value={icon} size={16} className="mr-1" />{label}
        </button>
      )}>
      {(close) => items.map((it, i) => (
        <button key={i} type="button" onClick={() => { close(); it.onClick(); }} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-slate-50 ${it.danger ? "text-red-700" : ""}`}>
          <Icon value={it.icon} size={16} />{it.label}
        </button>
      ))}
    </Popover>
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

/** แผงตั้งค่ากล่องที่เลือก (เจ้าของเลือก 2026-12-08 ข้อ 1-5,7)
 *  ข้อมูล · แสดงอะไร (ช่องในแถว + เรียง + กรองหลายสถานะ/แบรนด์) · เป้า · หน้าตา (ขนาดตัวอักษร/สี) · ตำแหน่ง/ขนาด (ปุ่ม + พิมพ์เลข) · คัดลอกไปจออื่น */
function WidgetPanel({ kit, w, dept, deptLabel, layout, cards, sourcePages, summary, onPatch, onNudge, onRemove, onDuplicate, onCopyTo, onClose, onBack, pages, onMovePage, clock }: {
  /** "← กลับไปตั้งค่าหน้า" */
  onBack: () => void;
  /** กล่องนาฬิกา: เวลางานกลาง + ค่าเริ่มต้นกล่องใหม่ (clock-settings.tsx) */
  clock: { shift: TvSettings["shift"] | null; clockDef: TvClock | null; saveDef?: (c: TvClock | null) => Promise<boolean> };
  /** แถวรายการ: สีประเภทงาน + ชุดหน้าตาแถว (ค่าตั้งทีวี) */
  kit: RowKit;
  /** หลายหน้า: ย้ายกล่องไปหน้าอื่น */
  pages: TvPage[]; onMovePage: (pg: number) => void;
  /** แท็บส่งต่อ: ชื่อแผนก + ทั้งจอ (ปุ่ม คัดลอกทั้งจอ) */
  deptLabel: string; layout: TvLayout;
  w: TvWidget; dept: DeptKey; cards: { key: string; label: string; counts: { key: string; label: string }[] }[]; summary: DeptSummary | null;
  /** หน้าจากทุกแผนก (เลือกข้ามแผนกได้) */
  sourcePages: { href: string; label: string }[];
  onPatch: (p: Partial<TvWidget>) => void; onNudge: (dx: number, dy: number, dw: number, dh: number) => void; onRemove: () => void; onDuplicate: () => void;
  onCopyTo: (d: DeptKey) => void; onClose: () => void;
}) {
  const d = WIDGET_DEFS[w.type];
  const t = useT();
  // การ์ดที่โหลดมาจากแผนกอื่น (section แผนกอื่น) → โชว์ในกลุ่ม "แผนกอื่น" ของตัวเลือก ไม่ซ้ำกับหน้าในแผนก
  const foreignHref = (key: string) => summary?.cards.some((c) => c.key === key && c.section === "แผนกอื่น") ?? false;
  const calHasKinds = w.type === "calendar" && !!summary?.cards.find((c) => c.key === w.card || c.href === w.card)?.rows.some((r) => r.calKind);
  const [title, setTitle] = useState(w.title ?? "");
  const [text, setText] = useState(w.text ?? "");
  const [imgs, setImgs] = useState((w.images ?? []).join("\n"));
  const [tab, setTab] = useState<PanelTab>("data");   // แผง 4 แท็บ (ดีไซน์ล่าสุด: ข้อมูล · หน้าตา · ตำแหน่ง · ส่งต่อ)
  const card = cards.find((c) => c.key === w.card) ?? null;
  const statuses = (card ?? cards[0])?.counts ?? [];
  const brands = useMemo(() => {
    const c = summary?.cards.find((x) => x.key === w.card) ?? (w.card ? null : summary?.cards.find((x) => x.hasData));
    return [...new Set((c?.rows ?? []).map((r) => r.brand).filter(Boolean) as string[])].slice(0, 30);
  }, [summary, w.card]);
  // ค่ากรองแบบเก่า (ตัวเดียว) แสดงเป็นชิปที่เลือกไว้ · แก้แล้วเขียนเป็นแบบหลายตัว
  const selStatuses = w.statuses ?? (w.status ? [w.status] : []);
  const selBrands = w.brands ?? (w.brand ? [w.brand] : []);
  const setStatuses = (v: string[]) => onPatch({ statuses: v.length ? v : undefined, status: null });
  const setBrands = (v: string[]) => onPatch({ brands: v.length ? v : undefined, brand: null });
  const filterable = d.data;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="mb-0.5 text-xs font-medium text-[#2563EB] hover:underline">← {t("กลับไปตั้งค่าหน้า", "Back to page settings")}</button>
          <div className="text-xs text-[#6B7280]">กำลังตั้งค่า · {d.label} {w.w}×{w.h} ช่อง</div>
          <div className="truncate text-base font-semibold">{w.title || (w.type === "goal" ? goalTitle(w) : d.label)}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="ปิดแผงตั้งค่า" title="ปิด (Esc)" className="h-8 w-8 flex-none rounded-lg bg-[#F3F4F6] text-base text-[#4B5563]">×</button>
      </div>

      <ScrollTabs items={PANEL_TABS.map(([key, label]) => ({ key, label }))} activeKey={tab} onChange={(k) => setTab(k as PanelTab)} />

      <div className="flex-1 space-y-3">
      {tab === "hand" && <HandoffTab w={w} dept={dept} deptLabel={deptLabel} layout={layout} pages={pages} cards={cards} onPatch={onPatch} />}

      {tab === "data" && (<>
      <Section title="ข้อมูล" icon="i:database">
        <Field label="ชื่อบนกล่อง" hint={w.type === "goal" ? `ว่าง = "${goalTitle(w)}"` : undefined}>
          <input className={inputCls} value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== (w.title ?? "") && onPatch({ title })} />
        </Field>

        {d.data && (
          <Field label="ใช้ข้อมูลจากหน้า" hint={!cards.length ? "แผนกนี้ยังไม่มีหน้าที่ส่งตัวเลขได้" : undefined}>
            <SearchableSelect value={w.card ?? ""} onChange={(v) => onPatch({ card: v || null, status: null, brand: null, statuses: undefined, brands: undefined })}
              options={[...(w.type === "kpi" ? [{ value: "", label: "ทั้งแผนก (รวมทุกหน้า)" }] : []),
                ...cards.filter((c) => !foreignHref(c.key)).map((c) => ({ value: c.key, label: c.label })),
                ...sourcePages.filter((p) => !cards.some((c) => c.key === p.href && !foreignHref(c.key))).map((p) => ({ value: p.href, label: `แผนกอื่น · ${p.label}` }))]} />
          </Field>
        )}

        {w.type === "kpi" && (
          <Field label="นับอะไร">
            <select className={inputCls} value={w.metric ?? "open"} onChange={(e) => onPatch({ metric: e.target.value as TvMetric })}>
              {(Object.keys(METRIC_LABEL) as TvMetric[]).filter((m) => m !== "status" || !!w.card).map((m) => <option key={m} value={m}>{m === "status" ? "นับตามสถานะที่เลือก" : METRIC_LABEL[m]}</option>)}
            </select>
          </Field>
        )}

        {filterable && statuses.length > 0 && (w.type !== "kpi" || !!w.card) && (
          <Field label={w.type === "kpi" ? (w.metric === "status" ? "นับสถานะไหนบ้าง (รวมกัน)" : "นับเฉพาะสถานะ") : w.type === "chart" ? "โชว์สถานะไหนบนกราฟ" : "แสดงเฉพาะสถานะ"}
            hint={selStatuses.length ? `เลือกแล้ว ${selStatuses.length} สถานะ` : "ไม่เลือก = ทุกสถานะ"}>
            <Chips options={statuses.map((s) => [s.key, s.label])} value={selStatuses} onChange={setStatuses} />
          </Field>
        )}
        {filterable && brands.length > 0 && (
          <Field label="แสดงเฉพาะแบรนด์" hint={selBrands.length ? `เลือกแล้ว ${selBrands.length} แบรนด์` : "ไม่เลือก = ทุกแบรนด์"}>
            <Chips options={brands.map((b) => [b, b])} value={selBrands} onChange={setBrands} />
          </Field>
        )}
        {(w.type === "list" || w.type === "chart" || w.type === "kpi") && d.data && (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!w.overdueOnly} onChange={(e) => onPatch({ overdueOnly: e.target.checked || undefined })} />เฉพาะงานเลยกำหนด</label>
        )}
        {w.type === "kpi" && !w.card && (
          <p className="text-[11px] text-slate-400">อยากเลือกสถานะ → เลือก &quot;ใช้ข้อมูลจากหน้า&quot; เป็นหน้าเดียวก่อน</p>
        )}
      </Section>

      {(w.type === "list" || w.type === "ready") && (
        <Section title="แสดงอะไรในตาราง" icon="i:table">
          {w.type === "list" && <RowFieldsEditor w={w} base={DEFAULT_ROW_FIELDS} onPatch={onPatch} kit={kit} />}
          {w.type === "list" && <FlipSettings w={w} onPatch={onPatch} />}
          <Field label="เรียงลำดับ">
            <select className={inputCls} value={w.sort ?? "late"} onChange={(e) => onPatch({ sort: e.target.value === "late" ? undefined : (e.target.value as TvRowSort) })}>
              {(Object.keys(TV_ROW_SORT_LABEL) as TvRowSort[]).map((s) => <option key={s} value={s}>{TV_ROW_SORT_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label="จำนวนแถว" hint="เปิด &quot;รายการเลื่อนวน&quot; ในแอนิเมชัน = เห็นครบทุกแถว">
            <input type="number" min={1} max={20} className={inputCls} value={w.limit ?? 8} onChange={(e) => onPatch({ limit: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} />
          </Field>
        </Section>
      )}

      {w.type === "chart" && (
        <Section title="แบบกราฟ" icon="i:chart-bar">
          <Seg options={[["pie", "วงกลม"], ["bar", "แท่ง"]]} value={w.chart ?? "pie"} onChange={(c) => onPatch({ chart: c as "pie" | "bar" })} />
        </Section>
      )}

      {w.type === "goal" && <TvGoalSettings w={w} onPatch={onPatch} />}

      {w.type === "calendar" && (
        <Section title="ปฏิทิน" icon="i:calendar">
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-600">แสดงแบบ (เริ่มวันจันทร์)</span>
            {calHasKinds && (<>
              <span className="text-xs font-medium text-slate-600">ใช้วันไหน</span>
              <Seg options={[["customer", "นัดส่งลูกค้า"], ["worker", "ช่างนัดส่ง"]]} value={w.calDate ?? "customer"} onChange={(k) => onPatch({ calDate: k as "customer" | "worker" })} />
              <span className="block pb-1 text-[11px] text-slate-400">กรอบสี: เขียวน้ำทะเล = อยู่ QC แล้ว · ส้ม = ยังอยู่ที่ช่าง · แดง = เลยนัด</span>
            </>)}
            <Seg options={[["month", "ทั้งเดือน"], ["week", "สัปดาห์เดียว"]]} value={w.calMode ?? "month"} onChange={(k) => onPatch({ calMode: k as "month" | "week" })} />
            <span className="block text-[11px] text-slate-400">{(w.calMode ?? "month") === "month" ? "ตาราง 1 – สิ้นเดือน · ข้ามเดือนเปลี่ยนเอง · ควรสูงอย่างน้อย 5 ช่อง" : "7 ช่องเรียงแถวเดียว จันทร์ – อาทิตย์ ของสัปดาห์นี้ · รูปใหญ่กว่า"}</span>
          </div>
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-600">ใต้รูปสินค้า (รูป + จำนวน โชว์เสมอ)</span>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!w.showCode} onChange={(e) => onPatch({ showCode: e.target.checked || undefined })} />โชว์รหัส</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!w.showName} onChange={(e) => onPatch({ showName: e.target.checked || undefined })} />โชว์ชื่อสินค้า</label>
          </div>
          <CalendarAnimSettings w={w} onPatch={onPatch} />
          {(w.calLook === "list" || w.calLook === "swap") && (
            <>
              <RowFieldsEditor w={w} base={NEW_LIST_FIELDS} onPatch={onPatch} kit={kit} />
              <FlipSettings w={w} onPatch={onPatch} calendar />
            </>
          )}
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-600">ขนาด</span>
            <label className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0">รูปสินค้า</span>
              <input type="range" min={50} max={150} step={5} value={w.calImg ?? 100} onChange={(e) => onPatch({ calImg: Number(e.target.value) })} className="min-w-0 flex-1" /><span className="w-10 text-right text-xs tabular-nums">{w.calImg ?? 100}%</span></label>
            <label className="flex items-center gap-2 text-sm"><span className="w-24 shrink-0">ตัวเลขจำนวน</span>
              <input type="range" min={40} max={150} step={5} value={w.calQty ?? 70} onChange={(e) => onPatch({ calQty: Number(e.target.value) })} className="min-w-0 flex-1" /><span className="w-10 text-right text-xs tabular-nums">{w.calQty ?? 70}%</span></label>
            <span className="block text-[11px] text-slate-400">รูปใหญ่ขึ้น = งานต่อช่องลดลง (เกินแสดง +N)</span>
          </div>
        </Section>
      )}

      {w.type === "text" && (
        <Field label="ข้อความ">
          <textarea className={inputCls} rows={3} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== (w.text ?? "") && onPatch({ text })} />
        </Field>
      )}

      {w.type === "countdown" && (<>
        <Field label="นับถอยหลังถึง (เวลาไทย)">
          <ERPDateTime24 value={w.target ?? ""} onChange={(v) => onPatch({ target: v || null })} />
        </Field>
        <Field label={t("หน้าตา", "Look")} hint={t("นาฬิกาทราย: ทรายไหลตามเวลาที่เหลือ · 5 นาทีสุดท้ายเป็นสีแดง", "Hourglass: sand flows with the time left · red in the last 5 minutes")}>
          <Seg options={[["", t("ตัวเลข", "Numbers")], ["hourglass", t("นาฬิกาทราย", "Hourglass")]]} value={w.cdLook ?? ""} onChange={(v) => onPatch({ cdLook: v === "hourglass" ? "hourglass" : undefined })} />
        </Field>
      </>)}

      {w.type === "clock" && <TvClockSettings w={w} onPatch={onPatch} shift={clock.shift} clockDef={clock.clockDef} onSaveDefault={clock.saveDef} />}

      {w.type === "photos" && (
        <Field label="ลิงก์รูป (บรรทัดละ 1 รูป · วนทุก 8 วิ)">
          <textarea className={inputCls} rows={3} value={imgs} onChange={(e) => setImgs(e.target.value)}
            onBlur={() => onPatch({ images: imgs.split(/\s+/).map((s) => s.trim()).filter((s) => /^https:\/\//.test(s) || s.startsWith("/")).slice(0, 12) })} />
        </Field>
      )}

      </>)}

      {tab === "look" && (
      <Section title="หน้าตา" icon="i:palette">
        <Field label="ขนาดตัวอักษรกล่องนี้">
          <Seg options={(Object.keys(TV_FONT_SCALE) as TvFontScale[]).map((f) => [f, TV_FONT_SCALE[f].label])} value={w.font ?? "m"} onChange={(f) => onPatch({ font: f === "m" ? undefined : (f as TvFontScale) })} />
        </Field>
        {(w.type === "kpi" || w.type === "countdown") && (
          <Field label="ขนาดตัวเลขใหญ่" hint="แยกจากขนาดตัวหนังสือด้านบน · ว่าง = ตามตัวหนังสือ">
            <Seg options={[["", "ตามตัวหนังสือ"], ...(Object.keys(TV_FONT_SCALE) as TvFontScale[]).map((f): [string, string] => [f, TV_FONT_SCALE[f].label])]} value={w.numFont ?? ""} onChange={(f) => onPatch({ numFont: f ? (f as TvFontScale) : undefined })} />
          </Field>
        )}
        <Field label="สีพื้นหลังกล่อง" hint="ว่าง = ตามธีมจอ">
          <div className="flex items-center gap-2">
            <ColorInput value={w.bg ?? "#ffffff"} onChange={(v) => onPatch({ bg: v })} />
            {w.bg && <button type="button" onClick={() => onPatch({ bg: undefined })} className="text-xs text-slate-500 underline">ใช้ตามธีม</button>}
          </div>
        </Field>
        <Field label="สีตัวหนังสือ / ตัวเลข" hint="ว่าง = ตามธีมจอ · ถ้ากล่องเตือนเป็นสีแดง จะใช้สีขาวเสมอ">
          <div className="flex items-center gap-2">
            <ColorInput value={w.fg ?? "#111827"} onChange={(v) => onPatch({ fg: v })} />
            {w.fg && <button type="button" onClick={() => onPatch({ fg: undefined })} className="text-xs text-slate-500 underline">ใช้ตามธีม</button>}
          </div>
        </Field>
        <Field label="ความโค้งมุม">
          <Seg options={(Object.keys(TV_RADIUS_LABEL) as TvRadius[]).map((r): [string, string] => [r, TV_RADIUS_LABEL[r]])} value={w.radius ?? "md"} onChange={(r) => onPatch({ radius: r === "md" ? undefined : (r as TvRadius) })} />
        </Field>
        <Field label="เส้นขอบ" hint="ใช้สีตัวหนังสือเป็นสีเส้น ถ้าตั้งไว้">
          <Seg options={[["", "ตามธีม"], ...(Object.keys(TV_EDGE_LABEL) as TvEdge[]).map((e): [string, string] => [e, TV_EDGE_LABEL[e]])]} value={w.edge ?? ""} onChange={(e) => onPatch({ edge: e ? (e as TvEdge) : undefined })} />
        </Field>
        <Field label="จัดตัวหนังสือ">
          <Seg options={[["", "ตามเดิม"], ...(Object.keys(TV_ALIGN_LABEL) as TvAlign[]).map((a): [string, string] => [a, TV_ALIGN_LABEL[a]])]} value={w.align ?? ""} onChange={(a) => onPatch({ align: a ? (a as TvAlign) : undefined })} />
        </Field>
        <Field label="หัวกล่อง">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!w.hideTitle} onChange={(e) => onPatch({ hideTitle: e.target.checked ? true : undefined })} />ซ่อนชื่อหัวกล่อง</label>
        </Field>
        <Field label="ไอคอนหน้าชื่อ">
          <SearchableSelect value={w.icon ?? ""} onChange={(v) => onPatch({ icon: v || undefined })} options={[{ value: "", label: "ไม่ใส่ไอคอน" }, ...TV_BOX_ICONS.map(([value, label]) => ({ value, label }))]} />
        </Field>
        <Field label={w.type === "kpi" || w.type === "goal" ? "สีตัวเลข" : w.type === "text" || w.type === "countdown" ? "สีตัวหนังสือ" : "สีหัวกล่อง / แท่งกราฟ"}>
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={() => onPatch({ color: undefined })} className={`rounded-full border px-2.5 py-1 text-xs ${!w.color ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300"}`}>ค่าเริ่ม</button>
            {(Object.keys(COLOR_LABEL) as TvColor[]).map((c) => (
              <button key={c} type="button" onClick={() => onPatch({ color: c })} className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${w.color === c ? "border-slate-800 bg-slate-800 text-white" : "border-slate-300"}`}>
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SWATCH[c] }} />{COLOR_LABEL[c]}
              </button>
            ))}
          </div>
        </Field>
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
              <option value="0">{w.type === "kpi" ? "ตัวเลขมากกว่า 0" : "มีงานเลยกำหนดแม้ 1 งาน"}</option>
              {[2, 5, 10, 20].map((n) => <option key={n} value={n}>{w.type === "kpi" ? `ตัวเลขเกิน ${n}` : `เลยกำหนดเกิน ${n} งาน`}</option>)}
            </select>
          </Field>
        )}
      </Section>
      )}

      {/* ย้าย/ขนาด — มือถือใช้ปุ่มแทนการลาก · พิมพ์เลขได้ (ชนกล่องอื่น = ไม่เปลี่ยน) */}
      {tab === "pos" && (
      <Section title="ตำแหน่ง / ขนาด" icon="i:maximize">
        <div className="flex items-start gap-4">
          <Pad label="ย้าย" onMove={(dx, dy) => onNudge(dx, dy, 0, 0)} />
          <div className="space-y-1.5 text-xs">
            <NumRow label="กว้าง" value={w.w} min={d.min[0]} max={Math.min(d.max[0], TV_COLS)} onSet={(v) => onNudge(0, 0, v - w.w, 0)} />
            <NumRow label="สูง" value={w.h} min={d.min[1]} max={Math.min(d.max[1], TV_ROWS)} onSet={(v) => onNudge(0, 0, 0, v - w.h)} />
            <div className="text-[11px] text-slate-400">ช่วงที่ยอม {d.min[0]}×{d.min[1]} – {d.max[0]}×{d.max[1]} ช่อง (จอ {TV_COLS}×{TV_ROWS})</div>
          </div>
        </div>
        {pages.length > 1 && (
          <label className="flex items-center gap-2 text-xs text-slate-600">
            อยู่หน้า
            <select value={pageOf(w)} onChange={(e) => onMovePage(Number(e.target.value))} className="flex-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm">
              {pages.map((p, i) => <option key={i} value={i}>{i + 1}. {p.name}</option>)}
            </select>
          </label>
        )}
        <div className="flex items-center gap-2 text-xs text-slate-600">
          คัดลอกกล่องนี้ไปร่างจออื่น
          <Menu up label="เลือกจอ" icon="i:share" items={DEPARTMENTS.filter((x) => x.key !== dept).map((x) => ({ label: `ไปจอ "${x.label}"`, icon: x.icon || "i:device-tv", onClick: () => onCopyTo(x.key) }))} />
        </div>
      </Section>
      )}
      </div>

      <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-auto flex flex-none gap-2 border-t border-[#F3F4F6] bg-white px-5 py-3">
        <button type="button" onClick={onDuplicate} className="h-10 flex-1 rounded-[10px] border border-[#E5E7EB] bg-white text-sm text-[#374151]">ทำสำเนา</button>
        <button type="button" onClick={onRemove} className="h-10 flex-1 rounded-[10px] border border-[#FECACA] bg-white text-sm text-[#DC2626]">ลบกล่อง</button>
      </div>
    </div>
  );
}

type PanelTab = "data" | "look" | "pos" | "hand";
const PANEL_TABS: [PanelTab, string][] = [["data", "ข้อมูล"], ["look", "หน้าตา"], ["pos", "ตำแหน่ง"], ["hand", "ส่งต่อ"]];
const WIDGET_KIND_LABEL = (t: TvWidgetType) => WIDGET_DEFS[t].label;

/** ย่อรูปอ้างอิงเหลือด้านยาว TV_HO_REF_PX แล้วเป็น dataURL jpeg (ไม่ต้องอัปโหลด · เก็บในร่าง layout) */
function shrinkRef(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onerror = () => reject(new Error("อ่านไฟล์ไม่ได้"));
    rd.onload = () => {
      const im = new Image();
      im.onerror = () => reject(new Error("ไฟล์นี้ไม่ใช่รูป"));
      im.onload = () => {
        const k = TV_HO_REF_PX / Math.max(im.width, im.height, TV_HO_REF_PX);
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
        c.getContext("2d")?.drawImage(im, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.7));
      };
      im.src = String(rd.result);
    };
    rd.readAsDataURL(file);
  });
}

/** แท็บ "ส่งต่อ" (สเปก §2.4) — ข้อมูลมาจากไหน · ดีไซน์ที่อยากได้ · คำสั่งที่จะคัดลอก (Markdown) · ไม่กระทบจอจริง */
function HandoffTab({ w, dept, deptLabel, layout, pages, cards, onPatch }: {
  w: TvWidget; dept: DeptKey; deptLabel: string; layout: TvLayout; pages: TvPage[];
  cards: { key: string; label: string }[]; onPatch: (p: Partial<TvWidget>) => void;
}) {
  const toast = useToast();
  const ho: TvHandoff = w.ho ?? {};
  const [table, setTable] = useState(ho.table ?? "");
  const [filter, setFilter] = useState(ho.filter ?? "");
  const [note, setNote] = useState(ho.note ?? "");
  const [style, setStyle] = useState(ho.style ?? "");
  const [pick, setPick] = useState("#2563eb");
  const set =(p: Partial<TvHandoff>) => onPatch({ ho: cleanHandoff({ ...ho, ...p }) });
  const blurSet = (k: "table" | "filter" | "note" | "style", v: string) => { if (v !== (ho[k] ?? "")) set({ [k]: v }); };
  const srcOf = (x: TvWidget) => {
    const dd = WIDGET_DEFS[x.type];
    if (!dd.data) return null;
    const c = x.card ? cards.find((k) => k.key === x.card) : null;
    return c ? c.label : x.card ? x.card : x.type === "kpi" ? "ทั้งแผนก (รวมทุกหน้า)" : null;
  };
  const specOf = (x: TvWidget) => handoffSpec(x, { deptLabel, kindLabel: WIDGET_KIND_LABEL(x.type), sourceLabel: srcOf(x), usesData: WIDGET_DEFS[x.type].data, pageName: x.pg ? pages[x.pg]?.name : null });
  const one = handoffHeader() + specOf(w);
  const all = () => handoffHeader() + layout.widgets.map(specOf).join("\n\n");
  const copy = async (text: string, msg: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(msg); }
    catch { toast.warning("คัดลอกอัตโนมัติไม่ได้ — เลือกข้อความในกล่องแล้วกดคัดลอกเอง"); }
  };
  const addRef = async (f: File | undefined) => {
    if (!f) return;
    if ((ho.refs ?? []).length >= TV_HO_MAX_REFS) { toast.warning(`แนบได้สูงสุด ${TV_HO_MAX_REFS} รูป`); return; }
    try { const src = await shrinkRef(f); set({ refs: [...(ho.refs ?? []), { name: f.name.slice(0, 120), src }] }); }
    catch (e) { toast.error((e as Error).message); }
  };
  const addColor = (c: string) => {
    const cur = ho.colors ?? [];
    if (cur.length >= TV_HO_MAX_COLORS) { toast.warning(`เลือกสีได้สูงสุด ${TV_HO_MAX_COLORS} สี`); return; }
    if (!cur.includes(c.toLowerCase())) set({ colors: [...cur, c] });
  };
  const lbl = "flex flex-col gap-1 text-[13px] text-[#374151]";
  const inp = "h-[38px] rounded-[9px] border border-[#D1D5DB] px-2.5 text-[13px]";
  const area = "rounded-[9px] border border-[#D1D5DB] px-2.5 py-2 text-[13px]";
  const head = "text-xs font-semibold tracking-wide text-[#6B7280]";
  const src = srcOf(w);
  void dept;
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[10px] bg-[#F9FAFB] px-3 py-2.5 text-xs leading-relaxed text-[#4B5563]">กรอกให้คนทำระบบ / Claude Code เห็นภาพตรงกัน — ไม่กระทบจอจริง กรอกแล้วกด &quot;คัดลอกคำสั่ง&quot; ด้านล่างไปวางได้เลย</div>

      <div className="flex flex-col gap-2">
        <div className={head}>ข้อมูลมาจากไหน</div>
        <div className="text-[13px] text-[#374151]">แหล่งข้อมูล: <b>{src ?? (WIDGET_DEFS[w.type].data ? "ยังไม่ได้เลือกแหล่งข้อมูล (ไปแท็บ “ข้อมูล”)" : "ไม่ใช้ข้อมูลจากระบบ")}</b></div>
        <label className={lbl}>ตาราง / ฟิลด์ในระบบ
          <input value={table} maxLength={300} onChange={(e) => setTable(e.target.value)} onBlur={() => blurSet("table", table)} placeholder="เช่น ตาราง manufacturing_orders · ฟิลด์ status, due_date" className={inp} />
        </label>
        <label className={lbl}>เงื่อนไขกรอง
          <input value={filter} maxLength={300} onChange={(e) => setFilter(e.target.value)} onBlur={() => blurSet("filter", filter)} placeholder="เช่น เฉพาะที่ยังไม่เสร็จ และกำหนดส่ง ≤ วันนี้" className={inp} />
        </label>
        <div className={lbl}>รีเฟรชบ่อยแค่ไหน
          <div className="flex flex-wrap gap-1.5">
            {TV_HO_REFRESH.map((r) => {
              const on = (ho.refresh ?? TV_HO_REFRESH[0]) === r;
              return <button key={r} type="button" onClick={() => set({ refresh: r })} aria-pressed={on}
                className={`h-[34px] rounded-full border px-3 text-[13px] ${on ? "border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]" : "border-[#D1D5DB] bg-white text-[#374151]"}`}>{r}</button>;
            })}
          </div>
        </div>
        <label className={lbl}>หมายเหตุเรื่องข้อมูล
          <textarea rows={2} value={note} maxLength={600} onChange={(e) => setNote(e.target.value)} onBlur={() => blurSet("note", note)} placeholder="เช่น นับเฉพาะงานของแผนกนี้ ไม่นับงานที่ยกเลิก" className={area} />
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <div className={head}>ดีไซน์ที่อยากได้</div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[#374151]">รูปอ้างอิง <span className="text-xs text-[#9CA3AF]">(สูงสุด {TV_HO_MAX_REFS})</span></span>
          {!!ho.refs?.length && (
            <div className="flex flex-wrap gap-2">
              {ho.refs.map((r, i) => (
                <div key={i} className="relative w-[84px]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- dataURL รูปย่อในร่าง ไม่ผ่านตัวย่อรูป */}
                  <img alt={r.name} title={r.name} src={r.src} className="h-16 w-[84px] rounded-lg border border-[#E5E7EB] object-cover" />
                  <button type="button" aria-label="เอารูปออก" onClick={() => set({ refs: ho.refs!.filter((_, k) => k !== i) })}
                    className="absolute -right-1.5 -top-1.5 h-[22px] w-[22px] rounded-full bg-[#111827] text-xs text-white">✕</button>
                </div>
              ))}
            </div>
          )}
          <label className={`inline-flex h-[38px] cursor-pointer items-center justify-center rounded-[9px] border border-dashed border-[#93C5FD] bg-[#F8FBFF] text-[13px] text-[#1D4ED8] ${(ho.refs ?? []).length >= TV_HO_MAX_REFS ? "pointer-events-none opacity-40" : ""}`}>
            + แนบรูปที่อยากได้
            <input type="file" accept="image/*" className="hidden" onChange={(e) => { void addRef(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[#374151]">สีธีม <span className="text-xs text-[#9CA3AF]">(สูงสุด {TV_HO_MAX_COLORS})</span></span>
          <div className="flex flex-wrap items-center gap-1.5">
            {(ho.colors ?? []).map((c, i) => (
              <button key={c} type="button" aria-label={`เอาสี ${c} ออก`} title="กดเพื่อเอาออก" onClick={() => set({ colors: ho.colors!.filter((_, k) => k !== i) })}
                className="h-[34px] w-[34px] rounded-[10px] border border-[#D1D5DB]" style={{ background: c }} />
            ))}
            {(ho.colors ?? []).length < TV_HO_MAX_COLORS && <>
              <ColorInput value={pick} onChange={setPick} allowText={false} />
              <button type="button" onClick={() => addColor(pick)} className="h-[34px] rounded-[10px] border border-[#D1D5DB] bg-white px-2.5 text-xs text-[#374151]">+ เพิ่มสีนี้</button>
            </>}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[#9CA3AF]">สีด่วน
            {TV_HO_QUICK_COLORS.map((c) => <button key={c} type="button" aria-label={`เพิ่มสี ${c}`} onClick={() => addColor(c)} className="h-7 w-7 rounded-full border border-[#D1D5DB]" style={{ background: c }} />)}
          </div>
        </div>
        <label className={lbl}>สไตล์ที่อยากได้ (อธิบายเป็นคำ)
          <textarea rows={3} value={style} maxLength={600} onChange={(e) => setStyle(e.target.value)} onBlur={() => blurSet("style", style)} placeholder="เช่น ตัวเลขใหญ่ เด่นจากไกล ขอบมน มีไอคอนเตือนสีแดงเมื่อเกินกำหนด" className={area} />
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <div className={head}>คำสั่งที่จะคัดลอก (กล่องนี้)</div>
        <textarea readOnly rows={8} value={one} className="w-full rounded-[9px] border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 py-2 font-mono text-xs" />
        <div className="flex gap-2">
          <button type="button" onClick={() => void copy(one, "คัดลอกคำสั่งของกล่องนี้แล้ว")} className="h-[42px] flex-1 rounded-[10px] bg-[#2563EB] text-sm font-semibold text-white">คัดลอกกล่องนี้</button>
          <button type="button" onClick={() => void copy(all(), "คัดลอกคำสั่งทั้งจอแล้ว")} className="h-[42px] flex-1 rounded-[10px] border border-[#2563EB] bg-white text-sm font-semibold text-[#1D4ED8]">คัดลอกทั้งจอ ({layout.widgets.length} กล่อง)</button>
        </div>
        <div className="text-[11px] text-[#9CA3AF]">รูปอ้างอิงไม่ติดไปกับข้อความ (มีแค่ชื่อไฟล์) — แนบรูปจริงในแชทเอง · ค่าในแท็บนี้บันทึกไปกับร่างจอ (กด บันทึกร่าง)</div>
      </div>
    </div>
  );
}

const SWATCH: Record<TvColor, string> = { blue: "#2563eb", green: "#059669", amber: "#d97706", purple: "#7c3aed", slate: "#334155" };

function Section({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 border-t border-slate-100 pt-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500"><Icon value={icon} size={14} />{title}</div>
      {children}
    </div>
  );
}

/** เลือกหลายตัว (ของกลาง SearchableMultiSelect) — ไม่เลือกเลย = ทั้งหมด */
function Chips({ options, value, onChange }: { options: [string, string][]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <SearchableMultiSelect values={value} options={options.map(([k, label]) => ({ value: k, label }))} onChange={onChange} placeholder="ทั้งหมด" maxChips={3} />
  );
}

/** ปุ่มเลือก 1 ตัว (ของกลาง ScrollTabs) */
function Seg({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return <ScrollTabs items={options.map(([k, label]) => ({ key: k, label }))} activeKey={value} onChange={onChange} />;
}

function NumRow({ label, value, min, max, onSet }: { label: string; value: number; min: number; max: number; onSet: (v: number) => void }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-9">{label}</span>
      <StepInput value={value} min={min} max={max} integer ariaLabel={label} className="h-9 w-32" onChange={(v) => { if (v != null && v !== value) onSet(Math.max(min, Math.min(max, v))); }} />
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

/** หลายหน้าของจอแผนก — แถบบนจอ (ย่อให้จอได้ที่มากขึ้น · เจ้าของเลือก 2026-12-15)
 *  แถวบน: แท็บหน้า (ชื่อ · วิ) + เพิ่มหน้า · ดูตัวอย่างสไลด์ → จอ (children) → แถบเล่น → บรรทัดสรุปหน้านี้ 1 บรรทัด
 *  ค่าของหน้า (ชื่อ · วินาที · การเปลี่ยนหน้า · วนหน้า · ทำสำเนา · ลบ · เลื่อน) ย้ายไปแผงขวา "ตั้งค่าหน้านี้" (PagePanel)
 *  กดแท็บหน้า / บรรทัดสรุป = เปิดแผง "ตั้งค่าหน้านี้" */
function PageBar({ pages, cp, counts, rotate, playing, remain, playlistSec, cycleSec, onPick, onAdd, onPlay, onOpen, pageOpen, children }: {
  pages: TvPage[]; cp: number; counts: number[]; rotate: boolean; playing: boolean; remain: number;
  /** วินาทีในรายการวน (ใช้เมื่อหน้าเดียว) · cycleSec = เวลาจอนี้ทั้งรอบบนทีวี */
  playlistSec: number; cycleSec: number;
  onPick: (i: number) => void; onAdd: () => void; onPlay: () => void;
  /** เปิดแผง "ตั้งค่าหน้านี้" · pageOpen = แผงนั้นเปิดอยู่ (ไฮไลต์บรรทัดสรุป) */
  onOpen: () => void; pageOpen: boolean;
  children: React.ReactNode;
}) {
  const t = useT();
  const p = pages[cp];
  const multi = pages.length > 1;
  const sec = multi ? p.seconds : playlistSec;
  const cycle = multi ? (rotate ? cycleSec : playlistSec) : playlistSec;
  return (
    <>
      <div className="flex items-center gap-2">
        {/* คลิกแท็บ (รวมแท็บที่เปิดอยู่) = เปิดแผงตั้งค่าหน้านี้ */}
        <div className="min-w-0" onClickCapture={() => { if (!playing) onOpen(); }}>
          <ScrollTabs ariaLabel={t("หน้าของจอนี้", "Pages of this screen")} activeKey={String(cp)} onChange={(k) => { if (!playing) { onPick(Number(k)); onOpen(); } }}
            items={pages.map((q, i) => ({ key: String(i), label: `${q.name} · ${multi ? q.seconds : playlistSec} ${t("วิ", "s")}`, title: t(`${counts[i]} กล่อง`, `${counts[i]} boxes`) }))} />
        </div>
        <button type="button" aria-label={t("เพิ่มหน้า", "Add page")} onClick={onAdd} disabled={playing || pages.length >= TV_MAX_PAGES}
          className="h-[34px] flex-none rounded-[9px] border border-dashed border-[#93C5FD] bg-[#F8FBFF] px-3 text-[13px] text-[#1D4ED8] disabled:opacity-40">+ {t("เพิ่มหน้า", "Add page")}</button>
        <span className="flex-1" />
        {multi && (
          <button type="button" onClick={onPlay}
            className={`h-[34px] flex-none rounded-[9px] border px-3.5 text-[13px] font-semibold ${playing ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]" : "border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]"}`}>
            {playing ? `■ ${t("หยุดเล่น", "Stop")}` : <>▶ {t("ดูตัวอย่างสไลด์", "Preview slides")}<span className="max-sm:hidden"> {t("(เร็ว 5 เท่า)", "(5× speed)")}</span></>}
          </button>
        )}
      </div>

      {children}

      {playing && (
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[13px] text-[#166534]"><span>{t("กำลังเล่น", "Playing")} · {t("หน้า", "page")} {cp + 1}/{pages.length} · {p.name}</span><span>{t("หน้าถัดไปเลื่อนอัตโนมัติ", "Next page moves on its own")}</span></div>
          <div className="h-1.5 rounded-full bg-[#E5E7EB]"><div className="h-1.5 rounded-full bg-[#2563EB] transition-[width] duration-200 ease-linear" style={{ width: `${Math.round((100 * remain) / p.seconds)}%` }} /></div>
        </div>
      )}

      {/* บรรทัดสรุปหน้านี้ (แทนการ์ด 2 ใบเดิม) — กดเพื่อตั้งค่า */}
      <button type="button" onClick={onOpen} disabled={playing} title={t("ตั้งค่าหน้านี้", "Page settings")}
        className={`flex min-h-9 w-full items-center gap-2 rounded-[10px] border px-3 py-1.5 text-left text-[13px] text-[#374151] disabled:opacity-50 ${pageOpen ? "border-[#93C5FD] bg-[#F8FBFF]" : "border-[#E5E7EB] bg-white hover:border-[#93C5FD]"}`}>
        <Icon value="i:settings" size={15} className="flex-none text-[#6B7280]" />
        <span className="min-w-0 flex-1 truncate">
          <b className="font-semibold">{t("หน้า", "Page")} {cp + 1}/{pages.length} · {p.name}</b>
          <span className="text-[#6B7280]"> · {sec} {t("วิ", "s")}{multi ? ` · ${TV_PAGE_TRANSITION_LABEL[p.transition]}` : ""} · {multi && !rotate ? t("ค้างหน้า 1", "stays on page 1") : t(`วนครบรอบ ${cycle} วิ`, `full cycle ${cycle}s`)}</span>
        </span>
        <span className="flex-none text-[#2563EB]">{t("ตั้งค่าหน้านี้", "Page settings")} ›</span>
      </button>
    </>
  );
}

/** ส่วนหัวแผงขวา (หน้า · หัวจอ) — ปุ่มปิดโชว์บนมือถือ (PC ไม่มีอะไรเลือก = แผงตั้งค่าหน้าเสมอ) */
function PanelHead({ sub, title, onClose }: { sub: string; title: string; onClose: () => void }) {
  const t = useT();
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0"><div className="text-xs text-[#6B7280]">{sub}</div><div className="truncate text-base font-semibold">{title}</div></div>
      <button type="button" onClick={onClose} aria-label={t("ปิดแผง", "Close panel")} title={t("ปิด (Esc)", "Close (Esc)")} className="h-8 w-8 flex-none rounded-lg bg-[#F3F4F6] text-base text-[#4B5563] lg:hidden">×</button>
    </div>
  );
}

/** แผงขวา "ตั้งค่าหน้านี้" (คลิกที่ว่างบนจอ / แท็บหน้า) — ชื่อ · วินาที · การเปลี่ยนหน้า · วนหน้า · เลื่อน · รายชื่อกล่อง · ทำสำเนา/ลบ
 *  ทุกปุ่มผ่าน commit ของหน้าจัดจอ → ย้อนกลับ (Ctrl+Z) ได้ · ลบหน้ามีแจ้งผลพร้อมปุ่มย้อนกลับ */
function PagePanel({ pages, cp, widgets, rotate, playing, playlistSec, cycleSec, onPatch, onTransAll, onRotate, onDup, onDel, onMove, onPickBox, onClose }: {
  pages: TvPage[]; cp: number; widgets: TvWidget[]; rotate: boolean; playing: boolean; playlistSec: number; cycleSec: number;
  onPatch: (p: Partial<TvPage>) => void; onTransAll: (t: TvPageTransition) => void; onRotate: (on: boolean) => void;
  onDup: () => void; onDel: () => void; onMove: (dir: -1 | 1) => void; onPickBox: (id: string) => void; onClose: () => void;
}) {
  const t = useT();
  const p = pages[cp];
  const multi = pages.length > 1;
  const [name, setName] = useState(p.name);
  useEffect(() => { setName(p.name); }, [p.name, cp]);
  const saveName = () => { const v = name.trim(); if (v && v !== p.name) onPatch({ name: v }); else setName(p.name); };
  const sec = multi ? p.seconds : playlistSec;
  const lbl = "text-xs font-medium text-slate-600";
  return (
    <div className="flex flex-1 flex-col gap-4">
      <PanelHead sub={t(`ตั้งค่าหน้านี้ · หน้า ${cp + 1}/${pages.length}`, `Page settings · page ${cp + 1}/${pages.length}`)} title={p.name} onClose={onClose} />

      <div className="flex-1 space-y-4">
        <label className="block space-y-1">
          <span className={lbl}>{t("ชื่อหน้า", "Page name")}</span>
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
            className={inputCls} />
        </label>
        <div className="space-y-1">
          <span className={lbl}>{t("แสดงนาน", "Show for")}</span>
          <StepInput value={sec} onChange={(v) => { if (v != null) onPatch({ seconds: v }); }} step={5} min={TV_PAGE_MIN_SEC} max={TV_PAGE_MAX_SEC} integer unit={t("วิ", "s")}
            disabled={!multi} className="h-9 w-36" ariaLabel={t("วินาทีที่หน้านี้โชว์", "Seconds this page shows")} />
          {!multi && <span className="block text-[11px] text-slate-400">{t("หน้าเดียว — เวลาตามรายการวน (ตั้งค่าทีวี › รายการวน)", "Single page — time follows the playlist (TV settings › Playlist)")}</span>}
        </div>
        <div className="space-y-1">
          <span className={lbl}>{t("การเปลี่ยนหน้า (ทุกหน้าของจอนี้)", "Page transition (all pages of this screen)")}</span>
          <ScrollTabs ariaLabel={t("การเปลี่ยนหน้า", "Page transition")} activeKey={p.transition} onChange={(k) => onTransAll(k as TvPageTransition)}
            items={(Object.keys(TV_PAGE_TRANSITION_LABEL) as TvPageTransition[]).map((k) => ({ key: k, label: TV_PAGE_TRANSITION_LABEL[k] }))} />
        </div>
        <button type="button" role="switch" aria-checked={rotate} onClick={() => onRotate(!rotate)} disabled={!multi}
          className="flex items-center gap-2.5 border-0 bg-transparent p-0 text-[13px] text-[#374151] disabled:opacity-50">
          <span className={`relative h-6 w-10 flex-none rounded-full ${rotate ? "bg-[#2563EB]" : "bg-[#D1D5DB]"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow ${rotate ? "left-[18px]" : "left-0.5"}`} />
          </span>
          {rotate ? t("ทีวีวนทุกหน้าอัตโนมัติ", "TV rotates all pages") : t("ทีวีค้างที่หน้า 1", "TV stays on page 1")}
        </button>
        {multi && (
          <div className="flex items-center gap-2 text-[13px] text-[#374151]">
            {t("ลำดับหน้า", "Page order")}
            <IconBtn icon="i:chevron-left" label={t("เลื่อนหน้านี้ไปซ้าย", "Move this page left")} onClick={() => onMove(-1)} disabled={playing || cp === 0} />
            <IconBtn icon="i:chevron-right" label={t("เลื่อนหน้านี้ไปขวา", "Move this page right")} onClick={() => onMove(1)} disabled={playing || cp === pages.length - 1} />
          </div>
        )}
        <div className="text-xs text-[#6B7280]">
          {pages.length} {t("หน้า", "pages")} · {multi ? (rotate ? t(`จอนี้โชว์รวม ${cycleSec} วิ แล้วไปแผนกถัดไป`, `this screen shows ${cycleSec}s, then the next department`) : t(`ทีวีค้างหน้า 1 นาน ${playlistSec} วิ`, `TV stays on page 1 for ${playlistSec}s`)) : t(`วนครบรอบ ${playlistSec} วิ`, `full cycle ${playlistSec}s`)}
        </div>

        {/* รายชื่อกล่องในหน้านี้ — กดชื่อ = เลือกกล่อง (เหมือนคลิกบนจอ) */}
        <div className="space-y-1.5 border-t border-slate-100 pt-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(`กล่องในหน้านี้ (${widgets.length})`, `Boxes on this page (${widgets.length})`)}</div>
          {!widgets.length && <div className="text-[13px] text-[#6B7280]">{t("ยังไม่มีกล่อง — กดเพิ่มกล่องทางซ้าย (มือถือ: ใต้จอ)", "No boxes yet — add one from the left (phone: below the screen)")}</div>}
          <div className="flex flex-col gap-1">
            {[...widgets].sort((a, b) => a.y - b.y || a.x - b.x).map((w) => (
              <button key={w.id} type="button" onClick={() => onPickBox(w.id)}
                className="flex items-center gap-2.5 rounded-[10px] border border-[#E5E7EB] bg-white px-2.5 py-2 text-left text-sm hover:border-[#93C5FD] hover:bg-[#F8FBFF]">
                <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-[#EFF6FF] text-[#2563EB]"><Icon value={WIDGET_DEFS[w.type].icon} size={15} /></span>
                <span className="min-w-0 flex-1 truncate">{w.title || (w.type === "goal" ? goalTitle(w) : WIDGET_DEFS[w.type].label)}</span>
                <span className="flex-none text-xs tabular-nums text-[#9CA3AF]">{w.w}×{w.h}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-auto flex flex-none gap-2 border-t border-[#F3F4F6] bg-white px-5 py-3">
        <button type="button" onClick={onDup} disabled={playing || pages.length >= TV_MAX_PAGES} className="h-10 flex-1 rounded-[10px] border border-[#E5E7EB] bg-white text-sm text-[#374151] disabled:opacity-40">{t("ทำสำเนาหน้า", "Duplicate page")}</button>
        <button type="button" onClick={onDel} disabled={playing || !multi} title={multi ? undefined : t("จอต้องมีอย่างน้อย 1 หน้า", "A screen needs at least 1 page")} className="h-10 flex-1 rounded-[10px] border border-[#FECACA] bg-white text-sm text-[#DC2626] disabled:opacity-40">{t("ลบหน้า", "Delete page")}</button>
      </div>
    </div>
  );
}

/** แผงขวา "ตั้งค่าหัวจอ" (คลิกหัวจอบนจอ) — ค่ากลางทุกจอ (TvSettings.head · บันทึกผ่านค่าตั้งทีวีเดิม + audit + ย้อนได้)
 *  หรือ "ตั้งเฉพาะจอนี้" (layout.head ในร่างจอ · ไปกับ บันทึกร่าง/เผยแพร่ · Ctrl+Z ได้) · ตัวติ๊ก = ของกลาง TvHeadControls */
function HeadPanel({ head, own, deptLabel, ready, dirty, onChange, onScope, onReset, onSave, onClose }: {
  head: TvHead; own: boolean; deptLabel: string; ready: boolean; dirty: boolean;
  onChange: (h: TvHead) => void; onScope: (own: boolean) => void; onReset: () => void; onSave: () => Promise<boolean>; onClose: () => void;
}) {
  const t = useT();
  return (
    <div className="flex flex-1 flex-col gap-4">
      <PanelHead sub={t("คลิกหัวจอ · เห็นผลบนจอทันที", "Header clicked · preview updates live")} title={t("ตั้งค่าหัวจอ", "Header settings")} onClose={onClose} />
      {!ready ? <div className="text-sm text-slate-500">{t("กำลังโหลดค่าตั้งทีวี…", "Loading TV settings…")}</div> : (<>
        <div className="flex-1 space-y-3">
          <Seg options={[["all", t("ใช้ค่ากลาง (ทุกจอ)", "Shared (all screens)")], ["own", t("ตั้งเฉพาะจอนี้", "This screen only")]]} value={own ? "own" : "all"} onChange={(k) => onScope(k === "own")} />
          {own ? (
            <div className="space-y-2 rounded-[10px] bg-[#EFF6FF] px-3 py-2.5 text-xs leading-relaxed text-[#1E40AF]">
              <div>{t(`หัวจอของจอ "${deptLabel}" แยกจากจออื่น — บันทึกไปกับร่างจอ กด บันทึกร่าง / เผยแพร่ขึ้นทีวี ด้านบน`, `"${deptLabel}" has its own header — saved with this screen's draft; use Save draft / Publish above`)}</div>
              <button type="button" onClick={() => onScope(false)} className="h-8 rounded-lg border border-[#93C5FD] bg-white px-3 text-xs font-medium text-[#1D4ED8]">{t("กลับไปใช้ค่ากลาง", "Use the shared header again")}</button>
            </div>
          ) : (
            <div className="flex items-start gap-2 rounded-[10px] bg-[#FEF3C7] px-3 py-2.5 text-xs leading-relaxed text-[#92400E]">
              <Icon value="i:alert-triangle" size={15} className="mt-0.5 flex-none" />
              <span><b>{t("แก้ตรงนี้ = เปลี่ยนทุกจอ", "Changes here apply to every screen")}</b> · {t("บันทึกแล้วทีวีทุกเครื่องเปลี่ยนภายใน 1 นาที (ไม่ต้องกดเผยแพร่) · อยากให้ต่างเฉพาะจอนี้ เลือก \"ตั้งเฉพาะจอนี้\"", "Saved changes reach every TV within 1 minute (no publish needed) · to differ on this screen only, pick \"This screen only\"")}</span>
            </div>
          )}
          <TvHeadControls head={head} onChange={onChange} compact scopeLabel={own ? t(`หัวจอ (เฉพาะจอ ${deptLabel})`, `Header (${deptLabel} only)`) : t("หัวจอกลาง (ทุกจอ)", "Shared header (all screens)")} />
        </div>
        {!own && (
          <div className="sticky bottom-0 z-10 -mx-5 -mb-5 mt-auto flex flex-none items-center justify-end gap-2 border-t border-[#F3F4F6] bg-white px-5 py-3">
            {dirty && <span className="mr-auto text-xs text-amber-700">{t("ลองอยู่ ยังไม่บันทึก", "Trying, not saved")}</span>}
            <button type="button" disabled={!dirty} onClick={onReset} className="h-10 rounded-[10px] border border-[#E5E7EB] px-3 text-sm disabled:opacity-40">{t("คืนค่า", "Reset")}</button>
            <SaveButton onSave={async () => { await onSave(); }} disabled={!dirty} label={t("บันทึกหัวจอ", "Save header")} shortcut={false} />
          </div>
        )}
      </>)}
    </div>
  );
}
