/**
 * AI อ่านรูปครั้งเดียว เก็บคำบรรยายไว้ใช้ซ้ำ (วางแผนแบบ Mass · เจ้าของอนุมัติ 2026-12-16)
 * --------------------------------------------------------------------------
 * เก็บบนแถวรูปเดิมในคลัง `assets` (ai_description · ai_described_at · ai_described_model) — ไม่มีตารางใหม่
 * ไม่ทับช่อง description ที่คนเขียนเอง · รูปที่อ่านแล้ว = ใช้ผลเดิมฟรี เว้นสั่งอ่านใหม่ (force)
 * ศูนย์ AI key "ai.photo_describe" ผ่าน aiChat (เปิด-ปิด · รุ่น · งบ · โควตา) · 1 รูป = 1 ครั้ง
 * ยังไม่ได้เพิ่มช่องในฐานข้อมูล → อ่าน/เขียนไม่ได้ คืน ready:false (ปุ่มบอกเหตุผล ไม่พัง)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { imageParts, imagesToDataUrls } from "@/lib/ai-caption";
import { aiChat } from "@/lib/paid-services-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";

type Admin = ReturnType<typeof supabaseAdmin>;
export const PHOTO_DESCRIBE_KEY = "ai.photo_describe";
export const PHOTO_DESCRIBE_MAX = 12;   // ต่อครั้งที่กด (กันเกินเวลา 90 วิ)

export type PhotoDesc = { key: string; description: string | null; at: string | null; asset: boolean };

const cleanKeys = (keys: unknown): string[] =>
  [...new Set((Array.isArray(keys) ? keys : []).map((k) => String(k ?? "").trim()).filter((k) => k && k.length < 400 && !k.startsWith("drive:")))].slice(0, 60);

/** คำบรรยายที่มีอยู่แล้ว (ตาม r2_key) · ready=false = ยังไม่มีช่องในฐานข้อมูล */
export async function loadPhotoDescriptions(admin: Admin, keysIn: unknown): Promise<{ ready: boolean; items: PhotoDesc[] }> {
  const keys = cleanKeys(keysIn);
  if (!keys.length) return { ready: true, items: [] };
  const { data, error } = await admin.from("assets").select("r2_key, ai_description, ai_described_at").in("r2_key", keys).eq("status", "active");
  if (error) return { ready: !/ai_descri/.test(error.message), items: keys.map((key) => ({ key, description: null, at: null, asset: false })) };
  const rows = (data ?? []) as { r2_key: string; ai_description: string | null; ai_described_at: string | null }[];
  return {
    ready: true,
    items: keys.map((key) => {
      const hit = rows.filter((r) => r.r2_key === key);
      const best = hit.find((r) => r.ai_description) ?? hit[0];
      return { key, description: best?.ai_description ?? null, at: best?.ai_described_at ?? null, asset: hit.length > 0 };
    }),
  };
}

const SYSTEM = "คุณคือผู้ช่วยทีมคอนเทนต์ อธิบายรูปสินค้า/รูปโพสต์ให้ทีมวางแผนโพสต์ ตอบเป็น JSON เท่านั้น";
const ASK = [
  "อธิบายรูปนี้สั้น ๆ เป็นภาษาไทย 1–3 ประโยค (ไม่เกิน 220 ตัวอักษร) สำหรับใช้วางแผนโพสต์โซเชียล:",
  "- มีอะไรในรูป (สินค้า สี วัสดุที่เห็น คน/นางแบบ ฉาก มุมกล้อง) และอารมณ์/โทนของรูป",
  "- เหมาะกับโพสต์แนวไหน (เช่น โชว์สินค้า · ใช้งานจริง · รีวิว · โปรโมชัน)",
  "- ห้ามเดาราคา ขนาด หรือข้อมูลที่มองไม่เห็นในรูป · ถ้ามีตัวหนังสือในรูปให้บอกสั้น ๆ",
  'ตอบ JSON: {"description":"..."}',
].join("\n");

/**
 * อ่านรูป (เฉพาะที่ยังไม่มีคำบรรยาย หรือ force) → เก็บลงทุกแถวที่ r2_key ตรงกัน · audit ต่อรูป (เก็บคำเดิมไว้ย้อนดูได้)
 * คืนผลทุกรูปที่ขอ + จำนวนที่อ่านจริง (คิดเงิน) / พลาด
 */
export async function describePhotos(admin: Admin, request: Request, keysIn: unknown, force: boolean): Promise<{ ready: boolean; items: PhotoDesc[]; read: number; failed: { key: string; error: string }[] }> {
  const now = await loadPhotoDescriptions(admin, keysIn);
  if (!now.ready) return { ...now, read: 0, failed: [] };
  const todo = now.items.filter((x) => x.asset && (force || !x.description)).slice(0, PHOTO_DESCRIBE_MAX);
  const failed: { key: string; error: string }[] = now.items.filter((x) => !x.asset).map((x) => ({ key: x.key, error: "ไม่พบรูปนี้ในคลังรูป" }));
  let read = 0;
  const queue = [...todo];
  const worker = async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      try {
        const urls = await imagesToDataUrls([it.key], { maxSide: 1024 });
        if (!urls.length) throw new Error("เปิดรูปไม่ได้");
        const out = await aiChat(PHOTO_DESCRIBE_KEY, SYSTEM, [{ type: "text", text: ASK }, ...imageParts(urls, "low")], 400, undefined, { request });
        const text = String(out.description ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
        if (!text) throw new Error("AI ไม่ได้ตอบคำบรรยาย");
        const at = new Date().toISOString();
        const { error } = await admin.from("assets").update({ ai_description: text, ai_described_at: at, ai_described_model: "ai.photo_describe" }).eq("r2_key", it.key);
        if (error) throw new Error(error.message);
        await writeAuditFor(request, admin, {
          action: force && it.description ? "asset.ai_describe.redo" : "asset.ai_describe", entityType: "assets", entityId: null,
          metadata: { r2_key: it.key, place: "mass_plan", changes: auditDiff({ ai_description: it.description }, { ai_description: text }) },
        });
        it.description = text; it.at = at; read++;
      } catch (e) { failed.push({ key: it.key, error: (e as Error).message }); }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return { ready: true, items: now.items, read, failed };
}
