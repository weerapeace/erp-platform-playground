/**
 * ✍️ ทางบันทึกข้อความสินค้า (Parent SKU) ฝั่งเซิร์ฟเวอร์ — ของกลาง สำหรับงานที่ "ไม่มีการล็อกอินผ่านเบราว์เซอร์"
 *   ใช้ที่: ประตู Claude/Codex บันทึกตรง (app/api/mcp) · หัวหน้ากดใช้ร่าง AI (lib/ai-drafts-server)
 *
 * ทำครบเหมือนปุ่มบันทึกในหน้า Parent SKU (app/api/master-v2/[entity]/[id] PATCH):
 *   สิทธิ์ระดับฟิลด์ (ตามตำแหน่ง) → อ่านค่าเดิม → บันทึก → 🕘 จดเวอร์ชันเก่า (ย้อนได้ · ติดป้ายรอบ) → ประวัติ audit (จากอะไรเป็นอะไร)
 *   → เขียน Platform Description / สรุปขนาดใหม่ตามสูตร (syncComputedAfterSave)
 * ⚠️ รับเฉพาะช่องข้อความที่ AI เขียนได้ (lib/ai-connect AI_TEXT_KEYS) — ช่องคำนวณ (platform_description) ห้ามเขียนตรง
 * ผู้เรียกต้องเช็ก products.edit ของ actor เองก่อนเรียก
 */
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, auditRecordLabel, writeAudit } from "@/lib/audit";
import { getFieldAccessForRole, stripReadonly } from "@/lib/field-permissions";
import { captureFieldVersions, diffVersionedFields, type VersionSource } from "@/lib/record-versions";
import { syncComputedAfterSave } from "@/lib/parent-computed-sync-server";
import { AI_TEXT_KEYS, type AiTextField } from "@/lib/ai-connect";

type Admin = ReturnType<typeof supabaseAdmin>;
const TABLE = "parent_skus_v2";

export type SaveTextResult =
  | { ok: true; saved: AiTextField[]; unchanged: AiTextField[]; skipped: string[]; round: string; code: string | null; name: string | null }
  | { ok: false; status: number; error: string };

export async function saveProductText(
  admin: Admin,
  args: {
    parentId: string;
    patch: Partial<Record<AiTextField, string>>;
    actor: { id: string; name: string; role: string };
    source: Extract<VersionSource, "ai_connect" | "ai_draft">;
    via: string;                         // "Claude Code" / "Codex" / "ร่าง AI"
    auditMeta?: Record<string, unknown>;
  },
): Promise<SaveTextResult> {
  const keys = Object.keys(args.patch).filter((k): k is AiTextField => (AI_TEXT_KEYS as readonly string[]).includes(k));
  if (!keys.length) return { ok: false, status: 400, error: "ไม่มีช่องข้อความที่บันทึกได้" };

  const access = await getFieldAccessForRole(admin, TABLE, args.actor.role);
  const picked = Object.fromEntries(keys.map((k) => [k, args.patch[k]])) as Record<string, unknown>;
  const { clean, skipped } = stripReadonly(picked, access.readonlyCols);
  const cleanKeys = Object.keys(clean) as AiTextField[];
  if (!cleanKeys.length) return { ok: false, status: 403, error: "บัญชีนี้ไม่มีสิทธิ์แก้ช่องที่ส่งมา" };

  const { data: prev, error: prevErr } = await admin.from(TABLE)
    .select(["id", "code", "name_th", "is_active", ...cleanKeys].join(",")).eq("id", args.parentId).maybeSingle();
  if (prevErr) return { ok: false, status: 500, error: "อ่านสินค้าไม่สำเร็จ ลองใหม่อีกครั้ง" };
  const before = prev as unknown as (Record<string, unknown> & { code?: string | null; name_th?: string | null; is_active?: boolean | null }) | null;
  if (!before) return { ok: false, status: 404, error: "ไม่พบสินค้านี้" };
  if (before.is_active === false) return { ok: false, status: 409, error: "สินค้านี้ถูกลบ/เก็บเข้าคลังแล้ว — กู้คืนก่อนแก้" };

  // ช่องที่ค่าเหมือนเดิมเป๊ะ ไม่ต้องเขียน (ไม่สร้างเวอร์ชันเปล่า)
  const same = (a: unknown, b: unknown) => String(a ?? "").trim() === String(b ?? "").trim();
  const changed: Record<string, unknown> = {};
  const unchanged: AiTextField[] = [];
  for (const k of cleanKeys) { if (same(before[k], clean[k])) unchanged.push(k); else changed[k] = clean[k]; }
  const round = randomUUID();
  if (!Object.keys(changed).length)
    return { ok: true, saved: [], unchanged, skipped, round, code: before.code ?? null, name: before.name_th ?? null };

  const { error } = await admin.from(TABLE).update(changed).eq("id", args.parentId);
  if (error) return { ok: false, status: 400, error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" };

  await captureFieldVersions(admin, {
    table: TABLE, id: args.parentId, changes: diffVersionedFields(TABLE, before, changed),
    source: args.source, actorId: args.actor.id, actorName: args.actor.name, meta: { round, via: args.via },
  });
  await writeAudit(admin, {
    action: "update", entityType: TABLE, entityId: args.parentId, actorId: args.actor.id, actorName: args.actor.name,
    metadata: {
      entity: "parent-skus", via: args.via, source: args.source, round,
      changed_fields: Object.keys(changed), changes: auditDiff(before, changed),
      ...auditRecordLabel(before),
      ...(skipped.length ? { skipped_no_permission: skipped } : {}),
      ...(args.auditMeta ?? {}),
    },
  });
  syncComputedAfterSave(TABLE, [args.parentId], { actorId: args.actor.id, actorName: args.actor.name });
  return { ok: true, saved: Object.keys(changed) as AiTextField[], unchanged, skipped, round, code: before.code ?? null, name: before.name_th ?? null };
}
