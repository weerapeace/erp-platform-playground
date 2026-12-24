/**
 * /api/inventory/count/deleted — ลบยอดนับ · กู้คืน · รายการที่ลบไปในรอบ (กติกา pure = lib/stock-count-delete.ts)
 * GET  ?count_id=                                      → { items: DeletedEntry[] }
 * POST { action: "delete",  count_id, line_ids[] }     → { deleted, audit_ids }   ลบได้หลายบรรทัด · เก็บทั้งบรรทัดใน audit
 * POST { action: "restore", count_id, audit_ids[] }    → { restored, conflicts }  ช่องที่นับใหม่แล้วไม่ทับ
 * สิทธิ์ stock.view (คนนับ — เท่ากับลบทีละบรรทัดเดิม) · เฉพาะรอบที่ยังนับอยู่
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, writeAuditId } from "@/lib/audit";
import { fetchAllPages } from "@/lib/fetch-all";
import { afterDelete, deletedEntries, lineTotal, MAX_DELETE, planRestore, slotOf, type DeletableLine } from "@/lib/stock-count-delete";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type Log = { id: string; created_at: string; metadata: Record<string, unknown> | null };
const T = "erp_stock_count_lines";
const isUuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f-]{36}$/i.test(s);
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const chunk = <X,>(a: X[], n = 100) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

const loadLines = (admin: Admin, countId: string) => fetchAllPages<DeletableLine>((from, to) =>
  admin.from(T).select("*").eq("count_id", countId).order("id", { ascending: true }).range(from, to), { strict: true });

async function lockedReason(admin: Admin, countId: string): Promise<string | null> {
  const { data } = await admin.from("erp_stock_counts").select("status, count_no").eq("id", countId).maybeSingle();
  if (!data) return "ไม่พบรอบนับ";
  if (data.status === "cancelled") return `รอบนับ ${data.count_no ?? ""} ถูกยกเลิกแล้ว — เปิดกลับมานับต่อก่อน`;
  if (data.status !== "counting") return `รอบนับ ${data.count_no ?? ""} ปรับสต๊อกไปแล้ว แก้ไม่ได้`;
  return null;
}

/** ประวัติลบของรอบ (ใหม่ → เก่า) + id ที่กู้คืนไปแล้ว */
async function loadLogs(admin: Admin, countId: string): Promise<{ logs: Log[]; restored: Set<string> }> {
  const get = (action: string, path: string) => fetchAllPages<Log>((from, to) =>
    admin.from("audit_logs").select("id, created_at, metadata").eq("entity_type", T).eq("action", action).eq(path, countId)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to), { strict: true });
  const [logs, back] = await Promise.all([get("count_line_delete", "metadata->line->>count_id"), get("count_line_restore", "metadata->>count_id")]);
  return { logs, restored: new Set(back.map((r) => String(r.metadata?.restored_audit_id ?? ""))) };
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const countId = new URL(request.url).searchParams.get("count_id");
  if (!isUuid(countId)) return bad("ไม่พบรอบนับ");
  const admin = supabaseAdmin();
  try {
    const [{ logs, restored }, lines] = await Promise.all([loadLogs(admin, countId), loadLines(admin, countId)]);
    return NextResponse.json({ items: deletedEntries(logs, restored, lines), error: null });
  } catch (e) {
    console.error("[count/deleted GET]", e);
    return bad("โหลดรายการที่ลบไม่ได้ ลองใหม่อีกครั้ง", 503);
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  const countId = body.count_id;
  if (!isUuid(countId)) return bad("ไม่พบรอบนับ");
  const admin = supabaseAdmin();
  const locked = await lockedReason(admin, countId); if (locked) return bad(locked);
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const who = { actorId: user?.id ?? null, actorName: user?.email ?? null };

  try {
    if (body.action === "delete") {
      const ids = new Set(Array.isArray(body.line_ids) ? body.line_ids.filter(isUuid) : []);
      if (!ids.size) return bad("เลือกรายการที่จะลบก่อน");
      if (ids.size > MAX_DELETE) return bad(`ลบได้ครั้งละไม่เกิน ${MAX_DELETE} รายการ`);
      const all = await loadLines(admin, countId);
      const targets = all.filter((l) => ids.has(l.id));
      if (!targets.length) return bad("ไม่พบรายการ (อาจถูกลบไปแล้ว)", 404);

      const pids = [...new Set(targets.map((l) => l.product_id).filter(isUuid))];
      const reviews: Record<string, unknown>[] = [];
      for (const c of chunk(pids)) {
        const { data, error } = await admin.from("erp_stock_count_reviews").select("*").eq("count_id", countId).in("product_id", c);
        if (error) throw error;
        reviews.push(...(data ?? []));
      }

      // เก็บของเดิมลงประวัติก่อน แล้วค่อยลบ — ประวัติเขียนไม่ได้ = ไม่ลบบรรทัดนั้น (ไม่งั้นกู้ไม่ได้)
      const noted: { line: DeletableLine; auditId: string }[] = [];
      const reviewDone = new Set<string>();
      for (const c of chunk(targets, 20)) {
        const got = await Promise.all(c.map(async (line) => {
          const review = line.product_id && !reviewDone.has(line.product_id) ? reviews.find((r) => r.product_id === line.product_id) : undefined;
          if (review && line.product_id) reviewDone.add(line.product_id);
          const auditId = await writeAuditId(admin, { action: "count_line_delete", entityType: T, entityId: line.id, ...who,
            metadata: { count_id: countId, product_sku: line.product_sku, location_code: line.location_code, line, ...(review ? { review } : {}),
              changes: [{ field: "counted_qty", old: lineTotal(line), new: null }] } });
          return auditId ? { line, auditId } : null;
        }));
        noted.push(...got.filter((x): x is { line: DeletableLine; auditId: string } => !!x));
      }
      if (!noted.length) return bad("ลบไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
      for (const c of chunk(noted)) {
        const { error } = await admin.from(T).delete().eq("count_id", countId).in("id", c.map((x) => x.line.id));
        if (error) throw error;
      }
      // ยอดนับซ้ำ/คำตัดสินของสินค้าที่ลบ = อิงยอดเก่า → ล้าง (เก็บใน audit แล้ว)
      const gone = [...new Set(noted.map((x) => x.line.product_id).filter(isUuid))];
      for (const c of chunk(gone)) {
        const { error } = await admin.from("erp_stock_count_reviews").delete().eq("count_id", countId).in("product_id", c);
        if (error) throw error;
      }
      const plan = afterDelete(noted.map((x) => x.line), await loadLines(admin, countId));
      for (const c of chunk(plan.reset)) {
        const { error } = await admin.from(T).update({ system_snap_at: null }).in("id", c);
        if (error) throw error;
      }
      if (plan.add.length) {
        const { error } = await admin.from(T).insert(plan.add.map((l) => ({
          count_id: countId, product_id: l.product_id, product_sku: l.product_sku, product_name: l.product_name, system_qty: l.system_qty })));
        if (error && error.code !== "23505") throw error;   // 23505 = มีคนนับสินค้านี้ใหม่พอดี → ไม่ต้องเพิ่มบรรทัดว่าง
      }
      return NextResponse.json({ deleted: noted.length, failed: targets.length - noted.length, audit_ids: noted.map((x) => x.auditId), error: null });
    }

    if (body.action === "restore") {
      const ids = new Set(Array.isArray(body.audit_ids) ? body.audit_ids.filter(isUuid) : []);
      if (!ids.size) return bad("เลือกรายการที่จะกู้คืนก่อน");
      if (ids.size > MAX_DELETE) return bad(`กู้คืนได้ครั้งละไม่เกิน ${MAX_DELETE} รายการ`);
      const [{ logs, restored }, current] = await Promise.all([loadLogs(admin, countId), loadLines(admin, countId)]);
      const open = new Set(deletedEntries(logs, restored, current).map((e) => e.audit_id));
      const picked = logs.filter((g) => ids.has(g.id) && open.has(g.id));
      if (!picked.length) return bad("รายการนี้กู้คืนไปแล้ว", 409);
      const plan = planRestore(picked.map((g) => g.metadata?.line as DeletableLine), current);
      if (!plan.insert.length) return bad("ช่องนี้มีคนนับใหม่ไปแล้ว — แก้จำนวนที่รายการนั้นแทน", 409);
      // เอาบรรทัดว่างออกก่อน (เฉพาะที่ยังไม่มีใครนับ ณ ตอนนี้) แล้วใส่ของเดิมกลับ
      for (const c of chunk(plan.clear)) {
        const { error } = await admin.from(T).delete().in("id", c).is("counted_qty", null);
        if (error) throw error;
      }
      const ok: string[] = [], conflicts = plan.conflict.map((l) => `${l.product_sku ?? ""} ${l.location_code ?? ""}`.trim());
      const { error } = await admin.from(T).insert(plan.insert);
      if (!error) ok.push(...plan.insert.map((l) => l.id));
      else for (const l of plan.insert) {   // มีบางบรรทัดชน → ใส่ทีละบรรทัด ตัวที่ชนแจ้งกลับ
        const { error: e1 } = await admin.from(T).insert(l);
        if (e1) conflicts.push(`${l.product_sku ?? ""} ${l.location_code ?? ""}`.trim()); else ok.push(l.id);
      }
      const back = new Set(ok);
      const slots = new Map(plan.insert.map((l) => [l.id, slotOf(l)]));
      for (const g of picked) {
        const line = g.metadata?.line as DeletableLine;
        if (!back.has(line.id) || !slots.has(line.id)) continue;
        await writeAudit(admin, { action: "count_line_restore", entityType: T, entityId: line.id, ...who,
          metadata: { count_id: countId, product_sku: line.product_sku, location_code: line.location_code, restored_audit_id: g.id,
            changes: [{ field: "counted_qty", old: null, new: lineTotal(line) }] } });
        // ยอดนับซ้ำเดิมใช้ได้เมื่อยอดรวมตรงกับตอนนั้น (reviewOf/ฟังก์ชันปิดรอบเช็กให้) · มีของใหม่แล้วไม่ทับ
        const review = g.metadata?.review as Record<string, unknown> | undefined;
        if (review) await admin.from("erp_stock_count_reviews").upsert(review, { onConflict: "count_id,product_id", ignoreDuplicates: true });
      }
      return NextResponse.json({ restored: ok.length, conflicts, error: ok.length ? null : "กู้คืนไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: ok.length ? 200 : 409 });
    }
  } catch (e) {
    console.error("[count/deleted POST]", e);
    return bad("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  }
  return bad("action ไม่รองรับ");
}
