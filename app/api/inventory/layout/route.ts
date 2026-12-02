import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { writeAuditMany, auditDiff, type AuditEntry } from "@/lib/audit";
import {
  cleanSite, cleanBuilding, cleanFloor, cleanRack, cleanZone, canPlace, isUuid, isHexColor,
  type WhLayoutResponse, type WhTrashItem, type WhTrashKind, type WhSite, type WhBuilding, type WhFloor, type WhRack, type WhFloorZone,
} from "@/lib/warehouse-layout";

/**
 * ผังคลัง 3D — อ่าน/บันทึกผัง (สาขา › ตึก › ชั้นอาคาร › ชั้นวาง + โซนพื้น) · คู่มือ docs/warehouse-layout-3d.md
 * GET  = ผังทั้งหมด + ถังขยะ + โซนสต็อก (สิทธิ์ stock.view)
 * POST = บันทึก (สิทธิ์ stock.layout_edit — แค่หัวหน้า) — ส่ง "รายการลูกทั้งชุด" ของระดับนั้น ระบบเทียบให้เอง:
 *   ตัวใหม่ = สร้าง · ค่าเปลี่ยน = แก้ · ตัวที่หายไปจากชุด = ย้ายถังขยะ (deleted_at) · ส่ง id ที่อยู่ในถังกลับมา = คืนให้
 *   → หน้าเว็บกด "ย้อนกลับ" = ส่งชุดก่อนหน้าซ้ำ ได้ผลกลับเหมือนเดิม · ทุกการเปลี่ยนลงประวัติ (changes: auditDiff)
 *   action: save_sites · save_site {site_id, buildings} · save_building {building_id, floors} · save_floor {floor_id, racks, zones}
 *           restore {kind, id}  (คัดลอกชั้น = หน้าเว็บสร้างชั้นใหม่ + ชั้นวางชุดเดียวกัน แล้วส่ง save_building + save_floor)
 */
export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;

const T = { site: "erp_wh_sites", building: "erp_wh_buildings", floor: "erp_wh_floors", rack: "erp_wh_racks", zone: "erp_wh_floor_zones" } as const;
/** สีของโซนสต็อก (ค่าตั้งของหน้าคลัง 3D) · ไม่มีแถว = สีเริ่มต้นตามประเภทโซน */
const ZONE_COLORS = "erp_wh_zone_colors";
const ENTITY = { site: "wh_site", building: "wh_building", floor: "wh_floor", rack: "wh_rack", zone: "wh_floor_zone" } as const;
const PARENT: Record<WhTrashKind, { col: string; kind: WhTrashKind } | null> = {
  site: null, building: { col: "site_id", kind: "site" }, floor: { col: "building_id", kind: "building" },
  rack: { col: "floor_id", kind: "floor" }, zone: { col: "floor_id", kind: "floor" },
};
const labelOf = (kind: WhTrashKind, r: Row) => String((kind === "zone" ? r.label : kind === "rack" || kind === "building" ? r.code : r.name) ?? "");
const numify = <X extends Row>(r: X): X => {
  const out: Row = { ...r };
  for (const k of ["pos_x", "pos_y", "width", "depth", "grid_w", "grid_d"]) if (k in out) out[k] = Number(out[k]);
  if (Array.isArray(out.level_heights)) out.level_heights = (out.level_heights as unknown[]).map(Number);
  return out as X;
};

async function actor(request: NextRequest): Promise<{ id: string | null; name: string | null }> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return { id: user?.id ?? null, name: user?.email ?? null }; }
  catch { return { id: null, name: null }; }
}

// ── GET ────────────────────────────────────────────────────────────────────────
export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [s, b, f, r, z, wh, zc, canEdit] = await Promise.all([
    admin.from(T.site).select("*").order("sort").order("created_at"),
    admin.from(T.building).select("*").order("sort").order("code"),
    admin.from(T.floor).select("*").order("sort").order("name"),
    admin.from(T.rack).select("*").order("code"),
    admin.from(T.zone).select("*").order("created_at"),
    admin.from("erp_playground_warehouses").select("id, code, name, kind").eq("active", true).order("code"),
    admin.from(ZONE_COLORS).select("warehouse_id, color"),
    apiCan(request, "stock.layout_edit"),
  ]);
  const err = s.error ?? b.error ?? f.error ?? r.error ?? z.error ?? wh.error ?? zc.error;
  if (err) return NextResponse.json({ error: "โหลดผังคลังไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });

  // แสดงเฉพาะตัวที่ยังไม่ลบ และพ่อแม่ทุกชั้นยังอยู่ · ถังขยะ = ตัวที่ลบเอง (พ่อแม่ยังอยู่) — ลบตึก = ชั้นข้างในตามไปด้วยโดยไม่ต้องลบทีละชั้น
  const rows = { site: (s.data ?? []) as Row[], building: (b.data ?? []) as Row[], floor: (f.data ?? []) as Row[], rack: (r.data ?? []) as Row[], zone: (z.data ?? []) as Row[] };
  const live = { site: new Set<string>(), building: new Set<string>(), floor: new Set<string>() };
  const nameOf = new Map<string, string>();
  const trash: WhTrashItem[] = [];
  const order: WhTrashKind[] = ["site", "building", "floor", "rack", "zone"];
  const out: Record<WhTrashKind, Row[]> = { site: [], building: [], floor: [], rack: [], zone: [] };
  for (const kind of order) {
    const p = PARENT[kind];
    for (const row of rows[kind]) {
      const id = String(row.id);
      const parentLive = !p || live[p.kind as "site" | "building" | "floor"].has(String(row[p.col]));
      const where = p ? nameOf.get(String(row[p.col])) ?? "" : "";
      if (kind !== "rack" && kind !== "zone") nameOf.set(id, kind === "floor" ? `${where} ชั้น ${row.name}` : String(row.name));
      if (!parentLive) continue;
      const { deleted_at, created_at: _c, updated_at: _u, ...rest } = row;
      if (deleted_at) { trash.push({ kind, id, label: labelOf(kind, row), where, deleted_at: String(deleted_at) }); continue; }
      if (kind === "site" || kind === "building" || kind === "floor") live[kind].add(id);
      out[kind].push(numify(rest));
    }
  }
  trash.sort((a, c) => c.deleted_at.localeCompare(a.deleted_at));
  const body: WhLayoutResponse = {
    sites: out.site as WhSite[], buildings: out.building as WhBuilding[], floors: out.floor as WhFloor[],
    racks: out.rack as WhRack[], zones: out.zone as WhFloorZone[],
    stockZones: (wh.data ?? []).map((w) => ({ id: String(w.id), code: String(w.code), name: String(w.name), kind: String(w.kind ?? "general") })),
    zoneColors: Object.fromEntries((zc.data ?? []).map((x) => [String(x.warehouse_id), String(x.color)])),
    trash: trash.slice(0, 100), canEdit, error: null,
  };
  return NextResponse.json(body);
}

// ── บันทึกรายการลูกทั้งชุด (ของกลางในไฟล์นี้) ────────────────────────────────────
type Spec = { kind: WhTrashKind; clean: (v: Row) => Row };
const SPECS: Record<WhTrashKind, Spec> = {
  site: { kind: "site", clean: (v) => cleanSite(v as Partial<WhSite>) },
  building: { kind: "building", clean: (v) => cleanBuilding(v as Partial<WhBuilding>) },
  floor: { kind: "floor", clean: (v) => cleanFloor(v as Partial<WhFloor>) },
  rack: { kind: "rack", clean: (v) => cleanRack(v as Partial<WhRack>) },
  zone: { kind: "zone", clean: (v) => cleanZone(v as Partial<WhFloorZone>) },
};

class Bad extends Error { constructor(msg: string, public status = 400) { super(msg); } }

async function saveChildren(admin: Admin, kind: WhTrashKind, parentId: string | null, incoming: unknown, audits: AuditEntry[], who: { id: string | null; name: string | null }) {
  if (!Array.isArray(incoming)) throw new Bad("ข้อมูลไม่ครบ");
  if (incoming.length > 2000) throw new Bad("รายการเยอะเกินไป");
  const spec = SPECS[kind], p = PARENT[kind], table = T[kind];
  const items = incoming as Row[];
  const ids = items.map((v) => v.id);
  if (!ids.every(isUuid) || new Set(ids).size !== ids.length) throw new Bad("รหัสรายการไม่ถูกต้อง");

  // ตัวที่ส่งมา (รวมที่อยู่ในถังขยะ) ต้องเป็นลูกของพ่อแม่นี้เท่านั้น — กันย้ายของข้ามตึกด้วยการส่ง id มั่ว
  const known = new Map<string, Row>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin.from(table).select("*").in("id", ids.slice(i, i + 200) as string[]);
    if (error) throw new Bad("อ่านข้อมูลเดิมไม่ได้", 500);
    for (const row of data ?? []) known.set(String(row.id), row as Row);
  }
  if (p) for (const row of known.values()) if (String(row[p.col]) !== parentId) throw new Bad("มีรายการที่ไม่ได้อยู่ในตำแหน่งนี้", 409);

  let liveQ = admin.from(table).select("*").is("deleted_at", null);
  if (p) liveQ = liveQ.eq(p.col, parentId as string);
  const { data: liveRows, error: liveErr } = await liveQ;
  if (liveErr) throw new Bad("อ่านข้อมูลเดิมไม่ได้", 500);

  const now = new Date().toISOString();
  const upserts: Row[] = [];
  for (const v of items) {
    const id = String(v.id);
    const clean = spec.clean(v);
    const before = known.get(id);
    const row: Row = { id, ...clean, ...(p ? { [p.col]: parentId } : {}), deleted_at: null, updated_at: now };
    if (!before) {
      upserts.push(row);
      audits.push({ action: "create", entityType: ENTITY[kind], entityId: id, actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, row) } });
    } else if (before.deleted_at) {
      upserts.push(row);
      audits.push({ action: "restore", entityType: ENTITY[kind], entityId: id, actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, row) } });
    } else {
      const changes = auditDiff(numify(before), clean);
      if (!changes.length) continue;
      upserts.push(row);
      audits.push({ action: "update", entityType: ENTITY[kind], entityId: id, actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, row), changes } });
    }
  }
  if (upserts.length) {
    const { error } = await admin.from(table).upsert(upserts, { onConflict: "id" });
    if (error) throw new Bad("บันทึกผังไม่ได้ ลองใหม่อีกครั้ง", 500);
  }
  const keep = new Set(ids as string[]);
  const gone = ((liveRows ?? []) as Row[]).filter((row) => !keep.has(String(row.id)));
  if (gone.length) {
    const { error } = await admin.from(table).update({ deleted_at: now, updated_at: now }).in("id", gone.map((g) => String(g.id)));
    if (error) throw new Bad("ย้ายไปถังขยะไม่ได้ ลองใหม่อีกครั้ง", 500);
    for (const g of gone) audits.push({ action: "delete", entityType: ENTITY[kind], entityId: String(g.id), actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, g), soft: true } });
  }
}

async function mustLive(admin: Admin, kind: WhTrashKind, id: unknown): Promise<Row> {
  if (!isUuid(id)) throw new Bad("ไม่พบรายการ");
  const { data } = await admin.from(T[kind]).select("*").eq("id", id).maybeSingle();
  if (!data || data.deleted_at) throw new Bad("ไม่พบรายการ (อาจถูกลบไปแล้ว) — รีเฟรชหน้าแล้วลองใหม่", 404);
  return data as Row;
}

// ── POST ───────────────────────────────────────────────────────────────────────
export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.layout_edit"); if (denied) return denied;
  let body: Row;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const who = await actor(request);
  const audits: AuditEntry[] = [];
  try {
    switch (body.action) {
      case "save_sites":
        await saveChildren(admin, "site", null, body.sites, audits, who);
        break;
      case "save_site":
        await mustLive(admin, "site", body.site_id);
        await saveChildren(admin, "building", String(body.site_id), body.buildings, audits, who);
        break;
      case "save_building":
        await mustLive(admin, "building", body.building_id);
        await saveChildren(admin, "floor", String(body.building_id), body.floors, audits, who);
        break;
      case "save_floor":
        await mustLive(admin, "floor", body.floor_id);
        await saveChildren(admin, "rack", String(body.floor_id), body.racks, audits, who);
        await saveChildren(admin, "zone", String(body.floor_id), body.zones, audits, who);
        break;
      case "save_zone_colors": {
        // { colors: { <warehouse_id>: "#RRGGBB" | null } } · null = กลับไปใช้สีเริ่มต้น
        const colors = body.colors as Record<string, unknown> | undefined;
        if (!colors || typeof colors !== "object") throw new Bad("ข้อมูลไม่ครบ");
        const entries = Object.entries(colors).slice(0, 100);
        if (!entries.every(([k, v]) => isUuid(k) && (v === null || isHexColor(v)))) throw new Bad("สีไม่ถูกต้อง");
        const ids = entries.map(([k]) => k);
        const { data: before, error: rErr } = await admin.from(ZONE_COLORS).select("warehouse_id, color").in("warehouse_id", ids);
        if (rErr) throw new Bad("อ่านข้อมูลเดิมไม่ได้", 500);
        const old = new Map((before ?? []).map((x) => [String(x.warehouse_id), String(x.color)]));
        const now = new Date().toISOString();
        const set = entries.filter(([, v]) => v).map(([k, v]) => ({ warehouse_id: k, color: String(v).toUpperCase(), updated_at: now }));
        const clear = entries.filter(([k, v]) => !v && old.has(k)).map(([k]) => k);
        if (set.length) { const { error } = await admin.from(ZONE_COLORS).upsert(set, { onConflict: "warehouse_id" }); if (error) throw new Bad("บันทึกสีไม่ได้ ลองใหม่อีกครั้ง", 500); }
        if (clear.length) { const { error } = await admin.from(ZONE_COLORS).delete().in("warehouse_id", clear); if (error) throw new Bad("บันทึกสีไม่ได้ ลองใหม่อีกครั้ง", 500); }
        for (const [k, v] of entries) {
          const prev = old.get(k) ?? null, next = v ? String(v).toUpperCase() : null;
          if (prev === next) continue;
          audits.push({ action: "update", entityType: "wh_zone_color", entityId: k, actorId: who.id, actorName: who.name, metadata: { label: "สีโซนสต็อกในคลัง 3D", changes: auditDiff({ color: prev }, { color: next }) } });
        }
        break;
      }
      case "restore": {
        const kind = body.kind as WhTrashKind;
        if (!(kind in T) || !isUuid(body.id)) throw new Bad("ไม่พบรายการ");
        const { data: row } = await admin.from(T[kind]).select("*").eq("id", body.id).maybeSingle();
        if (!row) throw new Bad("ไม่พบรายการ", 404);
        if (!row.deleted_at) break;   // คืนไปแล้ว
        const p = PARENT[kind];
        if (p) await mustLive(admin, p.kind, row[p.col]).catch(() => { throw new Bad("ที่อยู่เดิมถูกลบไปแล้ว คืนตัวที่ใหญ่กว่าก่อน (เช่น คืนตึกก่อนคืนชั้น)", 409); });
        // วางของ: ที่เดิมต้องยังว่าง (ตึกในสาขา / ชั้นวางและโซนพื้นในชั้น)
        if (kind === "building" || kind === "rack" || kind === "zone") {
          const { data: sibs } = await admin.from(T[kind]).select("id, pos_x, pos_y, width, depth").eq(p!.col, row[p!.col]).is("deleted_at", null);
          const me = numify(row) as unknown as { id: string; pos_x: number; pos_y: number; width: number; depth: number };
          if (!canPlace(me, ((sibs ?? []) as Row[]).map((x) => numify(x)) as unknown as typeof me[], Infinity, Infinity))
            throw new Bad("ที่เดิมมีของอื่นวางอยู่แล้ว ย้ายของนั้นออกก่อนแล้วค่อยคืน", 409);
        }
        const { error } = await admin.from(T[kind]).update({ deleted_at: null, updated_at: new Date().toISOString() }).eq("id", body.id);
        if (error) throw new Bad("คืนไม่ได้ ลองใหม่อีกครั้ง", 500);
        audits.push({ action: "restore", entityType: ENTITY[kind], entityId: String(body.id), actorId: who.id, actorName: who.name, metadata: { label: labelOf(kind, row as Row) } });
        break;
      }
      default:
        throw new Bad("ไม่รู้จักคำสั่งนี้");
    }
  } catch (e) {
    if (audits.length) await writeAuditMany(admin, audits);   // ส่วนที่บันทึกไปแล้วก่อนพลาด ต้องมีประวัติ
    if (e instanceof Bad) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[inventory/layout]", e);
    return NextResponse.json({ error: "บันทึกผังไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
  if (audits.length) await writeAuditMany(admin, audits);
  return NextResponse.json({ error: null, changed: audits.length });
}
