/**
 * ข้อมูลประกอบที่ AI อ่านก่อนวางแผนแบบ Mass (server เท่านั้น · เจ้าของเลือก 2026-12-15 P1–P6 + C5)
 * --------------------------------------------------------------------------
 * ใช้ที่: /api/marketing/mass-plan-context (ปุ่มขอ prompt) + /api/ai/mass-plan (AI ในระบบ) — ตัวเดียวกัน
 * แต่ละแหล่งอ่านจากตัวอ่านเดิม ไม่คิดเลขเอง · แหล่งไหนพัง = ข้าม (ไม่ทำให้ทั้งชุดล้ม) แล้วบอกใน notes
 *   stock    = ขาย/สต็อกต่อรุ่น  (lib/model-sales-stock-server · ไม่มีต้นทุน)
 *   posts    = โพสต์เดิมที่คนชอบมาก/น้อย (marketing_social_posts · FB/IG)
 *   promos   = โปรบนร้านที่ทับช่วงนี้ (marketing_promotions · ตัวเดียวกับ Promo Center)
 *   albums   = อัลบั้มรูปที่ถ่ายแล้วยังไม่ได้โพสต์ (lib/content-albums-server)
 *   reviews  = รีวิว/คำถามลูกค้า 90 วัน (marketing_reviews · ป้าย AI)
 *   ratio    = สัดส่วนแนวคอนเทนต์ที่ลงไป 60 วัน (erp_creative_content.pillar_id)
 *   memory   = ความจำ AI ชอบ/ไม่ชอบ ของแบรนด์ (caption_ai_memory)
 * ไม่มีราคาทุน/ข้อมูลลูกค้าส่วนตัว (ไม่ส่งชื่อผู้ซื้อ)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { loadModelSalesStock } from "@/lib/model-sales-stock-server";
import { loadContentAlbums } from "@/lib/content-albums-server";
import { loadMemory } from "@/lib/caption-draft-server";

type Admin = ReturnType<typeof supabaseAdmin>;
import { MASS_CONTEXT_SOURCES, type MassContextSource } from "@/lib/marketing/mass-plan";
export { MASS_CONTEXT_SOURCES, type MassContextSource };
export type MassContextResult = { lines: string[]; counts: Partial<Record<MassContextSource, number>>; notes: string[] };

const cut = (s: string | null | undefined, n: number) => { const x = (s ?? "").replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n)}…` : x; };
const dmy = (iso: string | null) => (iso ? `${Number(iso.slice(8, 10))}/${Number(iso.slice(5, 7))}` : "?");

export function normSources(v: unknown): MassContextSource[] {
  return Array.isArray(v) ? MASS_CONTEXT_SOURCES.filter((s) => v.includes(s)) : [];
}

export async function loadMassPlanContext(admin: Admin, opts: {
  brandId: string; start: string; end: string; sources: MassContextSource[];
}): Promise<MassContextResult> {
  const want = new Set(opts.sources);
  const out: MassContextResult = { lines: [], counts: {}, notes: [] };
  const section: Partial<Record<MassContextSource, string[]>> = {};
  const run = async (k: MassContextSource, f: () => Promise<string[]>) => {
    if (!want.has(k)) return;
    try { const l = await f(); section[k] = l; out.counts[k] = l.length; }
    catch (e) { out.notes.push(`${k}: ${(e as Error).message}`); }
  };
  const since = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

  await Promise.all([
    run("stock", async () => {
      const best = await loadModelSalesStock(admin, { brandId: opts.brandId, sort: "best", limit: 60, planFrom: opts.start, planTo: opts.end });
      const rows = best.rows;
      const fmt = (r: (typeof rows)[number]) => `${r.code}${r.name ? ` ${cut(r.name, 40)}` : ""} (ขาย 30 วัน ${r.sold_30d}${r.stock_shop != null ? ` · บนร้าน ${r.stock_shop}` : ""}${r.days_cover != null ? ` · พอขาย ~${r.days_cover} วัน` : ""})`;
      const top = rows.filter((r) => r.sold_30d > 0).slice(0, 8);
      const slow = rows.filter((r) => r.hint === "slow_high_stock").slice(0, 5);
      const low = rows.filter((r) => r.hint === "low_stock").slice(0, 5);
      const l: string[] = [];
      if (top.length) l.push("ขายดี (ดันต่อ):", ...top.map((r) => `- ${fmt(r)}`));
      if (slow.length) l.push("ขายช้า ของเยอะ (ช่วยระบาย):", ...slow.map((r) => `- ${fmt(r)}`));
      if (low.length) l.push("ของใกล้หมด (อย่าดันหนัก):", ...low.map((r) => `- ${fmt(r)}`));
      return l;
    }),
    run("posts", async () => {
      const { data } = await admin.from("marketing_social_posts").select("platform, message, likes, comments, shares, views, posted_at")
        .eq("brand_id", opts.brandId).gte("posted_at", since(120)).order("posted_at", { ascending: false }).limit(200);
      const rows = (data ?? []).filter((r) => (r.message ?? "").trim());
      if (rows.length < 3) return [];
      const score = (r: (typeof rows)[number]) => (r.likes ?? 0) + 3 * (r.comments ?? 0) + 5 * (r.shares ?? 0);
      const sorted = [...rows].sort((a, b) => score(b) - score(a));
      const line = (r: (typeof rows)[number]) => `- [${r.platform} ${dmy(r.posted_at)}] ${cut(r.message, 90)} (ไลก์ ${r.likes ?? 0} · คอมเมนต์ ${r.comments ?? 0} · แชร์ ${r.shares ?? 0})`;
      return ["โพสต์ที่คนชอบมาก (ทำแนวนี้เพิ่ม):", ...sorted.slice(0, 4).map(line), "โพสต์ที่คนสนใจน้อย (เลี่ยงแนวนี้):", ...sorted.slice(-3).reverse().map(line)];
    }),
    run("promos", async () => {
      const { data } = await admin.from("marketing_promotions").select("platform, kind, name, status, start_at, end_at, percentage, discount_amount")
        .eq("brand_id", opts.brandId).lt("start_at", `${opts.end}T23:59:59+07:00`).or(`end_at.is.null,end_at.gte.${opts.start}T00:00:00+07:00`)
        .order("start_at", { ascending: true }).limit(80);
      const seen = new Set<string>();
      const l: string[] = [];
      for (const p of data ?? []) {
        const name = cut(p.name, 50) || p.kind;
        const k = `${p.platform}|${name}|${dmy(p.start_at)}`;
        if (seen.has(k) || /cancel|expire|end/i.test(p.status ?? "")) continue;
        seen.add(k);
        const off = p.percentage ? ` ลด ${p.percentage}%` : p.discount_amount ? ` ลด ${p.discount_amount} บาท` : "";
        l.push(`- ${p.platform} ${p.kind}: ${name}${off} (${dmy(p.start_at)}–${dmy(p.end_at)})`);
        if (l.length >= 15) break;
      }
      return l;
    }),
    run("albums", async () => {
      const albums = await loadContentAlbums(admin, { brandId: opts.brandId });
      return albums.filter((a) => a.phase !== "wish" && a.file_count > 0 && !a.closed_at && a.status.stage !== "posted" && a.status.stage !== "closed")
        .slice(0, 12)
        .map((a) => `- อัลบั้ม "${cut(a.name, 50)}" รูป ${a.file_count}${a.video_count ? ` · คลิป ${a.video_count}` : ""}${a.products.length ? ` · สินค้า ${a.products.map((p) => p.code).slice(0, 4).join(", ")}` : ""}${a.description ? ` · ${cut(a.description, 60)}` : ""}`);
    }),
    run("reviews", async () => {
      const { data } = await admin.from("marketing_reviews").select("rating, comment, ai_tags").eq("brand_id", opts.brandId)
        .gte("created_at_shop", since(90)).not("comment", "is", null).order("created_at_shop", { ascending: false }).limit(300);
      const rows = (data ?? []).filter((r) => (r.comment ?? "").trim().length >= 8);
      if (!rows.length) return [];
      const tags = new Map<string, number>();
      for (const r of rows) for (const tg of r.ai_tags ?? []) tags.set(tg, (tags.get(tg) ?? 0) + 1);
      const topTags = [...tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
      const good = rows.filter((r) => (r.rating ?? 0) >= 5).slice(0, 4);
      const bad = rows.filter((r) => (r.rating ?? 5) <= 3).slice(0, 4);
      const q = rows.filter((r) => /\?|ไหม|มั้ย|ยังไง|อย่างไร|กี่/.test(r.comment ?? "")).slice(0, 4);
      return [
        ...(topTags.length ? [`เรื่องที่ลูกค้าพูดถึงบ่อย: ${topTags.map(([k, n]) => `${k} (${n})`).join(", ")}`] : []),
        ...(good.length ? ["ลูกค้าชม (ใช้เป็นเสียงจริงได้ ห้ามแต่งเพิ่ม):", ...good.map((r) => `- "${cut(r.comment, 80)}"`)] : []),
        ...(bad.length ? ["ลูกค้าติ/กังวล (ทำโพสต์ตอบข้อกังวล):", ...bad.map((r) => `- "${cut(r.comment, 80)}"`)] : []),
        ...(q.length ? ["คำถามที่ลูกค้าถาม (ทำโพสต์ตอบคำถาม):", ...q.map((r) => `- "${cut(r.comment, 80)}"`)] : []),
      ];
    }),
    run("ratio", async () => {
      const [{ data }, { data: pl }] = await Promise.all([admin.from("erp_creative_content").select("pillar_id").eq("brand_id", opts.brandId).eq("is_template", false)
        .not("pillar_id", "is", null).gte("scheduled_at", since(60)).limit(2000), admin.from("marketing_sku_labels").select("id, name").eq("kind", "pillar")]);
      const total = (data ?? []).length;
      if (!total) return [];
      const by = new Map<string, number>();
      for (const r of data ?? []) by.set(r.pillar_id as string, (by.get(r.pillar_id as string) ?? 0) + 1);
      const name = (id: string) => (pl ?? []).find((p) => p.id === id)?.name ?? "อื่น ๆ";
      return [`60 วันที่ผ่านมาลงไป ${total} โพสต์: ${[...by.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => `${name(id)} ${Math.round((n / total) * 100)}%`).join(" · ")} — รอบนี้เกลี่ยแนวที่ลงน้อยให้มากขึ้น`];
    }),
    run("memory", async () => {
      const mem = (await loadMemory(admin, opts.brandId)).filter((m) => !m.platform).slice(0, 20);
      return [
        ...mem.filter((m) => m.kind === "like").map((m) => `- ชอบ: ${cut(m.text, 120)}`),
        ...mem.filter((m) => m.kind === "dislike").map((m) => `- ห้าม: ${cut(m.text, 120)}`),
      ];
    }),
  ]);

  const TITLE: Record<MassContextSource, string> = {
    stock: "ยอดขาย + สต็อกต่อรุ่น (ใช้เลือกว่าดันรุ่นไหน)",
    posts: "ผลโพสต์เดิมของแบรนด์",
    promos: "โปรบนร้านช่วงนี้ (วางโพสต์ให้รับกับโปร · ห้ามแต่งตัวเลขเพิ่ม)",
    albums: "รูป/คลิปที่ถ่ายไว้แล้ว ยังไม่ได้โพสต์ (ใช้ก่อน ลดงานถ่ายใหม่)",
    reviews: "เสียงลูกค้า 90 วัน",
    ratio: "สัดส่วนแนวคอนเทนต์",
    memory: "ความจำทีม — สิ่งที่ทีมชอบ/ไม่ชอบในโพสต์ของแบรนด์นี้ (ทำตาม)",
  };
  for (const k of MASS_CONTEXT_SOURCES) {
    const l = section[k];
    if (l?.length) out.lines.push("", `${TITLE[k]}:`, ...l);
  }
  return out;
}
