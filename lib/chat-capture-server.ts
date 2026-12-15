// แคปแชท → คำสั่งพิเศษ — ฝั่งเซิร์ฟเวอร์ (เก็บรูป R2 · ให้ AI อ่าน · หาออเดอร์/คำสั่งเดิม) · คู่มือ docs/chat-capture.md
import type { SupabaseClient } from "@supabase/supabase-js";
import { aiChat, type UseCtx } from "@/lib/paid-services-server";
import { r2GetObject, r2PutObject } from "@/lib/r2";
import { choiceGroups, commandBoxOf } from "@/lib/order-ops";
import { findPlatformOrder } from "@/lib/order-ops-server";
import { printSummaryOf } from "@/lib/print-log-server";
import {
  buildCapturePrompt, normalizeCaptureResult,
  type CaptureCommandDef, type CaptureImage, type CaptureResult, type CaptureStatus,
} from "@/lib/chat-capture";

type Admin = SupabaseClient;
export const CAPTURE_TABLE = "order_chat_captures";
export const CAPTURE_ENTITY = "order_chat_captures";
export const CAPTURE_AI_KEY = "ai.chat_capture";

export type CaptureRow = {
  id: string; source: string; status: CaptureStatus; images: CaptureImage[]; read_images: number; result: CaptureResult | null; error: string | null;
  order_no: string | null; platform_order_id: string | null; instruction_ids: string[];
  created_by: string | null; created_by_name: string | null; created_at: string; updated_at: string; saved_at: string | null; deleted_at: string | null;
};

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const captureImageKey = (captureId: string, n: number, mime: string) => {
  const d = new Date();
  return `order-chat/${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}/${captureId}/${n}-${Date.now().toString(36)}.${EXT[mime] ?? "png"}`;
};

export async function storeCaptureImage(captureId: string, n: number, bytes: Uint8Array, mime: string): Promise<CaptureImage> {
  const key = captureImageKey(captureId, n, mime);
  await r2PutObject(key, bytes, mime);
  return { key, mime, size: bytes.byteLength, at: new Date().toISOString() };
}

export async function loadCaptureImageBytes(key: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  const obj = await r2GetObject(key);
  if (!obj) return null;
  const buf = new Uint8Array(await new Response(obj.body).arrayBuffer()); // อ่านจนจบเสมอ (อย่า cancel กลางทาง — ค้างบน Vercel)
  return { bytes: buf, mime: obj.httpMetadata?.contentType || "image/png" };
}

/** คำสั่งที่ร้านตั้งไว้ (เปิดอยู่) + ตัวเลือกของคำสั่งแบบเลือก */
export async function loadCommandDefs(admin: Admin): Promise<CaptureCommandDef[]> {
  const { data } = await admin.from("order_ops_options").select("kind, label, value, is_active").in("kind", ["instruction_command", "command_choice"]);
  const rows = (data ?? []) as { kind: string; label: string; value: string | null; is_active: boolean }[];
  return rows.filter((r) => r.kind === "instruction_command" && r.is_active).map((r) => {
    const box = commandBoxOf(r.label, r.value);
    return { label: r.label, box, ...(box === "choice" ? { choices: choiceGroups(rows, r.label) } : {}) };
  });
}

/** ให้ AI อ่านทุกรูปในชุด (ลำดับตามที่แคป) → ผลที่จัดรูปแล้ว */
export async function readCaptureImages(admin: Admin, images: CaptureImage[], ctx?: UseCtx): Promise<CaptureResult> {
  const defs = await loadCommandDefs(admin);
  const parts: unknown[] = [{ type: "text", text: images.length > 1 ? `แชทนี้มี ${images.length} รูป เรียงจากเก่าไปใหม่ — อ่านต่อกันเป็นแชทเดียว` : "อ่านแชทในรูปนี้" }];
  for (const img of images) {
    const got = await loadCaptureImageBytes(img.key);
    if (!got) continue;
    parts.push({ type: "image_url", image_url: { url: `data:${got.mime};base64,${Buffer.from(got.bytes).toString("base64")}`, detail: "high" } });
  }
  if (parts.length < 2) throw new Error("ไม่พบรูปในที่เก็บ — ลองแคปใหม่");
  const raw = await aiChat(CAPTURE_AI_KEY, buildCapturePrompt(defs), parts, 1500, undefined, ctx);
  return normalizeCaptureResult(raw, defs);
}

export type CaptureExisting = { id: string; sku: string | null; engrave: boolean; engrave_text: string | null; status: string; printed: number; last_printed_at: string | null };

/** ออเดอร์ในศูนย์ออเดอร์ + คำสั่งพิเศษที่มีอยู่แล้วของออเดอร์นี้ (พร้อมจำนวนครั้งที่พิมพ์ใบสลัก) */
export async function captureContext(admin: Admin, orderNo: string | null): Promise<{ order: { id: string; order_no: string; platform: string | null; customer_name: string | null } | null; existing: CaptureExisting[] }> {
  if (!orderNo) return { order: null, existing: [] };
  const hit = await findPlatformOrder(admin, orderNo).catch(() => null);
  const no = hit?.order_no ?? orderNo;
  let q = admin.from("order_instructions").select("id, sku, engrave, engrave_text, status, print_count").is("deleted_at", null).limit(20);
  q = hit?.id ? q.or(`platform_order_id.eq.${hit.id},order_no.eq."${no.replace(/"/g, "")}"`) : q.eq("order_no", no);
  const { data } = await q;
  const rows = (data ?? []) as { id: string; sku: string | null; engrave: boolean | null; engrave_text: string | null; status: string; print_count: number | null }[];
  const prints = await printSummaryOf(admin, "engrave_sheet", rows.map((r) => r.id));
  return {
    order: hit ? { id: hit.id, order_no: hit.order_no, platform: hit.platform ?? null, customer_name: hit.customer_name ?? null } : null,
    existing: rows.map((r) => ({
      id: r.id, sku: r.sku, engrave: !!r.engrave, engrave_text: r.engrave_text, status: r.status,
      printed: prints.get(r.id)?.n ?? 0, last_printed_at: prints.get(r.id)?.last ?? null,
    })),
  };
}
