/**
 * /api/chat/meta — สถานะแชท Facebook / Instagram ต่อแบรนด์ (หน้าตั้งค่าห้องแชท) · สิทธิ์ chat.settings
 *   GET  เพจที่เชื่อมไว้ + ได้สิทธิ์แชทหรือยัง (debug_token) + เพจสมัครรับ webhook แล้วหรือยัง + ลิงก์/รหัส webhook สำหรับใส่ใน Meta App Dashboard
 *        อ่านอย่างเดียว ไม่เปลี่ยนอะไรที่ Meta
 *   POST { brand_id, action:"subscribe" }  ให้เพจส่งแชทเข้าแอปนี้ (เจ้าของ/แอดมินกดเอง) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { MESSAGING_SCOPES, metaConfigured, metaPageSubscribed, metaSubscribePage, metaTokenScopes, metaWebhookVerifyToken } from "@/lib/meta-graph";
import { isUuid } from "@/lib/chat/rules";
import { loadMetaConns, metaSendError } from "@/lib/chat/meta-chat";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const NO_STORE = { "Cache-Control": "no-store" };

function appOrigin(request: NextRequest): string {
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host;
  const proto = request.headers.get("x-forwarded-proto") || "https";
  return `${proto}://${host}`;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "chat.settings"); if (denied) return denied;
  const admin = supabaseAdmin();
  const conns = await loadMetaConns(admin, true);
  const { data: bs } = conns.length ? await admin.from("brands").select("id, name").in("id", conns.map((c) => c.brandId)) : { data: [] };
  const nameOf = new Map(((bs ?? []) as { id: string; name: string | null }[]).map((b) => [b.id, b.name]));
  const pages = await Promise.all(conns.map(async (c) => {
    const [scopes, sub] = await Promise.all([
      metaTokenScopes(c.token).catch(() => null),
      metaPageSubscribed(c.pageId, c.token).catch(() => null),
    ]);
    const missing = scopes ? MESSAGING_SCOPES.filter((s) => !scopes.includes(s) && !(s === "instagram_manage_messages" && !c.igId)) : MESSAGING_SCOPES;
    return {
      brand_id: c.brandId, brand_name: nameOf.get(c.brandId) ?? null, page_id: c.pageId, page_name: c.pageName, has_ig: !!c.igId,
      chat_scopes: scopes ? missing.length === 0 : null, missing_scopes: missing,
      subscribed: sub ? sub.subscribed && sub.fields.includes("messages") : null,
    };
  }));
  return NextResponse.json({
    configured: metaConfigured(), pages,
    webhook_url: `${appOrigin(request)}/api/meta/webhook`, verify_token: await metaWebhookVerifyToken(),
    error: null,
  }, { headers: NO_STORE });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "chat.settings"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { brand_id?: unknown; action?: string };
  if (!isUuid(body.brand_id) || body.action !== "subscribe") return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const conn = (await loadMetaConns(admin, true)).find((c) => c.brandId === body.brand_id);
  if (!conn) return NextResponse.json({ error: "แบรนด์นี้ยังไม่ได้เชื่อมเพจ Facebook" }, { status: 400 });
  try { await metaSubscribePage(conn.pageId, conn.token); }
  catch (e) { return NextResponse.json({ error: metaSendError(e) }, { status: 502 }); }
  await writeAuditFor(request, admin, {
    action: "chat.meta_subscribe", entityType: "chat_settings", entityId: null,
    metadata: { name: `สมัครรับแชทเพจ ${conn.pageName ?? conn.pageId}`, brand_id: conn.brandId, page_id: conn.pageId },
  });
  return NextResponse.json({ ok: true, error: null });
}
