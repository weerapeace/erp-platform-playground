/**
 * 🧩 ประตูของส่วนเสริม Chrome "ปกหนังสือ" — ยืนยันด้วยกุญแจ erp_ext_ (Authorization: Bearer …) ไม่ใช่คุกกี้ล็อกอิน
 *   POST { op: "whoami" }                         → { user, base }
 *   POST { op: "books" }                          → { books: [{id,title,series,volume,has_cover}] }  (ไว้จับคู่ชื่อในส่วนเสริม)
 *   POST { op: "resolve", url, title, series, volume } → { image, page_title, matched }  (ลิงก์หน้าสินค้า → รูปปก)
 *   POST { op: "save", id, cover:{url|data}, matched?, source_url?, page_title? } → { r2_key, before }
 *   POST { op: "undo", id, before }               → คืนปกเดิม
 *   POST { op: "shops" }                          → { shops: [{id,label,url,off}], custom }  (ทุกร้านตามลำดับ · ชุดเดียวกับป๊อปเติมปก · ไม่ใช้ AI)
 *   POST { op: "series_fill", url, series }        → { changed, before, info }  (หน้าสินค้าร้าน → เติมช่องว่างของทั้งชุด · ฟรี ไม่ใช้ AI)
 *   POST { op: "series_fill_undo", items }         → { restored }
 *   POST { op: "set_shops", items: [{id, off}] }  → { shops }  (เรียง/เปิดปิดจากแท็บตั้งค่าของส่วนเสริม · บันทึกลงบัญชี)
 * ทางบันทึก = lib/book-cover-set-server.ts (ตัวเดียวกับป๊อปเติมปกเอง) · audit via "book-ext:*" + ชื่อเจ้าของรหัส
 * ⚠️ ห้ามใช้ guardApi ที่นี่ (ส่วนเสริมไม่มีคุกกี้) — ตรวจด้วย authenticateBookExt
 */
import { NextRequest, NextResponse } from "next/server";
import { authenticateBookExt } from "@/lib/book-ext-auth-server";
import { resolveCoverUrl, saveBookCover, undoBookCover } from "@/lib/book-cover-set-server";
import { loadUserCoverShops, saveUserCoverShopOrder } from "@/lib/book-cover-shops-server";
import { fillSeries, lookupSeries, undoSeriesFill, type FillBefore } from "@/lib/book-series-lookup-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

const err = (error: string, status = 200) => NextResponse.json({ error }, { status });

type Body = {
  op?: string; id?: string; url?: string; title?: string; series?: string; volume?: string;
  cover?: { data?: string; url?: string } | null; matched?: boolean | null; source_url?: string; page_title?: string;
  before?: { cover_r2_key?: string | null };
  items?: Record<string, unknown>[];
};

export async function POST(request: NextRequest): Promise<NextResponse> {
  const a = await authenticateBookExt(request);
  if (!a.ok) return err(a.message, a.status);
  const { admin, user } = a.ctx;
  let body: Body;
  try { body = await request.json(); } catch { return err("ข้อมูลที่ส่งมาไม่ถูกต้อง", 400); }
  const actor = { actorId: user.id, actorName: user.name };

  switch (body.op) {
    case "whoami":
      return NextResponse.json({ user: { name: user.name }, error: null });
    case "books": {
      const { data, error } = await admin.from("book_library").select("id, title, series, volume, cover_r2_key")
        .eq("is_active", true).order("series").order("title").limit(3000);
      if (error) return err(error.message, 500);
      const books = (data ?? []).map((b) => {
        const r = b as { id: string; title: string | null; series: string | null; volume: string | null; cover_r2_key: string | null };
        return { id: r.id, title: r.title ?? "", series: r.series ?? "", volume: r.volume ?? "", has_cover: !!r.cover_r2_key };
      });
      return NextResponse.json({ books, error: null });
    }
    case "shops": {
      const r = await loadUserCoverShops(admin, user.id);
      return NextResponse.json({ shops: r.shops.map((s) => ({ id: s.id, label: s.label, url: s.url, off: !!s.off })), custom: r.custom, error: null });
    }
    case "series_fill": {
      const series = String(body.series ?? "").trim();
      if (!series) return err("เลือกเล่มในคลังก่อน (ใช้ชื่อชุดของเล่มนั้น)");
      const r = await lookupSeries({ url: String(body.url ?? "") });
      if ("error" in r) return err(r.error);
      const f = await fillSeries(admin, actor, series, r.info, ["title_en", "author", "category", "price", "series_status"], "book-ext:series-fill");
      if (!f.ok) return err(f.error);
      return NextResponse.json({ changed: f.changed, before: f.before, info: r.info, error: null });
    }
    case "series_fill_undo": {
      const u = await undoSeriesFill(admin, actor, Array.isArray(body.items) ? (body.items as Partial<FillBefore>[]) : []);
      return NextResponse.json({ ...u, error: null });
    }
    case "set_shops": {
      if (!Array.isArray(body.items)) return err("ข้อมูลร้านไม่ถูกต้อง", 400);
      const r = await saveUserCoverShopOrder(admin, user.id, body.items);
      if (r.error) return err(r.error, 500);
      return NextResponse.json({ shops: r.shops.map((s) => ({ id: s.id, label: s.label, url: s.url, off: !!s.off })), error: null });
    }
    case "resolve": {
      const r = await resolveCoverUrl(String(body.url ?? ""), body);
      return r.ok ? NextResponse.json({ image: r.image, page_title: r.page_title, matched: r.matched, error: null }) : err(r.error);
    }
    case "save": {
      const via = `book-ext:${body.cover?.data ? "image" : "link"}`;
      const r = await saveBookCover(admin, actor, String(body.id ?? ""), body.cover,
        { via, matched: body.matched, sourceUrl: body.source_url ?? null, pageTitle: body.page_title ?? null });
      return r.ok ? NextResponse.json({ r2_key: r.r2_key, before: r.before, error: null }) : err(r.error);
    }
    case "undo": {
      const r = await undoBookCover(admin, actor, String(body.id ?? ""), body.before, "book-ext-undo");
      return r.ok ? NextResponse.json({ ok: true, error: null }) : err(r.error);
    }
    default:
      return err("ไม่รู้จักคำสั่งนี้", 400);
  }
}
