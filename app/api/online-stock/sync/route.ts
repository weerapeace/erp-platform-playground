/**
 * ส่งยอดสต็อกขึ้นร้าน (หน้าสต็อกขายออนไลน์ › แท็บส่งยอดขึ้นร้าน · ข้อ 4+5 รอบซิงก์)
 *   GET  → { channels: ร้าน×แบรนด์ + โหมด + เผื่อ + สรุปแผน, erp_counted } · ?channel=<id> → + lines (แผนรายรหัสของร้านนั้น)
 *          สิทธิ์ products.platforms.view · เก็บผล 60 วิ (?fresh=1) · ⚠️ อ่านอย่างเดียว ไม่แตะร้าน
 *   PATCH { channel_id, mode?, buffer_qty?, share_mode? } → ตั้งโหมด/เผื่อ/แชร์ยอดไซซ์ (split แบ่งเท่ากัน · full ส่งเต็ม — ui_config online_stock_share_mode) · สิทธิ์ products.platforms.edit · audit changes
 *          โหมด "ส่งจริง" ล็อกไว้: ต้องตั้ง ONLINE_STOCK_LIVE=1 บนเซิร์ฟเวอร์ (เจ้าของสั่งหลังปิดซิงก์ใน BigSeller) — กันสองระบบส่งทับกัน
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { loadSyncOverview, liveAllowed, type SyncOverview } from "@/lib/online-stock-sync-server";
import { isSyncMode, isShareMode, shareModeOf, SHARE_MODE_KEY } from "@/lib/online-stock-sync";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const TTL_MS = 60_000;
let cache: { at: number; data: SyncOverview } | null = null;
const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  try {
    if (sp.get("fresh") === "1" || !cache || Date.now() - cache.at >= TTL_MS) cache = { at: Date.now(), data: await loadSyncOverview(supabaseAdmin()) };
    const { channels, lines, erp_counted, generated_at } = cache.data;
    const ch = sp.get("channel");
    return NextResponse.json({ channels, erp_counted, generated_at, live_allowed: liveAllowed(), lines: ch && lines[ch] ? lines[ch] : undefined });
  } catch (e) {
    console.error("[online-stock/sync]", e);
    return NextResponse.json({ error: "โหลดแผนส่งยอดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { channel_id?: string; mode?: string; buffer_qty?: number; share_mode?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  if (!body.channel_id || !UUID_RE.test(body.channel_id)) return NextResponse.json({ error: "ไม่พบร้าน" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("stock_sync_channels").select("id, provider, mode, buffer_qty, label").eq("id", body.channel_id).maybeSingle();
  const row = cur as { id: string; provider: string; mode: string; buffer_qty: number | string | null; label: string | null } | null;
  if (!row || row.provider === "bigseller") return NextResponse.json({ error: "ไม่พบร้าน" }, { status: 404 });
  if (body.share_mode !== undefined) {
    if (!isShareMode(body.share_mode)) return NextResponse.json({ error: "ค่าแชร์ยอดไม่ถูกต้อง" }, { status: 400 });
    const { data: sm } = await admin.from("ui_config").select("value").eq("key", SHARE_MODE_KEY).maybeSingle();
    const raw = ((sm as { value?: unknown } | null)?.value ?? {}) as Record<string, unknown>;
    const prev = shareModeOf(raw, row.id);
    const next = { ...(raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}), [row.id]: body.share_mode };
    const { error: se } = await admin.from("ui_config").upsert({ key: SHARE_MODE_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (se) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
    cache = null;
    await writeAuditFor(request, admin, { action: "update", entityType: "stock_sync_channels", entityId: row.id, metadata: { what: "online_stock.share_mode", label: row.label, changes: auditDiff({ share_mode: prev }, { share_mode: body.share_mode }) } });
    return NextResponse.json({ ok: true, previous: { share_mode: prev } });
  }
  const patch: Record<string, unknown> = {};
  if (body.mode !== undefined) {
    if (!isSyncMode(body.mode)) return NextResponse.json({ error: "โหมดไม่ถูกต้อง" }, { status: 400 });
    if (body.mode === "live" && !liveAllowed()) return NextResponse.json({ error: "โหมดส่งจริงยังล็อกอยู่ — ต้องปิดซิงก์สต็อกใน BigSeller ก่อน แล้วเจ้าของสั่งเปิด (กันสองระบบส่งยอดทับกัน)" }, { status: 403 });
    patch.mode = body.mode;
  }
  if (body.buffer_qty !== undefined) {
    const n = Number(body.buffer_qty);
    if (!Number.isInteger(n) || n < 0 || n > 9999) return NextResponse.json({ error: "เผื่อยอดต้องเป็นจำนวนเต็ม 0–9999" }, { status: 400 });
    patch.buffer_qty = n;
  }
  if (!Object.keys(patch).length) return NextResponse.json({ error: "ไม่มีอะไรเปลี่ยน" }, { status: 400 });
  const { error } = await admin.from("stock_sync_channels").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", row.id);
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  cache = null;
  await writeAuditFor(request, admin, {
    action: "update", entityType: "stock_sync_channels", entityId: row.id,
    metadata: { what: "online_stock.sync_channel", label: row.label, changes: auditDiff({ mode: row.mode, buffer_qty: Number(row.buffer_qty) || 0 }, patch) },
  });
  return NextResponse.json({ ok: true, previous: { mode: row.mode === "compare" ? "off" : row.mode, buffer_qty: Number(row.buffer_qty) || 0 } });
}
