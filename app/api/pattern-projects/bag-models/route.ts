/**
 * /api/pattern-projects/bag-models — รุ่นใน ERP ที่ใช้เริ่มงานแกะแพทเทิร์น (อ่านอย่างเดียว)
 *   ไม่ส่ง id = นับว่าแต่ละทรงมีกี่รุ่น (ดูจากคำในชื่อรุ่น เป็นค่าประมาณ) · ส่ง id = ขนาดและรูปปกของรุ่นนั้น (0 = ยังไม่ได้กรอก → null)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { SHAPES, SHAPE_KEYS } from "@/lib/bag-reverse-kinds";

export const dynamic = "force-dynamic";

const cm = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : null; };

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id"), db = supabaseAdmin();
  if (id === null) {
    const list = await Promise.all(SHAPE_KEYS.map(async (k) => {
      const w = SHAPES[k].word; if (!w) return [k, null] as const;
      const { count, error } = await db.from("parent_skus_v2").select("id", { count: "exact", head: true }).eq("is_active", true).or(`name_en.ilike.%${w}%,name_th.ilike.%${w}%`);
      return [k, error ? null : count] as const;
    }));
    return NextResponse.json({ data: Object.fromEntries(list), error: null });
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "ไม่รู้จักรุ่นนี้" }, { status: 400 });
  const { data, error } = await db.from("parent_skus_v2").select("id, code, name_th, size_length_cm, size_height_cm, size_thickness_cm, cover_image_r2_key").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "โหลดขนาดของรุ่นไม่สำเร็จ ลองใหม่" }, { status: 500 });
  if (!data) return NextResponse.json({ error: "ไม่พบรุ่นนี้" }, { status: 404 });
  const r = data as Record<string, unknown>;
  return NextResponse.json({ data: { id: r.id, code: r.code ?? "", name: r.name_th ?? r.code ?? "", W: cm(r.size_length_cm), H: cm(r.size_height_cm), D: cm(r.size_thickness_cm), image_key: r.cover_image_r2_key ?? null }, error: null });
}
