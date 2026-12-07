/**
 * 🧠 ความจำผู้ช่วย — ฝั่งเซิร์ฟเวอร์ = ทางบันทึกเดียวของทุกช่องทาง (Claude / ChatGPT / Codex ผ่าน MCP · ไมค์ · LINE · หน้าเว็บ)
 *   ตาราง erp_assistant_memories / erp_assistant_prefs / erp_assistant_memory_tombstones (migration 202612011900 + 202701100300)
 *   ใช้ที่: /api/assistant/* (หน้า /account/assistant) · lib/mcp/erp-voice-tools-server (remember · forget · recall_memories · undo_last)
 *           lib/mcp/erp-tools-server (whoami ชุดหลัก + ส่งพ่วงเมื่อไคลเอนต์ไม่เรียก whoami) · เครื่องมือคอนเทนต์ (relatedMemories)
 *           สมองไมค์/LINE (lib/voice-assistant-brain-server อ่าน · บันทึกผ่าน addMemory)
 *   ด่านตรวจทุกครั้งที่บันทึก/แก้: ข้อมูลอ่อนไหว · สั่งข้ามการยืนยัน · สิทธิ์ตามหมวด · ป้ายลืม · ซ้ำ/ขัดกัน (lib/assistant-memory-guard)
 *   ลืม = archived_at (ซ่อนทันที) → pg_cron erp_assistant_memory_purge ลบจริงหลัง 24 ชม. + ล้างข้อความในประวัติ
 *   ทุกการเปลี่ยนลง audit (entity erp_assistant_memories · changes: auditDiff · source = ช่องทาง)
 */
import { createHash } from "node:crypto";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import {
  canEditTeam, cleanMemoryText, CORE_CATEGORIES, FORGET_HOURS, guessCategory, isMemoryCategory, MEMORY_LIMITS, MEMORY_POLICY,
  memoryLine, normalizeAssistantPrefs, teamPermMessage,
  type AssistantMemory, type AssistantPrefs, type MemoryCategory, type MemoryHistoryRow, type MemoryPerms, type MemoryScope, type MemorySource,
} from "@/lib/assistant-memory";
import {
  detectSensitive, findSimilar, hashKey, instructionLike, instructionMessage, sensitiveMessage, type SensitiveKind, type SimilarKind,
} from "@/lib/assistant-memory-guard";

type Admin = ReturnType<typeof supabaseAdmin>;
export type MemoryActor = { id: string; name: string | null };
type Lang = "th" | "en";
export type SimilarMemory = AssistantMemory & { match: SimilarKind; score: number };
export type MemoryFail = {
  ok: false; status: number; error: string;
  code: "empty" | "sensitive" | "instruction" | "perm" | "off" | "full" | "similar" | "forgotten" | "not_found" | "brand" | "server";
  kinds?: SensitiveKind[]; candidates?: SimilarMemory[];
};
type Res<T> = { ok: true; data: T } | MemoryFail;
const fail = (status: number, code: MemoryFail["code"], error: string, extra: Partial<MemoryFail> = {}): MemoryFail => ({ ok: false, status, code, error, ...extra });

export const MEMORY_COLS = "id, scope, user_id, category, brand_id, text, source, created_by_name, created_at, updated_by_name, updated_at, disabled_at, archived_at";
type Row = Omit<AssistantMemory, "brand_name"> & { user_id: string | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sinceForget = () => new Date(Date.now() - FORGET_HOURS * 3600_000).toISOString();

async function brandNames(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  if (!uniq.length) return new Map();
  const { data } = await admin.from("brands").select("id, name").in("id", uniq);
  return new Map(((data ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
}
async function strip(admin: Admin, rows: Row[]): Promise<AssistantMemory[]> {
  const names = await brandNames(admin, rows.map((r) => r.brand_id ?? ""));
  return rows.map((r) => ({
    id: r.id, scope: r.scope, category: isMemoryCategory(r.category) ? r.category : "other", brand_id: r.brand_id ?? null,
    brand_name: r.brand_id ? names.get(r.brand_id) ?? null : null, text: r.text, source: r.source,
    created_by_name: r.created_by_name, created_at: r.created_at, updated_by_name: r.updated_by_name, updated_at: r.updated_at,
    disabled_at: r.disabled_at ?? null, archived_at: r.archived_at ?? null,
  }));
}

/** แบรนด์จาก id หรือชื่อ → { id, name } · ว่าง = null · หาไม่เจอ = "not_found" */
export async function resolveBrand(admin: Admin, raw: unknown): Promise<{ id: string; name: string } | null | "not_found"> {
  const v = typeof raw === "string" ? raw.trim() : "";
  if (!v || /^(none|ทุกแบรนด์|ไม่ระบุ|-)$/i.test(v)) return null;
  if (UUID.test(v)) {
    const { data } = await admin.from("brands").select("id, name").eq("id", v).maybeSingle();
    return (data as { id: string; name: string } | null) ?? "not_found";
  }
  const safe = v.replace(/[%_,()]/g, "");
  const { data } = await admin.from("brands").select("id, name").ilike("name", `%${safe}%`).limit(5);
  const list = (data ?? []) as { id: string; name: string }[];
  return list.find((b) => b.name.toLowerCase() === v.toLowerCase()) ?? list[0] ?? "not_found";
}

/* ─────────── อ่าน ─────────── */
export type MemoryStatusFilter = "active" | "disabled" | "forgotten" | "usable";
/** ความจำที่คนนี้เห็น: ของตัวเอง + ทีม · active = ใช้อยู่ · disabled = ปิดไว้ · usable = ใช้อยู่+ปิดไว้ · forgotten = สั่งลืมแล้ว (ยังไม่ครบ 24 ชม.) */
export async function listMemories(admin: Admin, userId: string, opts: { status?: MemoryStatusFilter; trash?: boolean } = {}): Promise<AssistantMemory[]> {
  const status: MemoryStatusFilter = opts.trash ? "forgotten" : opts.status ?? "usable";
  let q = admin.from("erp_assistant_memories").select(MEMORY_COLS).or(`user_id.eq.${userId},scope.eq.team`);
  if (status === "forgotten") q = q.not("archived_at", "is", null).gte("archived_at", sinceForget());
  else {
    q = q.is("archived_at", null);
    if (status === "active") q = q.is("disabled_at", null);
    if (status === "disabled") q = q.not("disabled_at", "is", null);
  }
  const { data } = await q.order("updated_at", { ascending: false }).limit(400);
  return strip(admin, (data ?? []) as unknown as Row[]);
}

export async function loadPrefs(admin: Admin, userId: string): Promise<AssistantPrefs> {
  const { data } = await admin.from("erp_assistant_prefs").select("prefs").eq("user_id", userId).maybeSingle();
  return normalizeAssistantPrefs((data as { prefs?: unknown } | null)?.prefs);
}

export async function savePrefs(admin: Admin, actor: MemoryActor, patch: Partial<AssistantPrefs>): Promise<AssistantPrefs> {
  const before = await loadPrefs(admin, actor.id);
  const next = normalizeAssistantPrefs({ ...before, ...patch });
  await admin.from("erp_assistant_prefs").upsert({ user_id: actor.id, prefs: next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  const changes = auditDiff(before as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
  if (changes.length) await writeAudit(admin, { action: "assistant.prefs", entityType: "erp_assistant_prefs", entityId: actor.id, actorId: actor.id, actorName: actor.name, metadata: { changes } });
  return next;
}

/** ความจำที่ AI ใช้ได้: ใช้อยู่ (ไม่ปิด ไม่ลืม) · ทีมเสมอ + ของตัวเองเมื่อเปิด "ให้ผู้ช่วยจำ" */
async function usableForAi(admin: Admin, userId: string): Promise<{ prefs: AssistantPrefs; list: AssistantMemory[] }> {
  const [prefs, all] = await Promise.all([loadPrefs(admin, userId), listMemories(admin, userId, { status: "active" })]);
  return { prefs, list: all.filter((m) => m.scope === "team" || prefs.remember) };
}

/** สมองไมค์/LINE: ความจำทั้งหมดที่ใช้ได้ (จำกัด 40) */
export async function memoriesForAi(admin: Admin, userId: string): Promise<{ prefs: AssistantPrefs; list: AssistantMemory[] }> {
  const r = await usableForAi(admin, userId);
  return { prefs: r.prefs, list: r.list.slice(0, MEMORY_LIMITS.inPrompt) };
}

/** whoami / ส่งพ่วง: ชุดหลักสั้น ๆ (ความชอบการตอบ · เจ้าของ · ทีมงาน · ธุรกิจ · อื่น ๆ) + จำนวนที่เหลือต่อหมวด */
export async function coreMemories(admin: Admin, userId: string): Promise<{ prefs: AssistantPrefs; lines: string[]; more: Partial<Record<MemoryCategory, number>>; total: number }> {
  const { prefs, list } = await usableForAi(admin, userId);
  const order = (m: AssistantMemory) => CORE_CATEGORIES.indexOf(m.category);
  const core = list.filter((m) => CORE_CATEGORIES.includes(m.category)).sort((a, b) => order(a) - order(b)).slice(0, MEMORY_LIMITS.core);
  const shown = new Set(core.map((m) => m.id));
  const more: Partial<Record<MemoryCategory, number>> = {};
  for (const m of list) if (!shown.has(m.id)) more[m.category] = (more[m.category] ?? 0) + 1;
  return { prefs, lines: core.map((m) => memoryLine(m)), more, total: list.length };
}

/** ความจำที่เกี่ยวกับงานตอนนั้น (เครื่องมือคอนเทนต์/แคปชั่น/โพสต์/สินค้า) — หมวดที่ขอ · แบรนด์ที่ขอ หรือไม่ผูกแบรนด์ */
export async function relatedMemories(admin: Admin, userId: string, opts: { categories: MemoryCategory[]; brandIds?: (string | null | undefined)[]; limit?: number }): Promise<string[]> {
  const { list } = await usableForAi(admin, userId);
  const brands = new Set((opts.brandIds ?? []).filter((x): x is string => !!x));
  const hit = list.filter((m) => opts.categories.includes(m.category) && (!m.brand_id || !brands.size || brands.has(m.brand_id)));
  // ผูกแบรนด์ตรงก่อน แล้วค่อยกฎทั่วไป
  hit.sort((a, b) => Number(!!b.brand_id && brands.has(b.brand_id)) - Number(!!a.brand_id && brands.has(a.brand_id)));
  return hit.slice(0, opts.limit ?? MEMORY_LIMITS.related).map((m) => memoryLine(m));
}
/** ก้อนแนบผลเครื่องมือ (ว่าง = undefined ไม่แนบ) */
export async function memoryAttachment(admin: Admin, userId: string, opts: { categories: MemoryCategory[]; brandIds?: (string | null | undefined)[] }): Promise<{ memories: string[]; memory_policy: string } | undefined> {
  const lines = await relatedMemories(admin, userId, opts).catch(() => [] as string[]);
  return lines.length ? { memories: lines, memory_policy: MEMORY_POLICY } : undefined;
}

/** เครื่องมืออ่าน recall_memories: กรองหมวด / แบรนด์ / คำค้น (ทุกคำต้องอยู่ในข้อความ) */
export async function recallMemories(admin: Admin, userId: string, opts: { category?: MemoryCategory; brandId?: string | null; query?: string; limit?: number }): Promise<AssistantMemory[]> {
  const { list } = await usableForAi(admin, userId);
  const words = cleanMemoryText(opts.query ?? "").toLowerCase().split(" ").filter(Boolean);
  return list.filter((m) =>
    (!opts.category || m.category === opts.category)
    && (!opts.brandId || !m.brand_id || m.brand_id === opts.brandId)
    && words.every((w) => m.text.toLowerCase().includes(w) || (m.brand_name ?? "").toLowerCase().includes(w)),
  ).slice(0, opts.limit ?? 30);
}

/** หาความจำที่ตรงคำ (สำหรับ "ลืมเรื่อง…") — ของตัวเอง + ทีมที่แก้ได้ · คำทุกคำต้องอยู่ในข้อความ */
export async function findMemories(admin: Admin, userId: string, query: string, perms: MemoryPerms): Promise<AssistantMemory[]> {
  const words = cleanMemoryText(query).toLowerCase().split(" ").filter(Boolean);
  if (!words.length) return [];
  const all = await listMemories(admin, userId);
  return all.filter((m) => (m.scope === "mine" || canEditTeam(m.category, perms)) && words.every((w) => m.text.toLowerCase().includes(w))).slice(0, 5);
}

/* ─────────── ป้ายลืม (hash ไม่เก็บข้อความ) ─────────── */
const tombHash = (scope: MemoryScope, owner: string | null, text: string) => createHash("sha256").update(`${scope}:${owner ?? "team"}:${hashKey(text)}`).digest("hex");
async function isTombstoned(admin: Admin, scope: MemoryScope, owner: string | null, text: string): Promise<boolean> {
  let q = admin.from("erp_assistant_memory_tombstones").select("id").eq("scope", scope).eq("text_hash", tombHash(scope, owner, text));
  q = owner ? q.eq("user_id", owner) : q.is("user_id", null);
  const { data } = await q.limit(1);
  return !!(data ?? []).length;
}
async function addTombstone(admin: Admin, r: Row, actorId: string) {
  if (await isTombstoned(admin, r.scope, r.user_id, r.text)) return;
  // ดัชนีกันซ้ำเป็น coalesce(user_id) → ใช้ insert ธรรมดา (ชนกันพร้อมกัน = ข้ามได้)
  await admin.from("erp_assistant_memory_tombstones").insert({ scope: r.scope, user_id: r.user_id, text_hash: tombHash(r.scope, r.user_id, r.text), memory_id: r.id, created_by: actorId });
}
/** ล้างข้อความออกจากประวัติของความจำนี้ (เหลือ ใคร/ช่องทาง/เวลา) — เจ้าของเลือกข้อ 2 */
async function scrubHistory(admin: Admin, memoryId: string) {
  const { data } = await admin.from("audit_logs").select("id, metadata").eq("entity_type", "erp_assistant_memories").eq("entity_id", memoryId).limit(200);
  for (const a of (data ?? []) as { id: string; metadata: Record<string, unknown> | null }[]) {
    const { text: _t, changes: _c, query: _q, would_remember: _w, replaced: _r, ...rest } = a.metadata ?? {};
    await admin.from("audit_logs").update({ metadata: { ...rest, text_removed: true } }).eq("id", a.id);
  }
}
async function removeTombstone(admin: Admin, scope: MemoryScope, owner: string | null, text: string) {
  let q = admin.from("erp_assistant_memory_tombstones").delete().eq("scope", scope).eq("text_hash", tombHash(scope, owner, text));
  q = owner ? q.eq("user_id", owner) : q.is("user_id", null);
  await q;
}

/* ─────────── ตรวจก่อนบันทึก (ใช้ทั้งพรีวิวและบันทึกจริง) ─────────── */
export type MemoryInput = {
  text: unknown; scope?: unknown; category?: unknown; brand?: unknown; source: MemorySource; perms: MemoryPerms;
  /** อัปเดตความจำเดิมแทนการเพิ่ม (กันซ้ำ/ขัดกัน) */
  replaceId?: unknown;
  /** ยืนยันเพิ่มเป็นเรื่องใหม่ แม้คล้ายของเดิม */
  addAnyway?: boolean;
  /** ผู้ใช้ขอให้จำเรื่องที่เคยสั่งลืมอีกครั้ง (ชัด ๆ) */
  relearn?: boolean;
  /** ป้ายไคลเอนต์ (ChatGPT / แอป Claude …) จดในประวัติ */
  via?: string;
  lang?: Lang;
};
export type CheckedMemory = {
  text: string; scope: MemoryScope; owner: string | null; category: MemoryCategory; brand: { id: string; name: string } | null;
  replace: AssistantMemory | null; relearn: boolean;
};

async function getRow(admin: Admin, id: string): Promise<Row | null> {
  if (!UUID.test(id)) return null;
  const { data } = await admin.from("erp_assistant_memories").select(MEMORY_COLS).eq("id", id).maybeSingle();
  return (data as unknown as Row | null) ?? null;
}
/** ใครแก้ได้: ของตัวเอง = เจ้าตัว · ทีม = ตามหมวด */
const mayEdit = (r: Pick<Row, "scope" | "user_id" | "category">, actorId: string, perms: MemoryPerms) =>
  r.scope === "team" ? canEditTeam(isMemoryCategory(r.category) ? r.category : "other", perms) : r.user_id === actorId;

/** จดว่ามีคนพยายามจำข้อมูลอ่อนไหว/คำสั่งข้ามการยืนยัน (ไม่จดข้อความ) */
async function logRejected(admin: Admin, actor: MemoryActor, input: MemoryInput, reason: string, kinds?: SensitiveKind[]) {
  await writeAudit(admin, {
    action: "assistant.memory_rejected", entityType: "erp_assistant_memories", entityId: null, actorId: actor.id, actorName: actor.name,
    metadata: { reason, kinds, source: input.source, via: input.via ?? null },
  });
}

/** ด่านตรวจข้อความ (บันทึกใหม่ + แก้) */
async function guardText(admin: Admin, actor: MemoryActor, input: MemoryInput, text: string, lang: Lang): Promise<MemoryFail | null> {
  const kinds = detectSensitive(text);
  if (kinds.length) { await logRejected(admin, actor, input, "sensitive", kinds); return fail(422, "sensitive", sensitiveMessage(kinds, lang), { kinds }); }
  if (instructionLike(text)) { await logRejected(admin, actor, input, "instruction"); return fail(422, "instruction", instructionMessage(lang)); }
  return null;
}

export async function checkMemory(admin: Admin, actor: MemoryActor, input: MemoryInput): Promise<Res<CheckedMemory>> {
  const lang = input.lang ?? "th";
  const text = cleanMemoryText(input.text);
  if (!text) return fail(400, "empty", lang === "th" ? "ยังไม่มีข้อความที่จะให้จำ" : "Nothing to remember yet.");
  const bad = await guardText(admin, actor, input, text, lang);
  if (bad) return bad;

  let replace: Row | null = null;
  if (input.replaceId) {
    replace = await getRow(admin, String(input.replaceId));
    if (!replace || replace.archived_at) return fail(404, "not_found", lang === "th" ? "ไม่พบความจำเดิมที่จะแก้" : "The memory to update was not found.");
    if (!mayEdit(replace, actor.id, input.perms)) return fail(403, "perm", replace.scope === "team" ? teamPermMessage(replace.category) : "แก้ความจำนี้ไม่ได้");
  }
  const scope: MemoryScope = input.scope === "team" || input.scope === "mine" ? input.scope : replace?.scope ?? "mine";
  const brandR = input.brand !== undefined ? await resolveBrand(admin, input.brand) : replace?.brand_id ? await resolveBrand(admin, replace.brand_id) : null;
  if (brandR === "not_found") return fail(404, "brand", lang === "th" ? "ไม่พบแบรนด์นี้ในระบบ" : "That brand isn't in the ERP.");
  let category: MemoryCategory;
  if (isMemoryCategory(input.category)) category = input.category;
  else if (replace) category = isMemoryCategory(replace.category) ? replace.category : "other";
  else {
    const { data: bs } = await admin.from("brands").select("name").limit(100);
    category = brandR ? "brand" : guessCategory(text, ((bs ?? []) as { name: string }[]).map((b) => b.name));
  }
  if (scope === "team" && !canEditTeam(category, input.perms)) return fail(403, "perm", teamPermMessage(category));
  const owner = scope === "team" ? null : actor.id;

  // ปิด "ให้ผู้ช่วยจำ" = ผู้ช่วยจดเพิ่มไม่ได้ (พิมพ์เองในหน้ายังได้)
  if (owner && input.source !== "manual" && !(await loadPrefs(admin, owner)).remember)
    return fail(409, "off", lang === "th" ? "ปิดการจำไว้อยู่ — เปิดได้ที่หน้า ผู้ช่วยของฉัน แท็บตั้งค่า" : "Remembering is switched off for this user (assistant page → settings).");

  // ป้ายลืม: เคยสั่งลืมเรื่องนี้ → ไม่จำกลับเอง (หน้าเว็บที่พิมพ์เอง / relearn = ผู้ใช้ขอชัด ๆ)
  const relearn = input.source === "manual" || input.relearn === true;
  // ไมค์ / LINE เลือกต่อไม่ได้ → บอกให้ไปทำที่หน้า ผู้ช่วยของฉัน
  const spoken = input.source === "mic" || input.source === "line";
  if (!relearn && await isTombstoned(admin, scope, owner, text)) {
    return fail(409, "forgotten", lang === "th"
      ? (spoken ? "เรื่องนี้เคยสั่งให้ลืมไปแล้ว จึงไม่จำกลับเอง — ถ้าอยากให้จำอีกครั้ง พิมพ์เองในหน้า ผู้ช่วยของฉัน" : "เรื่องนี้เคยสั่งให้ลืมไปแล้ว จึงไม่จำกลับเอง — ถ้าต้องการให้จำอีกครั้งจริง ๆ ให้ผู้ใช้ยืนยันว่าอยากให้จำใหม่ (หรือพิมพ์เองในหน้า ผู้ช่วยของฉัน)")
      : "The user asked to forget this before, so it isn't re-saved automatically. Save it again only if the user explicitly asks (relearn=true).");
  }

  if (!replace) {
    const countQ = admin.from("erp_assistant_memories").select("id", { count: "exact", head: true }).is("archived_at", null);
    const { count } = await (owner ? countQ.eq("user_id", owner) : countQ.eq("scope", "team"));
    if ((count ?? 0) >= (scope === "team" ? MEMORY_LIMITS.team : MEMORY_LIMITS.perUser))
      return fail(409, "full", lang === "th" ? "ความจำเต็มแล้ว ลบเรื่องที่ไม่ใช้ก่อน" : "Memory is full — remove something first.");
    // ซ้ำ/ขัดกัน: เทียบกับที่มองเห็น (ของตัวเอง + ทีม · ใช้อยู่ + ปิดไว้)
    const visible = await listMemories(admin, actor.id);
    const similar = findSimilar(text, visible);
    const exact = similar.find((s) => s.match === "duplicate" && s.score === 1 && s.scope === scope);
    if (exact && !exact.disabled_at) return fail(409, "similar", lang === "th" ? `จำเรื่องนี้ไว้แล้ว: “${exact.text}”` : `Already remembered: "${exact.text}"`, { candidates: [exact] });
    if (similar.length && !input.addAnyway) {
      const top = similar[0];
      const msg = lang === "th"
        ? `${top.match === "conflict" ? "อาจขัดกับ" : "คล้ายกับ"}เรื่องที่จำไว้แล้ว: “${top.text}” — ${spoken ? "เลือกแก้อันเดิมหรือเพิ่มใหม่ได้ที่หน้า ผู้ช่วยของฉัน" : "จะแก้อันเดิม หรือเพิ่มเป็นเรื่องใหม่"}`
        : `${top.match === "conflict" ? "This may conflict with" : "This is similar to"} an existing memory: "${top.text}". Update that one, or add as new?`;
      return fail(409, "similar", msg, { candidates: similar });
    }
  }
  const [rep] = replace ? await strip(admin, [replace]) : [null];
  return { ok: true, data: { text, scope, owner, category, brand: brandR, replace: rep, relearn } };
}

/** บันทึก (เพิ่มใหม่ หรือแก้อันเดิมเมื่อมี replaceId) — ทางเดียวของทุกช่องทาง */
export async function addMemory(admin: Admin, actor: MemoryActor, input: MemoryInput): Promise<Res<AssistantMemory> & { replaced?: { id: string; text: string; category: MemoryCategory; brand_id: string | null; scope: MemoryScope } }> {
  const c = await checkMemory(admin, actor, input);
  if (!c.ok) return c;
  const d = c.data;
  const now = new Date().toISOString();
  if (d.relearn) await removeTombstone(admin, d.scope, d.owner, d.text);
  if (d.replace) {
    const before = { text: d.replace.text, category: d.replace.category, brand_id: d.replace.brand_id, scope: d.replace.scope };
    const patch = { text: d.text, category: d.category, brand_id: d.brand?.id ?? null, scope: d.scope };
    const { data, error } = await admin.from("erp_assistant_memories").update({
      ...patch, user_id: d.owner, disabled_at: null, disabled_by: null, updated_by: actor.id, updated_by_name: actor.name, updated_at: now,
    }).eq("id", d.replace.id).select(MEMORY_COLS).single();
    if (error || !data) return fail(500, "server", "บันทึกความจำไม่สำเร็จ ลองใหม่อีกครั้ง");
    await writeAudit(admin, {
      action: "update", entityType: "erp_assistant_memories", entityId: d.replace.id, actorId: actor.id, actorName: actor.name,
      metadata: { source: input.source, via: input.via ?? null, replaced_by_new: true, changes: auditDiff(before, patch) },
    });
    const [m] = await strip(admin, [data as unknown as Row]);
    return { ok: true, data: m, replaced: { id: d.replace.id, ...before } };
  }
  const { data, error } = await admin.from("erp_assistant_memories").insert({
    scope: d.scope, user_id: d.owner, category: d.category, brand_id: d.brand?.id ?? null, text: d.text, source: input.source,
    created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name,
  }).select(MEMORY_COLS).single();
  if (error || !data) return fail(500, "server", "บันทึกความจำไม่สำเร็จ ลองใหม่อีกครั้ง");
  const row = data as unknown as Row;
  await writeAudit(admin, {
    action: "create", entityType: "erp_assistant_memories", entityId: row.id, actorId: actor.id, actorName: actor.name,
    metadata: { scope: d.scope, category: d.category, source: input.source, via: input.via ?? null, relearn: d.relearn || undefined, changes: auditDiff(null, { text: d.text, category: d.category, brand_id: d.brand?.id ?? null }) },
  });
  const [m] = await strip(admin, [row]);
  return { ok: true, data: m };
}

/** แก้ (หน้าเว็บ · ย้อนการแทนที่) — ตรวจข้อมูลอ่อนไหว + สิทธิ์ทั้งหมวดเดิมและหมวดใหม่ */
export async function updateMemory(
  admin: Admin, actor: MemoryActor, id: string,
  input: { text?: unknown; scope?: MemoryScope; category?: unknown; brand?: unknown },
  perms: MemoryPerms, source: MemorySource = "manual", via?: string,
): Promise<Res<AssistantMemory>> {
  const r = await getRow(admin, id);
  if (!r) return fail(404, "not_found", "ไม่พบความจำนี้");
  if (!mayEdit(r, actor.id, perms)) return fail(403, "perm", r.scope === "team" ? teamPermMessage(r.category) : "แก้ความจำนี้ไม่ได้");
  const patch: Record<string, unknown> = {};
  if (input.text !== undefined) {
    const text = cleanMemoryText(input.text);
    if (!text) return fail(400, "empty", "ข้อความว่าง");
    const bad = await guardText(admin, actor, { text, source, perms, via }, text, "th");
    if (bad) return bad;
    if (text !== r.text) patch.text = text;
  }
  if (input.category !== undefined && isMemoryCategory(input.category) && input.category !== r.category) patch.category = input.category;
  if (input.brand !== undefined) {
    const b = await resolveBrand(admin, input.brand);
    if (b === "not_found") return fail(404, "brand", "ไม่พบแบรนด์นี้ในระบบ");
    if ((b?.id ?? null) !== (r.brand_id ?? null)) patch.brand_id = b?.id ?? null;
  }
  const nextScope = input.scope && input.scope !== r.scope ? input.scope : r.scope;
  const nextCat = (patch.category as MemoryCategory | undefined) ?? (isMemoryCategory(r.category) ? r.category : "other");
  if (nextScope === "team" && !canEditTeam(nextCat, perms)) return fail(403, "perm", teamPermMessage(nextCat));
  if (nextScope !== r.scope) { patch.scope = nextScope; patch.user_id = nextScope === "team" ? null : actor.id; }
  if (!Object.keys(patch).length) { const [m] = await strip(admin, [r]); return { ok: true, data: m }; }
  const { data, error } = await admin.from("erp_assistant_memories").update({ ...patch, updated_by: actor.id, updated_by_name: actor.name, updated_at: new Date().toISOString() })
    .eq("id", id).select(MEMORY_COLS).single();
  if (error || !data) return fail(500, "server", "แก้ไม่สำเร็จ ลองใหม่อีกครั้ง");
  const { user_id: _u, ...auditPatch } = patch;
  await writeAudit(admin, {
    action: "update", entityType: "erp_assistant_memories", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { source, via: via ?? null, changes: auditDiff(r as unknown as Record<string, unknown>, auditPatch) },
  });
  const [m] = await strip(admin, [data as unknown as Row]);
  return { ok: true, data: m };
}

export type MemoryOp = "forget" | "undo_add" | "restore" | "purge" | "disable" | "enable";
/**
 * forget  = ลืม/ลบ: ซ่อนทันที + ป้ายลืม · ลบจริงอัตโนมัติหลัง 24 ชม. (pg_cron)
 * undo_add = ย้อนการจำที่เพิ่งกด (ซ่อน + ลบจริงใน 24 ชม. เหมือนลืม แต่ไม่ติดป้ายลืม → พูดใหม่ทีหลังจำได้ปกติ)
 * restore = ย้อนการลืม (ภายใน 24 ชม.) + เอาป้ายลืมออก
 * purge   = ลบจริงเดี๋ยวนี้ (ต้องสั่งลืมก่อน) + ล้างข้อความในประวัติ
 * disable / enable = ปิดไว้ (เก็บไว้ แต่ผู้ช่วยไม่ใช้) / เปิดใช้
 */
export async function setMemoryState(admin: Admin, actor: MemoryActor, id: string, op: MemoryOp, perms: MemoryPerms, source: MemorySource = "manual", via?: string): Promise<Res<{ id: string }>> {
  const r = await getRow(admin, id);
  if (!r) return fail(404, "not_found", "ไม่พบความจำนี้ (อาจลบจริงไปแล้ว)");
  if (!mayEdit(r, actor.id, perms)) return fail(403, "perm", r.scope === "team" ? teamPermMessage(r.category) : "จัดการความจำนี้ไม่ได้");
  const now = new Date().toISOString();
  const meta: Record<string, unknown> = { source, via: via ?? null, scope: r.scope, category: r.category };
  if (op === "purge") {
    if (!r.archived_at) return fail(409, "not_found", "ลบจริงได้เฉพาะเรื่องที่สั่งลืมแล้ว");
    await scrubHistory(admin, id);
    const { error } = await admin.from("erp_assistant_memories").delete().eq("id", id);
    if (error) return fail(500, "server", "ลบไม่สำเร็จ");
    await writeAudit(admin, { action: "delete", entityType: "erp_assistant_memories", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { ...meta, text_removed: true } });
    return { ok: true, data: { id } };
  }
  if (op === "forget" || op === "undo_add" || op === "restore") {
    const forget = op !== "restore";
    if (forget === !!r.archived_at) return { ok: true, data: { id } };
    if (!forget && Date.parse(r.archived_at!) < Date.now() - FORGET_HOURS * 3600_000) return fail(409, "not_found", "เกิน 24 ชม. แล้ว ย้อนไม่ได้");
    const { error } = await admin.from("erp_assistant_memories").update({ archived_at: forget ? now : null, archived_by: forget ? actor.id : null }).eq("id", id);
    if (error) return fail(500, "server", "ทำรายการไม่สำเร็จ");
    if (op === "forget") await addTombstone(admin, r, actor.id); else if (op === "restore") await removeTombstone(admin, r.scope, r.user_id, r.text);
    await writeAudit(admin, {
      action: forget ? "forget" : "restore", entityType: "erp_assistant_memories", entityId: id, actorId: actor.id, actorName: actor.name,
      metadata: { ...meta, text: r.text, undo_add: op === "undo_add" || undefined, purge_at: forget ? new Date(Date.now() + FORGET_HOURS * 3600_000).toISOString() : undefined, changes: auditDiff({ archived_at: r.archived_at }, { archived_at: forget ? now : null }) },
    });
    return { ok: true, data: { id } };
  }
  const disable = op === "disable";
  if (disable === !!r.disabled_at) return { ok: true, data: { id } };
  const { error } = await admin.from("erp_assistant_memories").update({ disabled_at: disable ? now : null, disabled_by: disable ? actor.id : null, updated_by: actor.id, updated_by_name: actor.name, updated_at: now }).eq("id", id);
  if (error) return fail(500, "server", "ทำรายการไม่สำเร็จ");
  await writeAudit(admin, {
    action: op, entityType: "erp_assistant_memories", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { ...meta, changes: auditDiff({ disabled_at: r.disabled_at }, { disabled_at: disable ? now : null }) },
  });
  return { ok: true, data: { id } };
}

/* ─────────── ประวัติ (ใครสั่ง · ช่องทางไหน · เมื่อไร) ─────────── */
export type { MemoryHistoryRow } from "@/lib/assistant-memory";
const HISTORY_ACTIONS = ["create", "update", "forget", "restore", "delete", "disable", "enable", "archive", "assistant.memory_rejected", "assistant.memory_purged"];
/** ประวัติความจำที่คนนี้เห็น (ของตัวเอง + ทีม) + สิ่งที่คนนี้ทำ · memoryId = เฉพาะเรื่องเดียว */
export async function memoryHistory(admin: Admin, userId: string, opts: { memoryId?: string; limit?: number } = {}): Promise<MemoryHistoryRow[]> {
  const limit = Math.min(opts.limit ?? 80, 200);
  const cols = "id, action, entity_id, metadata, created_at, actor_user_id";
  type A = { id: string; action: string; entity_id: string | null; metadata: Record<string, unknown> | null; created_at: string; actor_user_id: string | null };
  let rows: A[] = [];
  if (opts.memoryId) {
    const r = await getRow(admin, opts.memoryId);
    if (!r || (r.scope === "mine" && r.user_id !== userId)) return [];
    const { data } = await admin.from("audit_logs").select(cols).eq("entity_type", "erp_assistant_memories").eq("entity_id", opts.memoryId).in("action", HISTORY_ACTIONS).order("created_at", { ascending: false }).limit(limit);
    rows = (data ?? []) as A[];
  } else {
    const { data: vis } = await admin.from("erp_assistant_memories").select("id").or(`user_id.eq.${userId},scope.eq.team`).limit(400);
    const ids = ((vis ?? []) as { id: string }[]).map((v) => v.id);
    const mine = admin.from("audit_logs").select(cols).eq("entity_type", "erp_assistant_memories").eq("actor_user_id", userId).in("action", HISTORY_ACTIONS).order("created_at", { ascending: false }).limit(limit);
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 150) chunks.push(ids.slice(i, i + 150));
    const res = await Promise.all([mine, ...chunks.map((c) => admin.from("audit_logs").select(cols).eq("entity_type", "erp_assistant_memories").in("entity_id", c).in("action", HISTORY_ACTIONS).order("created_at", { ascending: false }).limit(limit))]);
    const seen = new Set<string>();
    for (const r of res) for (const a of ((r.data ?? []) as A[])) if (!seen.has(a.id)) { seen.add(a.id); rows.push(a); }
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    rows = rows.slice(0, limit);
  }
  return rows.map((a) => {
    const m = a.metadata ?? {};
    const ch = Array.isArray(m.changes) ? (m.changes as { field: string; old: unknown; new: unknown }[])
      : m.changes && typeof m.changes === "object" ? Object.entries(m.changes as Record<string, { old: unknown; new: unknown }>).map(([field, v]) => ({ field, old: v?.old, new: v?.new })) : [];
    const textFromChanges = ch.find((c) => c.field === "text");
    return {
      id: a.id, memory_id: a.entity_id, action: a.action === "archive" ? "forget" : a.action, actor: (m.actor as string | null) ?? null,
      source: (m.source as MemorySource | undefined) ?? null, via: (m.via as string | null | undefined) ?? null, at: a.created_at,
      text: typeof m.text === "string" ? m.text : textFromChanges ? String(textFromChanges.new ?? textFromChanges.old ?? "") || null : null,
      changes: ch, text_removed: m.text_removed === true, reason: typeof m.reason === "string" ? m.reason : undefined,
      kinds: Array.isArray(m.kinds) ? (m.kinds as string[]) : undefined,
    };
  });
}

/* ─────────── ส่งความจำพ่วง (ไคลเอนต์ที่ไม่เรียก whoami เช่น ChatGPT) ─────────── */
/** ทุกกี่ชั่วโมงต่อการเชื่อมต่อ */
export const MEMORY_RESEND_HOURS = 3;
/** คืนข้อความความจำหลักเมื่อการเชื่อมต่อนี้ยังไม่ได้รับใน 3 ชม. (แล้วจดเวลา) · ได้แล้ว = null */
export async function memoryPiggyback(admin: Admin, tokenId: string, userId: string): Promise<string | null> {
  const { data } = await admin.from("erp_api_tokens").select("memories_sent_at").eq("id", tokenId).maybeSingle();
  const sent = (data as { memories_sent_at?: string | null } | null)?.memories_sent_at;
  if (sent && Date.now() - Date.parse(sent) < MEMORY_RESEND_HOURS * 3600_000) return null;
  await markMemoriesSent(admin, tokenId);
  const core = await coreMemories(admin, userId).catch(() => null);
  if (!core || !core.lines.length) return null;
  return [
    "ERP memories for this user (the client did not call whoami recently — attached once):",
    ...core.lines.map((l) => `- ${l}`),
    MEMORY_POLICY,
    "More by category: recall_memories. Content/caption/post tools attach brand and posting-rule memories themselves.",
  ].join("\n");
}
export async function markMemoriesSent(admin: Admin, tokenId: string) {
  await admin.from("erp_api_tokens").update({ memories_sent_at: new Date().toISOString() }).eq("id", tokenId).then(() => undefined, () => undefined);
}
