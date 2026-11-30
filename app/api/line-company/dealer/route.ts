/**
 * 🤝 หน้าสั่งซื้อของตัวแทนในไลน์ (LIFF /a?me=dealer)
 * POST { id_token, action: load|submit|cancel, lines?, note?, order_id? } — ไม่ต้องล็อกอิน ERP: ร้านมาจาก id_token ที่ตรวจใหม่ทุกครั้ง
 * ร้านต้องผูกไลน์แล้ว + เปิดเป็นตัวแทนที่ /sales/dealers · ราคาคิดใหม่ที่เซิร์ฟเวอร์ · lib/dealer-portal-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { lineDealerView } from "@/lib/dealer-portal-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ data: null, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  try {
    return NextResponse.json({ data: await lineDealerView(body), error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ data: null, error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 400 });
  }
}
