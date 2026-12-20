/**
 * 🧭 ผังวางแผนระบบ — ฝั่งเซิร์ฟเวอร์ (อ่าน/เขียนกระดาน · เช็กหน้าจริงจากเมนู · ย้อนกลับ · ส่งสัญญาณจอเปลี่ยนสด · ทำเป็นงาน)
 *   กติกาล้วน = lib/system-plan · ใช้ที่: lib/mcp/erp-system-plan-tools-server · app/api/system-plan/*
 *   กระดานเก็บที่ erp_canvas_sketches (entity system_plan/<แผนก>) ตารางเดียวกับ /api/canvas-sketch — เขียนแบบเช็ก rev (กันทับคนที่กำลังวาด)
 *   doc: docs/system-plan.md
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { parseFlowScene, EMPTY_FLOW_SCENE, type FlowScene } from "@/lib/flowchart";
import { menuPageGroups, isErpPageHref, type MenuAppRow, type MenuPage, type MenuPageRow } from "@/lib/menu-pages";
import { realtimeBroadcast } from "@/lib/realtime-broadcast-server";
import { SCREEN_TOPIC } from "@/lib/screen-open";
import {
  BOARD_CHANGED_EVENT, SYSTEM_PLAN_ENTITY, SYSTEM_PLAN_UNDO_ENTITY, SYSTEM_PLAN_UNDO_MAX, applySystemOps, nodeState, setNodeState, starterScene,
  PAGE_MATCH_MIN, pageMatchScore, systemPlanDept, systemPlanPath, type BoardChangedPayload, type PageInfo, type SystemApplyResult,
} from "@/lib/system-plan";
import { createTeamPlanItem } from "@/lib/team-plan-server";

type Admin = ReturnType<typeof supabaseAdmin>;

// ── เมนูจริง (เช็ก "มีแล้ว") ──
export type MenuIndex = { pages: MenuPage[]; byHref: Map<string, MenuPage> };
export async function loadMenuIndex(admin: Admin): Promise<MenuIndex> {
  const [{ data: menus }, { data: apps }] = await Promise.all([
    admin.from("erp_menu_items").select("href, label, icon, app_keys, is_active, sort_order, app_overrides").eq("is_active", true).limit(2000),
    admin.from("erp_app_groups").select("key, label, icon, sort_order").order("sort_order", { ascending: true }),
  ]);
  const pages = menuPageGroups((menus ?? []) as MenuPageRow[], (apps ?? []) as MenuAppRow[]).flatMap((g) => g.pages);
  const byHref = new Map<string, MenuPage>();
  for (const p of pages) if (!byHref.has(p.href)) byHref.set(p.href, p);
  return { pages, byHref };
}
/** ลิงก์ → หน้าในเมนู (ตัด ?query ออกตอนเทียบ แต่เก็บลิงก์เต็มไว้ในกล่อง) */
export function pageOfFactory(idx: MenuIndex): (href: string) => PageInfo | null {
  return (href: string) => {
    if (!isErpPageHref(href)) return null;
    const base = href.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
    const p = idx.byHref.get(href) ?? idx.byHref.get(base);
    return p ? { href, label: p.label, app: p.app || undefined, appName: p.appName, icon: p.icon } : null;
  };
}
/** ค้นหน้าจริง (ชื่อเมนู / ลิงก์ / ชื่อแอป) — ให้ผู้ช่วยเช็กก่อนว่าระบบมีหน้านี้แล้วหรือยัง */
export function searchMenuPages(idx: MenuIndex, query: string, appKeys: string[] = [], limit = 30): MenuPage[] {
  const seen = new Set<string>();
  const scored: { p: MenuPage; score: number; i: number }[] = [];
  idx.pages.forEach((p, i) => {
    if (appKeys.length && !appKeys.includes(p.app)) return;
    if (seen.has(p.href)) return;
    const score = query.trim() ? Math.max(pageMatchScore(query, p.label), pageMatchScore(query, p.href), pageMatchScore(query, `${p.appName} ${p.label}`)) : 1;
    if (score < PAGE_MATCH_MIN) return;
    seen.add(p.href); scored.push({ p, score, i });
  });
  return scored.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, limit).map((x) => x.p);
}

// ── กระดาน ──
export async function loadSystemBoard(admin: Admin, dept: string): Promise<{ scene: FlowScene; rev: number; exists: boolean; updated_at: string | null }> {
  const { data } = await admin.from("erp_canvas_sketches").select("scene, rev, updated_at").eq("entity_type", SYSTEM_PLAN_ENTITY).eq("entity_id", dept).maybeSingle();
  return { scene: parseFlowScene(data?.scene) ?? EMPTY_FLOW_SCENE, rev: Number(data?.rev ?? 0) || 0, exists: !!data, updated_at: (data?.updated_at as string) ?? null };
}

/** เขียนกระดานแบบเช็ก rev · ชนกัน = คืน conflict (ผู้เรียกอ่านใหม่แล้วทำซ้ำ) */
async function writeBoard(admin: Admin, dept: string, scene: FlowScene, baseRev: number, userId: string | null): Promise<{ ok: true; rev: number } | { ok: false; conflict: true }> {
  const now = new Date().toISOString();
  if (baseRev === 0) {
    const { data: cur } = await admin.from("erp_canvas_sketches").select("rev").eq("entity_type", SYSTEM_PLAN_ENTITY).eq("entity_id", dept).maybeSingle();
    if (!cur) {
      const { data, error } = await admin.from("erp_canvas_sketches").insert({ entity_type: SYSTEM_PLAN_ENTITY, entity_id: dept, scene, updated_by: userId, rev: 1 }).select("rev").single();
      return error ? { ok: false, conflict: true } : { ok: true, rev: Number(data.rev) };
    }
  }
  const { data } = await admin.from("erp_canvas_sketches").update({ scene, updated_by: userId, updated_at: now, rev: baseRev + 1 })
    .eq("entity_type", SYSTEM_PLAN_ENTITY).eq("entity_id", dept).eq("rev", baseRev).select("rev").maybeSingle();
  return data ? { ok: true, rev: Number(data.rev) } : { ok: false, conflict: true };
}

// ── ย้อนกลับ (ก่อนแก้จากแชตเก็บไว้ SYSTEM_PLAN_UNDO_MAX ครั้งล่าสุดต่อแผนก) ──
type UndoSnap = { id: string; at: string; by: string; rev: number; scene: FlowScene; what: string };
async function loadUndo(admin: Admin, dept: string): Promise<UndoSnap[]> {
  const { data } = await admin.from("erp_canvas_sketches").select("scene").eq("entity_type", SYSTEM_PLAN_UNDO_ENTITY).eq("entity_id", dept).maybeSingle();
  const list = (data?.scene as { snaps?: unknown } | null)?.snaps;
  return Array.isArray(list) ? (list as UndoSnap[]).filter((s) => s && typeof s.id === "string" && parseFlowScene(s.scene)) : [];
}
async function saveUndo(admin: Admin, dept: string, snaps: UndoSnap[], userId: string | null): Promise<void> {
  const row = { entity_type: SYSTEM_PLAN_UNDO_ENTITY, entity_id: dept, scene: { snaps: snaps.slice(-SYSTEM_PLAN_UNDO_MAX) }, updated_by: userId, updated_at: new Date().toISOString() };
  const { data } = await admin.from("erp_canvas_sketches").update(row).eq("entity_type", SYSTEM_PLAN_UNDO_ENTITY).eq("entity_id", dept).select("entity_id").maybeSingle();
  if (!data) await admin.from("erp_canvas_sketches").insert({ ...row, rev: 1 });
}

/** ส่งสัญญาณ "ผังเปลี่ยน" ไปแท็บ ERP ของผู้ใช้ (ห้อง private screen:<user>) — ไม่มีใครฟัง = ไม่ error */
export async function broadcastBoardChanged(userId: string, dept: string, rev: number, changed: string[], by: string): Promise<boolean> {
  const payload: BoardChangedPayload = { entity_type: SYSTEM_PLAN_ENTITY, entity_id: dept, rev, changed: changed.slice(0, 60), by: by.slice(0, 60), at: Date.now() };
  const r = await realtimeBroadcast([{ topic: SCREEN_TOPIC(userId), event: BOARD_CHANGED_EVENT, payload: payload as unknown as Record<string, unknown>, private: true }]);
  return r.ok;
}

export type EditOutcome =
  | { ok: true; rev: number; result: SystemApplyResult; snapId: string; scene: FlowScene }
  | { ok: false; error: string };

/**
 * แก้ผังด้วยคำสั่ง (ชุดเดียวกับเสียง + add_page/set_state) — อ่านล่าสุด → ใช้คำสั่ง → เขียนเช็ก rev (ชนกัน = ลองใหม่ 3 ครั้ง)
 * กระดานยังไม่เคยมี → เริ่มจากผังเริ่มต้นของแผนก · ก่อนเขียนเก็บฉากเดิมไว้ย้อนกลับ
 */
export async function editSystemBoard(admin: Admin, dept: string, ops: unknown, actor: { id: string; name: string }, what: string): Promise<EditOutcome> {
  const d = systemPlanDept(dept);
  if (!d) return { ok: false, error: "unknown department" };
  const idx = await loadMenuIndex(admin);
  const pageOf = pageOfFactory(idx);
  for (let attempt = 0; attempt < 3; attempt++) {
    const cur = await loadSystemBoard(admin, dept);
    const base = cur.exists ? cur.scene : starterScene(d, deptPages(idx, d.appKeys));
    const result = applySystemOps(base, ops, { by: actor.name, pageOf });
    const touched = result.added.length + result.changed.length + result.removed.length + result.moved.length + result.newEdges.length + (result.lineRecolored ?? 0) + (result.detailChanged ?? 0);
    if (!touched) return { ok: true, rev: cur.rev, result, snapId: "", scene: base };
    const w = await writeBoard(admin, dept, result.scene, cur.rev, actor.id);
    if (!w.ok) continue;
    const snapId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const snaps = await loadUndo(admin, dept);
    snaps.push({ id: snapId, at: new Date().toISOString(), by: actor.name, rev: w.rev, scene: cur.scene, what: what.slice(0, 200) });
    await saveUndo(admin, dept, snaps, actor.id);
    return { ok: true, rev: w.rev, result, snapId, scene: result.scene };
  }
  return { ok: false, error: "Someone is editing this board right now — try again in a moment." };
}

/** ย้อนการแก้จากแชตครั้งล่าสุด (หรือ snapId ที่ระบุ) — ถ้ามีคนแก้ทับหลังจากนั้น ยังย้อนได้แต่บอกให้รู้ */
export async function undoSystemBoard(admin: Admin, dept: string, actor: { id: string; name: string }, snapId?: string): Promise<{ ok: true; rev: number; editedAfter: boolean; what: string } | { ok: false; error: string }> {
  const snaps = await loadUndo(admin, dept);
  const i = snapId ? snaps.findIndex((s) => s.id === snapId) : snaps.length - 1;
  if (i < 0) return { ok: false, error: "Nothing to undo on this board (only the last few chat edits are kept)." };
  const snap = snaps[i];
  const cur = await loadSystemBoard(admin, dept);
  const w = await writeBoard(admin, dept, parseFlowScene(snap.scene) ?? EMPTY_FLOW_SCENE, cur.rev, actor.id);
  if (!w.ok) return { ok: false, error: "Someone is editing this board right now — try again in a moment." };
  snaps.splice(i);   // ย้อนแล้ว = ทิ้งรายการตั้งแต่ตัวนี้
  await saveUndo(admin, dept, snaps, actor.id);
  return { ok: true, rev: w.rev, editedAfter: cur.rev !== snap.rev, what: snap.what };
}

/** หน้าในเมนูของแผนก (ตามแอปของแผนก) */
export function deptPages(idx: MenuIndex, appKeys: string[]): MenuPage[] {
  if (!appKeys.length) return [];
  const seen = new Set<string>();
  return idx.pages.filter((p) => appKeys.includes(p.app) && !seen.has(p.href) && seen.add(p.href));
}

/** ผังเริ่มต้นของแผนก (ใช้ตอนเปิดกระดานครั้งแรก) */
export async function buildStarter(admin: Admin, dept: string, t?: (th: string, en: string) => string): Promise<FlowScene | null> {
  const d = systemPlanDept(dept);
  if (!d) return null;
  const idx = await loadMenuIndex(admin);
  return starterScene(d, deptPages(idx, d.appKeys), t);
}

/**
 * ทำกล่อง "ยังไม่มี" เป็นงานในแผนงานทีม: สร้างงาน (ที่มา = ลิงก์กลับมาที่ผัง) → กล่องขึ้น "กำลังทำ"
 * คืน id งานใหม่ · กล่องที่ทำเป็นงานแล้ว (มีงานเปิดอยู่ที่มาจากกล่องนี้) = ไม่สร้างซ้ำ
 */
export async function makeTaskFromNode(
  admin: Admin, dept: string, nodeId: string, input: { assigned_to?: string | null; due_at?: string | null; priority?: string; note?: string | null },
  actor: { id: string; name: string },
): Promise<{ ok: true; planId: string; title: string; rev: number; already?: boolean } | { ok: false; error: string }> {
  const d = systemPlanDept(dept);
  if (!d) return { ok: false, error: "unknown department" };
  const cur = await loadSystemBoard(admin, dept);
  const node = cur.scene.nodes.find((n) => n.id === nodeId);
  if (!node) return { ok: false, error: "That box is no longer on the board." };
  const href = `${systemPlanPath(dept)}&node=${encodeURIComponent(nodeId)}`;
  const { data: dup } = await admin.from("erp_record_tasks").select("id, title").eq("module_key", "team_plan").eq("status", "open").eq("metadata->plan->source->>href", href).limit(1);
  if (dup?.length) return { ok: true, planId: String(dup[0].id), title: String(dup[0].title), rev: cur.rev, already: true };
  const title = (node.data.label || "").replace(/\s+/g, " ").trim().slice(0, 300) || "งานจากผังวางแผนระบบ";
  const created = await createTeamPlanItem(admin, {
    title, note: input.note ?? null, priority: input.priority ?? "normal", assigned_to: input.assigned_to ?? null, due_at: input.due_at ?? null,
    source: { label: `ผังวางแผนระบบ · ${d.label}`, href }, tags: [`ผังระบบ ${d.label}`],
  }, actor);
  if (!created.ok) return created;
  // กล่อง → กำลังทำ (เขียนเช็ก rev · ชนกัน = ลองใหม่)
  let rev = cur.rev;
  for (let attempt = 0; attempt < 3; attempt++) {
    const fresh = attempt === 0 ? cur : await loadSystemBoard(admin, dept);
    const scene: FlowScene = { ...fresh.scene, nodes: fresh.scene.nodes.map((n) => ({ ...n, data: { ...n.data } })) };
    const n = scene.nodes.find((x) => x.id === nodeId);
    if (!n) break;
    if (nodeState(n) !== "doing") setNodeState(n, "doing");
    const w = await writeBoard(admin, dept, scene, fresh.rev, actor.id);
    if (w.ok) { rev = w.rev; break; }
  }
  return { ok: true, planId: created.id, title, rev };
}

/** งานในแผนงานทีมที่มาจากผังแผนกนี้ (ทั้งเปิด/ปิด ล่าสุด 50) */
export async function tasksFromBoard(admin: Admin, dept: string): Promise<{ id: string; title: string; status: string; node: string | null; assigned_to: string | null; due_at: string | null }[]> {
  const prefix = `${systemPlanPath(dept)}&node=`;
  const { data } = await admin.from("erp_record_tasks").select("id, title, status, assigned_to, due_at, metadata")
    .eq("module_key", "team_plan").like("metadata->plan->source->>href", `${prefix}%`).order("created_at", { ascending: false }).limit(50);
  return (data ?? []).map((r) => {
    const href = String(((r.metadata as { plan?: { source?: { href?: string } } } | null)?.plan?.source?.href) ?? "");
    return { id: String(r.id), title: String(r.title), status: String(r.status), node: href.startsWith(prefix) ? decodeURIComponent(href.slice(prefix.length)) : null, assigned_to: (r.assigned_to as string) ?? null, due_at: (r.due_at as string) ?? null };
  });
}
