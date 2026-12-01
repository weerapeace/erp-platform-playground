/**
 * 🧠 ความจำผู้ช่วย — ฝั่งเซิร์ฟเวอร์ (ตาราง erp_assistant_memories / erp_assistant_prefs · migration 202612011900)
 *   ใช้ที่: /api/assistant/* (หน้า /account/assistant) · ประตู Claude (whoami · remember · forget · undo_last)
 *           สมองไมค์/LINE (lib/voice-assistant-brain-server อ่านความจำ · บันทึกผ่าน addMemory)
 *   ทุกการเพิ่ม/แก้/เก็บเข้าถัง/กู้/ลบถาวร ลง audit (entity erp_assistant_memories · changes)
 *   กติกา pure = lib/assistant-memory
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import {
  cleanMemoryText, MEMORY_LIMITS, normalizeAssistantPrefs, type AssistantMemory, type AssistantPrefs, type MemoryScope, type MemorySource,
} from "@/lib/assistant-memory";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string; name: string | null };
type Res<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export const MEMORY_COLS = "id, scope, user_id, text, source, created_by_name, created_at, updated_by_name, updated_at, archived_at";
type Row = AssistantMemory & { user_id: string | null };
const strip = (r: Row): AssistantMemory => ({
  id: r.id, scope: r.scope, text: r.text, source: r.source, created_by_name: r.created_by_name, created_at: r.created_at,
  updated_by_name: r.updated_by_name, updated_at: r.updated_at, archived_at: r.archived_at,
});

/** ความจำที่คนนี้เห็น: ของตัวเอง + ทีม · trash = เฉพาะในถัง (ของตัวเอง + ทีมถ้ามีสิทธิ์จัดการ) */
export async function listMemories(admin: Admin, userId: string, opts: { trash?: boolean; canTeam?: boolean } = {}): Promise<AssistantMemory[]> {
  let q = admin.from("erp_assistant_memories").select(MEMORY_COLS);
  q = opts.trash ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  const teamOk = !opts.trash || opts.canTeam;
  q = teamOk ? q.or(`user_id.eq.${userId},scope.eq.team`) : q.eq("user_id", userId);
  const { data } = await q.order("updated_at", { ascending: false }).limit(300);
  return ((data ?? []) as unknown as Row[]).map(strip);
}

export async function loadPrefs(admin: Admin, userId: string): Promise<AssistantPrefs> {
  const { data } = await admin.from("erp_assistant_prefs").select("prefs").eq("user_id", userId).maybeSingle();
  return normalizeAssistantPrefs((data as { prefs?: unknown } | null)?.prefs);
}

export async function savePrefs(admin: Admin, actor: Actor, patch: Partial<AssistantPrefs>): Promise<AssistantPrefs> {
  const before = await loadPrefs(admin, actor.id);
  const next = normalizeAssistantPrefs({ ...before, ...patch });
  await admin.from("erp_assistant_prefs").upsert({ user_id: actor.id, prefs: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  const changes = Object.fromEntries((Object.keys(next) as (keyof AssistantPrefs)[]).filter((k) => next[k] !== before[k]).map((k) => [k, { old: before[k], new: next[k] }]));
  if (Object.keys(changes).length) await writeAudit(admin, { action: "assistant.prefs", entityType: "erp_assistant_prefs", entityId: actor.id, actorId: actor.id, actorName: actor.name, metadata: { changes } });
  return next;
}

/** ความจำสำหรับใส่ให้ AI: ทีมเสมอ + ของตัวเองเมื่อเปิด "ให้ผู้ช่วยจำ" */
export async function memoriesForAi(admin: Admin, userId: string): Promise<{ prefs: AssistantPrefs; list: AssistantMemory[] }> {
  const prefs = await loadPrefs(admin, userId);
  const all = await listMemories(admin, userId);
  return { prefs, list: all.filter((m) => m.scope === "team" || prefs.remember).slice(0, MEMORY_LIMITS.inPrompt) };
}

async function getRow(admin: Admin, id: string): Promise<Row | null> {
  const { data } = await admin.from("erp_assistant_memories").select(MEMORY_COLS).eq("id", id).maybeSingle();
  return (data as unknown as Row | null) ?? null;
}
/** ใครแก้ได้: ของตัวเอง = เจ้าตัว · ทีม = คนมีสิทธิ์จัดการ */
const mayEdit = (r: Row, actor: Actor, canTeam: boolean) => (r.scope === "team" ? canTeam : r.user_id === actor.id);

export async function addMemory(admin: Admin, actor: Actor, input: { text: unknown; scope?: MemoryScope; source: MemorySource; canTeam: boolean }): Promise<Res<AssistantMemory>> {
  const text = cleanMemoryText(input.text);
  if (!text) return { ok: false, status: 400, error: "ยังไม่มีข้อความที่จะให้จำ" };
  const scope: MemoryScope = input.scope === "team" ? "team" : "mine";
  if (scope === "team" && !input.canTeam) return { ok: false, status: 403, error: "ความจำทีมตั้งได้เฉพาะผู้ดูแล (สิทธิ์ ai_connect.manage)" };
  const owner = scope === "team" ? null : actor.id;
  // ปิด "ให้ผู้ช่วยจำ" = ผู้ช่วยจดเพิ่มไม่ได้ (พิมพ์เองในหน้ายังได้)
  if (owner && input.source !== "manual" && !(await loadPrefs(admin, owner)).remember)
    return { ok: false, status: 409, error: "ปิดการจำไว้อยู่ — เปิดได้ที่หน้า ผู้ช่วยของฉัน แท็บตั้งค่า" };
  const countQ = admin.from("erp_assistant_memories").select("id", { count: "exact", head: true }).is("archived_at", null);
  const { count } = await (owner ? countQ.eq("user_id", owner) : countQ.eq("scope", "team"));
  if ((count ?? 0) >= (scope === "team" ? MEMORY_LIMITS.team : MEMORY_LIMITS.perUser)) return { ok: false, status: 409, error: "ความจำเต็มแล้ว ลบเรื่องที่ไม่ใช้ก่อน" };
  const { data: dup } = await (owner
    ? admin.from("erp_assistant_memories").select(MEMORY_COLS).is("archived_at", null).eq("user_id", owner).eq("text", text)
    : admin.from("erp_assistant_memories").select(MEMORY_COLS).is("archived_at", null).eq("scope", "team").eq("text", text)).limit(1);
  if ((dup ?? []).length) return { ok: true, data: strip((dup as unknown as Row[])[0]) };
  const { data, error } = await admin.from("erp_assistant_memories").insert({
    scope, user_id: owner, text, source: input.source, created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name,
  }).select(MEMORY_COLS).single();
  if (error || !data) return { ok: false, status: 500, error: "บันทึกความจำไม่สำเร็จ ลองใหม่อีกครั้ง" };
  const row = data as unknown as Row;
  await writeAudit(admin, {
    action: "create", entityType: "erp_assistant_memories", entityId: row.id, actorId: actor.id, actorName: actor.name,
    metadata: { scope, source: input.source, changes: { text: { old: null, new: text } } },
  });
  return { ok: true, data: strip(row) };
}

export async function updateMemory(admin: Admin, actor: Actor, id: string, input: { text?: unknown; scope?: MemoryScope }, canTeam: boolean): Promise<Res<AssistantMemory>> {
  const r = await getRow(admin, id);
  if (!r) return { ok: false, status: 404, error: "ไม่พบความจำนี้" };
  if (!mayEdit(r, actor, canTeam)) return { ok: false, status: 403, error: "แก้ความจำนี้ไม่ได้" };
  const patch: Record<string, unknown> = {};
  const changes: Record<string, { old: unknown; new: unknown }> = {};
  if (input.text !== undefined) {
    const text = cleanMemoryText(input.text);
    if (!text) return { ok: false, status: 400, error: "ข้อความว่าง" };
    if (text !== r.text) { patch.text = text; changes.text = { old: r.text, new: text }; }
  }
  if (input.scope && input.scope !== r.scope) {
    if (!canTeam) return { ok: false, status: 403, error: "ย้ายเป็นความจำทีมได้เฉพาะผู้ดูแล" };
    patch.scope = input.scope; patch.user_id = input.scope === "team" ? null : actor.id;
    changes.scope = { old: r.scope, new: input.scope };
  }
  if (!Object.keys(patch).length) return { ok: true, data: strip(r) };
  const { data, error } = await admin.from("erp_assistant_memories").update({ ...patch, updated_by: actor.id, updated_by_name: actor.name, updated_at: new Date().toISOString() })
    .eq("id", id).select(MEMORY_COLS).single();
  if (error || !data) return { ok: false, status: 500, error: "แก้ไม่สำเร็จ ลองใหม่อีกครั้ง" };
  await writeAudit(admin, { action: "update", entityType: "erp_assistant_memories", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { changes } });
  return { ok: true, data: strip(data as unknown as Row) };
}

/** archive = เก็บเข้าถัง · restore = กู้ · purge = ลบถาวร (ต้องอยู่ในถังก่อน) */
export async function setMemoryState(admin: Admin, actor: Actor, id: string, op: "archive" | "restore" | "purge", canTeam: boolean): Promise<Res<{ id: string }>> {
  const r = await getRow(admin, id);
  if (!r) return { ok: false, status: 404, error: "ไม่พบความจำนี้" };
  if (!mayEdit(r, actor, canTeam)) return { ok: false, status: 403, error: "จัดการความจำนี้ไม่ได้" };
  if (op === "purge") {
    if (!r.archived_at) return { ok: false, status: 409, error: "ลบถาวรได้เฉพาะในถังขยะ" };
    const { error } = await admin.from("erp_assistant_memories").delete().eq("id", id);
    if (error) return { ok: false, status: 500, error: "ลบไม่สำเร็จ" };
  } else {
    const archived = op === "archive";
    if (archived === !!r.archived_at) return { ok: true, data: { id } };
    const { error } = await admin.from("erp_assistant_memories").update({ archived_at: archived ? new Date().toISOString() : null, archived_by: archived ? actor.id : null }).eq("id", id);
    if (error) return { ok: false, status: 500, error: "ทำรายการไม่สำเร็จ" };
  }
  await writeAudit(admin, {
    action: op === "purge" ? "delete" : op, entityType: "erp_assistant_memories", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { text: r.text, scope: r.scope, changes: op === "purge" ? { text: { old: r.text, new: null } } : { archived: { old: op !== "archive", new: op === "archive" } } },
  });
  return { ok: true, data: { id } };
}

/** หาความจำที่ตรงคำ (สำหรับ "ลืมเรื่อง…") — ของตัวเอง + ทีม (ถ้ามีสิทธิ์) · คำทุกคำต้องอยู่ในข้อความ */
export async function findMemories(admin: Admin, userId: string, query: string, canTeam: boolean): Promise<AssistantMemory[]> {
  const words = cleanMemoryText(query).toLowerCase().split(" ").filter(Boolean);
  if (!words.length) return [];
  const all = await listMemories(admin, userId);
  return all.filter((m) => (m.scope === "mine" || canTeam) && words.every((w) => m.text.toLowerCase().includes(w))).slice(0, 5);
}
