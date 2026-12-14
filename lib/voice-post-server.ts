/**
 * 🎙 สั่งโพสต์ FB/IG — ส่วนฝั่งเซิร์ฟเวอร์ (ของกลาง) · กติกา/ลิงก์อยู่ที่ lib/voice-post
 * ใช้: สมองผู้ช่วยเสียง (เว็บ + LINE) และเครื่องมือ Claude (MCP prepare_social_post / posted_today)
 *  - findPostContents: หาคอนเทนต์ในปฏิทินจากคำที่พูด (ชื่อ · เลข CT- · ชื่อสินค้า · รหัส Parent SKU) → ลิงก์ป๊อปยืนยันโพสต์
 *  - postedTodayCounts: วันนี้โพสต์แล้ว/รอคิว/ล้ม (คิวโพสต์ + ปุ่ม "โพสต์เลย" ที่ลง audit)
 * อ่านอย่างเดียว — ไม่มีฟังก์ชันไหนในไฟล์นี้โพสต์หรือแก้ข้อมูล
 */
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import type { SupabaseClient } from "@supabase/supabase-js";
import { postConfirmPath, type PostIntent, type PostedTodayCounts } from "@/lib/voice-post";

export type PostContentHit = { id: string; label: string; sub: string; href: string; ready: boolean; brand: string | null; contentNo: string | null; scheduledAt: string | null; missing: string[] };

const like = (q: string) => q.replace(/[%_,()]/g, " ").trim();
type Row = { id: string; content_no: string | null; title: string | null; product_name: string | null; platforms: string[] | null; scheduled_at: string | null; status: string | null; brand: { name: string } | { name: string }[] | null };
const one = <T,>(v: T | T[] | null): T | null => (Array.isArray(v) ? v[0] ?? null : v);

export async function findPostContents(admin: SupabaseClient, query: string, intent: PostIntent, limit = 5): Promise<PostContentHit[]> {
  const q = like(query);
  if (!q) return [];
  const SEL = "id, content_no, title, product_name, platforms, scheduled_at, status, brand:brands!brand_id(name)";
  const base = () => admin.from("erp_creative_content").select(SEL).eq("is_active", true).not("is_template", "is", true).or(NOT_PROPOSAL_OR);
  // รหัสสินค้า → คอนเทนต์ที่ผูก Parent SKU นั้น (ช่องหลัก + ตารางหลายสินค้า)
  const { data: parents } = await admin.from("parent_skus_v2").select("id").ilike("code", `%${q}%`).limit(10);
  const pIds = ((parents ?? []) as { id: string }[]).map((p) => p.id);
  const [byText, byParent, byLink] = await Promise.all([
    base().or(`title.ilike.%${q}%,content_no.ilike.%${q}%,product_name.ilike.%${q}%`).order("updated_at", { ascending: false }).limit(20),
    pIds.length ? base().in("parent_sku_id", pIds).order("updated_at", { ascending: false }).limit(20) : Promise.resolve({ data: [] as Row[] }),
    pIds.length ? admin.from("erp_creative_content_products").select("content_id").in("parent_sku_id", pIds).limit(40) : Promise.resolve({ data: [] as { content_id: string }[] }),
  ]);
  const seen = new Map<string, Row>();
  for (const r of [...((byText.data ?? []) as Row[]), ...((byParent.data ?? []) as Row[])]) seen.set(r.id, r);
  const extraIds = ((byLink.data ?? []) as { content_id: string }[]).map((x) => x.content_id).filter((id) => !seen.has(id));
  if (extraIds.length) {
    const { data } = await base().in("id", extraIds.slice(0, 20));
    for (const r of (data ?? []) as Row[]) seen.set(r.id, r);
  }
  // เรียง: เวลาโพสต์ที่ยังไม่ถึง (ใกล้สุดก่อน) → ไม่มีเวลา → ผ่านไปแล้ว · ตัดที่ลงแล้ว/ยกเลิกไปท้าย
  const nowNaive = new Date(Date.now() + 7 * 3600_000).toISOString();   // scheduled_at เก็บเวลาไทยแบบ naive
  const rank = (r: Row) => (["published", "cancelled"].includes(r.status ?? "") ? 3 : !r.scheduled_at ? 1 : r.scheduled_at >= nowNaive ? 0 : 2);
  const rows = [...seen.values()].sort((a, b) => rank(a) - rank(b) || (a.scheduled_at ?? "").localeCompare(b.scheduled_at ?? "")).slice(0, limit);
  if (!rows.length) return [];
  const { data: caps } = await admin.from("erp_creative_content_captions").select("content_id, platform, caption").in("content_id", rows.map((r) => r.id));
  const has = new Set(((caps ?? []) as { content_id: string; platform: string; caption: string | null }[]).filter((c) => (c.caption ?? "").trim()).map((c) => `${c.content_id}:${c.platform}`));
  return rows.map((r) => {
    const wanted = intent.platforms.filter((p) => (r.platforms ?? []).includes(p));
    const missing = intent.platforms.filter((p) => !(r.platforms ?? []).includes(p) || !has.has(`${r.id}:${p}`));
    const brand = one(r.brand)?.name ?? null;
    const when = r.scheduled_at ? `${r.scheduled_at.slice(8, 10)}/${r.scheduled_at.slice(5, 7)} ${r.scheduled_at.slice(11, 16)}` : "ยังไม่ตั้งวัน";
    const sub = [brand, when, missing.length ? `ขาดแคปชั่น/ยังไม่ติ๊ก ${missing.join(", ")}` : "แคปชั่นพร้อม"].filter(Boolean).join(" · ");
    return {
      id: r.id, label: r.title || r.product_name || r.content_no || "คอนเทนต์", sub, brand, contentNo: r.content_no, scheduledAt: r.scheduled_at,
      href: postConfirmPath(r.id, { platforms: intent.platforms, at: intent.at }), ready: wanted.length > 0 && missing.length === 0, missing,
    };
  });
}

/** วันนี้ (เวลาไทย) โพสต์แล้ว / รอคิว / ล้ม */
export async function postedTodayCounts(admin: SupabaseClient, nowMs = Date.now()): Promise<PostedTodayCounts> {
  const th = new Date(nowMs + 7 * 3600_000);
  const startIso = new Date(Date.UTC(th.getUTCFullYear(), th.getUTCMonth(), th.getUTCDate()) - 7 * 3600_000).toISOString();
  const [posted, queued, failed, manual] = await Promise.all([
    admin.from("social_publish_jobs").select("id", { count: "exact", head: true }).eq("status", "posted").gte("posted_at", startIso),
    admin.from("social_publish_jobs").select("run_at").in("status", ["queued", "running", "processing"]).order("run_at").limit(200),
    admin.from("social_publish_jobs").select("content:erp_creative_content!content_id(title, content_no)").eq("status", "failed").gte("updated_at", startIso).limit(20),
    admin.from("audit_logs").select("id", { count: "exact", head: true }).eq("entity_type", "creative_content").not("metadata->>published_to", "is", null).gte("created_at", startIso),
  ]);
  const q = (queued.data ?? []) as { run_at: string }[];
  const f = (failed.data ?? []) as { content: { title: string | null; content_no: string | null } | { title: string | null; content_no: string | null }[] | null }[];
  const next = q[0]?.run_at ? new Date(Date.parse(q[0].run_at) + 7 * 3600_000).toISOString().slice(0, 16) : null;
  return {
    posted: (posted.count ?? 0) + (manual.count ?? 0),
    queued: q.length,
    failed: f.length,
    nextAt: next,
    failedTitles: f.map((x) => { const c = one(x.content); return c?.title || c?.content_no || ""; }).filter(Boolean),
  };
}
