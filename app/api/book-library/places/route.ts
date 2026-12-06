/**
 * /api/book-library/places — ที่เก็บหนังสือ (ห้อง › ตู้ / กล่อง) ของหน้าชั้นหนังสือ 3D (/book-library/shelves)
 *
 * GET  → { places: BookPlace[] (รวมที่อยู่ในถังขยะ is_active=false), books: ShelfBook[], canEdit }
 * POST (books.edit) — ทุกคำสั่งคืน undo = ข้อมูลก่อนแก้ (หน้าจอส่งกลับมาที่ op "restore" = ปุ่ม "ย้อนกลับ")
 *   { op: "save_place", place }                   สร้าง (ไม่มี id) / แก้ ตู้ กล่อง ห้อง
 *   { op: "delete_place", id }                    ลงถังขยะ (ของข้างในลงด้วย) · เล่มที่อยู่ข้างในถูกเอาออกจากที่ (จำไว้ใน undo)
 *                                                 ลบกล่องที่มีกล่องซ้อนอยู่ข้างบน = กล่องข้างบนลงมาแทนที่ (ไม่ลบตาม)
 *   ที่วางกล่อง: พื้นห้อง · ช่องชั้นของตู้ (parent_level 1..) · หลังตู้ (parent_level 0) · บนกล่องอื่น (กองซ้อน)
 *   { op: "place_books", ids, place_id, level, at? }  ใส่เล่มเข้าชั้น/กล่อง (ต่อท้าย หรือแทรกที่ลำดับ at)
 *   { op: "reorder", place_id, level, ids }       เรียงลำดับในชั้น/กล่องใหม่ตาม ids
 *   { op: "unplace", ids }                        เอาออกจากชั้น (เล่มยังอยู่ในคลัง)
 *   { op: "save_spine", id, data }                ใส่รูปสัน (JPEG dataURL) · { op: "remove_spine", id }
 *   { op: "move_places", items: [{id, pos_x, pos_y, rot?}] }  ย้าย/จัดแนวหลายชิ้นพร้อมกัน (ย้อนกลับครั้งเดียว)
 *   ชนิดที่: room · case · box (เก็บหนังสือได้) · wall · door · window · furniture (ส่วนของห้อง/ไว้กะตำแหน่ง — ใส่หนังสือไม่ได้)
 *   { op: "restore", places?: BookPlace[], books?: BookSpot[], spines?: {id, spine_r2_key}[] }  ย้อนกลับ
 * ทุกการเปลี่ยนลง audit (changes: auditDiff) · คู่มือ docs/book-shelves-3d.md
 */
import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit, auditDiff } from "@/lib/audit";
import { r2PutObject } from "@/lib/r2";
import { decodeCoverDataUrl } from "@/lib/book-cover-search";
import { BOOK_UUID } from "@/lib/book-cover-set-server";
import { cleanPlaceInput, descendants, FURNITURE, furnStyle, isStorage, locationText, normPlace, PLACE_DEFAULTS, type BookPlace, type BookSpot } from "@/lib/book-places";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

const SPINE_KEY = /^book-covers\/[0-9a-f-]{36}\/[\w.-]+$/i;
const BOOK_COLS = "id, title, series, volume, status, cover_r2_key, spine_r2_key, place_id, place_level, place_pos";
const PLACE_COLS = "id, kind, style, name, parent_id, parent_level, pos_x, pos_y, rot, width, depth, height, levels, color, note, sort, is_active, updated_at";
const err = (error: string, status = 200) => NextResponse.json({ error }, { status });
const uuid = (v: unknown) => { const s = String(v ?? "").trim(); return BOOK_UUID.test(s) ? s : null; };
const now = () => new Date().toISOString();

type Actor = { actorId: string | null; actorName: string | null };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  // ?book=<id> → ที่อยู่เล่มเดียว (หน้าดูหนังสือ) · ?summary=series → ชุดไหนอยู่ที่ไหนบ้าง (หัวชั้นในคลังหนังสือ)
  const bookQ = request.nextUrl.searchParams.get("book"), summary = request.nextUrl.searchParams.get("summary");
  if (bookQ || summary === "series") {
    const [pl, bk] = await Promise.all([
      admin.from("book_places").select(PLACE_COLS).eq("is_active", true),
      bookQ ? admin.from("book_library").select("id, series, title, place_id, place_level").eq("id", uuid(bookQ) ?? "00000000-0000-0000-0000-000000000000")
        : admin.from("book_library").select("id, series, title, place_id, place_level").eq("is_active", true).not("place_id", "is", null).limit(5000),
    ]);
    if (pl.error || bk.error) return err(pl.error?.message ?? bk.error?.message ?? "โหลดไม่ได้", 500);
    const places = (pl.data ?? []).map((r) => normPlace(r));
    if (bookQ) { const b = bk.data?.[0]; return NextResponse.json({ location: b ? locationText(b, places) : "", place_id: b?.place_id ?? null, error: null }); }
    const series: Record<string, string[]> = {};
    for (const b of bk.data ?? []) {
      const where = locationText(b, places); if (!where) continue;
      const k = String(b.series || b.title || ""); const a = series[k] ?? (series[k] = []);
      if (!a.includes(where)) a.push(where);
    }
    return NextResponse.json({ series, error: null });
  }
  const [pl, bk, canEdit] = await Promise.all([
    admin.from("book_places").select(PLACE_COLS).order("sort").order("created_at"),
    admin.from("book_library").select(BOOK_COLS).eq("is_active", true).limit(5000),
    apiCan(request, "books.edit"),
  ]);
  if (pl.error || bk.error) return err(pl.error?.message ?? bk.error?.message ?? "โหลดไม่ได้", 500);
  const books = (bk.data ?? []).map((r) => ({
    ...r, title: String(r.title ?? ""), series: String(r.series ?? ""), volume: String(r.volume ?? ""), status: String(r.status ?? ""),
    place_level: r.place_level == null ? null : Number(r.place_level), place_pos: r.place_pos == null ? null : Number(r.place_pos),
  }));
  return NextResponse.json({ places: (pl.data ?? []).map((r) => normPlace(r)), books, canEdit, error: null });
}

async function spotsOf(admin: SupabaseClient, ids: string[]): Promise<BookSpot[]> {
  if (!ids.length) return [];
  const { data } = await admin.from("book_library").select("id, place_id, place_level, place_pos").in("id", ids);
  return (data ?? []).map((r) => ({ id: String(r.id), place_id: r.place_id ?? null, place_level: r.place_level ?? null, place_pos: r.place_pos ?? null }));
}

/** ย้ายเล่มตามรายการ + audit ทีละเล่ม */
async function writeSpots(admin: SupabaseClient, actor: Actor, before: BookSpot[], after: BookSpot[], via: string) {
  const prev = new Map(before.map((b) => [b.id, b]));
  for (const a of after) {
    const b = prev.get(a.id);
    if (b && b.place_id === a.place_id && b.place_level === a.place_level && b.place_pos === a.place_pos) continue;
    const { error } = await admin.from("book_library").update({ place_id: a.place_id, place_level: a.place_level, place_pos: a.place_pos, updated_at: now() }).eq("id", a.id);
    if (error) throw new Error(error.message);
    const changes = auditDiff({ place_id: b?.place_id ?? null, place_level: b?.place_level ?? null }, { place_id: a.place_id, place_level: a.place_level });
    if (changes.length) await writeAudit(admin, { ...actor, action: "update", entityType: "book_library", entityId: a.id, metadata: { via, changes } });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.edit"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("ข้อมูลที่ส่งมาไม่ถูกต้อง", 400); }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor: Actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };
  const op = String(body.op ?? "");

  try {
    if (op === "save_place") {
      const input = (body.place ?? {}) as Partial<BookPlace> & { id?: string };
      const id = uuid(input.id);
      const clean = cleanPlaceInput(input);
      if (clean.parent_id && !uuid(clean.parent_id)) return err("ที่วางไม่ถูกต้อง");
      if (clean.parent_id && clean.parent_id === id) return err("วางของในตัวเองไม่ได้");
      if (clean.parent_id) {
        const { data: par } = await admin.from("book_places").select("kind, is_active").eq("id", clean.parent_id).maybeSingle();
        if (!par || par.is_active === false) return err("ไม่พบที่วางนี้ (อาจถูกลบไปแล้ว)");
        const myKind = clean.kind ?? (id ? (await admin.from("book_places").select("kind").eq("id", id).maybeSingle()).data?.kind : "case");
        const ok = par.kind === "room" || (myKind === "box" && (par.kind === "case" || par.kind === "box"));
        if (!ok) return err("วางตรงนั้นไม่ได้ (กล่องวางได้บนพื้น ในตู้ หลังตู้ หรือบนกล่องอื่น)");
      }
      if (!id) {
        const kind = clean.kind ?? "case";
        const fd = kind === "furniture" ? FURNITURE[furnStyle(clean.style)] : null;
        const base = fd ? { width: fd.w, depth: fd.d, height: fd.h, levels: 1, style: furnStyle(clean.style) } : PLACE_DEFAULTS[kind];
        const row = { ...base, ...clean, kind, created_by: actor.actorId };
        const { data, error } = await admin.from("book_places").insert(row).select(PLACE_COLS).single();
        if (error) return err(error.message);
        const p = normPlace(data);
        await writeAudit(admin, { ...actor, action: "create", entityType: "book_places", entityId: p.id, metadata: { via: "book-shelves", changes: auditDiff(null, { kind: p.kind, name: p.name }) } });
        return NextResponse.json({ place: p, undo: { delete: p.id }, error: null });
      }
      const { data: cur } = await admin.from("book_places").select(PLACE_COLS).eq("id", id).maybeSingle();
      if (!cur) return err("ไม่พบที่เก็บนี้ (อาจถูกลบไปแล้ว)");
      delete clean.kind;   // เปลี่ยนชนิดไม่ได้
      if (clean.parent_id) {
        const desc = descendants(id, ((await admin.from("book_places").select(PLACE_COLS)).data ?? []).map((r) => normPlace(r)));
        if (desc.includes(clean.parent_id)) return err("วางของไว้ในของที่อยู่ข้างในตัวเองไม่ได้");
      }
      const { data, error } = await admin.from("book_places").update({ ...clean, updated_at: now() }).eq("id", id).select(PLACE_COLS).single();
      if (error) return err(error.message);
      const before = normPlace(cur), after = normPlace(data);
      const changes = auditDiff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>).filter((c) => c.field !== "updated_at");
      if (changes.length) await writeAudit(admin, { ...actor, action: "update", entityType: "book_places", entityId: id, metadata: { via: "book-shelves", changes } });
      return NextResponse.json({ place: after, undo: { places: [before] }, error: null });
    }

    if (op === "move_places") {
      const items = (Array.isArray(body.items) ? body.items : []).slice(0, 200) as { id?: string; pos_x?: number; pos_y?: number; rot?: number }[];
      const ids = items.map((i) => uuid(i.id)).filter((x): x is string => !!x);
      if (!ids.length) return err("ไม่ได้เลือกชิ้นที่จะย้าย");
      const { data: cur } = await admin.from("book_places").select(PLACE_COLS).in("id", ids);
      const before = (cur ?? []).map((r) => normPlace(r));
      for (const it of items) {
        const id = uuid(it.id); const b = before.find((p) => p.id === id); if (!id || !b) continue;
        const clean = cleanPlaceInput({ pos_x: it.pos_x, pos_y: it.pos_y, rot: it.rot });
        const { error } = await admin.from("book_places").update({ ...clean, updated_at: now() }).eq("id", id);
        if (error) return err(error.message);
        const changes = auditDiff({ pos_x: b.pos_x, pos_y: b.pos_y, rot: b.rot }, { pos_x: clean.pos_x ?? b.pos_x, pos_y: clean.pos_y ?? b.pos_y, rot: clean.rot ?? b.rot });
        if (changes.length) await writeAudit(admin, { ...actor, action: "update", entityType: "book_places", entityId: id, metadata: { via: "book-shelves-move", changes } });
      }
      return NextResponse.json({ moved: before.length, undo: { places: before }, error: null });
    }

    if (op === "delete_place") {
      const id = uuid(body.id); if (!id) return err("ไม่ได้ระบุที่เก็บ");
      const all = ((await admin.from("book_places").select(PLACE_COLS)).data ?? []).map((r) => normPlace(r));
      const target = all.find((p) => p.id === id); if (!target) return err("ไม่พบที่เก็บนี้");
      // กล่องที่ซ้อนอยู่บนกล่องที่ลบ = ลงมาวางแทนที่ (ไม่ลงถังขยะตาม · ย้อนกลับได้)
      const dropDown = target.kind === "box" ? all.filter((p) => p.is_active && p.kind === "box" && p.parent_id === id) : [];
      for (const c of dropDown) {
        const { error: e2 } = await admin.from("book_places").update({ parent_id: target.parent_id, parent_level: target.parent_level, pos_x: target.pos_x, pos_y: target.pos_y, updated_at: now() }).eq("id", c.id);
        if (e2) return err(e2.message);
        await writeAudit(admin, { ...actor, action: "update", entityType: "book_places", entityId: c.id, metadata: { via: "book-shelves-delete-under", changes: auditDiff({ parent_id: c.parent_id }, { parent_id: target.parent_id }) } });
      }
      const keep = new Set(dropDown.flatMap((c) => [c.id, ...descendants(c.id, all)]));
      const ids = [id, ...descendants(id, all)].filter((x) => !keep.has(x) && all.find((p) => p.id === x)?.is_active);
      const beforePlaces = all.filter((p) => ids.includes(p.id));
      const { data: inside } = await admin.from("book_library").select("id, place_id, place_level, place_pos").in("place_id", ids);
      const beforeBooks: BookSpot[] = (inside ?? []).map((r) => ({ id: String(r.id), place_id: r.place_id, place_level: r.place_level, place_pos: r.place_pos }));
      const { error } = await admin.from("book_places").update({ is_active: false, updated_at: now() }).in("id", ids);
      if (error) return err(error.message);
      await writeSpots(admin, actor, beforeBooks, beforeBooks.map((b) => ({ id: b.id, place_id: null, place_level: null, place_pos: null })), "book-shelves-delete-place");
      for (const p of beforePlaces) await writeAudit(admin, { ...actor, action: "delete", entityType: "book_places", entityId: p.id, metadata: { via: "book-shelves", name: p.name, changes: auditDiff({ is_active: true }, { is_active: false }) } });
      return NextResponse.json({ removed: ids, books_out: beforeBooks.length, undo: { places: [...beforePlaces, ...dropDown], books: beforeBooks }, error: null });
    }

    if (op === "place_books" || op === "reorder") {
      const placeId = uuid(body.place_id); if (!placeId) return err("ไม่ได้เลือกชั้น/กล่อง");
      const { data: place } = await admin.from("book_places").select(PLACE_COLS).eq("id", placeId).eq("is_active", true).maybeSingle();
      if (!place) return err("ไม่พบชั้น/กล่องนี้");
      const p = normPlace(place);
      if (!isStorage(p.kind)) return err("ใส่หนังสือได้เฉพาะในตู้หรือกล่อง");
      const level = p.kind === "case" ? Math.min(p.levels, Math.max(1, Math.round(Number(body.level) || 1))) : null;
      const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(uuid).filter((x): x is string => !!x))].slice(0, 1000);
      if (!ids.length) return err("ไม่ได้เลือกเล่ม");
      // ลำดับปัจจุบันของชั้นนั้น (ไม่รวมเล่มที่กำลังย้าย) → แทรกเล่มใหม่ที่ at (ไม่ใส่ = ต่อท้าย)
      let q = admin.from("book_library").select("id, place_pos").eq("place_id", placeId).eq("is_active", true);
      q = level == null ? q : q.eq("place_level", level);
      const { data: cur } = await q;
      const rest = (cur ?? []).filter((r) => !ids.includes(String(r.id)))
        .sort((a, b) => (a.place_pos ?? 1e9) - (b.place_pos ?? 1e9)).map((r) => String(r.id));
      const at = op === "reorder" ? 0 : Math.max(0, Math.min(rest.length, body.at == null ? rest.length : Math.round(Number(body.at) || 0)));
      const order = op === "reorder" ? [...ids, ...rest] : [...rest.slice(0, at), ...ids, ...rest.slice(at)];
      const before = await spotsOf(admin, order);
      const after: BookSpot[] = order.map((id, i) => ({ id, place_id: placeId, place_level: level, place_pos: (i + 1) * 10 }));
      await writeSpots(admin, actor, before, after, op === "reorder" ? "book-shelves-reorder" : "book-shelves-place");
      return NextResponse.json({ books: after, undo: { books: before }, error: null });
    }

    if (op === "unplace") {
      const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(uuid).filter((x): x is string => !!x))].slice(0, 1000);
      if (!ids.length) return err("ไม่ได้เลือกเล่ม");
      const before = await spotsOf(admin, ids);
      await writeSpots(admin, actor, before, ids.map((id) => ({ id, place_id: null, place_level: null, place_pos: null })), "book-shelves-unplace");
      return NextResponse.json({ undo: { books: before }, error: null });
    }

    if (op === "save_spine" || op === "remove_spine") {
      const id = uuid(body.id); if (!id) return err("ไม่ได้ระบุเล่ม");
      const { data: cur } = await admin.from("book_library").select("id, spine_r2_key").eq("id", id).eq("is_active", true).maybeSingle();
      if (!cur) return err("ไม่พบเล่มนี้ในคลัง");
      let key: string | null = null;
      if (op === "save_spine") {
        const img = decodeCoverDataUrl(String(body.data ?? ""));
        if (!img) return err("ใช้รูปนี้ไม่ได้ (รับ JPG/PNG/WebP ไม่เกิน 3MB)");
        key = `book-covers/${id}/spine-${Date.now()}.${img.ext}`;   // รูปเก่าใน R2 ยังเก็บ (ย้อนกลับได้)
        await r2PutObject(key, img.buf, img.contentType);
      }
      const { error } = await admin.from("book_library").update({ spine_r2_key: key, updated_at: now() }).eq("id", id);
      if (error) return err(error.message);
      await writeAudit(admin, { ...actor, action: "update", entityType: "book_library", entityId: id, metadata: { via: `book-shelves-${op}`, changes: auditDiff({ spine_r2_key: cur.spine_r2_key }, { spine_r2_key: key }) } });
      return NextResponse.json({ spine_r2_key: key, undo: { spines: [{ id, spine_r2_key: cur.spine_r2_key ?? null }] }, error: null });
    }

    if (op === "restore") {
      let n = 0;
      if (body.delete) {   // ย้อน "สร้างใหม่" = ลงถังขยะ
        const id = uuid(body.delete);
        if (id) { await admin.from("book_places").update({ is_active: false, updated_at: now() }).eq("id", id); await writeAudit(admin, { ...actor, action: "delete", entityType: "book_places", entityId: id, metadata: { via: "book-shelves-undo", changes: auditDiff({ is_active: true }, { is_active: false }) } }); n++; }
      }
      for (const raw of (Array.isArray(body.places) ? body.places : []).slice(0, 500) as Partial<BookPlace>[]) {
        const id = uuid(raw.id); if (!id) continue;
        const clean = { ...cleanPlaceInput(raw), is_active: raw.is_active !== false };
        delete clean.kind;
        const { data: cur } = await admin.from("book_places").select(PLACE_COLS).eq("id", id).maybeSingle();
        if (!cur) continue;
        const { error } = await admin.from("book_places").update({ ...clean, updated_at: now() }).eq("id", id);
        if (error) return err(error.message);
        await writeAudit(admin, { ...actor, action: "update", entityType: "book_places", entityId: id, metadata: { via: "book-shelves-undo", changes: auditDiff(normPlace(cur) as unknown as Record<string, unknown>, { ...normPlace(cur), ...clean } as unknown as Record<string, unknown>).filter((c) => c.field !== "updated_at") } });
        n++;
      }
      const spots = (Array.isArray(body.books) ? body.books : []).slice(0, 2000) as BookSpot[];
      const clean = spots.map((s) => ({ id: uuid(s.id), place_id: s.place_id ? uuid(s.place_id) : null, place_level: s.place_level == null ? null : Math.round(Number(s.place_level)), place_pos: s.place_pos == null ? null : Math.round(Number(s.place_pos)) }))
        .filter((s): s is BookSpot => !!s.id);
      if (clean.length) { await writeSpots(admin, actor, await spotsOf(admin, clean.map((s) => s.id)), clean, "book-shelves-undo"); n += clean.length; }
      for (const s of (Array.isArray(body.spines) ? body.spines : []).slice(0, 500) as { id?: string; spine_r2_key?: string | null }[]) {
        const id = uuid(s.id); if (!id) continue;
        const key = s.spine_r2_key ? String(s.spine_r2_key) : null;
        if (key && !SPINE_KEY.test(key)) return err("ข้อมูลย้อนกลับไม่ถูกต้อง");
        const { data: cur } = await admin.from("book_library").select("spine_r2_key").eq("id", id).maybeSingle();
        await admin.from("book_library").update({ spine_r2_key: key, updated_at: now() }).eq("id", id);
        await writeAudit(admin, { ...actor, action: "update", entityType: "book_library", entityId: id, metadata: { via: "book-shelves-undo", changes: auditDiff({ spine_r2_key: cur?.spine_r2_key ?? null }, { spine_r2_key: key }) } });
        n++;
      }
      return NextResponse.json({ restored: n, error: null });
    }
    return err("ไม่รู้จักคำสั่งนี้", 400);
  } catch (e) {
    return err((e as Error).message ?? "บันทึกไม่สำเร็จ");
  }
}
