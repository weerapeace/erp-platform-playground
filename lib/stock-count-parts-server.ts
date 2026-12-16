/**
 * ส่วนนับ — ฝั่งเซิร์ฟเวอร์ (⚠️ server เท่านั้น · ใช้ supabaseAdmin)
 *   openScopeParts  เปิดรอบนับจากขอบเขตในผังคลัง 3D: แยกตามโซน → หารอบที่กำลังนับของโซนนั้น (ไม่มี = เปิดรอบใหม่ด้วย erp_stock_count_open เดิม)
 *                   → เพิ่ม "ส่วนนับ" เข้ารอบ · ซ้อนกับส่วนที่มีคนนับอยู่ = คืน overlaps (ยังไม่เขียนอะไร) เว้นแต่ allowOverlap
 *   updatePart      ยกเลิก / เปิดกลับ / เปลี่ยนคนนับ ของส่วนนับ (ไม่ลบทิ้ง)
 * กติกา pure: lib/stock-count-parts.ts · ตรรกะปรับยอด/ครบทุกช่อง ยังเป็นของรอบ (lib/stock-count-round) ไม่เปลี่ยน
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit, auditDiff } from "@/lib/audit";
import type { WhLayoutTree } from "@/lib/warehouse-layout";
import { partOverlaps, scopeLabel, splitByZone, type CountPart } from "@/lib/stock-count-parts";

type Admin = ReturnType<typeof supabaseAdmin>;
type Round = { id: string; count_no: string | null; status: string; warehouse_id: string | null; actor: string | null; parts: CountPart[] | null; created_at: string };
type Actor = { id: string | null; email: string | null };

async function loadTree(admin: Admin): Promise<Pick<WhLayoutTree, "buildings" | "floors" | "racks" | "items">> {
  const [b, f, r, it] = await Promise.all([
    admin.from("erp_wh_buildings").select("*").order("sort").order("code"),
    admin.from("erp_wh_floors").select("*").order("sort").order("name"),
    admin.from("erp_wh_racks").select("*").is("deleted_at", null),
    admin.from("erp_wh_floor_items").select("*").is("deleted_at", null),
  ]);
  return { buildings: (b.data ?? []) as never, floors: (f.data ?? []) as never, racks: (r.data ?? []) as never, items: (it.data ?? []) as never };
}

const holderCode = (tree: Awaited<ReturnType<typeof loadTree>>, id: string) =>
  tree.racks.find((r) => r.id === id)?.code ?? tree.items.find((x) => x.id === id)?.label ?? id.slice(0, 6);

export async function openScopeParts(admin: Admin, actor: Actor, input: { holders: string[]; by: string | null; by_name: string | null; allowOverlap?: boolean; checkOnly?: boolean; trial?: boolean }) {
  const tree = await loadTree(admin);
  const { zones, noZone } = splitByZone(tree, input.holders);
  if (!zones.size) return { error: noZone.length ? "ที่เก็บที่เลือกยังไม่ได้ตั้งโซนสต็อก — ไปตั้งในผังคลัง 3D ก่อน" : "ไม่พบชั้นวางที่เลือกบนผังคลัง", status: 400 as const };

  const { data: counting } = await admin.from("erp_stock_counts").select("id, count_no, status, warehouse_id, actor, parts, created_at, is_trial").eq("status", "counting").order("created_at", { ascending: false });
  // รอบทดลอง (lib/stock-count-trial) แยกขาดจากรอบจริง: ส่วนนับจริงไม่ไปต่อรอบทดลอง · ทดลองไม่ไปต่อรอบจริง · ห้ามซ้อนเฉพาะชนิดเดียวกัน
  const all = (counting ?? []) as (Round & { is_trial?: boolean })[];
  const rounds = all.filter((r) => !!r.is_trial === !!input.trial);
  // ซ้อนกับรอบอีกชนิด (ทดลอง ↔ จริง) = ไม่ห้าม แค่เตือน — คนนับอาจสับสนว่ากำลังนับรอบไหน
  const otherKind = partOverlaps(all.filter((r) => !!r.is_trial !== !!input.trial), [...zones.values()].flat())
    .map((o) => ({ holder: o.holder, code: holderCode(tree, o.holder), count_id: o.count_id, count_no: o.count_no, by: o.part.by_name || o.part.by, label: o.part.label }));
  if (!input.allowOverlap) {
    const ov = partOverlaps(rounds, [...zones.values()].flat());
    if (ov.length) return {
      overlaps: ov.map((o) => ({ holder: o.holder, code: holderCode(tree, o.holder), count_id: o.count_id, count_no: o.count_no, by: o.part.by_name || o.part.by, label: o.part.label })),
      error: "บางชั้นวางมีคนนับอยู่แล้ว", status: 409 as const,
    };
  }
  // เช็กอย่างเดียว (รอบนับชั้น: เช็กทั้งชั้นก่อน แล้วค่อยแบ่งให้หลายคน — กันเปิดได้ครึ่งเดียว)
  if (input.checkOnly) return { rounds: [], no_zone: noZone.length, other_kind_overlaps: otherKind, status: 200 as const };

  const out: { id: string; count_no: string | null; warehouse_id: string; opened: boolean; label: string; part_id: string }[] = [];
  for (const [wh, ids] of zones) {
    const part: CountPart = {
      id: crypto.randomUUID(), label: scopeLabel(tree, ids), holders: ids, by: input.by, by_name: input.by_name,
      created_by: actor.email, created_at: new Date().toISOString(), cancelled_at: null, cancelled_by: null,
    };
    // หา/เปิดรอบ + ต่อส่วนนับ ในฐานข้อมูลทีเดียว (ล็อกต่อคลัง+ชนิด) — สองคนกด "เริ่มนับ" พร้อมกัน ส่วนไม่หาย ไม่เปิดรอบซ้อน
    const { data: res, error } = await admin.rpc("erp_stock_count_add_part", { p_warehouse_id: wh, p_trial: !!input.trial, p_part: part, p_actor: actor.email });
    if (error || !res) return { error: error?.message ?? "เปิดรอบไม่สำเร็จ", status: 500 as const };
    const r = res as { id: string; count_no: string | null; opened: boolean };
    const round = { id: r.id, count_no: r.count_no }, opened = !!r.opened;
    await writeAudit(admin, {
      action: opened ? "create" : "update", entityType: "erp_stock_counts", entityId: round.id, actorId: actor.id, actorName: actor.email,
      metadata: { count_no: round.count_no, add_part: { label: part.label, holders: ids.length, by: part.by }, opened, ...(input.trial ? { trial: true } : {}) },
    });
    out.push({ id: round.id, count_no: round.count_no, warehouse_id: wh, opened, label: part.label, part_id: part.id });
  }
  return { rounds: out, no_zone: noZone.length, other_kind_overlaps: otherKind, status: 200 as const };
}

export async function updatePart(admin: Admin, actor: Actor, canAdjust: boolean, input: { countId: string; partId: string; op: "cancel" | "restore" | "set_by"; by?: string | null; by_name?: string | null }) {
  const { data: c } = await admin.from("erp_stock_counts").select("id, count_no, status, actor, parts").eq("id", input.countId).maybeSingle();
  if (!c) return { error: "ไม่พบรอบนับ", status: 404 as const };
  if (c.status !== "counting") return { error: "รอบนี้ไม่ได้อยู่ระหว่างนับแล้ว แก้ส่วนนับไม่ได้", status: 400 as const };
  const parts = ((c.parts ?? []) as CountPart[]).map((p) => ({ ...p }));
  const p = parts.find((x) => x.id === input.partId);
  if (!p) return { error: "ไม่พบส่วนนับ", status: 404 as const };
  const me = (actor.email ?? "").toLowerCase();
  const allowed = canAdjust || [p.created_by, p.by, c.actor].some((x) => !!me && (x ?? "").toLowerCase() === me);
  if (!allowed) return { error: "แก้ได้เฉพาะคนที่สร้างส่วนนี้ คนนับ คนเปิดรอบ หรือคนที่มีสิทธิ์ปรับสต๊อก", status: 403 as const };
  const before = { by: p.by, by_name: p.by_name ?? null, cancelled_at: p.cancelled_at ?? null };
  if (input.op === "cancel") { p.cancelled_at = new Date().toISOString(); p.cancelled_by = actor.email; }
  else if (input.op === "restore") { p.cancelled_at = null; p.cancelled_by = null; }   // เปิดกลับได้แม้ซ้อน (= นับร่วม)
  else { p.by = input.by ?? null; p.by_name = input.by_name ?? null; }
  const after = { by: p.by, by_name: p.by_name ?? null, cancelled_at: p.cancelled_at ?? null };
  // แก้เฉพาะส่วนนี้ในฐานข้อมูล (ล็อกแถว) — ไม่เขียนทับส่วนที่คนอื่นเพิ่ง เพิ่ม/แก้
  const { data: fresh, error } = await admin.rpc("erp_stock_count_patch_part", { p_count_id: c.id, p_part_id: p.id, p_patch: { by: p.by, by_name: p.by_name ?? null, cancelled_at: p.cancelled_at ?? null, cancelled_by: p.cancelled_by ?? null } });
  if (error) return { error: error.message, status: 500 as const };
  await writeAudit(admin, {
    action: input.op === "cancel" ? "cancel" : input.op === "restore" ? "restore" : "update", entityType: "erp_stock_counts", entityId: String(c.id),
    actorId: actor.id, actorName: actor.email,
    metadata: { count_no: c.count_no, part: p.label, part_id: p.id, changes: auditDiff(before, after) },
  });
  return { parts: (fresh ?? parts) as CountPart[], status: 200 as const };
}
