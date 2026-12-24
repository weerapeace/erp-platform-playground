"use client";

/**
 * Payroll — ผังพนักงาน (/payroll/board) · ดีไซน์ใหม่ 2026-12 (เจ้าของเลือก: แบบ C ผังองค์กร + ตัวละครยืนเต็มตัว)
 *
 *   3 มุมมอง: ผังองค์กร (บริษัท → แผนก) · แคนวาส (ลากกรอบแผนกวางอิสระ) · คอลัมน์ (เรียงแนวนอน)
 *   ลากตัวละครข้ามแผนก = ย้าย · ลากไปช่อง ⭐ = ตั้งหัวหน้า → พักไว้เป็นร่างก่อน กด "บันทึก" ทีเดียว (Ctrl+S)
 *   ย้อนกลับได้ทุกอย่าง: แจ้งเตือนมุมจอ "ย้อนกลับ" + Ctrl+Z · บันทึกแล้วก็ย้อนได้จากแจ้งเตือน
 *   ลากหัวกล่องแผนก = จัดลำดับแผนก (ผัง/คอลัมน์) หรือย้ายกรอบ (แคนวาส) — จำส่วนกลาง (ui_config) · เฉพาะคนแก้ได้
 *   พื้นที่งานกลาง WorkStage (ใน BoardStage): ล็อกอยู่กับที่ สูงพอดีจอ · ซูม/เลื่อน/ปุ่มลัด/แผนที่ย่อ · จำซูมต่อคน
 *   ซูมออกไกล = กล่องแผนกยุบเหลือสรุป · เส้น "หัวหน้าของคนนี้" · ตัวกรองตามหมวดสี · ค้นหา
 *   เงินเดือน: API ตัดให้แล้วถ้าไม่มีสิทธิ์ employees.edit · มือถือ = รายการแผนกพับได้ + แผ่นล่างย้ายแผนก
 * ตรรกะล้วนอยู่ที่ lib/payroll-board.ts (มีเทสต์) · ชิ้นหน้าจออยู่ที่ components/payroll/org-board/
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPE } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/auth";
import { useLang, useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { LoadingState } from "@/components/state-views";
import { SaveBar } from "@/components/save-bar";
import { BoardFullscreenButton, BoardToolbox, type BoardToolGroup } from "@/components/board-kit";
import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { useFillHeight } from "@/components/work-stage";
import { useAvatarParts } from "@/components/avatar-maker";
import { useDeptLooks } from "@/components/avatar-maker/dept-looks";
import { useAvatarSeason } from "@/components/avatar-maker/use-season";
import { applySeason } from "@/lib/avatar-seasons";
import { useMediaQuery } from "@/lib/use-media-query";
import { useUserPref } from "@/lib/use-user-pref";
import { shortcutKey } from "@/lib/shortcut-key";
import { isTypingTarget } from "@/lib/board-kit";
import { applyAvatarMood, avatarForPerson, genderFromEmployee } from "@/lib/avatar-parts";
import {
  EMPTY_DRAFT, FIG, NO_DEPT, SUMMARY_ZOOM, cleanLayout, defaultCanvasPos, draftOps, draftSize, estimateNodeHeight, groupByZone, headOf,
  matchCard, moveInOrder, nodeColumns, nodeWidth, orderZones, packRows, pruneDraft, serverZoneOf, stageHead, stageMakeHead, stageMove, zoneOf,
  type BoardCard, type BoardDraft, type BoardView, type BoardZone, type CanvasPos,
} from "@/lib/payroll-board";
import { ORG_FIGURE_CSS, OrgFigure, OrgFigureGhost, type OrgFace } from "@/components/payroll/org-board/figure";
import { DeptNode, baht } from "@/components/payroll/org-board/dept-node";
import { BoardStage, type StageLine } from "@/components/payroll/org-board/board-stage";
import { PersonPanel } from "@/components/payroll/org-board/person-panel";
import { BoardSettings, FALLBACK_COLOR, colorByOptions, type BoardLook } from "@/components/payroll/org-board/board-settings";

type Section = { department_id: string; department_name: string; department_name_en?: string; manager_employee_id: string | null; employees: BoardCard[] };
type Layout = { dept_order: string[]; canvas_pos: CanvasPos };
type Cfg = BoardLook & Layout;
type UndoEntry = { id: number; kind: "draft"; prev: BoardDraft } | { id: number; kind: "layout"; prev: Layout };
type Drag =
  | { kind: "person"; card: BoardCard; sx: number; sy: number; moved: boolean }
  | { kind: "dept"; key: string; sx: number; sy: number; moved: boolean; start: { x: number; y: number } };
type Over = { zone: string | null; head: string | null; dept: string | null };

const DEFAULT_CFG: Cfg = { color_by: "contract_type", colors: {}, show_photo: true, card_face: "chibi", dept_order: [], canvas_pos: {} };
const NO_OVER: Over = { zone: null, head: null, dept: null };
const parseView = (v: unknown): BoardView | null => (v === "org" || v === "canvas" || v === "columns" ? v : null);
const parseBool = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);
/** เว้นซ้ายให้กล่องเครื่องมือลอย (px บนจอตอนพอดีจอ) — ซูมออกแล้วผังไม่ไปมุดใต้กล่อง (แคนวาสมีที่เว้นในตำแหน่งกรอบเองแล้ว) */
const TOOLBOX_GUTTER = 210;

const CONTRACT_EN: Record<string, string> = { permanent: "Permanent", regular_external: "Regular (external)", daily: "Daily", contractor: "Contractor", hourly: "Hourly" };
const STATUS: Record<string, [string, string]> = { active: ["ทำงานอยู่", "Active"], inactive: ["ไม่ใช้งาน", "Inactive"], resigned: ["ลาออก", "Resigned"], suspended: ["พักงาน", "Suspended"] };

function toCfg(v: Partial<Cfg> | null | undefined): Cfg {
  if (!v) return DEFAULT_CFG;
  return {
    color_by: typeof v.color_by === "string" ? v.color_by : DEFAULT_CFG.color_by,
    colors: v.colors && typeof v.colors === "object" ? v.colors : {},
    show_photo: v.show_photo !== false,
    card_face: v.card_face === "photo" ? "photo" : "chibi",
    ...cleanLayout(v),
  };
}

export default function PayrollBoardPage() {
  const t = useT(); const { lang } = useLang(); const toast = useToast();
  const { can, permsReady } = useAuth();
  const canEdit = permsReady && can("employees.edit");
  const phone = useMediaQuery("(max-width: 767px)");

  const [cards, setCards] = useState<BoardCard[]>([]);
  const [zones, setZones] = useState<BoardZone[]>([]);
  const [salaryVisible, setSalaryVisible] = useState(false);
  const [cfg, setCfg] = useState<Cfg>(DEFAULT_CFG);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState<BoardDraft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState("");
  const [cats, setCats] = useState<string[]>([]);
  const [view, setView] = useUserPref<BoardView>("payroll_board_view", "org", parseView);
  const [showLines, setShowLines] = useUserPref<boolean>("payroll_board_lines", true, parseBool);
  const [selId, setSelId] = useState<string | null>(null);
  const [cfgOpen, setCfgOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [openDepts, setOpenDepts] = useState<Set<string>>(() => new Set());

  const { extra: avatarExtra } = useAvatarParts();
  const deptLooks = useDeptLooks(avatarExtra);
  const { active: season, picks: seasonPicks } = useAvatarSeason();
  const fs = useFullscreenStage("payroll_board_fs", { phoneAlways: false });
  /** กล่องเลื่อนของพื้นที่งาน (BoardStage ส่งมาให้) — เลื่อนเองตอนลากชิดขอบ · วัดความกว้าง */
  const boxRef = useRef<HTMLDivElement>(null);
  /** px บนจอต่อ 1 px ของผัง (รวมซูม · 1 = ขนาดจริง) — มาจากพื้นที่งานกลาง WorkStage ใน BoardStage */
  const [zoom, setZoom] = useState(1);
  const summary = zoom < SUMMARY_ZOOM;
  const res = zoom > 2.2 ? 3 : zoom > 1.2 ? 2 : 1;

  // ── โหลด (ร่างที่พักไว้ไม่หาย — ตัดเฉพาะที่ไม่มีผลแล้ว) ──
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setErr(null);
    try {
      const [j, cj] = await Promise.all([
        apiFetch("/api/payroll/board").then((r) => r.json()),
        apiFetch("/api/payroll/board/config").then((r) => r.json()).catch(() => null),
      ]);
      if (j.error) { setErr(j.error); return; }
      if (cj?.config) setCfg(toCfg(cj.config));
      const sections = (j.sections ?? []) as Section[];
      const zs: BoardZone[] = [
        ...sections.map((s) => ({ key: s.department_id, name: s.department_name, name_en: s.department_name_en ?? "", muted: false, manager_employee_id: s.manager_employee_id })),
        { key: NO_DEPT, name: "", muted: true, manager_employee_id: null },
      ];
      const cs = [...sections.flatMap((s) => s.employees), ...((j.no_department ?? []) as BoardCard[])]
        .sort((a, b) => a.employee_code.localeCompare(b.employee_code));
      setZones(zs); setCards(cs);
      setSalaryVisible(j.salary_visible === true);
      setDraft((d) => pruneDraft(d, cs, zs));
    } catch { setErr(t("โหลดผังไม่ได้ ลองใหม่อีกครั้ง", "Couldn't load the board. Please try again.")); }
    finally { setLoading(false); }
  }, [t]);
  useEffect(() => { void load(); }, [load]);

  // ── ข้อมูลที่ใช้วาด ──
  const zoneKeys = useMemo(() => new Set(zones.map((z) => z.key)), [zones]);
  const ordered = useMemo(() => orderZones(zones, cfg.dept_order), [zones, cfg.dept_order]);
  const grouped = useMemo(() => groupByZone(cards, zones, draft), [cards, zones, draft]);
  // ชื่อแผนกตามภาษาหน้าจอ (ชื่ออังกฤษว่าง = ใช้ชื่อไทย)
  const nameOf = useCallback((z: { key: string; name: string; name_en?: string }) => (z.key === NO_DEPT ? t("ยังไม่ระบุแผนก", "No department") : t(z.name, z.name_en || z.name)), [t]);
  const zoneById = useMemo(() => new Map(zones.map((z) => [z.key, z])), [zones]);
  const curZone = useCallback((c: BoardCard) => zoneOf(c, draft, zoneKeys), [draft, zoneKeys]);
  /** หัวหน้าของแต่ละแผนก (ตามร่าง) — นับเฉพาะคนที่อยู่ในแผนกนั้นจริง */
  const headCard = useMemo(() => {
    const m: Record<string, BoardCard | null> = {};
    for (const z of zones) { const id = headOf(z, draft); m[z.key] = id ? (grouped[z.key] ?? []).find((c) => c.id === id) ?? null : null; }
    return m;
  }, [zones, draft, grouped]);
  const headIds = useMemo(() => new Set(Object.values(headCard).filter(Boolean).map((c) => (c as BoardCard).id)), [headCard]);
  const membersOf = useCallback((k: string) => (grouped[k] ?? []).filter((c) => c.id !== headCard[k]?.id), [grouped, headCard]);
  const ops = useMemo(() => draftOps(draft, cards, zones), [draft, cards, zones]);
  const pendingN = draftSize(ops);

  const categoryOf = useCallback((c: BoardCard): { key: string; label: string } => {
    if (cfg.color_by === "employment_status") { const s = STATUS[c.employment_status]; return { key: c.employment_status || "unknown", label: s ? t(s[0], s[1]) : (c.employment_status || t("ไม่ระบุ", "Unknown")) }; }
    if (cfg.color_by === "department") { const k = curZone(c); const z = zoneById.get(k); return { key: k === NO_DEPT ? "none" : k, label: z ? nameOf(z) : t("ยังไม่ระบุแผนก", "No department") }; }
    if (cfg.color_by === "position") return { key: c.position_id || "none", label: c.position_name || t("ไม่ระบุตำแหน่ง", "No position") };
    return { key: c.contract_type || "unknown", label: lang === "en" ? (CONTRACT_EN[c.contract_type] ?? (c.contract_type_th || "Unknown")) : (c.contract_type_th || "ไม่ระบุ") };
  }, [cfg.color_by, curZone, zoneById, nameOf, t, lang]);
  const colorOf = useCallback((c: BoardCard) => cfg.colors[categoryOf(c).key] ?? FALLBACK_COLOR, [cfg.colors, categoryOf]);
  const categories = useMemo(() => {
    const m = new Map<string, { key: string; label: string; count: number }>();
    for (const c of cards) { const k = categoryOf(c); const e = m.get(k.key); if (e) e.count++; else m.set(k.key, { ...k, count: 1 }); }
    return [...m.values()];
  }, [cards, categoryOf]);
  const isDim = useCallback((c: BoardCard) => !matchCard(c, q) || (cats.length > 0 && !cats.includes(categoryOf(c).key)), [q, cats, categoryOf]);
  const matchN = useMemo(() => cards.filter((c) => !isDim(c)).length, [cards, isDim]);

  // ตัวละคร: แต่งไว้ = ของเขา · ยังไม่แต่ง = หน้าสุ่มคงที่ + ชุดแผนก (ตามแผนกในร่าง) · หัวหน้าได้ของบนหัว
  const faces = useMemo(() => {
    const m = new Map<string, OrgFace>();
    if (cfg.card_face === "photo") return m;
    for (const c of cards) {
      const own = avatarForPerson({ saved: c.avatar_config, look: deptLooks[zoneOf(c, draft, zoneKeys)] ?? null, gender: genderFromEmployee(c.gender), seed: c.id, extra: avatarExtra, head: headIds.has(c.id) });
      // ช่วงเทศกาล = ใส่ชุดเทศกาลทับ (สุ่มคงที่ต่อคน · กดสุ่มใหม่/เลือกเองที่หน้าโปรไฟล์) — หมดเทศกาลกลับชุดเดิมเอง
      const base = applySeason(own, season, { personKey: c.id, extra: avatarExtra, pick: seasonPicks[c.id] ?? null });
      // อารมณ์วันนี้ (ถ้าเจ้าตัวตั้งไว้) เปลี่ยนตา/คิ้ว/ปาก + สติ๊กเกอร์เหนือหัว
      m.set(c.id, { cfg: applyAvatarMood(base, c.mood?.mood), extra: avatarExtra, mood: c.mood ?? null, pic3d: c.pic3d ?? null });
    }
    return m;
  }, [cards, cfg.card_face, deptLooks, draft, zoneKeys, avatarExtra, headIds, season, seasonPicks]);
  const faceOf = useCallback((c: BoardCard): OrgFace => faces.get(c.id) ?? null, [faces]);
  const salaryOf = useCallback((list: BoardCard[]) => (salaryVisible ? list.reduce((s, c) => s + (c.base_salary ?? 0), 0) : null), [salaryVisible]);

  // ── ย้อนกลับ (Ctrl+Z + แจ้งเตือน) ──
  const undoRef = useRef<UndoEntry[]>([]);
  const [undoN, setUndoN] = useState(0);
  const nextId = useRef(1);
  const live = useRef({ draft, cfg });
  live.current = { draft, cfg };
  const push = (e: Omit<UndoEntry, "id">) => {
    const id = nextId.current++;
    undoRef.current = [...undoRef.current.slice(-49), { ...e, id } as UndoEntry];
    setUndoN(undoRef.current.length);
    return id;
  };
  const patchLayout = async (l: Partial<Layout>) => {
    const j = await apiFetch("/api/payroll/board/config", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(l) }).then((r) => r.json());
    if (j.error) throw new Error(j.error);
  };
  const undoOne = useCallback(async () => {
    const e = undoRef.current[undoRef.current.length - 1];
    if (!e) return false;
    undoRef.current = undoRef.current.slice(0, -1);
    setUndoN(undoRef.current.length);
    if (e.kind === "draft") setDraft(e.prev);
    else {
      setCfg((c) => ({ ...c, ...e.prev }));
      try { await patchLayout(e.prev); } catch (x) { toast.error(x instanceof Error ? x.message : t("ย้อนกลับไม่สำเร็จ", "Couldn't undo")); }
    }
    return true;
  }, [t, toast]);
  /** ย้อนกลับไปถึงจุดของแจ้งเตือนนั้น (รวมสิ่งที่ทำหลังจากนั้น) */
  const undoTo = useCallback(async (id: number) => {
    while (undoRef.current.some((e) => e.id === id)) { if (!(await undoOne())) break; }
  }, [undoOne]);
  const undoOpt = { label: t("ย้อนกลับ", "Undo") };

  const commitDraft = (next: BoardDraft, msg: string) => {
    const prev = live.current.draft;
    if (next === prev) return;
    const id = push({ kind: "draft", prev });
    setDraft(next);
    toast.undo(msg, () => undoTo(id), undoOpt);
  };
  const saveLayout = async (patch: Partial<Layout>, msg: string) => {
    const prev: Layout = { dept_order: live.current.cfg.dept_order, canvas_pos: live.current.cfg.canvas_pos };
    setCfg((c) => ({ ...c, ...patch }));
    const id = push({ kind: "layout", prev });
    try { await patchLayout(patch); toast.undo(msg, () => undoTo(id), undoOpt); }
    catch (x) {
      undoRef.current = undoRef.current.filter((e) => e.id !== id); setUndoN(undoRef.current.length);
      setCfg((c) => ({ ...c, ...prev }));
      toast.error(x instanceof Error ? x.message : t("บันทึกไม่สำเร็จ", "Couldn't save"));
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || shortcutKey(e) !== "z") return;
      if (isTypingTarget(e.target as HTMLElement | null) || !undoRef.current.length) return;
      e.preventDefault();
      void undoOne();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undoOne]);

  // ── ย้าย / ตั้งหัวหน้า (ร่าง) ──
  const doMove = (c: BoardCard, to: string) => {
    const z = zoneById.get(to); if (!z) return;
    commitDraft(stageMove(live.current.draft, c, to, zones), t(`ย้าย ${c.nickname} ไป ${nameOf(z)} (ยังไม่บันทึก)`, `Moved ${c.nickname} to ${nameOf(z)} (not saved)`));
  };
  const doMakeHead = (c: BoardCard, k: string) => {
    const z = zoneById.get(k); if (!z || k === NO_DEPT) return;
    commitDraft(stageMakeHead(live.current.draft, c, k, zones), t(`ตั้ง ${c.nickname} เป็นหัวหน้า ${nameOf(z)} (ยังไม่บันทึก)`, `${c.nickname} is now head of ${nameOf(z)} (not saved)`));
  };
  const doToggleHead = (c: BoardCard) => {
    const k = curZone(c); const z = zoneById.get(k); if (!z || k === NO_DEPT) return;
    const isHead = headOf(z, live.current.draft) === c.id;
    commitDraft(stageHead(live.current.draft, z, isHead ? null : c.id),
      isHead ? t(`ปลด ${c.nickname} จากหัวหน้า ${nameOf(z)} (ยังไม่บันทึก)`, `Removed ${c.nickname} as head of ${nameOf(z)} (not saved)`)
        : t(`ตั้ง ${c.nickname} เป็นหัวหน้า ${nameOf(z)} (ยังไม่บันทึก)`, `${c.nickname} is now head of ${nameOf(z)} (not saved)`));
  };
  const discard = () => {
    if (!pendingN) return;
    commitDraft(EMPTY_DRAFT, t("ละทิ้งการเปลี่ยนแปลงแล้ว", "Changes discarded"));
  };

  // ── บันทึกร่างทั้งหมด (ย้าย → หัวหน้า) · บันทึกแล้วย้อนได้จากแจ้งเตือน ──
  const post = async (url: string, method: "POST" | "PATCH", body: unknown) => {
    const j = await apiFetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
    if (j.error) throw new Error(j.error);
  };
  const putMove = (id: string, k: string) => post("/api/payroll/board/move", "POST", { employee_id: id, department_id: k === NO_DEPT ? null : k });
  const putHead = (k: string, id: string | null) => post(`/api/payroll/master/departments/${k}`, "PATCH", { manager_employee_id: id ?? "" });
  const save = async () => {
    const o = draftOps(live.current.draft, cards, zones);
    if (!draftSize(o) || saving) return;
    setSaving(true);
    const done: typeof o = { moves: [], heads: [] };
    const failed: string[] = [];
    for (const m of o.moves) {
      try { await putMove(m.employee_id, m.to); done.moves.push(m); }
      catch (x) { failed.push(`${cards.find((c) => c.id === m.employee_id)?.nickname ?? "?"}: ${x instanceof Error ? x.message : ""}`); }
    }
    for (const h of o.heads) {
      try { await putHead(h.department_id, h.after); done.heads.push(h); }
      catch (x) { failed.push(`${(() => { const z = zoneById.get(h.department_id); return z ? nameOf(z) : "?"; })()}: ${x instanceof Error ? x.message : ""}`); }
    }
    setDraft((d) => {
      const moves = { ...d.moves }, heads = { ...d.heads };
      done.moves.forEach((m) => delete moves[m.employee_id]);
      done.heads.forEach((h) => delete heads[h.department_id]);
      return { moves, heads };
    });
    undoRef.current = undoRef.current.filter((e) => e.kind !== "draft"); setUndoN(undoRef.current.length);
    await load(true);
    setSaving(false);
    if (failed.length) toast.error(t(`บันทึกไม่สำเร็จ ${failed.length} รายการ — ${failed.join(" · ")}`, `${failed.length} change(s) failed — ${failed.join(" · ")}`));
    const n = done.moves.length + done.heads.length;
    if (n) {
      toast.undo(t(`บันทึกแล้ว ${n} รายการ`, `Saved ${n} change(s)`), async () => {
        try {
          for (const h of [...done.heads].reverse()) await putHead(h.department_id, h.before);
          for (const m of [...done.moves].reverse()) await putMove(m.employee_id, m.from);
          toast.success(t("ย้อนกลับเป็นแบบเดิมแล้ว", "Reverted"));
        } catch (x) { toast.error(x instanceof Error ? x.message : t("ย้อนกลับไม่สำเร็จ", "Couldn't revert")); }
        await load(true);
      }, { ...undoOpt, ms: 10000 });
    }
  };

  // ── ลาก (ตัวละคร = ย้าย/ตั้งหัวหน้า · หัวกล่องแผนก = จัดลำดับ/ย้ายกรอบ) ──
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number } | null>(null);
  const [over, setOver] = useState<Over>(NO_OVER);
  const [deptOffset, setDeptOffset] = useState<{ key: string; dx: number; dy: number } | null>(null);
  const viewRef = useRef(view); viewRef.current = view;
  const zoomRef = useRef(zoom); zoomRef.current = zoom;
  const orderedRef = useRef(ordered); orderedRef.current = ordered;

  const hitAt = (x: number, y: number): Over => {
    const el = document.elementFromPoint(x, y);
    return {
      head: el?.closest("[data-head]")?.getAttribute("data-head") ?? null,
      zone: el?.closest("[data-zone]")?.getAttribute("data-zone") ?? null,
      dept: el?.closest("[data-dept]")?.getAttribute("data-dept") ?? null,
    };
  };
  const edgeScroll = (x: number, y: number) => {
    const b = boxRef.current; if (!b) return;
    const r = b.getBoundingClientRect(), m = 48, sp = 14;
    if (x < r.left + m) b.scrollLeft -= sp; else if (x > r.right - m) b.scrollLeft += sp;
    if (y < r.top + m) b.scrollTop -= sp; else if (y > r.bottom - m) b.scrollTop += sp;
  };
  const dragMove = (e: PointerEvent) => {
    const d = dragRef.current; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
    if (d.kind === "person" && !canEdit) return;
    d.moved = true;
    edgeScroll(e.clientX, e.clientY);
    if (d.kind === "dept" && viewRef.current === "canvas") {
      const z = zoomRef.current || 1;
      setDeptOffset({ key: d.key, dx: (e.clientX - d.sx) / z, dy: (e.clientY - d.sy) / z });
      return;
    }
    setGhost({ x: e.clientX, y: e.clientY });
    setOver(hitAt(e.clientX, e.clientY));
  };
  const dragEnd = (e: PointerEvent | null) => {
    const d = dragRef.current;
    dragRef.current = null; setDrag(null); setGhost(null); setOver(NO_OVER); setDeptOffset(null);
    if (!d || !e) return;
    if (d.kind === "person") {
      if (!d.moved) { setSelId(d.card.id); return; }
      const h = hitAt(e.clientX, e.clientY);
      if (h.head) doMakeHead(d.card, h.head);
      else if (h.zone) doMove(d.card, h.zone);
      return;
    }
    if (!d.moved) return;
    if (viewRef.current === "canvas") {
      const z = zoomRef.current || 1;
      const p = { x: Math.round(d.start.x + (e.clientX - d.sx) / z), y: Math.round(d.start.y + (e.clientY - d.sy) / z) };
      void saveLayout({ canvas_pos: { ...live.current.cfg.canvas_pos, [d.key]: { x: Math.max(0, p.x), y: Math.max(0, p.y) } } }, t("ย้ายกรอบแผนกแล้ว", "Department frame moved"));
      return;
    }
    const target = hitAt(e.clientX, e.clientY).dept;
    if (!target || target === d.key) return;
    const keys = orderedRef.current.map((z) => z.key);
    void saveLayout({ dept_order: moveInOrder(keys, d.key, target) }, t("จัดลำดับแผนกแล้ว", "Departments reordered"));
  };
  // ตัวจัดการล่าสุด (อ่านค่าปัจจุบันทุกครั้ง) — ผูกกับหน้าต่างทันทีตอนกดลง กันกดเร็ว ๆ แล้วปล่อยก่อนผูกทัน (แตะแล้วไม่เปิด)
  const dragFns = useRef({ move: dragMove, end: dragEnd });
  dragFns.current = { move: dragMove, end: dragEnd };
  const unbindDrag = useRef<(() => void) | null>(null);
  const startDrag = (d: Drag) => {
    unbindDrag.current?.();
    dragRef.current = d; setDrag(d);
    const onMove = (e: PointerEvent) => dragFns.current.move(e);
    const stop = (e: PointerEvent | null) => { unbindDrag.current?.(); dragFns.current.end(e); };
    const onUp = (e: PointerEvent) => stop(e);
    const onCancel = () => stop(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") stop(null); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    unbindDrag.current = () => {
      window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel); window.removeEventListener("keydown", onKey);
      unbindDrag.current = null;
    };
  };
  useEffect(() => () => unbindDrag.current?.(), []);
  const onFigureDown = (e: RPE<HTMLDivElement>, c: BoardCard) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    startDrag({ kind: "person", card: c, sx: e.clientX, sy: e.clientY, moved: false });
  };
  const onGripDown = (e: RPE<HTMLElement>, key: string, start: { x: number; y: number }) => {
    if (e.button !== 0 || !canEdit) return;
    e.stopPropagation();
    startDrag({ kind: "dept", key, sx: e.clientX, sy: e.clientY, moved: false, start });
  };

  // ── ขนาดพื้นที่ (ตัดแถวผังองค์กร / วางกรอบแคนวาสเริ่มต้น) ──
  const [boxW, setBoxW] = useState(1200);
  useEffect(() => {
    const b = boxRef.current; if (!b) return;
    const ro = new ResizeObserver(() => setBoxW(b.clientWidth || 1200));
    ro.observe(b);
    return () => ro.disconnect();
  }, [loading, phone]);
  const budget = Math.max(900, boxW - 260);
  const nodeItems = useMemo(() => ordered.map((z) => ({ key: z.key, members: (grouped[z.key] ?? []).filter((c) => c.id !== headCard[z.key]?.id).length, headSlot: z.key !== NO_DEPT })), [ordered, grouped, headCard]);
  const defaults = useMemo(() => defaultCanvasPos(nodeItems, budget + 200, { x: 210, y: 24 }), [nodeItems, budget]);
  const posOf = useCallback((k: string) => cfg.canvas_pos[k] ?? defaults[k] ?? { x: 210, y: 24 }, [cfg.canvas_pos, defaults]);

  const lines = useMemo<StageLine[]>(() => (showLines ? cards.filter((c) => c.supervisor_id && cards.some((x) => x.id === c.supervisor_id)).map((c) => ({ from: c.supervisor_id as string, to: c.id })) : []), [cards, showLines]);
  const layoutKey = `${view}|${summary}|${JSON.stringify(draft)}|${cards.length}|${ordered.map((z) => z.key).join()}|${JSON.stringify(cfg.canvas_pos)}|${cfg.card_face}|${showLines}`;
  const printHref = (k: string) => `/print/employee-board?dept=${encodeURIComponent(k)}`;

  const renderFigure = (c: BoardCard, size: "md" | "lg") => (
    <OrgFigure key={c.id} c={c} face={faceOf(c)} color={colorOf(c)} size={size} showPhoto={cfg.show_photo}
      isHead={headIds.has(c.id)} moved={curZone(c) !== serverZoneOf(c, zoneKeys)} dim={isDim(c)}
      dragging={drag?.kind === "person" && drag.moved && drag.card.id === c.id} draggable={canEdit && !phone} res={res}
      onPointerDown={(e) => onFigureDown(e, c)} onOpen={() => setSelId(c.id)} />
  );
  const renderNode = (z: BoardZone, opts: { cols?: number; style?: React.CSSProperties; start?: { x: number; y: number } } = {}) => {
    const members = membersOf(z.key);
    const head = headCard[z.key] ?? null;
    const isDeptDrag = drag?.kind === "dept" && drag.moved;
    return (
      <DeptNode key={z.key} zoneKey={z.key} name={nameOf(z)} head={head} members={members}
        cols={opts.cols ?? nodeColumns(members.length)} summary={summary && !phone} salary={salaryOf(grouped[z.key] ?? [])}
        canEdit={canEdit && !phone} showLines={showLines} printHref={printHref(z.key)}
        over={drag?.kind === "person" && drag.moved ? (over.head === z.key ? "head" : over.zone === z.key ? "zone" : null) : null}
        reorderOver={!!isDeptDrag && view !== "canvas" && over.dept === z.key && drag?.kind === "dept" && drag.key !== z.key}
        headChanged={Object.prototype.hasOwnProperty.call(draft.heads, z.key)}
        renderFigure={renderFigure} faceOf={faceOf} style={opts.style}
        gripTitle={view === "canvas" ? t("ลากเพื่อย้ายกรอบ", "Drag to move this frame") : t("ลากเพื่อจัดลำดับแผนก", "Drag to reorder departments")}
        onGripDown={(e) => onGripDown(e, z.key, opts.start ?? { x: 0, y: 0 })} />
    );
  };

  // ── มุมมอง ──
  const allSalary = salaryOf(cards);
  const deptCount = zones.filter((z) => z.key !== NO_DEPT).length;
  const companyNode = (
    <div className="inline-flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-[0_6px_24px_rgba(15,23,42,0.06)]">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white"><Icon value="i:building-factory-2" size={22} /></span>
      <div>
        <div className={`font-bold text-slate-800 ${summary ? "text-3xl" : "text-base"}`}>{t("ทั้งบริษัท", "Whole company")}</div>
        <div className={`text-slate-500 ${summary ? "text-xl" : "text-xs"}`}>
          {t(`${cards.length} คน · ${deptCount} แผนก`, `${cards.length} people · ${deptCount} departments`)}
          {allSalary !== null && <> · <b className="tabular-nums text-slate-700">{baht(allSalary)}</b></>}
        </div>
      </div>
    </div>
  );
  const orgRows = useMemo(() => packRows(nodeItems.map((i) => nodeWidth(i.members)), budget, 12).map((r) => r.map((i) => ordered[i])), [nodeItems, budget, ordered]);
  const world = view === "canvas" ? (() => {
    let w = 0, h = 0;
    for (const it of nodeItems) { const p = posOf(it.key); w = Math.max(w, p.x + nodeWidth(it.members)); h = Math.max(h, p.y + estimateNodeHeight(it.members, it.headSlot)); }
    return (
      <div className="relative" style={{ width: w + 240, height: h + 240 }}>
        {ordered.map((z) => {
          const p = posOf(z.key); const off = deptOffset?.key === z.key ? deptOffset : null;
          return renderNode(z, { start: p, style: { position: "absolute", left: p.x + (off?.dx ?? 0), top: p.y + (off?.dy ?? 0), zIndex: off ? 20 : undefined } });
        })}
      </div>
    );
  })() : view === "columns" ? (
    <div className="flex items-start gap-4 py-6 pr-6">{ordered.map((z) => renderNode(z, { cols: 3 }))}</div>
  ) : (
    <div className="py-6 pr-6">
      {companyNode}
      <div aria-hidden className="ml-7 h-6 border-l-2 border-slate-300" />
      <div className="ml-7">
        {orgRows.map((row, ri) => (
          <div key={ri} className={`relative pl-3 ${ri < orgRows.length - 1 ? "border-l-2 border-slate-300 pb-8" : ""}`}>
            <div className="flex items-start gap-3">
              {row.map((z, i) => (
                <div key={z.key} className="relative pt-6">
                  <span aria-hidden className="absolute -left-3 top-0 border-t-2 border-slate-300" style={{ width: i === row.length - 1 ? "calc(50% + 12px)" : "calc(100% + 12px)" }} />
                  <span aria-hidden className="absolute left-1/2 top-0 h-6 border-l-2 border-slate-300" />
                  {renderNode(z)}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const viewTools: BoardToolGroup[] = [
    { key: "view", label: t("มุมมอง", "View"), tools: [
      { key: "org", icon: "i:sitemap", label: t("ผังองค์กร", "Org chart"), hotkey: "O", active: view === "org", onClick: () => setView("org") },
      { key: "canvas", icon: "i:layout-board", label: t("แคนวาส", "Canvas"), hotkey: "C", active: view === "canvas", onClick: () => setView("canvas") },
      { key: "columns", icon: "i:columns", label: t("คอลัมน์", "Columns"), hotkey: "K", active: view === "columns", onClick: () => setView("columns") },
    ] },
    { key: "show", label: t("แสดง", "Show"), tools: [
      { key: "lines", icon: "i:hierarchy-2", label: t("เส้นหัวหน้า–ลูกทีม", "Reporting lines"), hotkey: "L", active: showLines, onClick: () => setShowLines(!showLines) },
    ] },
    ...(canEdit ? [{ key: "edit", label: t("แก้ไข", "Edit"), tools: [
      { key: "undo", icon: "i:arrow-back-up", label: t("ย้อนกลับ", "Undo"), hint: "Ctrl+Z", disabled: undoN === 0, onClick: () => void undoOne() },
      ...(view === "canvas" ? [{ key: "relayout", icon: "i:refresh", label: t("จัดกรอบใหม่ทั้งหมด", "Reset frame positions"), disabled: Object.keys(cfg.canvas_pos).length === 0,
        onClick: () => void saveLayout({ canvas_pos: {} }, t("จัดกรอบแผนกใหม่แล้ว", "Frames reset")) }] : []),
    ] }] : []),
  ];

  const sel = selId ? cards.find((c) => c.id === selId) ?? null : null;
  const selZone = sel ? curZone(sel) : NO_DEPT;
  const ghostHint = drag?.kind === "person" ? (over.head ? t(`ตั้งเป็นหัวหน้า ${nameOf(zoneById.get(over.head) ?? { key: "", name: "" })}`, `Make head of ${nameOf(zoneById.get(over.head) ?? { key: "", name: "" })}`)
    : over.zone && over.zone !== curZone(drag.card) ? t(`ย้ายไป ${nameOf(zoneById.get(over.zone) ?? { key: "", name: "" })}`, `Move to ${nameOf(zoneById.get(over.zone) ?? { key: "", name: "" })}`) : null) : null;

  // ── ส่วนบน: ค้นหา + ตัวกรองหมวดสี ──
  const filterBar = (
    <div className="flex flex-wrap items-center gap-2">
      <label className="relative">
        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon value="i:search" /></span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหา รหัส / ชื่อ", "Search code / name")}
          className="h-9 w-48 rounded-lg border border-slate-300 bg-white pl-8 pr-2 text-sm" />
      </label>
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-0.5">
        <button type="button" onClick={() => setCats([])}
          className={`h-8 shrink-0 rounded-full border px-3 text-xs ${cats.length === 0 ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
          {t(`ทั้งหมด ${cards.length}`, `All ${cards.length}`)}
        </button>
        {categories.map((c) => {
          const on = cats.includes(c.key);
          const color = cfg.colors[c.key] ?? FALLBACK_COLOR;
          return (
            <button key={c.key} type="button" onClick={() => setCats((s) => (on ? s.filter((x) => x !== c.key) : [...s, c.key]))} aria-pressed={on}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs transition ${on ? "text-white shadow-sm" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
              style={on ? { background: color, borderColor: color } : undefined}>
              {!on && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />}
              {c.label} <span className={on ? "text-white/80" : "text-slate-400"}>{c.count}</span>
            </button>
          );
        })}
      </div>
      {(q || cats.length > 0) && <span className="shrink-0 text-xs text-slate-500">{t(`ตรง ${matchN} คน`, `${matchN} match`)}</span>}
    </div>
  );

  const printMenu = (
    <div className="relative">
      <span className="inline-flex h-9 overflow-hidden whitespace-nowrap rounded-lg border border-slate-300 bg-white text-sm text-slate-600">
        <a href={printHref("__all__")} target="_blank" rel="noreferrer" title={t("พิมพ์พนักงานทั้งหมด แผนกละ 1 หน้า", "Print everyone, one page per department")} className="inline-flex items-center gap-1.5 px-3 hover:bg-slate-50"><Icon value="i:printer" /><span className="hidden lg:inline">{t("พิมพ์", "Print")}</span></a>
        <button type="button" onClick={() => setPrintOpen((v) => !v)} title={t("เลือกพิมพ์ทีละแผนก / แบบต่อเนื่อง", "Print one department / continuous")} aria-label={t("ตัวเลือกพิมพ์", "Print options")} className="border-l border-slate-300 px-2 hover:bg-slate-50"><Icon value="i:chevron-down" /></button>
      </span>
      {printOpen && (<>
        <div className="fixed inset-0 z-40" onClick={() => setPrintOpen(false)} />
        <div className="absolute right-0 top-full z-50 mt-1 max-h-[70vh] w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg">
          <a href={printHref("__all__")} target="_blank" rel="noreferrer" onClick={() => setPrintOpen(false)} className="block bg-indigo-50/60 px-3 py-2 font-medium text-indigo-700 hover:bg-indigo-50">{t("พิมพ์ทุกแผนก — แผนกละ 1 หน้า", "All departments — one page each")}<div className="text-[11px] font-normal text-indigo-400">{t("เหมาะแจกให้หัวหน้าแต่ละแผนก", "Good for handing to each head")}</div></a>
          <a href={`${printHref("__all__")}&layout=flow`} target="_blank" rel="noreferrer" onClick={() => setPrintOpen(false)} className="block px-3 py-2 text-slate-700 hover:bg-slate-50">{t("พิมพ์ทุกแผนก — ต่อเนื่องชุดเดียว", "All departments — continuous")}<div className="text-[11px] text-slate-400">{t(`ประหยัดกระดาษ · ${cards.length} คน`, `Saves paper · ${cards.length} people`)}</div></a>
          <div className="border-t border-slate-100 px-3 pb-1 pt-2 text-[11px] text-slate-400">{t("พิมพ์ทีละแผนก", "One department")}</div>
          {ordered.filter((z) => (grouped[z.key] ?? []).length > 0 || z.key !== NO_DEPT).map((z) => (
            <a key={z.key} href={printHref(z.key)} target="_blank" rel="noreferrer" onClick={() => setPrintOpen(false)} className="flex items-center justify-between px-3 py-1.5 text-slate-700 hover:bg-slate-50">
              <span className="truncate">{nameOf(z)}</span><span className="ml-2 shrink-0 text-[11px] text-slate-400">{(grouped[z.key] ?? []).length}</span>
            </a>
          ))}
          {pendingN > 0 && <div className="border-t border-slate-100 px-3 py-2 text-[11px] text-amber-600">{t(`มีการเปลี่ยนแปลงที่ยังไม่บันทึก ${pendingN} รายการ — ใบพิมพ์ใช้ข้อมูลที่บันทึกแล้วเท่านั้น`, `${pendingN} unsaved change(s) — printouts use saved data only`)}</div>}
        </div>
      </>)}
    </div>
  );

  // แบบ A: พื้นที่งาน + คำอธิบาย สูงพอดีจอ (เต็มจอ = FullscreenStage จัดให้เอง) · เปิดเมื่อกล่องโผล่แล้ว (โหลดเสร็จ · ไม่ใช่มือถือ)
  const stageShown = !loading && !(err && cards.length === 0) && !phone;
  const fillRef = useRef<HTMLDivElement>(null);
  const fillH = useFillHeight(fillRef, { min: 480, gap: 24, enabled: stageShown && !fs.on });

  const undoBtn = canEdit ? (
    <button type="button" onClick={() => void undoOne()} disabled={undoN === 0} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อนกลับ", "Undo")}
      className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:arrow-back-up" /></button>
  ) : null;

  return (
    <div className={phone ? "space-y-3 p-3 pb-28" : "space-y-3 p-4 lg:p-6"}>
      <style>{ORG_FIGURE_CSS}</style>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-800"><Icon value="i:sitemap" />{t("ผังพนักงาน", "Org board")}</h1>
          <p className="text-sm text-slate-500">
            {canEdit && !phone ? t("ลากตัวละครข้ามแผนก = ย้าย · ลากไปช่อง ⭐ = ตั้งหัวหน้า · กดบันทึกทีเดียว", "Drag a character to another department to move · drop on ⭐ to make head · save once")
              : t("กดที่ตัวละครเพื่อดูรายละเอียด", "Tap a character for details")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEdit && <button type="button" onClick={() => setCfgOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:palette" /><span className="hidden sm:inline">{t("ตั้งค่าหน้าตา", "Look")}</span></button>}
          {printMenu}
          <Link href="/payroll/employees" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:table" /><span className="hidden sm:inline">{t("ตาราง", "Table")}</span></Link>
        </div>
      </div>

      {err && <div className="flex items-center justify-between gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{err}<button type="button" onClick={() => void load()} className="rounded-lg border border-red-200 px-3 py-1 text-xs hover:bg-red-100">{t("ลองใหม่", "Retry")}</button></div>}

      {loading ? <LoadingState /> : err && cards.length === 0 ? null : phone ? (
        <>
          {filterBar}
          <div className="space-y-2">
            {ordered.map((z) => {
              const list = grouped[z.key] ?? [];
              if (z.key === NO_DEPT && list.length === 0) return null;
              const open = openDepts.has(z.key) || !!q || cats.length > 0;
              const head = headCard[z.key] ?? null;
              const sal = salaryOf(list);
              return (
                <section key={z.key} className={`overflow-hidden rounded-2xl border ${z.key === NO_DEPT ? "border-dashed border-slate-300 bg-slate-50" : "border-slate-200 bg-white"}`}>
                  <button type="button" onClick={() => setOpenDepts((s) => { const n = new Set(s); if (n.has(z.key)) n.delete(z.key); else n.add(z.key); return n; })}
                    className="flex w-full items-center gap-2 px-3 py-2.5 text-left" aria-expanded={open}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-slate-800">{nameOf(z)}</div>
                      <div className="text-[11px] text-slate-500">{t(`${list.length} คน`, `${list.length} people`)}{sal !== null && <> · {baht(sal)}</>}{head && <> · <span className="text-amber-600">★ {head.nickname}</span></>}</div>
                    </div>
                    <Icon value={open ? "i:chevron-up" : "i:chevron-down"} className="text-slate-400" />
                  </button>
                  {open && (
                    <div className="grid justify-items-center gap-y-2 px-2 pb-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${FIG.cell}px, 1fr))` }}>
                      {(head ? [head, ...list.filter((c) => c.id !== head.id)] : list).map((c) => renderFigure(c, "md"))}
                      {list.length === 0 && <div className="col-span-full py-3 text-xs text-slate-400">{t("ยังไม่มีพนักงาน", "No employees")}</div>}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
          {canEdit && pendingN > 0 && (
            <div className="fixed inset-x-3 bottom-3 z-30">
              <SaveBar dirty={pendingN > 0} saving={saving} onSave={save} onDiscard={discard} saveLabel={t(`บันทึก (${pendingN})`, `Save (${pendingN})`)} extra={undoBtn} />
            </div>
          )}
        </>
      ) : (
        <FullscreenStage fs={fs} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">{filterBar}</div>
            {canEdit && (
              <div className="flex shrink-0 items-center gap-2">
                {undoBtn}
                <SaveBar variant="inline" dirty={pendingN > 0} saving={saving} onSave={save} onDiscard={discard}
                  saveLabel={pendingN ? t(`บันทึก (${pendingN})`, `Save (${pendingN})`) : t("บันทึก", "Save")} />
              </div>
            )}
          </div>
          <div ref={fillRef} className={`flex flex-col gap-3 ${fs.on ? "min-h-0 flex-1" : "min-h-[480px]"}`} style={fs.on ? undefined : { height: fillH ?? undefined }}>
            <BoardStage boxRef={boxRef} onScale={setZoom} collapsed={summary} sizeKey={view} gutter={view === "canvas" ? 0 : TOOLBOX_GUTTER}
              lines={lines} layoutKey={layoutKey} className="min-h-0 flex-1"
              tools={<BoardFullscreenButton on={fs.on} onToggle={fs.toggle} />}
              overlay={<BoardToolbox prefKey="payroll_board_toolbox" groups={viewTools} phone="hide"
                extraShortcuts={[
                  { keys: "Ctrl+S", label: t("บันทึก", "Save") }, { keys: "Esc", label: t("ยกเลิกการลาก", "Cancel drag") },
                  { keys: "Ctrl+0", label: t("พอดีจอ", "Fit to screen") }, { keys: "Ctrl+1", label: t("ขนาดจริง", "Actual size") },
                  { keys: "Ctrl + / −", label: t("ซูมเข้า / ออก", "Zoom in / out") },
                  { keys: t("Space ค้าง + ลาก", "Hold Space + drag"), label: t("เลื่อนผัง (หรือลากด้วยปุ่มกลางเมาส์)", "Pan the board (or drag with the middle mouse button)") },
                ]} />}>
              {world}
            </BoardStage>
            <Legend t={t} salaryVisible={salaryVisible} />
          </div>
        </FullscreenStage>
      )}

      {ghost && drag?.kind === "person" && (
        <OrgFigureGhost c={drag.card} face={faceOf(drag.card)} color={colorOf(drag.card)} showPhoto={cfg.show_photo} x={ghost.x} y={ghost.y} hint={ghostHint} />
      )}
      {ghost && drag?.kind === "dept" && (
        <div className="pointer-events-none fixed z-[60] -translate-x-1/2 -translate-y-1/2 rounded-xl bg-slate-900/90 px-3 py-1.5 text-sm font-medium text-white shadow-lg" style={{ left: ghost.x, top: ghost.y }}>
          {nameOf(zoneById.get(drag.key) ?? { key: drag.key, name: "" })}
        </div>
      )}

      {sel && (
        <PersonPanel c={sel} phone={phone} onClose={() => setSelId(null)}
          face={faceOf(sel)} color={colorOf(sel)} categoryLabel={categoryOf(sel).label} showPhoto={cfg.show_photo}
          autoFace={avatarForPerson({ look: deptLooks[selZone] ?? null, gender: genderFromEmployee(sel.gender), seed: sel.id, extra: avatarExtra, head: headIds.has(sel.id) })}
          deptLook={deptLooks[sel.department_id] ?? null} extra={avatarExtra}
          zones={ordered.map((z) => ({ key: z.key, name: nameOf(z) }))} zone={selZone} serverZone={serverZoneOf(sel, zoneKeys)}
          isHead={headIds.has(sel.id)} headChanged={Object.prototype.hasOwnProperty.call(draft.heads, selZone)}
          canEdit={canEdit} salaryVisible={salaryVisible}
          onMove={(k) => doMove(sel, k)} onToggleHead={() => doToggleHead(sel)} onChanged={() => void load(true)} />
      )}

      {cfgOpen && (
        <BoardSettings open look={cfg} categories={categories} onClose={() => setCfgOpen(false)}
          onSaved={(next) => { setCfg((c) => ({ ...c, ...next })); setCfgOpen(false); }} />
      )}
    </div>
  );
}

function Legend({ t, salaryVisible }: { t: (th: string, en: string) => string; salaryVisible: boolean }) {
  const item = (icon: string, cls: string, label: string) => (
    <span className="inline-flex items-center gap-1"><span className={`flex h-4 w-4 items-center justify-center rounded-full text-white ${cls}`}><Icon value={icon} size={10} /></span>{label}</span>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
      {item("i:crown", "bg-amber-400", t("หัวหน้าแผนก", "Department head"))}
      {item("i:users", "bg-slate-600", t("มีลูกน้อง", "Has team"))}
      {item("i:alert-triangle", "bg-red-500", t("ใบเตือน", "Warnings"))}
      {item("i:repeat", "bg-emerald-500", t("รายการประจำ", "Recurring pay"))}
      <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-full bg-amber-400" />{t("ย้ายแล้ว ยังไม่บันทึก", "Moved, not saved")}</span>
      <span>{t("Ctrl+ลูกกลิ้ง = ซูม · ลากพื้นว่าง / Space ค้าง / ปุ่มกลางเมาส์ = เลื่อน · Ctrl+0 = พอดีจอ · ซูมออกไกล = ดูสรุป · กด ? = ปุ่มลัด", "Ctrl+wheel = zoom · drag empty space / hold Space / middle mouse = pan · Ctrl+0 = fit · zoom far out = summary · ? = shortcuts")}</span>
      {!salaryVisible && <span className="inline-flex items-center gap-1 text-slate-400"><Icon value="i:lock" />{t("เงินเดือนซ่อนอยู่ (ไม่มีสิทธิ์)", "Salaries hidden (no permission)")}</span>}
    </div>
  );
}
