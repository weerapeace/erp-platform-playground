/**
 * ตรวจชีตออเดอร์ก่อนสร้าง (หน้า "สร้างออเดอร์เอง" › หลายออเดอร์จาก Excel) — อ่านอย่างเดียว ไม่บันทึก
 * POST { order_nos: string[], addresses: ShipTo[] } → { taken: string[], addresses: ShipTo[] }
 *   taken = เลขที่ออเดอร์ที่มีในระบบแล้ว · addresses = เติมตำบล/อำเภอ/จังหวัดจากรหัสไปรษณีย์ให้
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { resolveThaiAddress } from "@/lib/thai-address-search";
import { EMPTY_SHIP_TO, type ShipTo } from "@/lib/order-shipping";
import { takenOrderNos } from "../order-nos";

export const dynamic = "force-dynamic";
const MAX = 200;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "platform_orders.manage"); if (denied) return denied;
  const b = (await request.json().catch(() => null)) as { order_nos?: unknown; addresses?: unknown } | null;
  const nos = (Array.isArray(b?.order_nos) ? b!.order_nos : []).map((x) => String(x ?? "").trim().slice(0, 60)).filter(Boolean);
  const list = Array.isArray(b?.addresses) ? (b!.addresses as Partial<ShipTo>[]) : [];
  if (nos.length > MAX || list.length > MAX) return NextResponse.json({ error: `ทำได้ครั้งละไม่เกิน ${MAX} ออเดอร์` }, { status: 400 });
  try {
    const taken = await takenOrderNos(supabaseAdmin(), nos);
    const addresses = list.map((a) => {
      const v = Object.fromEntries(Object.keys(EMPTY_SHIP_TO).map((k) => [k, String(a?.[k as keyof ShipTo] ?? "").slice(0, 300)])) as ShipTo;
      return { ...v, ...resolveThaiAddress(v) };
    });
    return NextResponse.json({ taken: [...taken], addresses });
  } catch { return NextResponse.json({ error: "ตรวจข้อมูลไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 }); }
}
