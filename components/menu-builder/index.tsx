"use client";
/**
 * 🧩 จัดเมนูแบบลากวาง — หน้า /admin/menu แบบใหม่ (เจ้าของเลือก widget แบบ B + ข้อเสนอ 1-5 · 2026-11-29)
 *   ซ้าย = ต้นไม้ แอป › หมวด › เมนู › เมนูย่อย (ลากได้ทุกชั้น) + "ยังไม่อยู่ในแอปไหน" + ถังขยะ
 *   กลาง = แผงแก้เมนู/แอปที่เลือก · ขวา = พรีวิวแถบจริง PC/มือถือ "ดูแบบคนนี้"
 *   มือถือ = ต้นไม้คอลัมน์เดียว · แตะเมนู = แผ่นแก้จากด้านล่าง · ปุ่มพรีวิว = แผ่นพรีวิว
 *
 * ลาก (กดค้างที่หูจับ ⠿ — มือถือกดค้างแป๊บหนึ่ง):
 *   เมนู → ขอบบน/ล่างของเมนูอื่น = วางก่อน/หลัง · กลางเมนู = เป็นเมนูย่อย · หัวหมวด = ท้ายหมวด · หัวแอป = เข้าแอปนั้น
 *        → "ยังไม่อยู่ในแอปไหน" = เอาออกจากแอป · ถังขยะ = ทิ้ง (ปิดทั้งระบบ กู้คืนได้)
 *        ย้าย/ก๊อป: ปุ่มบนแถบเครื่องมือ หรือกด Ctrl/Alt ค้างตอนปล่อย = ก๊อป (อยู่หลายแอป)
 *   แอป → เรียงแอปบนแถบ · หัวหมวด → เรียงหมวดในแอป
 *   ติ๊กหลายเมนู (ของกลาง select-mode) แล้วลากตัวที่ติ๊ก = ลากทั้งชุด
 * ทุกอย่างลง "ร่าง" (lib/menu-builder) → ย้อนกลับ/ทำซ้ำได้ทีละขั้น · บันทึกทีเดียวผ่าน API เดิม (มีประวัติทุกช่อง)
 *   หลังบันทึก → แจ้งผลมุมจอมีปุ่ม "ย้อนการบันทึก" (ยิงแผนกลับทาง)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext, DragOverlay, PointerSensor, TouchSensor, KeyboardSensor, useSensor, useSensors, useDraggable, useDroppable,
  pointerWithin, closestCenter, type CollisionDetection, type DragEndEvent, type DragMoveEvent, type DragStartEvent,
} from "@dnd-kit/core";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { ConfirmDialog } from "@/components/modal";
import { LoadingState } from "@/components/state-views";
import { useSelectMode, SelectModeBar } from "@/components/select-mode";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { menuPlace } from "@/lib/app-menu-layout";
import type { MenuViewer } from "@/lib/menu-visibility";
import type { Role } from "@/components/app-settings-panel/menus-tab";
import {
  buildState, appTree, looseMenus, trashedMenus, matchesFilter, nobodySees, hasKids, inApp,
  dropMenus, removeFromApp, trashMenus, restoreMenus, reorderApps, reorderSections, renameSection, addSection,
  setMenuFields, setMenuApps, setMenuPlace, setParent, updateApp, planSave, describePlan, DEFAULT_SECTION, LOOSE,
  type MBApp, type MBState, type MBFilter, type DropTarget, type SaveStep,
} from "@/lib/menu-builder";
import { MenuEditPanel, AppEditPanel } from "./edit-panel";
import { MenuPreview } from "./preview";

type Focus = { kind: "menu"; id: string; app: string | null } | { kind: "app"; key: string } | null;
type Hist = { label: string; state: MBState };
type Zone = "before" | "after" | "nest";
type RowData = { type: "row"; app: string; id: string; section: string; parentId: string | null; nextId: string | null };
type DropData = RowData | { type: "section"; app: string; section: string } | { type: "app"; app: string } | { type: "loose" } | { type: "trash" };
type DragData = { type: "menu"; app: string | null; id: string } | { type: "app"; app: string } | { type: "section"; app: string; section: string };
type Person = { id: string; name: string; role: string };

const rowKey = (app: string | null, id: string) => `${app ?? LOOSE}|${id}`;
const splitKey = (k: string) => { const i = k.indexOf("|"); const a = k.slice(0, i); return { app: a === LOOSE ? null : a, id: k.slice(i + 1) }; };
const jsonOf = async (r: Response) => { const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ"); return j; };
const FILTERS: [MBFilter, string][] = [["all", "ทั้งหมด"], ["loose", "ยังไม่อยู่ในแอปไหน"], ["hidden", "ถูกซ่อน"], ["nobody", "ไม่มีใครเห็น"], ["multi", "อยู่หลายแอป"]];

/** ชนกับอะไร: ชี้อยู่บนอะไรเอาอันนั้น (แถวในสุดก่อน) ไม่งั้นใกล้สุด */
const collide: CollisionDetection = (args) => {
  const hit = pointerWithin(args);
  if (hit.length) {
    const rank = (id: string) => (id.startsWith("drow:") ? 0 : id.startsWith("dsec:") ? 1 : 2);
    return [...hit].sort((a, b) => rank(String(a.id)) - rank(String(b.id)));
  }
  return closestCenter(args);
};

async function runSteps(steps: SaveStep[]): Promise<string[]> {
  const errs: string[] = [];
  for (const s of steps) {
    try {
      if (s.kind === "app") await jsonOf(await apiFetch("/api/menu/apps", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, patch: s.patch }) }));
      else if (s.kind === "sections") await jsonOf(await apiFetch("/api/menu/sections", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "reorder", app_key: s.app_key, order: s.order }) }));
      else await jsonOf(await apiFetch("/api/menu", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: s.id, ...(s.patch ? { patch: s.patch } : {}), ...(s.app_override ? { app_override: s.app_override } : {}) }) }));
    } catch (e) {
      const who = s.kind === "sections" ? `ลำดับหมวด (${s.app_key})` : s.label;
      errs.push(`${who}: ${e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"}`);
    }
  }
  return errs;
}

export function MenuBuilder() {
  const toast = useToast();
  const wide = useMediaQuery("(min-width: 1024px)");
  const [orig, setOrig] = useState<MBState | null>(null);
  const origRef = useRef<MBState | null>(null);
  // ร่าง + ขั้นที่ย้อนได้ เก็บก้อนเดียว (อัปเดตพร้อมกันเสมอ)
  const [hist, setHist] = useState<{ draft: MBState | null; past: Hist[]; future: Hist[] }>({ draft: null, past: [], future: [] });
  const { draft, past, future } = hist;
  const resetDraft = (st: MBState | null) => setHist({ draft: st, past: [], future: [] });
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [rounds, setRounds] = useState<{ at: Date; summary: string; before: MBState }[]>([]);
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [rolePerms, setRolePerms] = useState<Set<string>>(new Set());
  const [permDefs, setPermDefs] = useState<Map<string, string>>(new Map());
  const [people, setPeople] = useState<Person[]>([]);

  const load = useCallback(async () => {
    setLoadErr(null);
    try {
      const [m, a, s] = await Promise.all([
        apiFetch("/api/menu?all=1").then(jsonOf), apiFetch("/api/menu/apps").then(jsonOf), apiFetch("/api/menu/sections").then(jsonOf).catch(() => ({ data: [] })),
      ]);
      const st = buildState((a.data ?? []) as MBApp[], m.data ?? [], s.data ?? []);
      origRef.current = st; setOrig(st); resetDraft(st);
      return st;
    } catch (e) { setLoadErr(e instanceof Error ? e.message : "โหลดเมนูไม่สำเร็จ"); return null; }
  }, []);
  useEffect(() => {
    void load();
    apiFetch("/api/admin/roles").then((r) => r.json()).then((j) => {
      if (j.error) return;
      setRoles(((j.roles ?? []) as Role[]).filter((r) => r.active !== false));
      setRolePerms(new Set(((j.matrix ?? []) as { role_key: string; permission_key: string }[]).map((x) => `${x.role_key}|${x.permission_key}`)));
      setPermDefs(new Map(((j.permissions ?? []) as { key: string; label: string }[]).map((p) => [p.key, p.label])));
    }).catch(() => {});
    apiFetch("/api/admin/users").then((r) => r.json()).then((u) => {
      if (u.error) return;
      setPeople(((u.data ?? []) as { id: string; display_name?: string; username?: string; email?: string; role: string; active?: boolean }[])
        .filter((x) => x.active).map((x) => ({ id: x.id, name: (x.display_name || x.username || x.email || "").trim() || "(ไม่มีชื่อ)", role: x.role }))
        .sort((p, q) => p.name.localeCompare(q.name, "th")));
    }).catch(() => {});
  }, [load]);

  const plan = useMemo(() => (orig && draft ? planSave(orig, draft) : []), [orig, draft]);
  const dirty = plan.length > 0;
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  // ── ร่าง + ย้อนกลับ/ทำซ้ำ ──
  const commit = useCallback((next: MBState, label: string, opts: { toast?: boolean } = {}) => {
    setHist((h) => (!h.draft || next === h.draft ? h : { draft: next, past: [...h.past.slice(-99), { label, state: h.draft }], future: [] }));
    if (opts.toast !== false) toast.undo(label, () => undoRef.current());
  }, [toast]);
  const undo = useCallback(() => setHist((h) => {
    const last = h.past[h.past.length - 1];
    if (!last || !h.draft) return h;
    return { draft: last.state, past: h.past.slice(0, -1), future: [{ label: last.label, state: h.draft }, ...h.future] };
  }), []);
  const undoRef = useRef(undo); undoRef.current = undo;
  const redo = useCallback(() => setHist((h) => {
    const [first, ...rest] = h.future;
    if (!first || !h.draft) return h;
    return { draft: first.state, past: [...h.past, { label: first.label, state: h.draft }], future: rest };
  }), []);
  /** ย้อนไปก่อนขั้นที่ i (ขั้นหลังจากนั้นยังทำซ้ำได้) */
  const jumpTo = (i: number) => setHist((h) => {
    if (!h.draft || !h.past[i]) return h;
    const n = h.past.length;
    const redoSteps = h.past.slice(i).map((x, k) => ({ label: x.label, state: i + k + 1 < n ? h.past[i + k + 1].state : h.draft! }));
    return { draft: h.past[i].state, past: h.past.slice(0, i), future: [...redoSteps, ...h.future] };
  });
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if ((e.ctrlKey || e.metaKey) && (e.code === "KeyZ")) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if ((e.ctrlKey || e.metaKey) && e.code === "KeyY") { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [undo, redo]);

  // ── ค้นหา / กรอง / เลือกหลายเมนู ──
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<MBFilter>("all");
  const filtering = filter !== "all" || q.trim() !== "";
  const [openApps, setOpenApps] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState<Focus>(null);
  const [mode, setMode] = useState<"move" | "copy">("move");
  const [showTrash, setShowTrash] = useState(false);
  const [sheet, setSheet] = useState<"edit" | "preview" | "history" | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [renaming, setRenaming] = useState<{ app: string; name: string; value: string } | null>(null);

  const visibleRows = useMemo(() => {
    if (!draft) return [] as string[];
    const out: string[] = [];
    for (const a of draft.apps) {
      if (!filtering && !openApps.has(a.key)) continue;
      for (const s of appTree(draft, a.key)) for (const it of s.items) {
        const kids = it.kids.filter((k) => !filtering || matchesFilter(k, filter, q));
        if (!filtering || matchesFilter(it.menu, filter, q) || kids.length) out.push(rowKey(a.key, it.menu.id));
        for (const k of kids) out.push(rowKey(a.key, k.id));
      }
    }
    for (const m of looseMenus(draft)) if (!filtering || matchesFilter(m, filter, q)) out.push(rowKey(null, m.id));
    return out;
  }, [draft, filtering, filter, q, openApps]);
  const sm = useSelectMode({ order: visibleRows, selected, onChange: setSelected });

  // ── ดูแบบคนนี้ ──
  const [viewerKey, setViewerKey] = useState("");
  const [userPerms, setUserPerms] = useState<Record<string, Set<string>>>({});
  const viewerUser = viewerKey.startsWith("user:") ? people.find((p) => p.id === viewerKey.slice(5)) ?? null : null;
  useEffect(() => {
    const uid = viewerUser?.id;
    if (!uid || userPerms[uid]) return;
    let alive = true;
    apiFetch(`/api/admin/user-permissions?user_id=${encodeURIComponent(uid)}`).then((r) => r.json()).then((j) => {
      if (!alive || j.error) return;
      const set = new Set<string>((j.role_perms ?? []) as string[]);
      for (const o of (j.overrides ?? []) as { permission_key: string; mode: string }[]) { if (o.mode === "grant") set.add(o.permission_key); else set.delete(o.permission_key); }
      setUserPerms((m) => ({ ...m, [uid]: set }));
    }).catch(() => {});
    return () => { alive = false; };
  }, [viewerUser?.id, userPerms]);
  const viewer: MenuViewer | null = useMemo(() => {
    if (viewerKey.startsWith("role:")) {
      const role = viewerKey.slice(5);
      return { id: null, role, perms: roles ? new Set([...rolePerms].filter((x) => x.startsWith(`${role}|`)).map((x) => x.slice(role.length + 1))) : null };
    }
    if (viewerUser) return { id: viewerUser.id, role: viewerUser.role, perms: userPerms[viewerUser.id] ?? null };
    return null;
  }, [viewerKey, viewerUser, rolePerms, roles, userPerms]);
  const [device, setDevice] = useState<"pc" | "m">("pc");

  // ── ลากวาง ──
  const ctrlRef = useRef(false);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { ctrlRef.current = e.ctrlKey || e.altKey || e.metaKey; };
    window.addEventListener("keydown", h); window.addEventListener("keyup", h);
    return () => { window.removeEventListener("keydown", h); window.removeEventListener("keyup", h); };
  }, []);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );
  const [dragging, setDragging] = useState<DragData | null>(null);
  const [hint, setHint] = useState<{ over: string; zone: Zone | null } | null>(null);
  const dragIds = (d: DragData): { app: string | null; id: string }[] => {
    if (d.type !== "menu") return [];
    const k = rowKey(d.app, d.id);
    return selected.has(k) ? [...selected].map(splitKey) : [{ app: d.app, id: d.id }];
  };
  const zoneOf = (e: DragMoveEvent | DragEndEvent): Zone | null => {
    const over = e.over; const r = e.active.rect.current.translated;
    if (!over || !r) return null;
    const data = over.data.current as DropData | undefined;
    if (data?.type !== "row") return null;
    const rel = (r.top + r.height / 2 - over.rect.top) / Math.max(1, over.rect.height);
    const d = e.active.data.current as DragData | undefined;
    const canNest = !data.parentId && d?.type === "menu" && !dragIds(d).some((x) => x.id === data.id || (draft ? hasKids(draft, x.id) : false));
    if (canNest && rel > 0.3 && rel < 0.7) return "nest";
    return rel < 0.5 ? "before" : "after";
  };
  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current as DragData) ?? null);
  const onDragMove = (e: DragMoveEvent) => setHint(e.over ? { over: String(e.over.id), zone: zoneOf(e) } : null);
  const onDragEnd = (e: DragEndEvent) => {
    const d = e.active.data.current as DragData | undefined;
    const over = e.over?.data.current as DropData | undefined;
    const zone = zoneOf(e);
    setDragging(null); setHint(null);
    if (!d || !over || !draft) return;
    const copy = mode === "copy" || ctrlRef.current;
    const appName = (k: string) => draft.apps.find((a) => a.key === k)?.label ?? k;
    if (d.type === "app") {
      const to = over.type === "app" || over.type === "row" || over.type === "section" ? over.app : null;
      if (to && to !== d.app) commit(reorderApps(draft, d.app, to), `เรียงแอป “${appName(d.app)}” ใหม่`);
      return;
    }
    if (d.type === "section") {
      if ((over.type === "section" || over.type === "row") && over.app === d.app && over.section !== d.section) {
        const names = appTree(draft, d.app).map((s) => s.name).filter((n) => n !== d.section);
        const at = names.indexOf(over.section);
        names.splice(at < 0 ? names.length : at, 0, d.section);
        commit(reorderSections(draft, d.app, names), `เรียงหมวด “${d.section}” ใหม่`);
      }
      return;
    }
    const items = dragIds(d);
    const label = items.length > 1 ? `${items.length} เมนู` : `“${draft.menus[d.id]?.label ?? ""}”`;
    if (over.type === "trash") { commit(trashMenus(draft, items.map((x) => x.id)), `ทิ้ง ${label} ลงถังขยะ`); setSelected(new Set()); return; }
    if (over.type === "loose") {
      let n = draft;
      for (const x of items) if (x.app) n = removeFromApp(n, [x.id], x.app);
      commit(n, `เอา ${label} ออกจากแอป`); setSelected(new Set()); return;
    }
    let target: DropTarget;
    if (over.type === "app") {
      const first = appTree(draft, over.app)[0]?.name ?? DEFAULT_SECTION;
      target = { app: over.app, section: first, beforeId: null };
    } else if (over.type === "section") target = { app: over.app, section: over.section, beforeId: null };
    else if (zone === "nest") target = { app: over.app, section: over.section, parentId: over.id };
    else target = { app: over.app, section: over.section, parentId: over.parentId, beforeId: zone === "before" ? over.id : over.nextId };
    if (items.length === 1 && items[0].id === target.beforeId) return;
    let n = draft; let err: string | undefined;
    const groups = new Map<string, string[]>();
    for (const x of items) groups.set(x.app ?? LOOSE, [...(groups.get(x.app ?? LOOSE) ?? []), x.id]);
    for (const [from, ids] of groups) {
      const r = dropMenus(n, ids, from === LOOSE ? null : from, target, copy ? "copy" : "move");
      if (r.error) { err = r.error; break; }
      n = r.state;
    }
    if (err) { toast.warning(err); return; }
    const crossApp = items.some((x) => x.app !== target.app);
    const verb = target.parentId ? `ซ้อน ${label} ใต้ “${draft.menus[target.parentId]?.label}”` : crossApp ? `${copy ? "ก๊อป" : "ย้าย"} ${label} ไป “${appName(target.app)}”` : `เรียง ${label} ใหม่`;
    commit(n, verb);
    setOpenApps((s) => new Set(s).add(target.app));
    setSelected(new Set());
  };

  // ── การกระทำจากแผงแก้ / แถบเลือกหลายเมนู ──
  const focusMenu = (id: string, app: string | null) => { setFocus({ kind: "menu", id, app }); if (!wide) setSheet("edit"); };
  const focusApp = (key: string) => { setFocus({ kind: "app", key }); setOpenApps((s) => { const n = new Set(s); if (n.has(key) && focus?.kind === "app" && focus.key === key) n.delete(key); else n.add(key); return n; }); };
  const previewApp = focus?.kind === "app" ? focus.key : focus?.kind === "menu" ? focus.app ?? draft?.menus[focus.id]?.app_keys[0] ?? null : draft?.apps[0]?.key ?? null;
  const bulkTo = (app: string, copy: boolean) => {
    if (!draft || !app) return;
    const first = appTree(draft, app)[0]?.name ?? DEFAULT_SECTION;
    let n = draft;
    const groups = new Map<string, string[]>();
    for (const k of selected) { const x = splitKey(k); groups.set(x.app ?? LOOSE, [...(groups.get(x.app ?? LOOSE) ?? []), x.id]); }
    for (const [from, ids] of groups) n = dropMenus(n, ids, from === LOOSE ? null : from, { app, section: first }, copy ? "copy" : "move").state;
    commit(n, `${copy ? "เพิ่ม" : "ย้าย"} ${selected.size} เมนูเข้า “${draft.apps.find((a) => a.key === app)?.label}”`);
    setSelected(new Set()); setOpenApps((s) => new Set(s).add(app));
  };
  const bulkRemove = () => {
    if (!draft) return;
    let n = draft;
    for (const k of selected) { const x = splitKey(k); if (x.app) n = removeFromApp(n, [x.id], x.app); }
    commit(n, `เอา ${selected.size} เมนูออกจากแอป`); setSelected(new Set());
  };
  const bulkTrash = () => { if (!draft) return; commit(trashMenus(draft, [...selected].map((k) => splitKey(k).id)), `ทิ้ง ${selected.size} เมนูลงถังขยะ`); setSelected(new Set()); };

  // ── บันทึก / ย้อนการบันทึก ──
  const save = async () => {
    if (!orig || !draft || !plan.length || saving) return;
    const bad = Object.values(draft.menus).find((m) => !m.label.trim()) ?? draft.apps.find((a) => !a.label.trim());
    if (bad) { toast.warning(`ใส่ชื่อ “${"href" in bad ? bad.href : bad.key}” ก่อนบันทึก`); return; }
    setSaving(true);
    const before = orig; const summary = describePlan(plan);
    const errs = await runSteps(plan);
    const fresh = await load();
    setSaving(false);
    if (errs.length) { toast.error(`บันทึกไม่ครบ ${errs.length} รายการ — โหลดค่าล่าสุดแล้ว`); console.warn(errs); return; }
    setRounds((r) => [{ at: new Date(), summary, before }, ...r].slice(0, 10));
    if (fresh) toast.action(`บันทึกแล้ว · ${summary}`, "ย้อนการบันทึก", () => void revertRound(before));
  };
  const revertRound = async (before: MBState) => {
    const cur = origRef.current;
    if (!cur) return;
    const steps = planSave(cur, before);
    if (!steps.length) { toast.info("ไม่มีอะไรต้องย้อน"); return; }
    setSaving(true);
    const errs = await runSteps(steps);
    await load();
    setSaving(false);
    setRounds((r) => r.filter((x) => x.before !== before));
    if (errs.length) toast.error(`ย้อนไม่ครบ ${errs.length} รายการ`); else toast.success("ย้อนการบันทึกแล้ว");
  };

  if (loadErr) return (
    <div className="mx-auto max-w-3xl px-4 py-10 text-center">
      <p className="mb-3 text-sm text-red-600">เกิดข้อผิดพลาดในการโหลดเมนู: {loadErr}</p>
      <button type="button" onClick={() => void load()} className="h-9 rounded-lg border border-slate-200 px-4 text-sm">ลองใหม่</button>
    </div>
  );
  if (!draft || !orig) return <LoadingState />;

  const roleName = (k: string) => roles?.find((r) => r.key === k)?.label ?? k;
  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "(ไม่รู้ชื่อ)";
  const permName = (k: string) => permDefs.get(k) ?? k;
  const loose = looseMenus(draft).filter((m) => !filtering || matchesFilter(m, filter, q));
  const trash = trashedMenus(draft).filter((m) => !q.trim() || matchesFilter(m, "all", q));
  const fm = focus?.kind === "menu" ? draft.menus[focus.id] : null;
  const fa = focus?.kind === "app" ? draft.apps.find((a) => a.key === focus.key) : null;
  const overlayLabel = dragging?.type === "menu" ? (() => { const n = dragIds(dragging).length; const l = draft.menus[dragging.id]?.label ?? ""; return n > 1 ? `${l} + อีก ${n - 1}` : l; })()
    : dragging?.type === "app" ? draft.apps.find((a) => a.key === dragging.app)?.label : dragging?.type === "section" ? `หมวด ${dragging.section}` : "";

  const editPanel = fm ? (
    <MenuEditPanel state={draft} menu={fm} app={focus?.kind === "menu" ? focus.app : null} roles={roles} rolePerms={rolePerms} permName={permName} nameOf={nameOf}
      onLabel={(v) => commit(setMenuFields(draft, fm.id, { label: v }), `แก้ชื่อเมนู`, { toast: false })}
      onIcon={(v) => commit(setMenuFields(draft, fm.id, { icon: v || null }), `เปลี่ยนไอคอน “${fm.label}”`)}
      onApps={(keys) => commit(setMenuApps(draft, fm.id, keys), `เปลี่ยนแอปของ “${fm.label}”`)}
      onSection={(v) => { const a = focus?.kind === "menu" ? focus.app : null; if (a) commit(dropMenus(draft, [fm.id], a, { app: a, section: v }, "move").state, `ย้าย “${fm.label}” ไปหมวด ${v}`); }}
      onPlace={(p) => { const a = focus?.kind === "menu" ? focus.app : null; if (a) commit(setMenuPlace(draft, fm.id, a, p), `ตั้งที่อยู่ “${fm.label}”`); }}
      onParent={(pid) => { const a = focus?.kind === "menu" ? focus.app : null; if (!a) return; const r = setParent(draft, fm.id, pid, a); if (r.error) toast.warning(r.error); else commit(r.state, pid ? `ซ้อน “${fm.label}”` : `เอา “${fm.label}” ขึ้นเป็นเมนูหลัก`); }}
      onAudience={(a) => commit(setMenuFields(draft, fm.id, { audience: a }), `ตั้งคนเห็น “${fm.label}”`, { toast: false })}
      onRemoveFromApp={() => { const a = focus?.kind === "menu" ? focus.app : null; if (a) { commit(removeFromApp(draft, [fm.id], a), `เอา “${fm.label}” ออกจากแอป`); setFocus({ kind: "menu", id: fm.id, app: null }); } }}
      onTrash={() => commit(trashMenus(draft, [fm.id]), `ทิ้ง “${fm.label}” ลงถังขยะ`)}
      onRestore={() => commit(restoreMenus(draft, [fm.id]), `กู้คืน “${fm.label}”`)} />
  ) : fa ? (
    <AppEditPanel app={fa} count={Object.values(draft.menus).filter((m) => inApp(m, fa.key)).length}
      onLabel={(v) => commit(updateApp(draft, fa.key, { label: v }), "แก้ชื่อแอป", { toast: false })}
      onIcon={(v) => commit(updateApp(draft, fa.key, { icon: v || null }), `เปลี่ยนไอคอนแอป “${fa.label}”`)} />
  ) : (
    <div className="py-10 text-center text-sm text-slate-400">กดเมนูหรือแอปในต้นไม้ทางซ้าย เพื่อแก้ชื่อ · ไอคอน · ใครเห็น</div>
  );
  const preview = (
    <MenuPreview state={draft} app={previewApp} viewer={viewer} viewerKey={viewerKey} onViewer={setViewerKey} device={device} onDevice={setDevice}
      onPickApp={(k) => setFocus({ kind: "app", key: k })}
      viewerOptions={{ roles: (roles ?? []).filter((r) => r.key !== "admin").map((r) => ({ key: `role:${r.key}`, label: r.label })), people: people.map((p) => ({ key: `user:${p.id}`, label: `${p.name} · ${roleName(p.role)}` })) }} />
  );
  const historyList = (
    <div className="space-y-3 text-sm">
      <div>
        <div className="mb-1 text-xs font-medium text-slate-500">ร่างตอนนี้ (ยังไม่บันทึก) — กดเพื่อย้อนไปก่อนขั้นนั้น</div>
        {past.length === 0 && <div className="text-xs text-slate-400">ยังไม่ได้แก้อะไร</div>}
        {[...past].map((h, i) => ({ h, i })).reverse().map(({ h, i }) => (
          <button key={i} type="button" onClick={() => jumpTo(i)} className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs text-slate-600 hover:bg-slate-50">
            <Icon value="i:arrow-back-up" className="text-slate-400" /> {h.label}
          </button>
        ))}
      </div>
      {rounds.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-medium text-slate-500">บันทึกแล้วรอบนี้</div>
          {rounds.map((r, i) => (
            <div key={r.at.getTime()} className="flex items-center gap-2 px-2 py-1 text-xs text-slate-600">
              <span className="flex-1">{r.at.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} · {r.summary}</span>
              {i === 0 && <button type="button" disabled={saving || dirty} onClick={() => void revertRound(r.before)} className="h-6 rounded border border-slate-200 px-2 hover:bg-slate-50 disabled:opacity-40" title={dirty ? "บันทึกหรือยกเลิกร่างก่อน" : "ย้อนการบันทึกรอบนี้"}>ย้อน</button>}
            </div>
          ))}
        </div>
      )}
      <a href="/admin/audit-log" className="inline-flex items-center gap-1 text-xs text-violet-700 hover:underline"><Icon value="i:history" /> ประวัติทั้งหมดว่าใครแก้อะไร</a>
    </div>
  );

  const appCount = (k: string) => Object.values(draft.menus).filter((m) => inApp(m, k)).length;

  return (
    <div className="mx-auto max-w-[1500px] px-3 py-4 pb-28 sm:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold text-slate-800 sm:text-2xl">จัดการเมนู</h1>
        <a href="/admin/app-manager?view=trash" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:trash" /> ถังขยะ (ลบถาวร)</a>
        <a href="/admin/menu?classic=1" className="inline-flex h-9 items-center rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">หน้าแบบเดิม</a>
      </div>
      <p className="mb-3 text-sm text-slate-500">ลากหูจับ <Icon value="i:grip-vertical" /> เพื่อเรียงแอป · ย้ายเมนูเข้า/ออกแอป · วางกลางเมนูอื่น = เมนูย่อย · ทุกอย่างเป็นร่างจนกว่าจะกดบันทึก</p>

      {/* แถบเครื่องมือ */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Icon value="i:search" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเมนู (ชื่อหรือลิงก์)" className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-2 text-sm" />
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label="ลากแล้วย้ายหรือก๊อป">
          <button type="button" onClick={() => setMode("move")} aria-pressed={mode === "move"} className={`h-8 rounded-md px-2.5 text-xs ${mode === "move" ? "bg-violet-100 text-violet-800" : "text-slate-600"}`}>ลาก = ย้าย</button>
          <button type="button" onClick={() => setMode("copy")} aria-pressed={mode === "copy"} className={`h-8 rounded-md px-2.5 text-xs ${mode === "copy" ? "bg-violet-100 text-violet-800" : "text-slate-600"}`} title="เมนูจะอยู่ทั้งแอปเดิมและแอปใหม่ · PC กด Ctrl ค้างตอนปล่อยก็ได้"><Icon value="i:copy" /> ลาก = ก๊อป</button>
        </div>
        <button type="button" onClick={undo} disabled={!past.length} className="h-9 w-9 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40" aria-label="ย้อนกลับ" title="ย้อนกลับ (Ctrl+Z)"><Icon value="i:arrow-back-up" /></button>
        <button type="button" onClick={redo} disabled={!future.length} className="h-9 w-9 rounded-lg border border-slate-200 text-slate-600 disabled:opacity-40" aria-label="ทำซ้ำ" title="ทำซ้ำ (Ctrl+Shift+Z)"><Icon value="i:arrow-forward-up" /></button>
        <button type="button" onClick={() => (wide ? setShowHistory((v) => !v) : setSheet("history"))} aria-pressed={showHistory} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600"><Icon value="i:history" /> ประวัติ</button>
        {!wide && <button type="button" onClick={() => setSheet("preview")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs text-slate-600"><Icon value="i:eye" /> พรีวิว</button>}
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {FILTERS.map(([f, t]) => (
          <button key={f} type="button" onClick={() => setFilter(f)} aria-pressed={filter === f}
            className={`h-7 rounded-full border px-3 text-xs ${filter === f ? "border-violet-300 bg-violet-100 text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400"}`}>{t}</button>
        ))}
        {!filtering && <button type="button" onClick={() => setOpenApps(openApps.size ? new Set() : new Set(draft.apps.map((a) => a.key)))} className="ml-auto h-7 px-2 text-xs text-slate-500 hover:text-slate-800">{openApps.size ? "พับทั้งหมด" : "กางทั้งหมด"}</button>}
      </div>
      {selected.size > 0 && (
        <div className="sticky top-2 z-20 mb-3 space-y-1.5">
          <SelectModeBar count={selected.size} total={visibleRows.length} onAll={() => setSelected(new Set(visibleRows))} onClear={() => setSelected(new Set())} />
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs">
            <select value="" onChange={(e) => bulkTo(e.target.value, false)} className="h-7 rounded border border-slate-200 px-1" aria-label="ย้ายที่เลือกไปแอป"><option value="">ย้ายไปแอป…</option>{draft.apps.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}</select>
            <select value="" onChange={(e) => bulkTo(e.target.value, true)} className="h-7 rounded border border-slate-200 px-1" aria-label="เพิ่มที่เลือกเข้าแอป"><option value="">เพิ่มเข้าแอปอีก…</option>{draft.apps.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}</select>
            <button type="button" onClick={bulkRemove} className="h-7 rounded border border-slate-200 px-2 text-slate-600 hover:bg-slate-50">เอาออกจากแอป</button>
            <button type="button" onClick={bulkTrash} className="h-7 rounded border border-red-200 px-2 text-red-600 hover:bg-red-50"><Icon value="i:trash" /> ทิ้ง</button>
          </div>
        </div>
      )}

      <DndContext sensors={sensors} collisionDetection={collide} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => { setDragging(null); setHint(null); }}>
        <div className={wide ? "grid grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,0.95fr)] items-start gap-4" : ""}>
          {/* ต้นไม้ */}
          <div className="space-y-2">
            {draft.apps.map((a) => {
              const tree = appTree(draft, a.key);
              const secs = filtering
                ? tree.map((s) => ({ ...s, items: s.items.filter((it) => matchesFilter(it.menu, filter, q) || it.kids.some((k) => matchesFilter(k, filter, q))) })).filter((s) => s.items.length)
                : tree;
              if (filtering && !secs.length) return null;
              const open = filtering || openApps.has(a.key);
              return (
                <AppCard key={a.key} app={a} count={appCount(a.key)} open={open} active={focus?.kind === "app" && focus.key === a.key} hint={hint}
                  dirty={plan.some((s) => s.kind === "app" && s.id === a.id)} onClick={() => focusApp(a.key)}>
                  {open && (
                    <div className="space-y-1 px-2 pb-2">
                      {secs.map((s) => (
                        <SectionBox key={s.name} app={a.key} name={s.name} hint={hint} empty={!s.items.length}
                          renaming={renaming?.app === a.key && renaming.name === s.name ? renaming.value : null}
                          onRenameStart={() => setRenaming({ app: a.key, name: s.name, value: s.name })}
                          onRenameChange={(v) => setRenaming((r) => (r ? { ...r, value: v } : r))}
                          onRenameDone={(ok) => { if (ok && renaming && renaming.value.trim()) commit(renameSection(draft, a.key, s.name, renaming.value), `เปลี่ยนชื่อหมวด “${s.name}”`); setRenaming(null); }}
                          onRemoveEmpty={() => commit(reorderSections(draft, a.key, (draft.secOrder[a.key] ?? []).filter((x) => x !== s.name)), `ลบหมวดว่าง “${s.name}”`)}>
                          {s.items.map((it, i) => {
                            const kids = filtering ? it.kids.filter((k) => matchesFilter(k, filter, q)) : it.kids;
                            const next = s.items[i + 1]?.menu.id ?? null;
                            return (
                              <div key={it.menu.id}>
                                <MenuRow app={a.key} menu={it.menu} section={s.name} parentId={null} nextId={next} hint={hint}
                                  checked={selected.has(rowKey(a.key, it.menu.id))} active={focus?.kind === "menu" && focus.id === it.menu.id && focus.app === a.key}
                                  onCheck={(e) => sm.pick(rowKey(a.key, it.menu.id), e)} onClick={(e) => (sm.mode ? sm.pick(rowKey(a.key, it.menu.id), e) : focusMenu(it.menu.id, a.key))}
                                  pressProps={sm.pressProps(rowKey(a.key, it.menu.id))} kidsCount={it.kids.length} />
                                {kids.map((k, j) => (
                                  <MenuRow key={k.id} app={a.key} menu={k} section={s.name} parentId={it.menu.id} nextId={kids[j + 1]?.id ?? null} hint={hint}
                                    checked={selected.has(rowKey(a.key, k.id))} active={focus?.kind === "menu" && focus.id === k.id && focus.app === a.key}
                                    onCheck={(e) => sm.pick(rowKey(a.key, k.id), e)} onClick={(e) => (sm.mode ? sm.pick(rowKey(a.key, k.id), e) : focusMenu(k.id, a.key))}
                                    pressProps={sm.pressProps(rowKey(a.key, k.id))} kidsCount={0} />
                                ))}
                              </div>
                            );
                          })}
                        </SectionBox>
                      ))}
                      {!filtering && <NewSection onAdd={(name) => commit(addSection(draft, a.key, name), `เพิ่มหมวด “${name}”`)} />}
                    </div>
                  )}
                </AppCard>
              );
            })}
            <DropBox id="dloose" data={{ type: "loose" }} hint={hint} tone="amber" icon="i:inbox" title={`ยังไม่อยู่ในแอปไหน (${loose.length})`} sub="ลากเมนูมาวาง = เอาออกจากแอป · ลากจากตรงนี้เข้าแอปได้">
              {loose.map((m) => (
                <MenuRow key={m.id} app={null} menu={m} section="" parentId={null} nextId={null} hint={hint}
                  checked={selected.has(rowKey(null, m.id))} active={focus?.kind === "menu" && focus.id === m.id && focus.app === null}
                  onCheck={(e) => sm.pick(rowKey(null, m.id), e)} onClick={(e) => (sm.mode ? sm.pick(rowKey(null, m.id), e) : focusMenu(m.id, null))}
                  pressProps={sm.pressProps(rowKey(null, m.id))} kidsCount={0} />
              ))}
            </DropBox>
            <DropBox id="dtrash" data={{ type: "trash" }} hint={hint} tone="red" icon="i:trash" title={`ถังขยะ (${trash.length})`} sub="ลากมาทิ้ง = ปิดทั้งระบบ (กู้คืนได้)"
              action={<button type="button" onClick={() => setShowTrash((v) => !v)} className="text-xs text-slate-500 hover:text-slate-800">{showTrash ? "ซ่อน" : "ดูรายการ"}</button>}>
              {showTrash && trash.map((m) => (
                <div key={m.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm text-slate-500">
                  <Icon value={m.icon || "i:category"} /> <span className="flex-1 truncate">{m.label}</span>
                  <button type="button" onClick={() => commit(restoreMenus(draft, [m.id]), `กู้คืน “${m.label}”`)} className="h-6 rounded border border-slate-200 bg-white px-2 text-xs text-slate-600 hover:bg-slate-50">กู้คืน</button>
                </div>
              ))}
            </DropBox>
          </div>

          {wide && (
            <div className="sticky top-4 rounded-xl border border-slate-200 bg-white p-4">
              {showHistory ? historyList : editPanel}
            </div>
          )}
          {wide && <div className="sticky top-4 rounded-xl border border-slate-200 bg-white p-3">{preview}</div>}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging && (
            <div className="inline-flex items-center gap-2 rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-sm text-slate-700 shadow-lg">
              <Icon value="i:grip-vertical" className="text-slate-400" /> {overlayLabel}
              {dragging.type === "menu" && (mode === "copy" ? <span className="rounded bg-violet-100 px-1.5 text-[11px] text-violet-700">ก๊อป</span> : null)}
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {/* แถบบันทึก */}
      {dirty && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-violet-200 bg-white/95 px-3 py-2.5 backdrop-blur sm:px-6">
          <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-2">
            <span className="mr-auto text-sm text-slate-700">ยังไม่บันทึก · {describePlan(plan)}</span>
            <button type="button" onClick={() => setConfirmReset(true)} disabled={saving} className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">ยกเลิกทั้งหมด</button>
            <button type="button" onClick={() => void save()} disabled={saving} className="h-9 rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-60">
              <Icon value="i:device-floppy" /> {saving ? "กำลังบันทึก…" : `บันทึก (${plan.length})`}
            </button>
          </div>
        </div>
      )}
      <ConfirmDialog open={confirmReset} onClose={() => setConfirmReset(false)} title="ยกเลิกร่างทั้งหมด?"
        message="ที่จัดไว้ยังไม่บันทึกจะหายทั้งหมด กลับไปเป็นเมนูตามที่ใช้อยู่จริง" confirmText="ยกเลิกร่าง" variant="danger"
        onConfirm={() => { resetDraft(orig); setConfirmReset(false); }} />

      {!wide && (
        <BottomSheet open={sheet !== null} onClose={() => setSheet(null)} title={sheet === "preview" ? "พรีวิวแถบจริง" : sheet === "history" ? "ประวัติการจัด" : fm?.label ?? fa?.label ?? "แก้"}>
          <div className="p-4">{sheet === "preview" ? preview : sheet === "history" ? historyList : editPanel}</div>
        </BottomSheet>
      )}
    </div>
  );
}

// ── ชิ้นส่วนต้นไม้ ──
type Hint = { over: string; zone: Zone | null } | null;

function AppCard({ app, count, open, active, hint, dirty, onClick, children }: {
  app: MBApp; count: number; open: boolean; active: boolean; hint: Hint; dirty: boolean; onClick: () => void; children: React.ReactNode;
}) {
  const drag = useDraggable({ id: `app:${app.key}`, data: { type: "app", app: app.key } satisfies DragData });
  const drop = useDroppable({ id: `dapp:${app.key}`, data: { type: "app", app: app.key } satisfies DropData });
  const over = hint?.over === `dapp:${app.key}`;
  return (
    <div ref={drop.setNodeRef} className={`rounded-xl border bg-white ${over ? "border-violet-400 ring-2 ring-violet-200" : active ? "border-violet-300" : "border-slate-200"} ${drag.isDragging ? "opacity-40" : ""}`}>
      <div ref={drag.setNodeRef} className="flex items-center gap-2 px-2 py-2">
        <button type="button" {...drag.listeners} {...drag.attributes} aria-label={`ลากเพื่อเรียงแอป ${app.label}`} className="cursor-grab touch-none rounded p-1 text-slate-400 hover:bg-slate-100 active:cursor-grabbing"><Icon value="i:grip-vertical" /></button>
        <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <Icon value="i:chevron-down" className={`text-slate-400 transition-transform ${open ? "" : "-rotate-90"}`} />
          <span className="text-base text-violet-700"><Icon value={app.icon || "i:apps"} /></span>
          <span className="truncate text-sm font-medium text-slate-800">{app.label}</span>
          <span className="text-xs text-slate-400">({count})</span>
          {app.is_active === false && <span className="rounded bg-slate-100 px-1.5 text-[10px] text-slate-500">ซ่อนอยู่</span>}
          {dirty && <span className="ml-auto h-2 w-2 rounded-full bg-violet-500" title="แก้แล้ว ยังไม่บันทึก" />}
        </button>
      </div>
      {children}
    </div>
  );
}

function SectionBox({ app, name, hint, empty, renaming, onRenameStart, onRenameChange, onRenameDone, onRemoveEmpty, children }: {
  app: string; name: string; hint: Hint; empty: boolean; renaming: string | null;
  onRenameStart: () => void; onRenameChange: (v: string) => void; onRenameDone: (ok: boolean) => void; onRemoveEmpty: () => void; children: React.ReactNode;
}) {
  const drag = useDraggable({ id: `sec:${app}:${name}`, data: { type: "section", app, section: name } satisfies DragData });
  const drop = useDroppable({ id: `dsec:${app}:${name}`, data: { type: "section", app, section: name } satisfies DropData });
  const over = hint?.over === `dsec:${app}:${name}`;
  return (
    <div ref={drop.setNodeRef} className={`rounded-lg ${over ? "bg-violet-50 ring-1 ring-violet-200" : ""} ${drag.isDragging ? "opacity-40" : ""}`}>
      <div ref={drag.setNodeRef} className="flex items-center gap-1 px-1 pt-1.5 text-[11px] font-medium text-slate-400">
        <button type="button" {...drag.listeners} {...drag.attributes} aria-label={`ลากเพื่อเรียงหมวด ${name}`} className="cursor-grab touch-none rounded p-0.5 hover:bg-slate-100"><Icon value="i:grip-vertical" /></button>
        {renaming !== null ? (
          <input autoFocus value={renaming} maxLength={60} onChange={(e) => onRenameChange(e.target.value)} onBlur={() => onRenameDone(true)}
            onKeyDown={(e) => { if (e.key === "Enter") onRenameDone(true); if (e.key === "Escape") onRenameDone(false); }}
            className="h-6 flex-1 rounded border border-violet-300 px-1.5 text-xs text-slate-700" aria-label="ชื่อหมวด" />
        ) : (
          <button type="button" onDoubleClick={onRenameStart} className="flex-1 truncate text-left" title="ดับเบิลคลิกเพื่อเปลี่ยนชื่อหมวด">{name}</button>
        )}
        {renaming === null && <button type="button" onClick={onRenameStart} aria-label={`เปลี่ยนชื่อหมวด ${name}`} className="rounded p-0.5 hover:bg-slate-100"><Icon value="i:pencil" /></button>}
        {empty && <button type="button" onClick={onRemoveEmpty} aria-label={`ลบหมวดว่าง ${name}`} className="rounded p-0.5 hover:bg-slate-100"><Icon value="i:x" /></button>}
      </div>
      {empty ? <div className="m-1 rounded border border-dashed border-slate-200 py-2 text-center text-[11px] text-slate-400">ลากเมนูมาวางในหมวดนี้</div> : children}
    </div>
  );
}

function MenuRow({ app, menu, section, parentId, nextId, hint, checked, active, onCheck, onClick, pressProps, kidsCount }: {
  app: string | null; menu: MBState["menus"][string]; section: string; parentId: string | null; nextId: string | null; hint: Hint;
  checked: boolean; active: boolean; onCheck: (e: React.MouseEvent) => void; onClick: (e: React.MouseEvent) => void;
  pressProps: ReturnType<ReturnType<typeof useSelectMode>["pressProps"]>; kidsCount: number;
}) {
  const key = `${app ?? LOOSE}:${menu.id}`;
  const drag = useDraggable({ id: `menu:${key}`, data: { type: "menu", app, id: menu.id } satisfies DragData });
  const drop = useDroppable({ id: `drow:${key}`, disabled: !app, data: app ? ({ type: "row", app, id: menu.id, section, parentId, nextId } satisfies DropData) : undefined });
  const h = hint?.over === `drow:${key}` ? hint.zone : null;
  const multi = menu.app_keys.length > 1;
  const hidden = app ? menuPlace(menu, app) === "hidden" : false;
  const nobody = nobodySees(menu);
  return (
    <div ref={drop.setNodeRef} className={`relative ${parentId ? "ml-6" : ""}`}>
      {h === "before" && <div className="absolute inset-x-1 -top-px z-10 h-0.5 rounded bg-violet-500" />}
      {h === "after" && <div className="absolute inset-x-1 -bottom-px z-10 h-0.5 rounded bg-violet-500" />}
      <div ref={drag.setNodeRef} {...pressProps}
        className={`group flex items-center gap-1.5 rounded-lg px-1 py-1 text-sm ${h === "nest" ? "bg-violet-50 ring-2 ring-violet-300" : active ? "bg-violet-50" : checked ? "bg-blue-50" : "hover:bg-slate-50"} ${drag.isDragging ? "opacity-40" : ""}`}>
        <input type="checkbox" checked={checked} onChange={() => {}} onClick={(e) => { e.stopPropagation(); onCheck(e); }} aria-label={`เลือก ${menu.label}`}
          className={`h-3.5 w-3.5 shrink-0 accent-blue-600 ${checked ? "" : "opacity-40 group-hover:opacity-100"}`} />
        <button type="button" {...drag.listeners} {...drag.attributes} aria-label={`ลาก ${menu.label}`} className="cursor-grab touch-none rounded p-0.5 text-slate-400 hover:bg-slate-100 active:cursor-grabbing"><Icon value="i:grip-vertical" /></button>
        <button type="button" onClick={onClick} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          <span className="text-slate-600"><Icon value={menu.icon || "i:category"} /></span>
          <span className={`truncate ${hidden ? "text-slate-400 line-through" : "text-slate-700"}`}>{menu.label}</span>
          {kidsCount > 0 && <span className="text-[11px] text-slate-400">▾{kidsCount}</span>}
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {multi && <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-500" title={`อยู่ ${menu.app_keys.length} แอป`}>×{menu.app_keys.length}</span>}
            {hidden && <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-500" title="ซ่อนในแอปนี้"><Icon value="i:eye-off" /></span>}
            {nobody && <span className="rounded bg-amber-50 px-1 text-[10px] text-amber-700" title="ไม่มีใครเห็น (เฉพาะแอดมิน / ซ่อนทุกแอป)">ไม่มีใครเห็น</span>}
          </span>
        </button>
        {h === "nest" && <span className="shrink-0 text-[11px] text-violet-700">วางเป็นเมนูย่อย</span>}
      </div>
    </div>
  );
}

function DropBox({ id, data, hint, tone, icon, title, sub, action, children }: {
  id: string; data: DropData; hint: Hint; tone: "amber" | "red"; icon: string; title: string; sub: string; action?: React.ReactNode; children?: React.ReactNode;
}) {
  const drop = useDroppable({ id, data });
  const over = hint?.over === id;
  const c = tone === "amber" ? "border-amber-200 bg-amber-50/60" : "border-red-200 bg-red-50/40";
  return (
    <div ref={drop.setNodeRef} className={`rounded-xl border p-2 ${c} ${over ? "ring-2 ring-violet-300" : ""}`}>
      <div className="flex items-center gap-2 px-1 text-sm font-medium text-slate-700"><Icon value={icon} /> {title} <span className="ml-auto">{action}</span></div>
      <div className="mb-1 px-1 text-[11px] text-slate-500">{sub}</div>
      {children}
    </div>
  );
}

function NewSection({ onAdd }: { onAdd: (name: string) => void }) {
  const [v, setV] = useState("");
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-1 inline-flex h-7 items-center gap-1 rounded px-2 text-xs text-slate-500 hover:bg-slate-50"><Icon value="i:folder-plus" /> หมวดใหม่</button>;
  return (
    <div className="mt-1 flex items-center gap-1.5">
      <input autoFocus value={v} maxLength={60} onChange={(e) => setV(e.target.value)} placeholder="ชื่อหมวด" className="h-7 flex-1 rounded border border-slate-200 px-2 text-xs"
        onKeyDown={(e) => { if (e.key === "Enter" && v.trim()) { onAdd(v.trim()); setV(""); setOpen(false); } if (e.key === "Escape") setOpen(false); }} />
      <button type="button" onClick={() => { if (v.trim()) { onAdd(v.trim()); setV(""); } setOpen(false); }} className="h-7 rounded border border-slate-200 px-2 text-xs">เพิ่ม</button>
    </div>
  );
}
