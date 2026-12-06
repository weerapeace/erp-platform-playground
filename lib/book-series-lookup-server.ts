/**
 * 🔎 เติมข้อมูลชุดหนังสือแบบฟรี (ฝั่งเซิร์ฟเวอร์ · ไม่ใช้ AI) — อ่านหน้าสินค้าร้าน + ถาม AniList
 * ส่วนแปลง/รวมผล: lib/book-series-lookup.ts · เติมชุดเดิม (ช่องว่างเท่านั้น + ย้อนกลับ): fillSeries / undoSeriesFill
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit, auditDiff } from "@/lib/audit";
import { decode, fetchWithTimeout, meta, safeExternalUrl } from "@/lib/book-cover-search";
import { bookEnTitleFor } from "@/lib/book-series";
import { englishTitleFrom, mergeSeriesInfo, readJsonLd, type SeriesInfo, type SeriesLookup } from "@/lib/book-series-lookup";

const MAX_HTML = 1_500_000;

/** หน้าสินค้าร้าน → ผู้แต่ง/สำนักพิมพ์/ราคา/ชื่ออังกฤษ · อ่านไม่ได้ = null */
export async function readShopSeriesPage(url: string) {
  const u = safeExternalUrl(url);
  if (!u) return null;
  try {
    const res = await fetchWithTimeout(u.toString(), 9000, { headers: { "User-Agent": "Mozilla/5.0 (book-library lookup)", Accept: "text/html" } });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return null;
    const html = (await res.text()).slice(0, MAX_HTML);
    const ld = readJsonLd(html);
    const title = decode(meta(html, "og:title") || ld?.name || "");
    const desc = decode(meta(html, "og:description") || meta(html, "description"));
    const author = ld?.author ?? "";
    const ebook = /e-?book/i.test(`${ld?.category ?? ""} ${title}`);
    return {
      page_title: title, author, publisher: ld?.publisher ?? "", price: ld?.price ?? null, ebook,
      title_en: englishTitleFrom(desc, [author, ld?.publisher ?? ""]),
    };
  } catch { return null; }
}

const ANILIST_Q = `query($s:String){Media(search:$s,type:MANGA){title{romaji english}volumes status genres staff(perPage:4){edges{role node{name{full}}}}}}`;
/** AniList (ฟรี ไม่ต้องสมัคร) — ค้นด้วยชื่ออังกฤษ/โรมาจิ · ไม่เจอ = null */
export async function anilistLookup(q: string) {
  const s = q.trim();
  if (!s || !/[A-Za-z]/.test(s)) return null;
  try {
    const res = await fetchWithTimeout("https://graphql.anilist.co", 8000, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: ANILIST_Q, variables: { s: s.slice(0, 120) } }),
    });
    if (!res.ok) { await res.arrayBuffer(); return null; }
    const j = await res.json() as { data?: { Media?: {
      title?: { english?: string | null; romaji?: string | null }; volumes?: number | null; status?: string; genres?: string[];
      staff?: { edges?: { role?: string; node?: { name?: { full?: string } } }[] };
    } | null } };
    const m = j.data?.Media;
    if (!m) return null;
    const people = (m.staff?.edges ?? []).filter((e) => /story|art|original/i.test(e.role ?? ""))
      .map((e) => e.node?.name?.full ?? "").filter(Boolean);
    return {
      title_en: m.title?.english || m.title?.romaji || "", author: [...new Set(people)].slice(0, 2).join(", "),
      genres: m.genres ?? [], volumes: m.volumes ?? null, status: m.status ?? "",
    };
  } catch { return null; }
}

/** ลิงก์หน้าสินค้า และ/หรือ ชื่ออังกฤษ → ข้อมูลชุด */
export async function lookupSeries(input: { url?: string; q?: string }): Promise<SeriesLookup | { error: string }> {
  const url = (input.url ?? "").trim(), q = (input.q ?? "").trim();
  if (!url && !q) return { error: "วางลิงก์หน้าสินค้า หรือพิมพ์ชื่อภาษาอังกฤษ" };
  const shop = url ? await readShopSeriesPage(url) : null;
  if (url && !shop) return { error: "อ่านหน้านี้ไม่ได้ — ลองลิงก์หน้าสินค้าของเล่มใดเล่มหนึ่ง (https)" };
  const name = q && /[A-Za-z]/.test(q) ? q : shop?.title_en ?? "";
  const ani = name ? await anilistLookup(name) : null;
  if (!shop && !ani) return { error: /[A-Za-z]/.test(q) ? "AniList ไม่เจอชื่อนี้ — ลองสะกดแบบอื่น หรือวางลิงก์นายอินทร์" : "ชื่อไทยค้นตรงไม่ได้ — วางลิงก์หน้าสินค้านายอินทร์ หรือพิมพ์ชื่อภาษาอังกฤษ" };
  const { info, from } = mergeSeriesInfo(shop, ani);
  return { info, from, found: { shop: !!shop, anilist: !!ani }, page_title: shop?.page_title ?? "" };
}

// ───────── เติมชุดเดิม (เฉพาะช่องที่ยังว่าง) + ย้อนกลับ
export type FillActor = { actorId: string | null; actorName: string | null };
export type FillBefore = { id: string; title_en: string | null; author: string | null; category: string | null; price: number | null; series_status: string | null };
type Row = FillBefore & { volume: string | null };
const empty = (v: unknown) => v == null || String(v).trim() === "";

/** เติมช่องว่างของทุกเล่มในชุด · fields = ช่องที่ผู้ใช้เลือกเติม · คืน before ทุกเล่มที่เปลี่ยน (ไว้ย้อนกลับ) */
export async function fillSeries(admin: SupabaseClient, actor: FillActor, series: string, info: Partial<SeriesInfo>, fields: string[], via = "series-fill") {
  const name = series.trim();
  if (!name) return { ok: false as const, error: "ไม่รู้ว่าชุดไหน" };
  const { data, error } = await admin.from("book_library").select("id, volume, title_en, author, category, price, series_status")
    .eq("series", name).eq("is_active", true).limit(500);
  if (error) return { ok: false as const, error: "อ่านชุดไม่สำเร็จ" };
  const want = new Set(fields);
  const before: FillBefore[] = [];
  for (const r of (data ?? []) as Row[]) {
    const patch: Record<string, string | number> = {};
    if (want.has("title_en") && info.title_en && empty(r.title_en)) patch.title_en = bookEnTitleFor(info.title_en, r.volume ?? "");
    if (want.has("author") && info.author && empty(r.author)) patch.author = info.author;
    if (want.has("category") && info.category && empty(r.category)) patch.category = info.category;
    if (want.has("price") && info.price != null && info.price > 0 && r.price == null) patch.price = info.price;
    if (want.has("series_status") && info.series_status && empty(r.series_status)) patch.series_status = info.series_status;
    if (Object.keys(patch).length === 0) continue;
    const old = { title_en: r.title_en, author: r.author, category: r.category, price: r.price, series_status: r.series_status };
    const { error: e } = await admin.from("book_library").update(patch).eq("id", r.id);
    if (e) continue;
    before.push({ id: r.id, ...old });
    await writeAudit(admin, { ...actor, action: "update", entityType: "book_library", entityId: r.id,
      metadata: { via, series: name, changes: auditDiff(old, { ...old, ...patch }) } });
  }
  return { ok: true as const, changed: before.length, before };
}

/** ย้อนกลับทั้งรอบ — คืนค่าเดิมของช่องที่เติม */
export async function undoSeriesFill(admin: SupabaseClient, actor: FillActor, items: Partial<FillBefore>[]) {
  let restored = 0;
  for (const it of items.slice(0, 500)) {
    if (!it?.id || !/^[0-9a-f-]{36}$/i.test(it.id)) continue;
    // ช่องข้อความในตารางห้ามว่างแบบ null (ค่าเริ่มต้น "") · ราคา null ได้
    const back = { title_en: it.title_en ?? "", author: it.author ?? "", category: it.category ?? "", price: it.price ?? null, series_status: it.series_status ?? "" };
    const { data: cur } = await admin.from("book_library").select("title_en, author, category, price, series_status").eq("id", it.id).maybeSingle();
    if (!cur) continue;
    const { error } = await admin.from("book_library").update(back).eq("id", it.id);
    if (error) continue;
    restored++;
    await writeAudit(admin, { ...actor, action: "update", entityType: "book_library", entityId: it.id,
      metadata: { via: "series-fill-undo", changes: auditDiff(cur as Record<string, unknown>, back) } });
  }
  return { restored };
}
