/**
 * /api/assets/tags — แท็กของคลังไฟล์กลาง (ของกลาง · ใช้โดยแถบแท็ก / ตัวจัดการแท็ก / ตัวเลือกแท็ก)
 *
 * GET                       → { data: AssetTag[], groups: AssetTagGroup[] }  (แท็ก + จำนวนไฟล์ + กลุ่ม + ชื่อเก่า)
 * POST { name, color?, group_id? }            → สร้างแท็กใหม่
 * POST { action: "merge", into_id, from_ids } → รวมแท็ก: ไฟล์ย้ายไปแท็กหลัก · ชื่อแท็กที่ถูกรวม = ชื่อเก่าของแท็กหลัก (ระบบที่ยังส่งชื่อเก่ามา ติดแท็กหลักให้เอง)
 *                                               ตอบ undo = ข้อมูลไว้ย้อนกลับ (ส่งกลับมาที่ action "unmerge")
 * POST { action: "unmerge", undo }            → ย้อนกลับการรวม (คืนแท็กเดิม + ไฟล์เดิม · ถอดชื่อเก่าออก)
 * POST { action: "restore", snapshot }        → ย้อนกลับการลบ (คืนแท็กพร้อม id เดิม + ไฟล์ที่เคยติด)
 * PATCH { id, name?, color?, group_id? }      → แก้แท็ก 1 ตัว (เปลี่ยนชื่อ = ชื่อเดิมถูกจำเป็นชื่อเก่า)
 * PATCH { ids: [], group_id }                 → ย้ายหลายแท็กเข้ากลุ่ม
 * DELETE ?id=                                 → ลบแท็ก (ไฟล์ไม่ถูกลบ แค่หลุดแท็กนี้) · ตอบ snapshot ไว้ย้อนกลับ
 * ทุกการแก้/ลบ/รวม/ย้อน ลง audit log
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, writeAuditFor } from "@/lib/audit";
import { actorId, countActiveByGroup, type Db } from "../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type AssetTag = { id: string; name: string; color: string | null; count: number; group_id: string | null; aliases: string[] };
export type AssetTagGroup = { id: string; name: string; color: string | null; sort_order: number; is_system: boolean };
/** ข้อมูลแท็กที่ลบไป (ไว้กดย้อนกลับ) */
export type AssetTagSnapshot = { id: string; name: string; color: string | null; group_id: string | null; aliases: string[]; asset_ids: string[] };
/** ข้อมูลการรวมแท็ก (ไว้กดย้อนกลับ) */
export type AssetTagMergeUndo = { into_id: string; into_aliases_before: string[]; from: AssetTagSnapshot[]; added_asset_ids: string[] };

const UUID = /^[0-9a-f-]{36}$/i;
type TagDb = { id: string; name: string; color: string | null; group_id: string | null; aliases: string[] | null };

/** asset_id ทั้งหมดของแท็ก (อ่านเป็นหน้า ๆ — แท็กใหญ่มีหลายพันไฟล์) */
async function assetIdsOfTag(admin: Db, tagId: string): Promise<string[]> {
  const out: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from("asset_tag_map").select("asset_id").eq("tag_id", tagId).order("asset_id").range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as { asset_id: string }[];
    out.push(...rows.map((r) => r.asset_id));
    if (rows.length < 1000) break;
  }
  return out;
}

async function addMaps(admin: Db, tagId: string, assetIds: string[]) {
  for (let i = 0; i < assetIds.length; i += 500) {
    const { error } = await admin.from("asset_tag_map").upsert(assetIds.slice(i, i + 500).map((asset_id) => ({ asset_id, tag_id: tagId })), { onConflict: "asset_id,tag_id", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
}

const shape = (r: TagDb, count: number): AssetTag => ({ id: r.id, name: r.name, color: r.color, count, group_id: r.group_id, aliases: r.aliases ?? [] });

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "assets.view");
  if (denied) return denied;

  const admin = supabaseAdmin();
  const [{ data: tags, error }, { data: groups }] = await Promise.all([
    admin.from("asset_tags").select("id, name, color, group_id, aliases").order("name"),
    admin.from("asset_tag_groups").select("id, name, color, sort_order, is_system").order("sort_order").order("name"),
  ]);
  if (error) return NextResponse.json({ data: [], groups: [], error: error.message }, { status: 500 });

  // จำนวนไฟล์ที่ยังใช้งานต่อแท็ก — นับที่ฐานข้อมูล (ของกลาง countActiveByGroup)
  const list = (tags ?? []) as TagDb[];
  const counts = await countActiveByGroup(admin, "asset_tag_map", "tag_id", list.map((t) => t.id));
  return NextResponse.json({ data: list.map((t) => shape(t, counts.get(t.id) ?? 0)), groups: (groups ?? []) as AssetTagGroup[], error: null });
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "assets.manage");
  if (denied) return denied;

  let body: { action?: string; name?: string; color?: string; group_id?: string | null; into_id?: string; from_ids?: string[]; undo?: AssetTagMergeUndo; snapshot?: AssetTagSnapshot };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const actor = await actorId(request);

  try {
    // ── รวมแท็ก ──
    if (body.action === "merge") {
      const into = String(body.into_id ?? "");
      const fromIds = [...new Set((body.from_ids ?? []).filter((x) => UUID.test(String(x)) && x !== into))];
      if (!UUID.test(into) || !fromIds.length) return NextResponse.json({ error: "เลือกแท็กหลัก และแท็กที่จะรวมอย่างน้อย 1 ตัว" }, { status: 400 });
      const { data: rows } = await admin.from("asset_tags").select("id, name, color, group_id, aliases").in("id", [into, ...fromIds]);
      const byId = new Map(((rows ?? []) as TagDb[]).map((r) => [r.id, r]));
      const target = byId.get(into);
      if (!target) return NextResponse.json({ error: "ไม่พบแท็กหลัก" }, { status: 404 });
      const intoBefore = new Set(await assetIdsOfTag(admin, into));
      const from: AssetTagSnapshot[] = [];
      const added = new Set<string>();
      const aliases = new Set(target.aliases ?? []);
      for (const id of fromIds) {
        const r = byId.get(id);
        if (!r) continue;
        const ids = await assetIdsOfTag(admin, id);
        from.push({ id: r.id, name: r.name, color: r.color, group_id: r.group_id, aliases: r.aliases ?? [], asset_ids: ids });
        for (const a of ids) if (!intoBefore.has(a)) added.add(a);
        aliases.add(r.name);
        for (const a of r.aliases ?? []) aliases.add(a);
      }
      aliases.delete(target.name);
      await addMaps(admin, into, [...added]);
      const { error: dErr } = await admin.from("asset_tags").delete().in("id", from.map((f) => f.id));
      if (dErr) throw new Error(dErr.message);
      const { error: uErr } = await admin.from("asset_tags").update({ aliases: [...aliases] }).eq("id", into);
      if (uErr) throw new Error(uErr.message);
      const undo: AssetTagMergeUndo = { into_id: into, into_aliases_before: target.aliases ?? [], from, added_asset_ids: [...added] };
      await writeAudit(admin, { action: "merge", entityType: "asset_tag", entityId: into, actorId: actor,
        metadata: { into: target.name, merged: from.map((f) => ({ id: f.id, name: f.name, files: f.asset_ids.length })), files_added: added.size,
          changes: { aliases: { old: target.aliases ?? [], new: [...aliases] } } } });
      return NextResponse.json({ data: { into_id: into, merged: from.length, files_added: added.size }, undo, error: null });
    }

    // ── ย้อนกลับการรวม ──
    if (body.action === "unmerge") {
      const u = body.undo;
      if (!u || !UUID.test(String(u.into_id)) || !Array.isArray(u.from)) return NextResponse.json({ error: "ข้อมูลย้อนกลับไม่ครบ" }, { status: 400 });
      for (const f of u.from) {
        if (!UUID.test(String(f.id))) continue;
        const { error } = await admin.from("asset_tags").upsert({ id: f.id, name: f.name, color: f.color, group_id: f.group_id, aliases: f.aliases ?? [] }, { onConflict: "id" });
        if (error) throw new Error(error.message.includes("duplicate") ? `มีแท็กชื่อ “${f.name}” อยู่แล้ว ย้อนกลับไม่ได้` : error.message);
        await addMaps(admin, f.id, (f.asset_ids ?? []).filter((x) => UUID.test(String(x))));
      }
      const added = (u.added_asset_ids ?? []).filter((x) => UUID.test(String(x)));
      for (let i = 0; i < added.length; i += 500)
        await admin.from("asset_tag_map").delete().eq("tag_id", u.into_id).in("asset_id", added.slice(i, i + 500));
      await admin.from("asset_tags").update({ aliases: u.into_aliases_before ?? [] }).eq("id", u.into_id);
      await writeAudit(admin, { action: "unmerge", entityType: "asset_tag", entityId: u.into_id, actorId: actor,
        metadata: { restored: u.from.map((f) => f.name), files_removed_from_target: added.length } });
      return NextResponse.json({ data: { restored: u.from.length }, error: null });
    }

    // ── ย้อนกลับการลบ ──
    if (body.action === "restore") {
      const s = body.snapshot;
      if (!s || !UUID.test(String(s.id)) || !String(s.name ?? "").trim()) return NextResponse.json({ error: "ข้อมูลย้อนกลับไม่ครบ" }, { status: 400 });
      const { error } = await admin.from("asset_tags").upsert({ id: s.id, name: s.name, color: s.color ?? null, group_id: s.group_id ?? null, aliases: s.aliases ?? [] }, { onConflict: "id" });
      if (error) return NextResponse.json({ error: error.message.includes("duplicate") ? `มีแท็กชื่อ “${s.name}” อยู่แล้ว ย้อนกลับไม่ได้` : error.message }, { status: 400 });
      await addMaps(admin, s.id, (s.asset_ids ?? []).filter((x) => UUID.test(String(x))));
      await writeAudit(admin, { action: "restore", entityType: "asset_tag", entityId: s.id, actorId: actor, metadata: { name: s.name, files: (s.asset_ids ?? []).length } });
      return NextResponse.json({ data: { id: s.id }, error: null });
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }

  // ── สร้างแท็กใหม่ ──
  const name = String(body.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "ต้องมีชื่อแท็ก" }, { status: 400 });
  const groupId = body.group_id && UUID.test(body.group_id) ? body.group_id : null;
  const { data, error } = await admin.from("asset_tags")
    .upsert({ name, color: body.color ?? null, ...(groupId ? { group_id: groupId } : {}) }, { onConflict: "name", ignoreDuplicates: false })
    .select("id, name, color, group_id, aliases").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAuditFor(request, admin, { action: "create", entityType: "asset_tag", entityId: (data as { id?: string } | null)?.id ?? null, metadata: { name: (data as { name?: string } | null)?.name ?? null, group_id: groupId } });
  return NextResponse.json({ data, error: null });
}

export async function PATCH(request: NextRequest) {
  const denied = await guardApi(request, "assets.manage");
  if (denied) return denied;

  let body: { id?: string; ids?: string[]; name?: string; color?: string | null; group_id?: string | null };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const actor = await actorId(request);

  // ── ย้ายหลายแท็กเข้ากลุ่ม ──
  if (Array.isArray(body.ids)) {
    const ids = body.ids.filter((x) => UUID.test(String(x)));
    if (!ids.length) return NextResponse.json({ error: "ต้องเลือกแท็ก" }, { status: 400 });
    const groupId = body.group_id && UUID.test(body.group_id) ? body.group_id : null;
    const { data: before } = await admin.from("asset_tags").select("id, group_id").in("id", ids);
    const { error } = await admin.from("asset_tags").update({ group_id: groupId }).in("id", ids);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await writeAudit(admin, { action: "update", entityType: "asset_tag", actorId: actor,
      metadata: { bulk_group: groupId, count: ids.length, before: before ?? [], changes: { group_id: { old: "(หลายค่า)", new: groupId } } } });
    return NextResponse.json({ data: { count: ids.length, before: before ?? [] }, error: null });
  }

  const id = String(body.id ?? "").trim();
  if (!id) return NextResponse.json({ error: "ต้องระบุแท็ก" }, { status: 400 });
  const { data: cur } = await admin.from("asset_tags").select("id, name, color, group_id, aliases").eq("id", id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบแท็กนี้" }, { status: 404 });
  const c = cur as TagDb;

  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = String(body.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "ต้องมีชื่อแท็ก" }, { status: 400 });
    if (name !== c.name) {
      const { data: dup } = await admin.from("asset_tags").select("id").eq("name", name).neq("id", id).maybeSingle();
      if (dup) return NextResponse.json({ error: `มีแท็ก “${name}” อยู่แล้ว — ใช้ "รวม" แทนถ้าเป็นแท็กเดียวกัน` }, { status: 400 });
      patch.name = name;
      // จำชื่อเดิมไว้ — ระบบที่ยังติดแท็กด้วยชื่อเดิม (เช่น แท็กที่มาของไฟล์) จะได้แท็กนี้ ไม่สร้างแท็กเดิมกลับมา
      patch.aliases = [...new Set([...(c.aliases ?? []), c.name])].filter((a) => a !== name);
    }
  }
  if (body.color !== undefined) patch.color = String(body.color ?? "").trim() || null;
  if (body.group_id !== undefined) patch.group_id = body.group_id && UUID.test(body.group_id) ? body.group_id : null;
  if (Object.keys(patch).length === 0) return NextResponse.json({ data: cur, error: null });

  const { data, error } = await admin.from("asset_tags").update(patch).eq("id", id).select("id, name, color, group_id, aliases").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const changes: Record<string, { old: unknown; new: unknown }> = {};
  for (const k of Object.keys(patch)) changes[k] = { old: (c as Record<string, unknown>)[k] ?? null, new: patch[k] };
  await writeAudit(admin, { action: "update", entityType: "asset_tag", entityId: id, actorId: actor, metadata: { name: c.name, changes } });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest) {
  const denied = await guardApi(request, "assets.manage");
  if (denied) return denied;
  const id = (new URL(request.url).searchParams.get("id") ?? "").trim();
  if (!UUID.test(id)) return NextResponse.json({ error: "ต้องระบุแท็ก" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("asset_tags").select("id, name, color, group_id, aliases").eq("id", id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบแท็กนี้" }, { status: 404 });
  const c = cur as TagDb;
  let assetIds: string[];
  try { assetIds = await assetIdsOfTag(admin, id); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }); }

  const { error } = await admin.from("asset_tags").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const snapshot: AssetTagSnapshot = { id: c.id, name: c.name, color: c.color, group_id: c.group_id, aliases: c.aliases ?? [], asset_ids: assetIds };
  await writeAudit(admin, { action: "delete", entityType: "asset_tag", entityId: id, actorId: await actorId(request),
    metadata: { snapshot: { ...snapshot, asset_ids: assetIds.slice(0, 500) }, files: assetIds.length } });
  return NextResponse.json({ data: { id, files: assetIds.length }, snapshot, error: null });
}
