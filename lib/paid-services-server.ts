/**
 * ด่านกลาง "AI และ API ที่เสียเงิน" (ฝั่งเซิร์ฟเวอร์เท่านั้น) — ทะเบียนอยู่ที่ lib/paid-services
 *
 *   aiChat(key, system, content, maxTokens, model?, ctx?)  GPT แบบตอบ JSON
 *       ปิดอยู่ (ทั้งบริการ หรือ "ที่" นั้น) = ServiceOffError · เกินงบ (หยุดอัตโนมัติ) = BudgetExceededError — ข้อความภาษาคนทั้งคู่
 *       โมเดล: ที่เลือกให้ "ที่" นั้น → ที่เลือกให้ทั้งบริการ → รุ่นหลักของทั้งระบบ (เฉพาะงาน modelTier main) → รุ่นงานอ่าน (เฉพาะงาน modelTier read · ถ้าตั้งไว้) → ที่ฟีเจอร์ส่งมา → ค่าเริ่มต้น
 *       ระดับการคิดของรุ่น 5.x / Claude = ตามการ์ดรุ่นหลัก (ui_config ai_main_model · lib/ai-main-model-server)
 *       รุ่น Claude (claude-*) = เรียก lib/claude-ai (จ่ายจากเครดิต Claude Ultra · เจ้าของเลือก 2026-12-13)
 *         ยังไม่ใส่รหัส ANTHROPIC_API_KEY / Claude ขัดข้อง / เครดิตหมด / ปฏิเสธ = ใช้ GPT แทนให้เอง (งานไม่สะดุด · บันทึกเหตุผลไว้)
 *         ค่าใช้จ่ายของ Claude ไม่นับในงบเงินบาท (จ่ายจากเครดิตแล้ว) — ดูยอดเครดิตที่ claudeCreditMonth()
 *   aiWebSearch(key, system, prompt, maxTokens, model?, ctx?)  GPT "ค้นเว็บก่อนตอบ" → { text, citations } · กติกาเดียวกับ aiChat
 *       ค่าใช้จ่าย = ตามคำ + ค่าค้นเว็บต่อครั้ง (WEB_SEARCH_CALL_THB)
 *   aiAvailable(key, ctx?)  เช็กก่อนว่า GPT ใช้ได้ไหม (เปิดอยู่ + ไม่เกินงบ) — ใช้ตอนมีทางสำรองฟรี (แปลภาษา)
 *   getAiFor(key, ctx?)     Cloudflare AI — ปิดอยู่ = null (ผู้เรียกจัดการ null อยู่แล้ว เหมือนตอนยังไม่ตั้งค่า)
 *   serviceOn(key, place?)  เช็กก่อนเรียกบริการอื่น (สลิป / LINE / อีเมล) · logServiceUse(key, …) บันทึกการใช้
 *
 * ctx = { request?, userId?, place? } — request = หาคนที่กด (บันทึกยอดรายคน) · place = "ที่" ในทะเบียน (เปิด-ปิดรายที่)
 * งบต่อเดือน = ui_config PAID_BUDGET_KEY (นับเฉพาะ GPT · รวม + รายฟีเจอร์ per_service + รายคน per_user / per_user_default) · ใกล้เต็ม/เกิน = แจ้งเตือนผู้ดูแลครั้งเดียวต่อเดือนต่อระดับ (erp_notify)
 * โควตาต่อคน (count_quota รายฟีเจอร์ · หน่วยครั้ง/บาท) = นับครั้ง/บาทที่สำเร็จเดือนนี้ของคนที่กด · ครบ = หยุดฟีเจอร์นั้นสำหรับคนนั้น (BudgetExceededError)
 *   usageAllowance(key, ctx) = "ใช้ได้อีก N ครั้ง" (รวมทุกขีดจำกัด แปลงบาทเป็นครั้งจากราคาต่อครั้ง) — พนักงานเห็นแค่จำนวนครั้ง
 * ใครใช้ได้ (ui_config PAID_ACCESS_KEY รายฟีเจอร์) = บังคับใน guardedGpt (AccessDeniedError) · serviceAccess(key, ctx) ใช้ซ่อนปุ่มในหน้าจอ
 * ค่าตั้ง = paid_service_settings (แคช 30 วิ) · อ่านไม่ได้ = ถือว่าเปิด (ไม่ทำให้ระบบอื่นพังเพราะศูนย์นี้)
 * บันทึกการใช้ = paid_service_usage (key "<service>@<place>" เมื่อมีหลายที่ · บันทึกไม่ได้ = ข้าม ไม่ขวางงาน)
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { openAiChatRaw, openAiImageRaw, openAiKey, openAiTranscribeRaw, openAiWebSearchRaw, type ImageRef, type TranscribeResult, type WebCitation } from "@/lib/ai-caption";
import { getAi, type AiRunner } from "@/lib/ai";
import { invalidateMainSetting, loadMainSetting, loadReadSetting } from "@/lib/ai-main-model-server";
import { CLAUDE_FALLBACK_GPT, CLAUDE_MONTHLY_CREDIT_THB, isClaudeModel, type ReasoningEffort } from "@/lib/ai-caption-models";
import { CACHE_POINT, claudeChatRaw, claudeKey } from "@/lib/claude-ai";
import {
  TRANSCRIBE_CHOICES, accessAllowed, accessDeniedMessage, followsMain, followsRead, budgetOverMessage, budgetState, callCostThb, callsFromThb, cleanAccess, cleanBudget, countCap, countQuotaOverMessage, DEFAULT_CALL_TOKENS, effectiveChoice, PAID_ACCESS_KEY, quotaUnit, type CallTokens, type ServiceAccess, estimateCostThb, monthKeyBangkok, WEB_SEARCH_CALL_THB, monthStartBangkokIso, paidService, PAID_BUDGET_ALERT_KEY, PAID_BUDGET_KEY,
  placeKey, resolvePlace, serviceBudgetOverMessage, serviceBudgetState, serviceOffMessage, splitPlaceKey, userBudgetOverMessage, userBudgetState, userCap, type PaidBudget,
  placeDefaultModel,
} from "@/lib/paid-services";

export type ServiceSetting = { key: string; enabled: boolean; model: string | null; provider: string | null };
export type UseCtx = { request?: Request | null; userId?: string | null; place?: string | null;
  /** รุ่นที่ "ผู้ดูแล" เลือกเองเฉพาะครั้งนี้ (ชนะค่าที่ตั้งในศูนย์) — route ต้องเช็กสิทธิ์ admin.paid_services + รุ่นอยู่ใน AI_MODEL_CHOICES ก่อนส่ง */
  forceModel?: string | null;
  /** ระดับการคิดของรุ่น 5.x ขึ้นไป (ไม่ส่ง = ระดับของรุ่นหลักที่ศูนย์ AI) — งานที่ต้องตอบไว (ผู้ช่วยเสียง) ส่ง "low" */
  effort?: ReasoningEffort };

const TTL_MS = 30_000;
let cache: { at: number; map: Map<string, ServiceSetting> } | null = null;

export async function loadServiceSettings(force = false): Promise<Map<string, ServiceSetting>> {
  if (!force && cache && Date.now() - cache.at < TTL_MS) return cache.map;
  const map = new Map<string, ServiceSetting>();
  try {
    const { data, error } = await supabaseAdmin().from("paid_service_settings").select("key, enabled, model, provider");
    if (error) throw error;
    for (const r of (data ?? []) as ServiceSetting[]) map.set(r.key, { key: r.key, enabled: r.enabled !== false, model: r.model || null, provider: r.provider || null });
    cache = { at: Date.now(), map };
  } catch { /* อ่านไม่ได้ = ค่าเริ่มต้นทั้งหมด (เปิด) · ไม่แคช เพื่อลองใหม่ครั้งหน้า */ }
  return map;
}

/** ล้างแคชหลังแอดมินเปลี่ยนค่า (เครื่องเดียวกันเห็นทันที · เครื่องอื่นไม่เกิน 30 วิ) */
export const invalidateServiceSettings = () => { cache = null; budgetCache = null; accessCache = null; invalidateMainSetting(); };

/** เปิดอยู่ไหม — บริการ + "ที่" (ถ้ามี) ต้องไม่ถูกปิด · ปิดไม่ได้ (locked) = เปิดเสมอ */
export async function serviceOn(key: string, place?: string | null): Promise<boolean> {
  const svc = paidService(key);
  if (svc?.kind === "locked") return true;
  const map = await loadServiceSettings();
  if (map.get(key)?.enabled === false) return false;
  const p = resolvePlace(key, place);
  return !(p && map.get(placeKey(key, p))?.enabled === false);
}

export class ServiceOffError extends Error {
  readonly code = "service_off";
  constructor(public readonly key: string) { super(serviceOffMessage(key)); }
}
export class AccessDeniedError extends Error {
  readonly code = "access_denied";
  constructor(public readonly key: string) { super(accessDeniedMessage(key)); }
}
export class BudgetExceededError extends Error {
  readonly code = "budget_exceeded";
  constructor(message: string) { super(message); }
}

// ── คนที่กด (ยอดรายคน) — แคชต่อ request (ฟีเจอร์ที่เรียก AI หลายรอบในคำขอเดียวไม่ต้องถามซ้ำ)
const userByRequest = new WeakMap<Request, Promise<string | null>>();
async function resolveUser(ctx?: UseCtx): Promise<string | null> {
  if (!ctx) return null;
  if (ctx.userId !== undefined) return ctx.userId ?? null;
  const r = ctx.request;
  if (!r) return null;
  let p = userByRequest.get(r);
  if (!p) {
    p = (async () => { try { const { data } = await supabaseFromRequest(r).auth.getUser(); return data.user?.id ?? null; } catch { return null; } })();
    userByRequest.set(r, p);
  }
  return p;
}

export async function logServiceUse(key: string, u: { model?: string | null; tokensIn?: number; tokensOut?: number; costThb?: number | null; ok?: boolean; error?: string | null; userId?: string | null; place?: string | null } = {}): Promise<void> {
  try {
    await supabaseAdmin().from("paid_service_usage").insert({
      key: placeKey(key, resolvePlace(key, u.place)), model: u.model ?? null, tokens_in: u.tokensIn ?? null, tokens_out: u.tokensOut ?? null,
      est_cost_thb: u.costThb ?? null, ok: u.ok !== false, error: u.error ? String(u.error).slice(0, 300) : null, user_id: u.userId ?? null,
    });
  } catch { /* บันทึกไม่ได้ = ข้าม */ }
}

// ── งบต่อเดือน (นับเฉพาะ GPT)
let budgetCache: { at: number; b: PaidBudget } | null = null;
export async function loadBudget(force = false): Promise<PaidBudget> {
  if (!force && budgetCache && Date.now() - budgetCache.at < TTL_MS) return budgetCache.b;
  let b = cleanBudget(null);
  try {
    const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", PAID_BUDGET_KEY).maybeSingle();
    b = cleanBudget((data as { value?: unknown } | null)?.value ?? null);
    budgetCache = { at: Date.now(), b };
  } catch { /* อ่านไม่ได้ = ไม่จำกัด */ }
  return b;
}

const SPEND_TTL_MS = 60_000;
/** countByKeyUser / thbByKeyUser = จำนวนครั้ง / บาท ที่สำเร็จ ต่อ "<service key>|<user id>" — ใช้กับโควตาต่อคนรายฟีเจอร์ */
/** callsByKey / allThbByKey = จำนวนครั้งที่สำเร็จ / มูลค่ารวม (นับเครดิต Claude ด้วย) ต่อฟีเจอร์ — ป้ายราคาปุ่ม AI (lib/ai-price-server) */
type Spend = { total: number; byKey: Map<string, number>; byUser: Map<string, number>; countByKeyUser: Map<string, number>; thbByKeyUser: Map<string, number>; callsByKey: Map<string, number>; allThbByKey: Map<string, number> };
const keyUser = (key: string, userId: string) => `${splitPlaceKey(key).key}|${userId.toLowerCase()}`;
let spendCache: { at: number; month: string; spend: Spend } | null = null;
/** ยอดใช้ GPT เดือนนี้ (บาท ประมาณ) — รวม + แยกรายบริการ (รวมทุกที่ของบริการนั้น) */
export async function monthSpend(force = false): Promise<Spend> {
  const month = monthKeyBangkok();
  if (!force && spendCache && spendCache.month === month && Date.now() - spendCache.at < SPEND_TTL_MS) return spendCache.spend;
  const spend: Spend = { total: 0, byKey: new Map(), byUser: new Map(), countByKeyUser: new Map(), thbByKeyUser: new Map(), callsByKey: new Map(), allThbByKey: new Map() };
  try {
    const start = monthStartBangkokIso();
    for (let from = 0; from < 500_000; from += 10_000) {
      const { data, error } = await supabaseAdmin().from("paid_service_usage").select("key, est_cost_thb, user_id, model").gte("at", start).not("est_cost_thb", "is", null).range(from, from + 9_999);
      if (error) throw error;
      for (const r of (data ?? []) as { key: string; est_cost_thb: number | null; user_id: string | null; model: string | null }[]) {
        // Claude จ่ายจากเครดิตรายเดือนแล้ว → ไม่นับเป็นเงินบาท (นับแค่จำนวนครั้งสำหรับโควตาแบบครั้ง)
        const v = isClaudeModel(r.model) ? 0 : Number(r.est_cost_thb ?? 0); const k = splitPlaceKey(r.key).key;
        spend.total += v; spend.byKey.set(k, (spend.byKey.get(k) ?? 0) + v);
        spend.callsByKey.set(k, (spend.callsByKey.get(k) ?? 0) + 1); spend.allThbByKey.set(k, (spend.allThbByKey.get(k) ?? 0) + Number(r.est_cost_thb ?? 0));
        if (r.user_id) {
          spend.byUser.set(r.user_id, (spend.byUser.get(r.user_id) ?? 0) + v);
          const ku = keyUser(k, r.user_id); spend.countByKeyUser.set(ku, (spend.countByKeyUser.get(ku) ?? 0) + 1); spend.thbByKeyUser.set(ku, (spend.thbByKeyUser.get(ku) ?? 0) + v);
        }
      }
      if ((data ?? []).length < 10_000) break;
    }
    spendCache = { at: Date.now(), month, spend };
  } catch { return spendCache?.spend ?? spend; }
  return spend;
}
export const monthSpendThb = async (force = false) => (await monthSpend(force)).total;

/**
 * ยอดใช้เครดิต Claude เดือนนี้ (บาทโดยประมาณ ตามราคา API × 36) — แถบเครดิตบนการ์ดศูนย์ AI
 * นับจากบันทึกการใช้ในระบบเอง (อาจต่างจากยอดจริงใน Console เล็กน้อย) · configured = ตั้งรหัสแล้วหรือยัง
 */
export async function claudeCreditMonth(): Promise<{ configured: boolean; used_thb: number; calls: number; cap_thb: number }> {
  let used = 0, calls = 0;
  try {
    const start = monthStartBangkokIso();
    for (let from = 0; from < 200_000; from += 10_000) {
      const { data, error } = await supabaseAdmin().from("paid_service_usage").select("est_cost_thb").gte("at", start).eq("ok", true).like("model", "claude-%").range(from, from + 9_999);
      if (error) throw error;
      for (const r of (data ?? []) as { est_cost_thb: number | null }[]) { used += Number(r.est_cost_thb ?? 0); calls += 1; }
      if ((data ?? []).length < 10_000) break;
    }
  } catch { /* อ่านไม่ได้ = โชว์ 0 ไม่ขวางหน้า */ }
  return { configured: !!claudeKey(), used_thb: Math.round(used * 100) / 100, calls, cap_thb: CLAUDE_MONTHLY_CREDIT_THB };
}

/** เกินงบแบบ "หยุด" ไหม (งบรวม · งบของฟีเจอร์นี้ · งบของคนนี้) — คืนข้อความที่จะบอกผู้ใช้ · null = ใช้ได้ */
async function overBudgetMessage(key: string, b: PaidBudget, userId: string | null, place?: string | null, forceModel?: string | null): Promise<string | null> {
  // โควตาต่อคน (รายฟีเจอร์ · ครั้ง/บาท) — หยุดเสมอเมื่อครบ (ไม่ขึ้นกับ over_action) · ข้อความไม่บอกตัวเงิน
  const cc = countCap(b, key, userId);
  if (cc !== null && userId) {
    const sp0 = await monthSpend();
    const unit = quotaUnit(b, key);
    const used = unit === "thb" ? sp0.thbByKeyUser.get(keyUser(key, userId)) ?? 0 : sp0.countByKeyUser.get(keyUser(key, userId)) ?? 0;
    if (used >= cc) return countQuotaOverMessage(key, unit === "count" ? cc : null);
  }
  const cap = userCap(b, userId);
  if (b.over_action !== "stop" || (!b.monthly_thb && !b.per_service[key] && !cap)) return null;
  // งานนี้วิ่งบน Claude (จ่ายจากเครดิต) → งบเงินบาทไม่ใช่ตัวจำกัด
  if (forceModel ? isClaudeModel(forceModel) && !!claudeKey() : await runsOnClaudeCredit(key, place)) return null;
  const sp = await monthSpend();
  if (b.monthly_thb && budgetState(sp.total, b) === "over") return budgetOverMessage(b);
  if (serviceBudgetState(sp.byKey.get(key) ?? 0, b, key) === "over") return serviceBudgetOverMessage(key, b);
  if (cap && userBudgetState(sp.byUser.get(userId!) ?? 0, b, userId) === "over") return userBudgetOverMessage(cap);
  return null;
}

// ── จำนวนคำเฉลี่ยต่อครั้งของแต่ละฟีเจอร์ (ใช้จริง 90 วันย้อนหลัง) — คิด "ราคาต่อครั้ง" ของแต่ละรุ่น · แคช 10 นาที
let tokCache: { at: number; map: Map<string, CallTokens & { calls: number }> } | null = null;
export async function avgCallTokens(force = false): Promise<Map<string, CallTokens & { calls: number }>> {
  if (!force && tokCache && Date.now() - tokCache.at < 600_000) return tokCache.map;
  const sum = new Map<string, { i: number; o: number; n: number }>();
  try {
    const since = new Date(Date.now() - 90 * 86400_000).toISOString();
    for (let from = 0; from < 200_000; from += 10_000) {
      const { data, error } = await supabaseAdmin().from("paid_service_usage").select("key, tokens_in, tokens_out").gte("at", since).eq("ok", true).not("tokens_in", "is", null).range(from, from + 9_999);
      if (error) throw error;
      for (const r of (data ?? []) as { key: string; tokens_in: number | null; tokens_out: number | null }[]) {
        const k = splitPlaceKey(r.key).key; const x = sum.get(k) ?? { i: 0, o: 0, n: 0 };
        x.i += Number(r.tokens_in ?? 0); x.o += Number(r.tokens_out ?? 0); x.n += 1; sum.set(k, x);
        // แยกตาม "ที่" ด้วย (key เต็ม "<service>@<place>") — งานแปลชื่อสั้นกับแปลรายละเอียดยาวราคาต่างกันหลายเท่า
        if (r.key !== k) { const y = sum.get(r.key) ?? { i: 0, o: 0, n: 0 }; y.i += Number(r.tokens_in ?? 0); y.o += Number(r.tokens_out ?? 0); y.n += 1; sum.set(r.key, y); }
      }
      if ((data ?? []).length < 10_000) break;
    }
  } catch { return tokCache?.map ?? new Map(); }
  const map = new Map([...sum.entries()].map(([k, x]) => [k, { in: Math.round(x.i / x.n), out: Math.round(x.o / x.n), calls: x.n }]));
  tokCache = { at: Date.now(), map };
  return map;
}
/** จำนวนคำต่อครั้งของฟีเจอร์ (ประวัติจริง → costProfile ในทะเบียน → ค่ากลาง) */
/** ส่ง place = ใช้ค่าเฉลี่ยเฉพาะที่นั้นเมื่อใช้มาแล้ว ≥ 3 ครั้ง (by_place) · ไม่พอ = เฉลี่ยทั้งบริการ */
export async function callTokensFor(key: string, place?: string | null): Promise<CallTokens & { source: "history" | "estimate"; calls: number; by_place?: boolean }> {
  const map = await avgCallTokens();
  const own = place ? map.get(placeKey(key, place)) : undefined;
  if (own && own.calls >= 3) return { in: own.in, out: own.out, calls: own.calls, source: "history", by_place: true };
  const h = map.get(splitPlaceKey(key).key);
  if (h && h.calls > 0) return { in: h.in, out: h.out, calls: h.calls, source: "history" };
  const p = paidService(key)?.costProfile ?? DEFAULT_CALL_TOKENS;
  return { in: p.in, out: p.out, calls: 0, source: "estimate" };
}
/** รุ่นที่ใช้จริงของฟีเจอร์ (ที่ผู้ดูแลเลือก → รุ่นหลัก ถ้าเป็นงานที่ทำตามรุ่นหลัก → ที่ฟีเจอร์ส่งมา) */
export async function effectiveModel(key: string, fallback?: string | null, place?: string | null): Promise<string | null> {
  const settings = await loadServiceSettings();
  const p = resolvePlace(key, place);
  const svc = paidService(key);
  const main = followsMain(svc) ? (await loadMainSetting()).model : null;
  const read = followsRead(svc) ? (await loadReadSetting()).model : null;
  return (p ? settings.get(placeKey(key, p))?.model : null) || settings.get(key)?.model || placeDefaultModel(key, p) || main || read || fallback || null;
}

/** งานนี้วิ่งบน Claude จริงไหม (รุ่นที่ตั้งเป็น Claude + ใส่รหัสแล้ว) — จ่ายจากเครดิต ไม่กินงบเงินบาท */
async function runsOnClaudeCredit(key: string, place?: string | null): Promise<boolean> {
  return !!claudeKey() && isClaudeModel(await effectiveModel(key, null, place));
}

/**
 * "ใช้ได้อีก N ครั้ง" ของคนที่กด (เจ้าของสั่ง 2026-11-16: พนักงานเห็นเป็นจำนวนครั้ง ไม่เห็นเงิน)
 *   รวมทุกขีดจำกัด → เอาตัวที่น้อยสุด: โควตาฟีเจอร์ (ครั้ง หรือ บาท÷ราคาต่อครั้ง) · งบรายคน/รายฟีเจอร์/รวม (เฉพาะแบบ "หยุด")
 *   limit = used + remaining (ประมาณ) · ไม่มีขีดจำกัด = limit/remaining null
 *   shared = ตัวที่จำกัดคืองบรวมของทีม (งบรายฟีเจอร์/งบรวม) ไม่ใช่ของคนนี้ → หน้าจอบอก "งบรวมของทีม" แทน "จาก M ครั้ง"
 */
export async function usageAllowance(key: string, ctx: UseCtx | undefined, perCallThb: number): Promise<{ used: number; limit: number | null; remaining: number | null; shared: boolean; on: boolean }> {
  const userId = await resolveUser(ctx);
  const on = await serviceOn(key, ctx?.place);
  const b = await loadBudget();
  const sp = await monthSpend();
  const used = userId ? sp.countByKeyUser.get(keyUser(key, userId)) ?? 0 : 0;
  const rem: { n: number; shared: boolean }[] = [];
  const pushThb = (left: number, shared: boolean) => { const c = callsFromThb(left, perCallThb); if (c !== null) rem.push({ n: c, shared }); };
  const cc = countCap(b, key, userId);
  if (cc !== null && userId) {
    if (quotaUnit(b, key) === "count") rem.push({ n: Math.max(0, cc - used), shared: false });
    else if (!(await runsOnClaudeCredit(key, ctx?.place))) pushThb(cc - (sp.thbByKeyUser.get(keyUser(key, userId)) ?? 0), false);
  }
  // วิ่งบน Claude = จ่ายจากเครดิต → งบเงินบาท (โควตาบาท/งบรายคน/รายฟีเจอร์/รวม) ไม่ลดลง ไม่ใช่ตัวจำกัด
  if (b.over_action === "stop" && !(await runsOnClaudeCredit(key, ctx?.place))) {
    const uc = userCap(b, userId);
    if (uc && userId) pushThb(uc - (sp.byUser.get(userId) ?? 0), false);
    const base = splitPlaceKey(key).key;
    if (b.per_service[base]) pushThb(b.per_service[base] - (sp.byKey.get(base) ?? 0), true);
    if (b.monthly_thb) pushThb(b.monthly_thb - sp.total, true);
  }
  const best = rem.length ? rem.reduce((a, x) => (x.n < a.n || (x.n === a.n && !x.shared) ? x : a)) : null;
  return { used, limit: best === null ? null : used + best.n, remaining: best?.n ?? null, shared: !!best?.shared, on };
}

// ── ใครใช้ได้ (รายฟีเจอร์) — ui_config PAID_ACCESS_KEY · แคช 30 วิ
let accessCache: { at: number; map: Record<string, ServiceAccess> } | null = null;
export async function loadAccess(force = false): Promise<Record<string, ServiceAccess>> {
  if (!force && accessCache && Date.now() - accessCache.at < TTL_MS) return accessCache.map;
  let map: Record<string, ServiceAccess> = {};
  try {
    const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", PAID_ACCESS_KEY).maybeSingle();
    map = cleanAccess((data as { value?: unknown } | null)?.value ?? null);
    accessCache = { at: Date.now(), map };
  } catch { /* อ่านไม่ได้ = ไม่กั้นใคร */ }
  return map;
}
export const invalidateAccess = () => { accessCache = null; };
/** บทบาทของคน (user_profiles.role + user_roles) — แคช 60 วิ */
const roleCache = new Map<string, { at: number; roles: string[] }>();
async function userRoles(userId: string): Promise<string[]> {
  const hit = roleCache.get(userId);
  if (hit && Date.now() - hit.at < 60_000) return hit.roles;
  const roles = new Set<string>();
  try {
    const [{ data: p }, { data: ur }] = await Promise.all([
      supabaseAdmin().from("user_profiles").select("role").eq("id", userId).maybeSingle(),
      supabaseAdmin().from("user_roles").select("role").eq("user_id", userId),
    ]);
    if ((p as { role?: string } | null)?.role) roles.add(String((p as { role: string }).role));
    for (const r of (ur ?? []) as { role: string | null }[]) if (r.role) roles.add(r.role);
  } catch { /* อ่านไม่ได้ = ไม่มีบทบาท */ }
  const out = [...roles];
  roleCache.set(userId, { at: Date.now(), roles: out });
  return out;
}
/**
 * ด่านเข้าฟีเจอร์ (ใช้แทนการเช็กสิทธิ์พื้นฐานอย่างเดียว) — เจ้าของเจอ 2026-11-16: ใส่ชื่อพนักงานใน "ใครใช้ได้" แล้วยังไม่เห็นปุ่ม เพราะไม่มีสิทธิ์ ai.caption
 *   ตั้ง "เฉพาะที่เลือก" ในศูนย์ AI = รายชื่อ/บทบาทนั้นตัดสิน (ไม่ต้องมีสิทธิ์พื้นฐาน · admin ได้เสมอ · ไม่รู้ว่าใครกด = ไม่ได้)
 *   "ทุกคน" (ค่าเริ่ม) = ต้องมีสิทธิ์พื้นฐาน (basePerm เช่น apiCan(request, "ai.caption")) เหมือนเดิม
 */
export async function featureAccess(key: string, ctx: UseCtx | undefined, basePerm: boolean): Promise<boolean> {
  const acc = (await loadAccess())[splitPlaceKey(key).key];
  if (!acc || acc.mode !== "custom") return basePerm;
  const userId = await resolveUser(ctx);
  if (!userId) return false;
  return accessAllowed(acc, { id: userId, roles: await userRoles(userId) });
}
/** คนที่กดใช้ฟีเจอร์นี้ได้ไหม (ตั้ง "ใครใช้ได้" ในศูนย์ AI) — ใช้ซ่อนปุ่ม · ไม่รู้ว่าใครกด = ได้ (งานอัตโนมัติ) */
export async function serviceAccess(key: string, ctx?: UseCtx): Promise<boolean> {
  const acc = (await loadAccess())[splitPlaceKey(key).key];
  if (!acc || acc.mode !== "custom") return true;
  const userId = await resolveUser(ctx);
  if (!userId) return true;
  return accessAllowed(acc, { id: userId, roles: await userRoles(userId) });
}

/** GPT ใช้ได้ไหม (เปิด + คนนี้ได้รับสิทธิ์ + ไม่เกินงบแบบหยุด) — ใช้ตอนมีทางสำรองฟรี (ไม่ได้รับสิทธิ์ = ไปทางฟรี) */
export async function aiAvailable(key: string, ctx?: UseCtx): Promise<boolean> {
  if (!(await serviceOn(key, ctx?.place))) return false;
  if (!(await serviceAccess(key, ctx))) return false;
  return (await overBudgetMessage(key, await loadBudget(), await resolveUser(ctx), ctx?.place)) === null;
}

/** ใช้ AI ได้ไหม + เหตุผลแยกข้อ (ระบบ prompt กลาง: ใช้ไม่ได้ = สลับเป็นโหมด prompt · lib/ai-prompt-mode.offReason) */
export async function aiStatus(key: string, ctx?: UseCtx): Promise<{ configured: boolean; on: boolean; access: boolean; over: string | null }> {
  const configured = !!openAiKey() || (!!claudeKey() && isClaudeModel(await effectiveModel(key, null, ctx?.place)));
  const on = await serviceOn(key, ctx?.place);
  const access = on ? await serviceAccess(key, ctx) : false;
  const over = on && access ? await overBudgetMessage(key, await loadBudget(), await resolveUser(ctx), ctx?.place) : null;
  return { configured, on, access, over };
}

/** GPT ตอบ JSON ผ่านด่านกลาง — แทน chatJson เดิม (ผลลัพธ์/ข้อความ error เหมือนเดิม) */
export async function aiChat(key: string, system: string, userContent: unknown[], maxTokens: number, model?: string, ctx?: UseCtx): Promise<Record<string, unknown>> {
  return guardedGpt(key, model, ctx, async (useModel, effort, userId) => {
    if (useModel && isClaudeModel(useModel)) {
      // ยังไม่ใส่รหัส Claude = ใช้ GPT เงียบ ๆ (ตั้งรุ่นรอไว้ได้ก่อนใส่รหัส)
      if (claudeKey()) {
        try {
          const r = await claudeChatRaw(system, userContent, maxTokens, useModel, effort);
          return { value: r.data, model: r.model, tokensIn: r.tokensIn, tokensOut: r.tokensOut, extraThb: 0 };
        } catch (e) {
          // ข้อ 1 ที่เจ้าของเลือก: Claude ใช้ไม่ได้ (ขัดข้อง/เครดิตหมด/ปฏิเสธ) → GPT ทำแทน · บันทึกเหตุผลไว้ให้เห็นในศูนย์ AI
          if (!openAiKey()) throw e;
          await logServiceUse(key, { model: useModel, ok: false, error: `Claude ใช้ไม่ได้ ใช้ GPT แทน: ${e instanceof Error ? e.message : String(e)}`, userId, place: ctx?.place });
        }
      }
      useModel = gptFallbackModel(model);
    }
    // ตัวคั่น "จำไว้ 5 นาที" ของ Claude (CACHE_POINT) — GPT ไม่รู้จัก ตัดทิ้งก่อนส่ง (GPT จำส่วนหน้าที่ซ้ำให้เองอยู่แล้ว)
    const gptContent = userContent.filter((p) => !(p && typeof p === "object" && (p as { type?: unknown }).type === CACHE_POINT));
    const r = await openAiChatRaw(system, gptContent, maxTokens, useModel, effort);
    return { value: r.data, model: r.model, tokensIn: r.tokensIn, tokensOut: r.tokensOut, extraThb: 0 };
  });
}

/** รุ่น GPT ที่ใช้แทน Claude — รุ่นที่ฟีเจอร์ส่งมาเอง (ถ้าเป็น GPT) → CLAUDE_FALLBACK_GPT */
const gptFallbackModel = (featureModel?: string | null) => (featureModel && !isClaudeModel(featureModel) ? featureModel : CLAUDE_FALLBACK_GPT);

/** GPT "ค้นเว็บก่อนตอบ" ผ่านด่านกลาง — คืนข้อความ (ผู้เรียกแกะ JSON เอง) + ลิงก์ที่อ้างอิง · ตั้งรุ่นเป็น Claude ไว้ = ค้นเว็บด้วย GPT (Claude ยังไม่รองรับในด่านนี้) */
export async function aiWebSearch(key: string, system: string, prompt: string, maxTokens: number, model?: string, ctx?: UseCtx): Promise<{ text: string; citations: WebCitation[] }> {
  return guardedGpt(key, model, ctx, async (picked, effort) => {
    const useModel = picked && isClaudeModel(picked) ? gptFallbackModel(model) : picked;
    const r = await openAiWebSearchRaw(system, prompt, maxTokens, useModel, { effort });
    return { value: { text: r.text, citations: r.citations }, model: r.model, tokensIn: r.tokensIn, tokensOut: r.tokensOut, extraThb: WEB_SEARCH_CALL_THB };
  });
}

/**
 * สร้างรูป (GPT Image) ผ่านด่านกลาง — เปิดอยู่ไหม → สิทธิ์ → งบ → เรียก → บันทึกค่าใช้จ่าย (ราคาต่อรูป × จำนวนรูปที่ได้)
 * opts.thbPerImage = ราคาต่อรูปตามขนาด/คุณภาพ (ผู้เรียกบอก) · model = รุ่นเริ่มต้น (แอดมินเปลี่ยนได้ที่ศูนย์ AI)
 */
export async function aiImage(key: string, prompt: string, opts: { model: string; n: number; size: string; quality?: string; transparent?: boolean; thbPerImage: number; refs?: ImageRef[] }, ctx?: UseCtx): Promise<{ model: string; images: string[]; costThb: number }> {
  return guardedGpt(key, opts.model, ctx, async (useModel) => {
    // Claude สร้างรูปไม่ได้ → ใช้รุ่นรูปของฟีเจอร์เสมอ
    const r = await openAiImageRaw(prompt, { ...opts, model: (useModel && !isClaudeModel(useModel) ? useModel : null) || opts.model });
    const costThb = Math.round(r.images.length * opts.thbPerImage * 10000) / 10000;
    return { value: { model: r.model, images: r.images, costThb }, model: r.model, tokensIn: 0, tokensOut: 0, extraThb: costThb };
  });
}

/** ค่าถอดเสียง Whisper ≈ US$0.006/นาที (~0.22 บาท) */
export const TRANSCRIBE_THB_PER_MIN = 0.22;
/**
 * ถอดเสียงผ่านด่านกลาง — คิดค่าใช้จ่ายตามความยาวเสียง (ไม่ใช่ตามคำ)
 * opts.model = รุ่นถอดเสียง (ไม่ส่ง = whisper-1) · opts.secondsHint = ความยาวที่ฝั่งอัดวัดได้ (ใช้คิดเงินเมื่อ API ไม่คืนความยาว)
 */
export async function aiTranscribe(key: string, audio: Blob, filename: string, opts: { language?: string; prompt?: string; model?: string; secondsHint?: number }, ctx?: UseCtx): Promise<TranscribeResult> {
  return guardedGpt(key, undefined, ctx, async () => {
    const r = await openAiTranscribeRaw(audio, filename, { language: opts.language, prompt: opts.prompt, model: opts.model });
    const seconds = r.duration > 0 ? r.duration : Math.max(0, Math.min(120, Number(opts.secondsHint) || 0));
    const perMin = TRANSCRIBE_CHOICES.find((c) => c.id === r.model)?.thbPerMin ?? TRANSCRIBE_THB_PER_MIN;
    return { value: { ...r, duration: seconds }, model: r.model, tokensIn: 0, tokensOut: 0, extraThb: Math.round((seconds / 60) * perMin * 10000) / 10000 };
  });
}

/** ขั้นตอนร่วมของ GPT ทุกแบบ: เปิดอยู่ไหม → งบ → เลือกโมเดล → เรียก → บันทึกการใช้/ค่าใช้จ่าย → เช็กแจ้งเตือนงบ */
async function guardedGpt<T>(
  key: string, model: string | undefined, ctx: UseCtx | undefined,
  run: (useModel: string | undefined, effort: ReasoningEffort, userId: string | null) => Promise<{ value: T; model: string; tokensIn: number; tokensOut: number; extraThb: number }>,
): Promise<T> {
  if (!(await serviceOn(key, ctx?.place))) throw new ServiceOffError(key);
  const budget = await loadBudget();
  const userId = await resolveUser(ctx);
  if (!(await serviceAccess(key, ctx))) throw new AccessDeniedError(key);
  const over = await overBudgetMessage(key, budget, userId, ctx?.place, ctx?.forceModel);
  if (over) throw new BudgetExceededError(over);
  // โมเดล: ผู้ดูแลเลือกเองครั้งนี้ → ที่เลือกให้ "ที่" นี้ → ที่เลือกให้ทั้งบริการ → รุ่นหลัก (งานเขียน/คิด) → ที่ฟีเจอร์ส่งมา → ค่าเริ่มต้น
  const [settings, main, read] = await Promise.all([loadServiceSettings(), loadMainSetting(), loadReadSetting()]);
  const place = resolvePlace(key, ctx?.place);
  const svc = paidService(key);
  const useModel = ctx?.forceModel || (place ? settings.get(placeKey(key, place))?.model : null) || settings.get(key)?.model
    || placeDefaultModel(key, place) || (followsMain(svc) ? main.model : null) || (followsRead(svc) ? read.model : null) || model;
  try {
    // ระดับการคิด: ฟีเจอร์ขอเอง (เช่น ผู้ช่วยเสียงขอ "low" ให้ตอบไว) → ระดับของรุ่นหลักที่ศูนย์ AI
    const r = await run(useModel, ctx?.effort ?? main.effort, userId);
    const cost = Math.round((estimateCostThb(r.model, r.tokensIn, r.tokensOut) + r.extraThb) * 10000) / 10000;
    await logServiceUse(key, { model: r.model, tokensIn: r.tokensIn, tokensOut: r.tokensOut, costThb: cost, userId, place: ctx?.place });
    if (spendCache && spendCache.month === monthKeyBangkok()) {
      const money = isClaudeModel(r.model) ? 0 : cost;   // Claude = เครดิต ไม่นับเป็นเงินบาท (ตรงกับ monthSpend)
      spendCache.spend.total += money; spendCache.spend.byKey.set(key, (spendCache.spend.byKey.get(key) ?? 0) + money);
      spendCache.spend.callsByKey.set(key, (spendCache.spend.callsByKey.get(key) ?? 0) + 1); spendCache.spend.allThbByKey.set(key, (spendCache.spend.allThbByKey.get(key) ?? 0) + cost);
      if (userId) {
        spendCache.spend.byUser.set(userId, (spendCache.spend.byUser.get(userId) ?? 0) + money);
        const ku = keyUser(key, userId); spendCache.spend.countByKeyUser.set(ku, (spendCache.spend.countByKeyUser.get(ku) ?? 0) + 1); spendCache.spend.thbByKeyUser.set(ku, (spendCache.spend.thbByKeyUser.get(ku) ?? 0) + money);
      }
    }
    if (budget.monthly_thb || budget.per_service[key] || userCap(budget, userId)) await checkBudgetAlerts(budget, key, userId).catch(() => { /* แจ้งไม่ได้ ไม่ขวางงาน */ });
    return r.value;
  } catch (e) {
    await logServiceUse(key, { model: useModel ?? null, ok: false, error: e instanceof Error ? e.message : String(e), userId, place: ctx?.place });
    throw e;
  }
}

/** Cloudflare AI ผ่านด่านกลาง — ปิดอยู่/ยังไม่ตั้งค่า = null · ทุกครั้งที่เรียก = บันทึกการใช้ (ฟรีตามโควตา → ค่าใช้จ่าย 0) */
export async function getAiFor(key: string, ctx?: UseCtx): Promise<AiRunner | null> {
  if (!(await serviceOn(key, ctx?.place))) return null;
  const ai = await getAi();
  if (!ai) return null;
  return {
    run: async (model, inputs) => {
      const userId = await resolveUser(ctx);
      try {
        const out = await ai.run(model, inputs);
        await logServiceUse(key, { model, costThb: 0, userId, place: ctx?.place });
        return out;
      } catch (e) {
        await logServiceUse(key, { model, ok: false, error: e instanceof Error ? e.message : String(e), userId, place: ctx?.place });
        throw e;
      }
    },
  };
}

// ── แจ้งเตือนงบ — ใกล้เต็ม (warn_pct) / เกินงบ · ครั้งเดียวต่อระดับต่อเดือน · ส่งหาผู้ดูแลที่มีสิทธิ์ admin.paid_services
/** กันแจ้งซ้ำ: งบรวม = warn/over · งบรายฟีเจอร์ = svc["<key>"] = { warn, over } */
type AlertState = { month: string; warn?: boolean; over?: boolean; svc?: Record<string, { warn?: boolean; over?: boolean }>; usr?: Record<string, { warn?: boolean; over?: boolean }> };

async function budgetAdminIds(): Promise<string[]> {
  const admin = supabaseAdmin();
  const [{ data: roles }, { data: grants }] = await Promise.all([
    admin.from("erp_role_permissions").select("role_key").eq("permission_key", "admin.paid_services"),
    admin.from("erp_user_permissions").select("user_id, mode").eq("permission_key", "admin.paid_services"),
  ]);
  const roleKeys = [...new Set(["admin", ...((roles ?? []) as { role_key: string }[]).map((r) => r.role_key)])];
  const { data: users } = await admin.from("user_profiles").select("id, active").in("role", roleKeys);
  const ids = new Set(((users ?? []) as { id: string; active: boolean | null }[]).filter((u) => u.active !== false).map((u) => u.id));
  for (const g of (grants ?? []) as { user_id: string; mode: string }[]) { if (g.mode === "revoke") ids.delete(g.user_id); else ids.add(g.user_id); }
  return [...ids];
}

export async function checkBudgetAlerts(budget?: PaidBudget, serviceKey?: string, userId?: string | null): Promise<void> {
  const b = budget ?? (await loadBudget());
  if (!b.monthly_thb && !Object.keys(b.per_service).length && !userCap(b, userId)) return;
  const sp = await monthSpend();
  const admin = supabaseAdmin();
  const month = monthKeyBangkok();
  const { data } = await admin.from("ui_config").select("value").eq("key", PAID_BUDGET_ALERT_KEY).maybeSingle();
  const cur = ((data as { value?: AlertState } | null)?.value ?? { month: "" }) as AlertState;
  const sent: AlertState = cur.month === month ? { ...cur, svc: { ...(cur.svc ?? {}) }, usr: { ...(cur.usr ?? {}) } } : { month, svc: {}, usr: {} };
  const money = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;
  /** to = ส่งหาคนนี้คนเดียว (งบรายคน) · ไม่ใส่ = ผู้ดูแล */
  const todo: { level: "warn" | "over"; title: string; body: string; to?: string }[] = [];

  // งบรวม
  const st = budgetState(sp.total, b);
  if (b.monthly_thb && (st === "warn" || st === "over") && !(st === "warn" ? sent.warn : sent.over)) {
    const pct = Math.round((sp.total / b.monthly_thb) * 100);
    todo.push(st === "over"
      ? { level: "over", title: `ค่า AI เดือนนี้ครบงบแล้ว (${money(sp.total)} / ${money(b.monthly_thb)})`, body: b.over_action === "stop" ? "ระบบหยุด GPT ทุกฟีเจอร์แล้ว (แปลภาษาสลับไปตัวฟรี) — เพิ่มงบหรือเปลี่ยนเป็นแจ้งเตือนอย่างเดียวได้ที่ศูนย์ AI / API" : "ตั้งไว้เป็นแจ้งเตือนอย่างเดียว — ทุกฟีเจอร์ยังใช้ต่อได้" }
      : { level: "warn", title: `ค่า AI เดือนนี้ใช้ไป ${pct}% ของงบ`, body: `ใช้ไป ${money(sp.total)} จากงบ ${money(b.monthly_thb)} — ${b.over_action === "stop" ? "ถ้าครบงบ ระบบจะหยุด GPT อัตโนมัติ" : "ครบงบแล้วจะแจ้งอีกครั้ง"}` });
    sent.warn = true; if (st === "over") sent.over = true;
  }
  // งบรายฟีเจอร์ (เฉพาะตัวที่เพิ่งใช้ · หรือทุกตัวเมื่อไม่ระบุ เช่น ตอนแอดมินเพิ่งตั้งงบ)
  for (const key of serviceKey ? [serviceKey] : Object.keys(b.per_service)) {
    const cap = b.per_service[key]; if (!cap) continue;
    const spent = sp.byKey.get(key) ?? 0;
    const s2 = serviceBudgetState(spent, b, key);
    const was = sent.svc![key] ?? {};
    if ((s2 !== "warn" && s2 !== "over") || (s2 === "warn" ? was.warn : was.over)) continue;
    const name = paidService(key)?.th ?? key;
    todo.push(s2 === "over"
      ? { level: "over", title: `"${name}" ใช้ครบงบเดือนนี้แล้ว (${money(spent)} / ${money(cap)})`, body: b.over_action === "stop" ? `ระบบหยุด "${name}" แล้ว — ฟีเจอร์อื่นยังใช้ได้ · เพิ่มงบได้ที่ศูนย์ AI / API` : "ตั้งไว้เป็นแจ้งเตือนอย่างเดียว — ยังใช้ต่อได้" }
      : { level: "warn", title: `"${name}" ใช้ไป ${Math.round((spent / cap) * 100)}% ของงบ`, body: `ใช้ไป ${money(spent)} จากงบ ${money(cap)} ต่อเดือน` });
    sent.svc![key] = { warn: true, over: s2 === "over" || !!was.over };
  }
  // งบรายคน — คนนั้นได้แจ้งเตือน (ใกล้ครบ / ครบ) · ผู้ดูแลได้เมื่อมีคนครบงบ
  const cap = userCap(b, userId);
  if (userId && cap) {
    const spentU = sp.byUser.get(userId) ?? 0;
    const su = userBudgetState(spentU, b, userId);
    const wasU = sent.usr![userId] ?? {};
    if ((su === "warn" || su === "over") && !(su === "warn" ? wasU.warn : wasU.over)) {
      const stop = b.over_action === "stop";
      todo.push(su === "over"
        ? { level: "over", to: userId, title: `คุณใช้ AI ครบงบเดือนนี้แล้ว (${money(spentU)} / ${money(cap)})`, body: stop ? "ปุ่ม AI จะใช้ไม่ได้จนถึงวันที่ 1 (แปลภาษาสลับไปตัวฟรี) — ขอผู้ดูแลเพิ่มงบได้" : "ยังใช้ต่อได้ — ผู้ดูแลได้รับแจ้งแล้ว" }
        : { level: "warn", to: userId, title: `คุณใช้ AI ไป ${Math.round((spentU / cap) * 100)}% ของงบเดือนนี้`, body: `ใช้ไป ${money(spentU)} จากงบ ${money(cap)} ต่อเดือน` });
      if (su === "over") {
        const { data: prof } = await admin.from("user_profiles").select("display_name, email").eq("id", userId).maybeSingle();
        const who = (prof as { display_name?: string | null; email?: string | null } | null)?.display_name || (prof as { email?: string | null } | null)?.email || "ผู้ใช้";
        todo.push({ level: "over", title: `${who} ใช้ AI ครบงบรายคนแล้ว (${money(spentU)} / ${money(cap)})`, body: stop ? `ระบบหยุด GPT ของ ${who} แล้ว — เพิ่มงบรายคนได้ที่ศูนย์ AI / API` : "ตั้งไว้เป็นแจ้งเตือนอย่างเดียว — ยังใช้ต่อได้" });
      }
      sent.usr![userId] = { warn: true, over: su === "over" || !!wasU.over };
    }
  }
  if (!todo.length) return;
  // จองก่อนส่ง (กันส่งซ้ำเมื่อหลายคำขอข้ามเส้นพร้อมกัน)
  await admin.from("ui_config").upsert({ key: PAID_BUDGET_ALERT_KEY, value: sent, updated_at: new Date().toISOString() }, { onConflict: "key" });
  const ids = todo.some((n) => !n.to) ? await budgetAdminIds() : [];
  for (const n of todo) {
    const to = n.to ? [n.to] : ids;
    if (!to.length) continue;
    await admin.rpc("erp_notify", {
      p_user_ids: to, p_event_type: n.level === "over" ? "ai_budget.over" : "ai_budget.warn",
      p_title: n.title, p_body: n.body, p_link_url: n.to ? null : "/admin/paid-services", p_entity_type: "paid_services", p_entity_id: null,
      p_priority: n.level === "over" ? "high" : "normal",
    });
  }
}

// ── ผู้ให้บริการที่เลือกได้ (providerChoices ในทะเบียน) ──────────────────────────────

/** ผู้ให้บริการที่ใช้อยู่ของรายการนี้ (id ตามทะเบียน) · ไม่มีตัวเลือก = null */
export async function pickedProvider(key: string): Promise<string | null> {
  const svc = paidService(key);
  if (!svc) return null;
  return effectiveChoice(svc, (await loadServiceSettings()).get(key)?.provider)?.id ?? null;
}

/** AI อ่านรูปได้ไหม (เปิดอยู่ + มีผู้ให้บริการที่ตั้งรหัสแล้วอย่างน้อย 1 ตัว) — ใช้ก่อนอ่านไฟล์ */
export async function visionAvailable(key: string, ctx?: UseCtx): Promise<boolean> {
  if (!(await serviceOn(key, ctx?.place))) return false;
  return !!openAiKey() || (await getAi()) !== null;
}

/**
 * AI อ่านรูปแล้วตอบเป็นข้อความ (ของกลาง · อ่านสลิป / ใบเสร็จ) — ผู้ให้บริการตามที่เลือกในศูนย์ (GPT / Cloudflare)
 * ตัวที่เลือกยังไม่ได้ตั้งรหัส = ลองอีกตัวให้เอง · คืน null = อ่านไม่ได้ (ปิดอยู่ / ไม่มีผู้ให้บริการพร้อม)
 * prompt เดิมของแต่ละหน้าใช้ได้เลย (ผลคือข้อความเหมือนที่ Cloudflare ตอบ) · บันทึกการใช้/งบผ่านด่านกลางเหมือนกัน
 */
export async function readImageText(
  key: string,
  img: { bytes: Uint8Array; mime?: string | null; prompt: string; maxTokens: number; cfModel: string },
  ctx?: UseCtx,
): Promise<string | null> {
  if (!(await serviceOn(key, ctx?.place))) return null;
  const first = (await pickedProvider(key)) === "cloudflare" ? "cloudflare" : "openai";
  for (const prov of first === "openai" ? ["openai", "cloudflare"] : ["cloudflare", "openai"]) {
    if (prov === "openai") {
      if (!openAiKey()) continue;
      const mime = img.mime && img.mime.startsWith("image/") ? img.mime : "image/jpeg";
      const url = `data:${mime};base64,${Buffer.from(img.bytes).toString("base64")}`;
      const out = await aiChat(key,
        "You read images of Thai bank transfer slips and receipts. Follow the user's instruction exactly. Reply as JSON {\"text\": \"<your answer exactly as the instruction asks>\"}.",
        [{ type: "text", text: img.prompt }, { type: "image_url", image_url: { url, detail: "high" } }],
        img.maxTokens + 80, "gpt-4.1-mini", ctx);
      return String(out.text ?? "").trim();
    }
    const ai = await getAiFor(key, ctx);
    if (!ai) continue;
    const bytes = [...img.bytes];
    const run = () => ai.run(img.cfModel, { image: bytes, prompt: img.prompt, max_tokens: img.maxTokens });
    let out: { response?: unknown } | null;
    try { out = await run(); }
    catch (e) {
      // Llama 3.2 vision ต้องยอมรับ license ครั้งแรก (error 5016 → ส่ง 'agree' แล้วลองใหม่)
      if (!/5016|agree/i.test(String((e as Error)?.message ?? e))) throw e;
      try { await ai.run(img.cfModel, { prompt: "agree" }); } catch { /* noop */ }
      out = await run();
    }
    return String(out?.response ?? "").trim();
  }
  return null;
}
