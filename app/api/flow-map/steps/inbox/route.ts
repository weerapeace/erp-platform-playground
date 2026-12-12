/**
 * 📥 การ์ด "รอสร้าง" ของเส้นทางงาน (กฎ "สร้างเอกสาร (รอยืนยัน)" · ป๊อปเส้นทางงาน แดชบอร์ดผลิต)
 * GET            → { data: { open: FlowCard[], recent: FlowCard[] } }   สิทธิ์ products.view
 * GET ?count=1   → { count }  (เลขบนปุ่มเมนูลัด)
 * PATCH { id, state: "done" | "dismissed" | "open" } → เสร็จแล้ว / ไม่สร้าง / กู้คืน
 *   done/open = products.view · dismissed = admin.users หรือคนที่กฎให้ยืนยัน · audit flow_card.<state>
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { loadInbox, setCardsState } from "@/lib/flow-steps-server";
import type { FlowCardState } from "@/lib/flow-steps";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  try {
    const { inbox } = await loadInbox(supabaseAdmin());
    const open = inbox.cards.filter((c) => c.state === "open").reverse();
    if (request.nextUrl.searchParams.get("count")) return NextResponse.json({ count: open.length, error: null });
    const recent = inbox.cards.filter((c) => c.state !== "open").sort((a, b) => (b.state_at ?? "").localeCompare(a.state_at ?? "")).slice(0, 20);
    return NextResponse.json({ data: { open, recent }, error: null });
  } catch {
    return NextResponse.json({ error: "โหลดรายการรอสร้างไม่สำเร็จ" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as { id?: unknown; state?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const state = body?.state as FlowCardState;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["done", "dismissed", "open"].includes(state)) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const { inbox } = await loadInbox(admin);
  const card = inbox.cards.find((c) => c.id === id);
  if (!card) return NextResponse.json({ error: "ไม่พบการ์ดนี้" }, { status: 404 });
  if (state === "dismissed" && card.assignee?.id !== user?.id && (await guardApi(request, "admin.users")) !== null)
    return NextResponse.json({ error: "ทิ้งการ์ดได้เฉพาะคนที่ต้องยืนยัน หรือแอดมิน" }, { status: 403 });
  const by = (user?.user_metadata?.name as string) || user?.email || null;
  const n = await setCardsState(admin, [id], state, by).catch(() => -1);
  if (n < 0) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await writeAuditFor(request, admin, { action: `flow_card.${state}`, entityType: "flow_card", entityId: null, metadata: { card_id: id, title: card.title, from: card.state, to: state, changes: { state: { from: card.state, to: state } } } });
  return NextResponse.json({ ok: true, changed: n, error: null });
}
