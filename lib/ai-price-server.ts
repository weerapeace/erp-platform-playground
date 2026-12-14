/**
 * ป้ายราคาปุ่ม AI (ของกลาง) — ฝั่งเซิร์ฟเวอร์ · คิดราคาจากศูนย์ AI ที่เดียว (ตัวเลขตรงกับหน้า /admin/paid-services)
 *   aiPriceFor(key, ctx, canSeeCost)  → AiPriceInfo (เปิดอยู่ไหม · ใช้ได้อีกกี่ครั้ง · ราคา/รุ่น/ยอดเดือนนี้เฉพาะแอดมิน)
 *   lastAiCost(key, userId, n, place) → ราคาจริงของ n ครั้งล่าสุดที่คนนี้เพิ่งกด (บันทึกการใช้ paid_service_usage)
 * ใช้ที่ /api/ai/price · ส่วน pure + คำอธิบายเต็มอยู่ lib/ai-price.ts · คู่มือ docs/ai-price-tag.md
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { callCostThb, placeKey, resolvePlace } from "@/lib/paid-services";
import { callTokensFor, effectiveModel, monthSpend, serviceAccess, usageAllowance, type UseCtx } from "@/lib/paid-services-server";
import { loadMainSetting } from "@/lib/ai-main-model-server";
import { isClaudeModel } from "@/lib/ai-caption-models";
import { claudeKey } from "@/lib/claude-ai";
import type { AiLastCost, AiPriceInfo } from "@/lib/ai-price";

const USAGE = "paid_service_usage";
/** ดูราคาจริงย้อนหลังได้ไม่เกินกี่นาทีหลังกด */
const LAST_WINDOW_MS = 10 * 60_000;
const round4 = (v: number) => Math.round(v * 10000) / 10000;

/** รุ่นที่ฟีเจอร์นี้ใช้จริงครั้งล่าสุด (ยังไม่ได้เลือกรุ่นในศูนย์ = รู้ว่ารุ่นในโค้ดคือรุ่นไหน) — วิธีเดียวกับศูนย์ AI · แคช 5 นาที */
const lastModelCache = new Map<string, { at: number; model: string | null }>();
async function lastUsedModel(key: string): Promise<string | null> {
  const hit = lastModelCache.get(key);
  if (hit && Date.now() - hit.at < 300_000) return hit.model;
  let model: string | null = null;
  try {
    const { data } = await supabaseAdmin().from(USAGE).select("model").or(`key.eq.${key},key.like.${key}@%`).eq("ok", true).not("model", "is", null).order("at", { ascending: false }).limit(1);
    model = ((data ?? [])[0] as { model?: string } | undefined)?.model ?? null;
  } catch { /* อ่านไม่ได้ = ไม่รู้รุ่น */ }
  lastModelCache.set(key, { at: Date.now(), model });
  return model;
}

export async function aiPriceFor(key: string, ctx: UseCtx, canSeeCost: boolean): Promise<AiPriceInfo> {
  const [model, tokens, main, access, sp] = await Promise.all([
    lastUsedModel(key).then((last) => effectiveModel(key, last, ctx.place)),
    callTokensFor(key),
    loadMainSetting(),
    serviceAccess(key, ctx),
    monthSpend(),
  ]);
  // จำนวนคำจากที่ใช้จริง = รวมเวลาคิดไว้แล้ว → ไม่บวกเผื่อซ้ำ (บวกซ้ำ = แพงเกินจริง ~12 เท่า ตรวจกับข้อมูลจริง 2026-12-14)
  // ยังไม่เคยใช้ (ประมาณจากทะเบียน) → บวกเผื่อเวลาคิดตามระดับของรุ่นหลัก
  const perCall = callCostThb(model, tokens, tokens.source === "history" ? null : main.effort);
  const quota = await usageAllowance(key, ctx, perCall);
  const info: AiPriceInfo = { key, on: quota.on, access, remaining: quota.remaining, limit: quota.limit, shared: quota.shared };
  if (canSeeCost) {
    info.cost = {
      model, credit: isClaudeModel(model) && !!claudeKey(), per_call_thb: perCall, source: tokens.source,
      month_calls: sp.callsByKey.get(key) ?? 0, month_thb: round4(sp.allThbByKey.get(key) ?? 0),
    };
  }
  return info;
}

export async function lastAiCost(key: string, userId: string, n: number, place?: string | null): Promise<AiLastCost | null> {
  const p = resolvePlace(key, place);
  const since = new Date(Date.now() - LAST_WINDOW_MS).toISOString();
  let q = supabaseAdmin().from(USAGE).select("model, est_cost_thb").eq("user_id", userId).eq("ok", true).gte("at", since);
  q = p ? q.eq("key", placeKey(key, p)) : q.or(`key.eq.${key},key.like.${key}@%`);
  const { data, error } = await q.order("at", { ascending: false }).limit(Math.max(1, Math.min(50, n)));
  if (error || !data?.length) return null;
  const rows = data as { model: string | null; est_cost_thb: number | null }[];
  const thb = rows.reduce((a, r) => a + Number(r.est_cost_thb ?? 0), 0);
  return { calls: rows.length, thb: round4(thb), credit: rows.some((r) => isClaudeModel(r.model)), model: rows[0].model ?? null };
}
