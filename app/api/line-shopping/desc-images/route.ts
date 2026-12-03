/**
 * /api/line-shopping/desc-images — ตรวจสิทธิ์ (products.platforms.publish) แล้วเรียกตัวทำงานจริงใน ./run.ts (คำอธิบายเต็มอยู่ที่นั่น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { runLineDescImages } from "./run";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;   // ฝากรูป 2 ชุด + รอ LINE ก๊อปรูป อาจเกิน 10 วิ

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  return runLineDescImages(body, user ? { id: user.id, email: user.email ?? null } : null);
}
