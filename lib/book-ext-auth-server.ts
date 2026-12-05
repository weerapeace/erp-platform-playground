/**
 * 🧩 ส่วนเสริม Chrome "ปกหนังสือ" — ออก/ตรวจ/เพิกถอนกุญแจ erp_ext_ (ฝั่งเซิร์ฟเวอร์)
 * ใช้ตาราง erp_api_tokens เดิม (hash · client "other" · ชื่อ "ส่วนเสริมปกหนังสือ…") — ไม่ทำตารางใหม่
 * กุญแจนี้ใช้ได้เฉพาะ /api/book-library/ext และเจ้าของต้องยังมีสิทธิ์ books.edit
 * (ประตู /api/mcp ตรวจรูปแบบ erp_pat_/erp_oat_ ก่อนค้นตาราง → erp_ext_ เข้าไม่ได้)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { hashToken } from "@/lib/ai-connect-server";
import { loadUserAccess } from "@/lib/menu-pages-server";
import { hitRateLimit } from "@/lib/rate-limit";
import { EXT_TOKEN_DAYS, EXT_TOKEN_NAME_PREFIX, EXT_TOKEN_PREFIX, MAX_EXT_TOKENS, isExtTokenShape } from "@/lib/book-ext";

export const EXT_TOKEN_COLS = "id, name, token_hint, expires_at, last_used_at, use_count, created_at, revoked_at";
export type ExtTokenRow = { id: string; name: string; token_hint: string; expires_at: string | null; last_used_at: string | null; use_count: number; created_at: string; revoked_at: string | null };

const B62 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
function generateExtToken(): string {
  let s = "";
  while (s.length < 32) for (const b of randomBytes(48)) { if (s.length >= 32) break; if (b < 248) s += B62[b % 62]; }
  return EXT_TOKEN_PREFIX + s;
}
const hint = (t: string) => `${t.slice(0, 12)}…${t.slice(-4)}`;

/** การเชื่อมต่อส่วนเสริมของผู้ใช้ (ยังไม่เพิกถอน) */
export async function listExtTokens(admin: SupabaseClient, userId: string): Promise<ExtTokenRow[]> {
  const { data } = await admin.from("erp_api_tokens").select(EXT_TOKEN_COLS)
    .eq("user_id", userId).is("revoked_at", null).like("token_hint", `${EXT_TOKEN_PREFIX}%`)
    .order("created_at", { ascending: false }).limit(20);
  return (data ?? []) as ExtTokenRow[];
}

export async function createExtToken(admin: SupabaseClient, userId: string, name: string): Promise<{ token: string; row: ExtTokenRow }> {
  const have = await listExtTokens(admin, userId);
  if (have.length >= MAX_EXT_TOKENS) throw new Error(`เชื่อมไว้แล้ว ${MAX_EXT_TOKENS} เครื่อง — ยกเลิกเครื่องที่ไม่ใช้ก่อน`);
  const token = generateExtToken();
  const { data, error } = await admin.from("erp_api_tokens").insert({
    user_id: userId, name: (name.trim() || EXT_TOKEN_NAME_PREFIX).slice(0, 60), client: "other", scope: "write",
    token_hash: hashToken(token), token_hint: hint(token),
    expires_at: new Date(Date.now() + EXT_TOKEN_DAYS * 86_400_000).toISOString(),
  }).select(EXT_TOKEN_COLS).single();
  if (error || !data) throw new Error(`สร้างรหัสไม่สำเร็จ: ${error?.message ?? "ไม่ทราบสาเหตุ"}`);
  return { token, row: data as ExtTokenRow };
}

export type ExtCtx = { admin: SupabaseClient; tokenId: string; user: { id: string; name: string } };
export type ExtFail = { ok: false; status: 401 | 403 | 429 | 503; message: string };

/** ตรวจกุญแจจากส่วนเสริม (Authorization: Bearer erp_ext_…) */
export async function authenticateBookExt(request: Request): Promise<{ ok: true; ctx: ExtCtx } | ExtFail> {
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!isExtTokenShape(token)) return { ok: false, status: 401, message: "ยังไม่ได้เชื่อม ERP — สร้างรหัสจับคู่ที่หน้าคลังหนังสือ (ปุ่ม 🧩 ส่วนเสริม Chrome)" };
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("erp_api_tokens").select("id, user_id, expires_at, revoked_at, last_used_at, use_count")
    .eq("token_hash", hashToken(token)).maybeSingle();
  if (error) return { ok: false, status: 503, message: "ระบบตรวจรหัสใช้ไม่ได้ชั่วคราว ลองใหม่อีกครั้ง" };
  const t = data as { id: string; user_id: string; expires_at: string | null; revoked_at: string | null; last_used_at: string | null; use_count: number } | null;
  if (!t || t.revoked_at) return { ok: false, status: 401, message: "รหัสจับคู่นี้ถูกยกเลิกแล้ว — สร้างรหัสใหม่ที่หน้าคลังหนังสือ" };
  if (t.expires_at && Date.parse(t.expires_at) < Date.now()) return { ok: false, status: 401, message: "รหัสจับคู่หมดอายุแล้ว — สร้างรหัสใหม่ที่หน้าคลังหนังสือ" };
  if (!(await hitRateLimit("book_ext", t.id, 120, 60))) return { ok: false, status: 429, message: "เรียกถี่เกินไป รอสักครู่แล้วลองใหม่" };
  let access: Awaited<ReturnType<typeof loadUserAccess>>;
  try { access = await loadUserAccess(t.user_id); } catch { return { ok: false, status: 503, message: "อ่านสิทธิ์ไม่สำเร็จ ลองใหม่อีกครั้ง" }; }
  if (!access.active) return { ok: false, status: 403, message: "บัญชีนี้ถูกปิดใช้งานแล้ว" };
  if (!access.can("books.edit")) return { ok: false, status: 403, message: "บัญชีนี้ไม่มีสิทธิ์แก้คลังหนังสือ" };
  const { data: prof } = await admin.from("user_profiles").select("display_name, username").eq("id", t.user_id).maybeSingle();
  const p = (prof ?? {}) as { display_name?: string | null; username?: string | null };
  if (!t.last_used_at || Date.now() - Date.parse(t.last_used_at) > 60_000) {
    void admin.from("erp_api_tokens").update({ last_used_at: new Date().toISOString(), use_count: (t.use_count ?? 0) + 1 }).eq("id", t.id)
      .then(() => undefined, () => undefined);
  }
  return { ok: true, ctx: { admin, tokenId: t.id, user: { id: t.user_id, name: p.display_name || p.username || "ผู้ใช้" } } };
}
