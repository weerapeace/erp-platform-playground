/**
 * 🚫💸 อ่านคลังคำต้องห้าม + เกณฑ์ราคาผิดปกติ (ฝั่งเซิร์ฟเวอร์) — ใช้ทั้งเช็กข้ามร้าน · cron สรุปทุกเช้า · เช็กก่อนส่งขึ้นร้าน
 * คำ = ตาราง platform_banned_words (ลบแบบเก็บไว้ก่อน deleted_at) · เกณฑ์ = ui_config platform_price_alert_rules
 * ไม่ throw — อ่านไม่ได้ = ไม่มีคำ / เกณฑ์ค่าเริ่มต้น (หน้าเช็กข้ามร้านต้องไม่ล้มเพราะเรื่องนี้)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BannedKind, BannedWord } from "@/lib/banned-words";
import { PRICE_RULES_KEY, normalizePriceRules, type PriceRules } from "@/lib/platform-price-alert";

export type BannedWordRow = BannedWord & { is_active: boolean; deleted_at: string | null; created_at: string; updated_at: string };
const COLS = "id, word, kind, platforms, suggestion, note, is_active, deleted_at, created_at, updated_at";

const toRow = (r: Record<string, unknown>): BannedWordRow => ({
  id: String(r.id), word: String(r.word ?? ""), kind: (r.kind === "avoid" ? "avoid" : "ban") as BannedKind,
  platforms: Array.isArray(r.platforms) ? (r.platforms as unknown[]).map(String) : [],
  suggestion: (r.suggestion as string | null) ?? null, note: (r.note as string | null) ?? null,
  is_active: r.is_active !== false, deleted_at: (r.deleted_at as string | null) ?? null,
  created_at: String(r.created_at ?? ""), updated_at: String(r.updated_at ?? ""),
});

/** คำที่ใช้งานอยู่ (ไม่ถูกลบ + เปิดอยู่) — ใช้สแกน */
export async function loadBannedWords(admin: SupabaseClient): Promise<BannedWord[]> {
  const { data, error } = await admin.from("platform_banned_words").select(COLS).is("deleted_at", null).eq("is_active", true).order("word");
  if (error) { console.warn("[banned-words] load", error.message); return []; }
  return ((data ?? []) as Record<string, unknown>[]).map(toRow);
}

/** ทุกคำ (หน้าจัดการ · รวมที่ปิด + ถังขยะ) */
export async function loadAllBannedWords(admin: SupabaseClient): Promise<BannedWordRow[]> {
  const { data, error } = await admin.from("platform_banned_words").select(COLS).order("word");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map(toRow);
}

export async function loadPriceRules(admin: SupabaseClient): Promise<PriceRules> {
  const { data } = await admin.from("ui_config").select("value").eq("key", PRICE_RULES_KEY).maybeSingle();
  return normalizePriceRules((data as { value?: unknown } | null)?.value);
}
