/**
 * asset-search-server — ตัวค้นคลังไฟล์กลางจากดัชนีเดียว (asset_search_index) · ของกลาง
 *
 * ใช้ที่: GET /api/assets/search (ช่องค้นหาบนสุดของคลัง + คำแนะนำ) · ช่องค้นหารวม ERP (lib/global-search-server)
 *        · เครื่องมือ Claude search_files (lib/mcp/erp-file-search-tools-server)
 * จัดอันดับละเอียดด้วยตัวกลาง lib/search-score (รหัสตรงเป๊ะขึ้นบนสุด) — ห้ามเขียนตัวจัดอันดับใหม่
 * สิทธิ์: ผู้เรียกต้องผ่าน assets.view ก่อน · แถวที่มี perm_key (เช่น ไฟล์ลูกค้า) เห็นเฉพาะคนที่ can(perm_key)
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { tokenize, scoreRow, normText } from "@/lib/search-score";
import type { CanFn } from "@/lib/menu-pages-server";
import { type AssetSearchFilters, type AssetSearchHit, type AssetSearchResult, sinceToIso } from "@/lib/asset-search";

/** ดึงผู้สมัครจากดัชนีสูงสุดเท่านี้ แล้วจัดอันดับละเอียดในโค้ด (มาตรฐาน search_ranking_standard) */
const RERANK_POOL = 300;

// สิทธิ์เพิ่มที่มีในดัชนี (perm_key ที่ไม่ว่าง) — แคช 60 วิ
let permCache: { at: number; keys: string[] } | null = null;
async function indexPermKeys(): Promise<string[]> {
  if (permCache && Date.now() - permCache.at < 60_000) return permCache.keys;
  const { data } = await supabaseAdmin().from("asset_search_index").select("perm_key").not("perm_key", "is", null).limit(1000);
  const keys = [...new Set((data ?? []).map((r) => String((r as { perm_key: string }).perm_key)))];
  permCache = { at: Date.now(), keys };
  return keys;
}

type RawRow = Omit<AssetSearchHit, "score"> & { rank: number };

function scoreHit(q: string, toks: string[], r: RawRow): number {
  const S = normText(q);
  const code = r.codes.find((c) => normText(c) === S) ?? r.codes.find((c) => normText(c).startsWith(S)) ?? r.codes[0] ?? null;
  const s = scoreRow(q, toks, { code, texts: [r.title, r.subtitle, ...r.codes, ...r.tags, r.snippet] });
  return Math.max(s, 1);   // เจอจากข้อความอื่นในดัชนี (path/แคปชั่นยาว) = ยังเป็นผลค้นหา แค่อยู่ท้าย
}

export type AssetSearchOptions = AssetSearchFilters & {
  can: CanFn;
  limit?: number;
  offset?: number;
  /** >0 = โหมด "ทั้งหมด": คืนแต่ละกลุ่มไม่เกินเท่านี้ (หน้าผลแยกกลุ่ม / คำแนะนำ) */
  perKind?: number;
  /** จำกัดเฉพาะกลุ่มเหล่านี้ (เครื่องมือ Claude sources=...) */
  kinds?: string[] | null;
};

export async function searchAssetIndex(q: string, opt: AssetSearchOptions): Promise<AssetSearchResult> {
  const query = String(q ?? "").trim().slice(0, 120);
  const toks = tokenize(query).map((t) => t.replace(/[\\%_]/g, ""));
  const compact = normText(query);
  if (!toks.length || !compact) return { q: query, counts: {}, total: 0, hits: [] };

  const sort = opt.sort ?? "best";
  const limit = Math.min(Math.max(opt.limit ?? 60, 1), 200);
  const offset = Math.max(opt.offset ?? 0, 0);
  const perKind = Math.max(opt.perKind ?? 0, 0);
  // จัดอันดับละเอียดได้เฉพาะช่วงต้น ๆ (≤ RERANK_POOL) · หน้าลึกกว่านั้นใช้ลำดับหยาบจากฐานข้อมูล
  const rerank = sort === "best" && (perKind > 0 || offset + limit <= RERANK_POOL);
  const perms = (await indexPermKeys()).filter((k) => opt.can(k));

  const { data, error } = await supabaseAdmin().rpc("asset_search_query", {
    p_tokens: toks,
    p_compact: compact,
    p_perms: perms,
    p_kind: opt.kind || null,
    p_kinds: opt.kinds?.length ? opt.kinds : null,
    p_file_type: opt.fileType || null,
    p_brand: opt.brandId || null,
    p_tag: opt.tag || null,
    p_since: sinceToIso(opt.since ?? null),
    p_min_size: opt.minMb ? Math.round(opt.minMb * 1024 * 1024) : null,
    p_sort: sort === "new" ? "new" : sort,
    p_limit: rerank && !perKind ? RERANK_POOL : limit,
    p_offset: rerank && !perKind ? 0 : offset,
    p_per_kind: perKind ? Math.max(perKind * 3, 12) : 0,   // เผื่อผู้สมัครให้จัดอันดับใหม่ในกลุ่ม
  });
  if (error) throw new Error(error.message);
  const j = (data ?? {}) as { counts?: Record<string, number>; total?: number; rows?: RawRow[] };
  let hits: AssetSearchHit[] = (j.rows ?? []).map((r) => ({ ...r, codes: r.codes ?? [], tags: r.tags ?? [], score: rerank ? scoreHit(query, toks, r) : 0 }));

  if (rerank) {
    hits.sort((a, b) => b.score - a.score || String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
    if (perKind) {
      const seen = new Map<string, number>();
      hits = hits.filter((h) => { const n = seen.get(h.kind) ?? 0; seen.set(h.kind, n + 1); return n < perKind; });
    } else {
      hits = hits.slice(offset, offset + limit);
    }
  }
  return { q: query, counts: j.counts ?? {}, total: Number(j.total ?? hits.length), hits };
}

/** สร้างดัชนีใหม่ทั้งหมด/แหล่งเดียว (ปุ่มแอดมิน) — คืนจำนวนแถวต่อแหล่ง */
export async function rebuildAssetSearchIndex(src?: string | null): Promise<Record<string, number>> {
  const { data, error } = await supabaseAdmin().rpc("asset_search_refresh", { p_src: src || null });
  if (error) throw new Error(error.message);
  permCache = null;
  return (data ?? {}) as Record<string, number>;
}
