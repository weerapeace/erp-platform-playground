import type { SupabaseClient } from "@supabase/supabase-js";

/** เลขที่ออเดอร์ไหนมีในระบบแล้วบ้าง (ทุกช่องทาง รวมที่ระบบดึงจากร้าน) — กันกรอกออเดอร์เดิมซ้ำ */
export async function takenOrderNos(admin: SupabaseClient, nos: string[]): Promise<Set<string>> {
  const list = [...new Set(nos.filter(Boolean))];
  const out = new Set<string>();
  for (let i = 0; i < list.length; i += 100) {
    const part = list.slice(i, i + 100);
    const res = await Promise.all((["order_no", "external_order_id"] as const).map((c) => admin.from("platform_orders").select("order_no, external_order_id").in(c, part)));
    for (const r of res) {
      if (r.error) throw new Error(r.error.message);
      for (const o of (r.data ?? []) as { order_no: string | null; external_order_id: string | null }[]) for (const n of [o.order_no, o.external_order_id]) if (n && part.includes(n)) out.add(n);
    }
  }
  return out;
}
