/**
 * จับคู่อัลบั้ม SAMPLE ↔ ใบงานออกแบบ ทีละหลายชุด (หลังบ้าน) — API /api/sample-gallery/sheets
 *   ที่เก็บเดียวกับปุ่ม "เชื่อม SAMPLE Images" ในใบงาน (china_app_settings ds_sample:<sheetId>) ไม่มีตารางใหม่
 *   ผูกแล้ว ตัวซิงค์เดิมของบอร์ดจะดึงรูปเข้าใบงาน และอาจย้ายสถานะเป็น "รอส่งลูกค้า" (สวิตช์รายแบรนด์เดิม)
 */
import { auditDiff, writeAudit } from "@/lib/audit";
import { PortalUserError } from "@/lib/customer-portal";
import { loadAllSampleLinks, loadSampleLink, saveSampleLink } from "@/lib/design-sheet-sample-sync-server";
import { MESSAGES, cardInfos, cardMessages } from "@/lib/sample-cards-server";
import { cleanSheetItems, suggestSheet, type SheetMatchBoard, type SheetMatchItem, type SheetMatchRow, type SheetOption } from "@/lib/sample-cards";
import { albumPhotos, albumRows, check } from "@/lib/sample-gallery-db";
import { customerPhotos, expandAlbums, isUuid } from "@/lib/sample-gallery";
import { parseSampleMark } from "@/lib/sample-images";
import { codeList } from "@/lib/sample-product-links";
import { confirmedNames } from "@/lib/sample-sku-match-server";
import type { supabaseAdmin } from "@/lib/supabase-admin";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
type Sheet = { id: string; code: string | null; name: string | null; status: string | null; parent_sku_codes: unknown };

async function scope(admin: Admin, raw: Record<string, unknown>) {
  if (!isUuid(raw.brand_id)) throw new PortalUserError("เลือกแบรนด์ก่อน");
  const brandId = raw.brand_id;
  const rows = (await albumRows(admin)).filter((r) => parseSampleMark(r.description)?.brandId === brandId);
  const picked = (Array.isArray(raw.album_ids) ? raw.album_ids : []).filter(isUuid);
  return { brandId, albums: expandAlbums(rows, picked.length ? picked : rows.map((r) => r.id)) };
}
async function brandSheets(admin: Admin, brandId: string): Promise<Sheet[]> {
  const { data, error } = await admin.from("design_sheets").select("id, code, name, status, parent_sku_codes").eq("brand_id", brandId).eq("is_active", true).order("updated_at", { ascending: false }).limit(1000);
  check(error);
  return (data ?? []) as Sheet[];
}
async function sheetFiles(admin: Admin, ids: readonly string[]): Promise<{ entity_id: string; file_path: string }[]> {
  const out: { entity_id: string; file_path: string }[] = [];
  for (let from = 0; ids.length; from += 1000) {
    const { data, error } = await admin.from("erp_playground_attachments").select("entity_id, file_path").eq("entity_type", "design_sheet").in("entity_id", ids).order("id").range(from, from + 999);
    check(error);
    out.push(...((data ?? []) as typeof out));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/** การ์ดสินค้า (รูปที่ยืนยัน SKU แล้ว) ที่ลูกค้าตั้งชื่อหรือคุยไว้ — จับคู่ใบงานที่อัลบั้ม ไม่ใช่ที่การ์ดนี้ */
async function skuCards(admin: Admin, albums: readonly { id: string }[], photos: Awaited<ReturnType<typeof albumPhotos>>): Promise<SheetMatchRow[]> {
  const list = albums.flatMap((a) => customerPhotos(photos.get(a.id) ?? []).map((p) => ({ album: a.id, ...p })));
  const cards = new Map<string, { album: string; name: string | null; keys: string[] }>();
  for (const [id, m] of await confirmedNames(admin, [...new Set(list.map((p) => p.id))])) {
    const p = list.find((x) => x.id === id)!, c = cards.get(`sku:${m.sku_id}`) ?? { album: p.album, name: m.name, keys: [] };
    c.keys.push(p.key); cards.set(`sku:${m.sku_id}`, c);
  }
  const refs = [...cards.keys()];
  if (!refs.length) return [];
  const [infos, talk] = await Promise.all([cardInfos(admin, refs), cardMessages(admin, refs)]);
  return refs.flatMap((ref) => {
    const c = cards.get(ref)!, customer = infos.get(ref) ?? null, messages = talk?.get(ref) ?? [];
    return customer || messages.length ? [{ ref, album_id: c.album, label: c.name ?? ref, keys: c.keys.slice(0, 4), total: c.keys.length, sheet_ids: [], suggest: null, customer, messages }] : [];
  });
}

export async function sheetBoard(admin: Admin, raw: Record<string, unknown>): Promise<SheetMatchBoard> {
  const { brandId, albums } = await scope(admin, raw);
  const refs = albums.map((a) => `album:${a.id}`);
  const [photos, sheets, links, states, infos, talk] = await Promise.all([
    albumPhotos(admin, albums.map((a) => a.id)), brandSheets(admin, brandId), loadAllSampleLinks(admin),
    admin.from("erp_workflow_states").select("state_key, label").eq("entity_type", "design_sheet"), cardInfos(admin, refs), cardMessages(admin, refs),
  ]);
  const skuRows = await skuCards(admin, albums, photos);
  const live = sheets.filter((s) => s.status !== "cancelled"), liveIds = new Set(live.map((s) => s.id)), known = new Set(sheets.map((s) => s.id));
  const files = await sheetFiles(admin, [...liveIds]);
  const label = new Map(((states.data ?? []) as { state_key: string; label: string }[]).map((s) => [s.state_key, s.label]));
  const byKey = new Map<string, Set<string>>();
  for (const f of files) if (f.file_path) byKey.set(f.file_path, (byKey.get(f.file_path) ?? new Set()).add(f.entity_id));
  const linked = new Map<string, string[]>();
  for (const [sheetId, l] of links) if (known.has(sheetId)) for (const a of l.album_ids) linked.set(a, [...(linked.get(a) ?? []), sheetId]);
  const option = (s: Sheet): SheetOption => ({ id: s.id, code: s.code ?? "", name: s.name ?? "", status: s.status ?? "", status_label: label.get(s.status ?? "") ?? s.status ?? "" });
  const used = new Set([...linked.values()].flat());
  return {
    ready: talk !== null, sheets: sheets.filter((s) => liveIds.has(s.id) || used.has(s.id)).map(option),
    rows: [...skuRows, ...albums.flatMap((a) => {
      const mine = customerPhotos(photos.get(a.id) ?? []);
      if (!mine.length) return [];
      const hits = new Map<string, number>();
      for (const p of mine) for (const s of byKey.get(p.key) ?? []) hits.set(s, (hits.get(s) ?? 0) + 1);
      const codes = new Set(codeList(a.parent_sku_codes)), sheet_ids = linked.get(a.id) ?? [], ref = `album:${a.id}`;
      return [{
        ref, album_id: a.id, label: a.name, keys: mine.slice(0, 4).map((p) => p.key), total: mine.length, sheet_ids,
        suggest: sheet_ids.length ? null : suggestSheet(hits, live.filter((s) => codeList(s.parent_sku_codes).some((c) => codes.has(c))).map((s) => s.id)),
        customer: infos.get(ref) ?? null, messages: talk?.get(ref) ?? [],
      }];
    })],
  };
}

export async function setSheetPairs(admin: Admin, raw: Record<string, unknown>, actor: Actor): Promise<{ before: SheetMatchItem[] }> {
  const items = cleanSheetItems(raw.items, isUuid);
  if ("error" in items) throw new PortalUserError(items.error);
  const { brandId, albums } = await scope(admin, { brand_id: raw.brand_id });
  const names = new Map(albums.map((a) => [a.id, a.name])), sheets = new Map((await brandSheets(admin, brandId)).map((s) => [s.id, s]));
  if (items.some((i) => !names.has(i.album_id))) throw new PortalUserError("มีอัลบั้มที่ถูกย้ายหรือลบไปแล้ว ลองโหลดใหม่");
  if (items.some((i) => i.sheet_ids.some((s) => !sheets.has(s)))) throw new PortalUserError("มีใบงานที่ถูกลบหรือเป็นของแบรนด์อื่น ลองโหลดใหม่");
  const links = await loadAllSampleLinks(admin);
  const before = items.map((i) => ({ album_id: i.album_id, sheet_ids: [...links].filter(([s, l]) => sheets.has(s) && l.album_ids.includes(i.album_id)).map(([s]) => s) }));
  const touched = new Set([...items, ...before].flatMap((i) => i.sheet_ids));
  for (const sheetId of touched) {
    const link = await loadSampleLink(admin, sheetId);   // อ่านสดก่อนเขียน กันทับที่คนอื่นเพิ่งผูกจากใบงาน
    const next = link.album_ids.filter((a) => !items.some((i) => i.album_id === a && !i.sheet_ids.includes(sheetId)));
    for (const i of items) if (i.sheet_ids.includes(sheetId) && !next.includes(i.album_id)) next.push(i.album_id);
    if (next.length === link.album_ids.length && next.every((a, n) => a === link.album_ids[n])) continue;
    await saveSampleLink(admin, sheetId, { ...link, album_ids: next });
    const s = sheets.get(sheetId)!, show = (ids: string[]) => ids.map((a) => names.get(a) ?? a);
    await writeAudit(admin, { action: "sample_link", entityType: "design_sheet", entityId: sheetId, actorId: actor.id, actorName: actor.name, metadata: { code: s.code, name: s.name, from: "sample_sheet_match", changes: auditDiff({ sample_albums: show(link.album_ids) }, { sample_albums: show(next) }) } });
  }
  return { before };
}

/** ref ที่ทีมงานตอบได้ = อัลบั้มของแบรนด์นี้ หรือการ์ดสินค้าที่ลูกค้าคุยไว้แล้ว */
export async function brandCardRef(admin: Admin, raw: Record<string, unknown>): Promise<{ brandId: string; ref: string }> {
  const { brandId, albums } = await scope(admin, { brand_id: raw.brand_id }), ref = String(raw.ref ?? "");
  if (ref.startsWith("sku:")) {
    const { data, error } = await admin.from(MESSAGES).select("id").eq("ref", ref).eq("brand_id", brandId).limit(1);
    check(error);
    if (data?.length) return { brandId, ref };
  }
  if (!albums.some((a) => `album:${a.id}` === ref)) throw new PortalUserError("ไม่พบชุดนี้");
  return { brandId, ref };
}
