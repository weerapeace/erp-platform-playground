/**
 * GET  /api/assets/search?q=  — ช่องค้นหาเดียวค้นทุกแหล่งของคลังไฟล์กลาง (ดัชนี asset_search_index)
 *   kind= เฉพาะกลุ่ม · type= ชนิดไฟล์ · brand= · tag= (ชื่อแท็ก) · since=7d|30d|365d · min_mb= · sort=best|new|size
 *   limit/offset (หน้าในกลุ่ม) · per_kind=N (โหมด "ทั้งหมด" แยกกลุ่ม / คำแนะนำ) · with_rows=1 แนบ AssetRow ของไฟล์ (กริดเดิมของคลัง)
 * POST /api/assets/search {action:"rebuild", src?} — สร้างดัชนีใหม่ (assets.manage)
 *
 * ตัวค้นจริง = lib/asset-search-server (ของกลาง · ช่องค้นหารวม ERP + เครื่องมือ Claude ใช้ตัวเดียวกัน)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { loadMyAccess, type CanFn } from "@/lib/menu-pages-server";
import { writeAudit } from "@/lib/audit";
import { searchAssetIndex, rebuildAssetSearchIndex } from "@/lib/asset-search-server";
import type { AssetSearchFilters, AssetSearchResult } from "@/lib/asset-search";
import { type AssetRow, type AssetDbRow, buildRow, loadTags, loadUsageCounts, actorId } from "../shared";

export const dynamic = "force-dynamic";

export type AssetSearchResponse = AssetSearchResult & { assets?: AssetRow[]; error: string | null };

const SORTS = new Set(["best", "new", "size"]);
const SINCE = new Set(["7d", "30d", "365d"]);
const UUID = /^[0-9a-f-]{36}$/i;

async function canOf(request: NextRequest): Promise<CanFn> {
  const sb = supabaseFromRequest(request);
  const { data } = await sb.auth.getUser();
  if (!data.user) return (k) => !k;
  return (await loadMyAccess(sb, data.user.id).catch(() => ({ can: ((k) => !k) as CanFn }))).can;
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const q = (sp.get("q") ?? "").trim();
  const empty: AssetSearchResponse = { q, counts: {}, total: 0, hits: [], error: null };
  if (!q) return NextResponse.json(empty);

  const sort = sp.get("sort") ?? "best";
  const since = sp.get("since") ?? "";
  const brand = sp.get("brand") ?? "";
  const filters: AssetSearchFilters = {
    kind: sp.get("kind") || null,
    fileType: sp.get("type") || null,
    brandId: UUID.test(brand) ? brand : null,
    tag: (sp.get("tag") ?? "").trim() || null,
    since: SINCE.has(since) ? (since as AssetSearchFilters["since"]) : null,
    minMb: Number(sp.get("min_mb")) > 0 ? Number(sp.get("min_mb")) : null,
    sort: SORTS.has(sort) ? (sort as AssetSearchFilters["sort"]) : "best",
  };

  try {
    const res = await searchAssetIndex(q, {
      ...filters,
      can: await canOf(request),
      limit: Number(sp.get("limit") ?? 60) || 60,
      offset: Number(sp.get("offset") ?? 0) || 0,
      perKind: Number(sp.get("per_kind") ?? 0) || 0,
    });
    const out: AssetSearchResponse = { ...res, error: null };

    // แนบแถวไฟล์แบบเดียวกับ /api/assets (กริด/เลือกหลายไฟล์/ดาวน์โหลด zip ของคลังใช้ต่อได้ทันที) — เรียงตามผลค้นหา
    if (sp.get("with_rows") === "1") {
      const ids = res.hits.filter((h) => h.ref_type === "asset").map((h) => h.ref_id);
      if (ids.length) {
        const admin = supabaseAdmin();
        const { data } = await admin.from("assets").select("*").in("id", ids);
        const rows = (data ?? []) as AssetDbRow[];
        const [tags, usage] = await Promise.all([loadTags(admin, ids), loadUsageCounts(admin, ids)]);
        const byId = new Map(rows.map((r) => [r.id, buildRow(r, tags.get(r.id) ?? [], usage.get(r.id) ?? 0)]));
        out.assets = ids.map((id) => byId.get(id)).filter((r): r is AssetRow => !!r);
      } else out.assets = [];
    }
    return NextResponse.json(out);
  } catch (e) {
    console.error("[assets/search]", e);
    return NextResponse.json({ ...empty, error: "ค้นหาไม่สำเร็จ ลองใหม่อีกครั้ง" } satisfies AssetSearchResponse, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "assets.manage");
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as { action?: string; src?: string };
  if (body.action !== "rebuild") return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  const src = typeof body.src === "string" && /^[a-z_]{1,40}$/.test(body.src) ? body.src : null;
  try {
    const counts = await rebuildAssetSearchIndex(src);
    await writeAudit(supabaseAdmin(), {
      action: "rebuild", entityType: "asset_search_index", actorId: await actorId(request),
      metadata: { src: src ?? "all", counts },
    });
    return NextResponse.json({ ok: true, counts });
  } catch (e) {
    console.error("[assets/search rebuild]", e);
    return NextResponse.json({ error: "สร้างดัชนีใหม่ไม่สำเร็จ" }, { status: 500 });
  }
}
