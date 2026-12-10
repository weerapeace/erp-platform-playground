/**
 * ของกลาง — สลับรูปในใบงานออกแบบ: "รูปงานออกแบบ" (แกลเลอรี) ⇄ "รูปใน Comment ลูกค้า" · server เท่านั้น
 *
 * รูปทุกใบอยู่ตารางกลาง erp_playground_attachments อยู่แล้ว — สลับ = เปลี่ยนว่าแถวนั้นผูกกับอะไร (ไม่อัปไฟล์ซ้ำ ไม่แตะ R2)
 *   แกลเลอรี  = entity_type 'design_sheet'          entity_id = รหัสใบงาน
 *   คอมเมนต์ = entity_type 'design_sheet_comment'  entity_id = รหัส comment (ของใบงานนี้)
 *
 * ย้อนกลับ: คืน undo token ให้หน้าจอ (ปุ่ม "ย้อนกลับ" ในแจ้งผล) → undoSheetImageMove ตรวจซ้ำกับ DB ก่อนย้ายกลับ
 * ประวัติ: audit action 'image_move' (entity design_sheet) + metadata.changes (auditDiff) · ป้าย "จากคอมเมนต์" อ่านจากประวัตินี้
 * ใช้ที่: API /api/design-sheets/[id]/images/move (ใบงาน PC + มือถือ)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { todayBangkok } from "@/lib/date";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
type Actor = { id: string | null; name: string | null };

export const GALLERY_TYPE = "design_sheet";
export const COMMENT_TYPE = "design_sheet_comment";
/** ข้อความของ comment ที่ระบบสร้างให้ตอนสลับรูปไปคอมเมนต์ (ย้อนกลับแล้วลบ comment นี้ทิ้งได้ถ้ายังไม่มีใครแก้) */
export const AUTO_COMMENT_BODY = "รูปที่สลับมาจากรูปงานออกแบบ";

export type ImageMoveTarget = "comment" | "gallery";
export type ImageMoveUndo = {
  attachment_id: string;
  from_type: string; from_id: string; from_sort: number | null; from_primary: boolean;
  to_type: string; to_id: string;
  created_comment_id: string | null;
};
export type ImageMoveResult =
  | { ok: true; undo: ImageMoveUndo; comment_id: string | null }
  | { ok: false; error: string; status?: number };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
const locLabel = (t: string) => (t === COMMENT_TYPE ? "Comment ลูกค้า" : "รูปงานออกแบบ");

/** แถวรูป + ตรวจว่าเป็นของใบงานนี้จริง (แกลเลอรีของใบนี้ หรือรูปใน comment ของใบนี้) */
async function loadOwnedAttachment(admin: Admin, sheetId: string, attachmentId: string): Promise<Rec | null> {
  const { data } = await admin.from("erp_playground_attachments")
    .select("id, entity_type, entity_id, file_name, sort_order, is_primary").eq("id", attachmentId).maybeSingle();
  const a = data as Rec | null;
  if (!a) return null;
  if (a.entity_type === GALLERY_TYPE) return String(a.entity_id) === sheetId ? a : null;
  if (a.entity_type === COMMENT_TYPE) {
    const { data: c } = await admin.from("design_sheet_comments").select("sheet_id").eq("id", String(a.entity_id)).maybeSingle();
    return c && String((c as Rec).sheet_id) === sheetId ? a : null;
  }
  return null;
}

async function nextSort(admin: Admin, type: string, id: string): Promise<{ sort: number; empty: boolean }> {
  const { data } = await admin.from("erp_playground_attachments").select("sort_order")
    .eq("entity_type", type).eq("entity_id", id).order("sort_order", { ascending: false, nullsFirst: false }).limit(1);
  const top = ((data ?? []) as Rec[])[0];
  return { sort: top ? Number(top.sort_order ?? 0) + 1 : 0, empty: !top };
}

/** แกลเลอรีไม่มีรูปหลักแล้ว (เพิ่งย้ายรูปหลักออก) → ตั้งรูปแรกที่เหลือเป็นรูปหลัก */
async function ensureGalleryPrimary(admin: Admin, sheetId: string): Promise<void> {
  const { data } = await admin.from("erp_playground_attachments").select("id, is_primary")
    .eq("entity_type", GALLERY_TYPE).eq("entity_id", sheetId).order("sort_order", { ascending: true }).order("created_at", { ascending: true });
  const rows = (data ?? []) as Rec[];
  if (!rows.length || rows.some((r) => r.is_primary)) return;
  await admin.from("erp_playground_attachments").update({ is_primary: true }).eq("id", String(rows[0].id));
}

/**
 * สลับรูป 1 ใบ
 *   to='comment' → commentId = comment ที่มีอยู่ของใบนี้ หรือ null = สร้าง comment ใหม่ (วันนี้)
 *   to='gallery' → ต่อท้ายแกลเลอรี (แกลเลอรีว่าง = เป็นรูปหลัก)
 */
export async function moveSheetImage(
  admin: Admin, sheetId: string, attachmentId: string, to: ImageMoveTarget, commentId: string | null, actor: Actor,
): Promise<ImageMoveResult> {
  const a = await loadOwnedAttachment(admin, sheetId, attachmentId);
  if (!a) return { ok: false, error: "ไม่พบรูปนี้ในใบงาน (อาจถูกลบหรือย้ายไปแล้ว)", status: 404 };
  const fromType = String(a.entity_type), fromId = String(a.entity_id);
  if ((to === "gallery" && fromType === GALLERY_TYPE) || (to === "comment" && fromType === COMMENT_TYPE && (!commentId || commentId === fromId))) {
    return { ok: false, error: to === "gallery" ? "รูปนี้อยู่ในรูปงานออกแบบอยู่แล้ว" : "รูปนี้อยู่ใน comment นี้อยู่แล้ว", status: 400 };
  }

  let toType = GALLERY_TYPE, toId = sheetId, createdCommentId: string | null = null;
  if (to === "comment") {
    toType = COMMENT_TYPE;
    if (commentId) {
      const { data: c } = await admin.from("design_sheet_comments").select("id").eq("id", commentId).eq("sheet_id", sheetId).maybeSingle();
      if (!c) return { ok: false, error: "ไม่พบ comment นี้ในใบงาน", status: 404 };
      toId = commentId;
    } else {
      const { data: c, error } = await admin.from("design_sheet_comments").insert({
        sheet_id: sheetId, comment_date: todayBangkok(), body: AUTO_COMMENT_BODY, created_by: actor.id,
      }).select("id").single();
      if (error || !c) return { ok: false, error: "สร้าง comment ใหม่ไม่สำเร็จ", status: 500 };
      toId = createdCommentId = String((c as Rec).id);
      await writeAudit(admin, {
        action: "comment_add", entityType: GALLERY_TYPE, entityId: sheetId, actorId: actor.id, actorName: actor.name,
        metadata: { comment_id: toId, body: AUTO_COMMENT_BODY, from: "image_move" },
      });
    }
  }

  const { sort, empty } = await nextSort(admin, toType, toId);
  const { error } = await admin.from("erp_playground_attachments")
    .update({ entity_type: toType, entity_id: toId, sort_order: sort, is_primary: toType === GALLERY_TYPE ? empty : false })
    .eq("id", attachmentId).eq("entity_type", fromType).eq("entity_id", fromId);
  if (error) {
    if (createdCommentId) await admin.from("design_sheet_comments").delete().eq("id", createdCommentId);
    return { ok: false, error: "สลับรูปไม่สำเร็จ ลองใหม่อีกครั้ง", status: 500 };
  }
  if (fromType === GALLERY_TYPE && a.is_primary) await ensureGalleryPrimary(admin, sheetId);

  await writeAudit(admin, {
    action: "image_move", entityType: GALLERY_TYPE, entityId: sheetId, actorId: actor.id, actorName: actor.name,
    metadata: {
      attachment_id: attachmentId, file_name: a.file_name ?? null, from: fromType, to: toType, comment_id: toType === COMMENT_TYPE ? toId : fromId,
      new_comment: !!createdCommentId,
      changes: auditDiff({ image_location: locLabel(fromType) }, { image_location: locLabel(toType) }),
    },
  });
  return {
    ok: true, comment_id: toType === COMMENT_TYPE ? toId : null,
    undo: {
      attachment_id: attachmentId, from_type: fromType, from_id: fromId, from_sort: a.sort_order == null ? null : Number(a.sort_order),
      from_primary: !!a.is_primary, to_type: toType, to_id: toId, created_comment_id: createdCommentId,
    },
  };
}

/** ตรวจ token ที่หน้าจอส่งกลับมา (ไม่เชื่อข้อมูลจากหน้าจอล้วน ๆ — ฝั่ง DB ตรวจอีกชั้น) */
export function cleanMoveUndo(raw: unknown): ImageMoveUndo | null {
  const o = (raw && typeof raw === "object" ? raw : null) as Rec | null;
  if (!o) return null;
  const types = [GALLERY_TYPE, COMMENT_TYPE];
  if (!isUuid(o.attachment_id) || !isUuid(o.from_id) || !isUuid(o.to_id)) return null;
  if (!types.includes(String(o.from_type)) || !types.includes(String(o.to_type))) return null;
  return {
    attachment_id: o.attachment_id, from_type: String(o.from_type), from_id: o.from_id, to_type: String(o.to_type), to_id: o.to_id,
    from_sort: o.from_sort == null || !Number.isFinite(Number(o.from_sort)) ? null : Number(o.from_sort),
    from_primary: o.from_primary === true,
    created_comment_id: isUuid(o.created_comment_id) ? o.created_comment_id : null,
  };
}

/** ย้อนการสลับ — ย้ายกลับที่เดิม (ถ้ารูปยังอยู่ที่ที่เพิ่งย้ายไป) · comment ที่ระบบสร้างให้และยังว่าง/ไม่ถูกแก้ = ลบทิ้ง */
export async function undoSheetImageMove(admin: Admin, sheetId: string, u: ImageMoveUndo, actor: Actor): Promise<{ ok: true } | { ok: false; error: string; status?: number }> {
  const a = await loadOwnedAttachment(admin, sheetId, u.attachment_id);
  if (!a || String(a.entity_type) !== u.to_type || String(a.entity_id) !== u.to_id) {
    return { ok: false, error: "ย้อนกลับไม่ได้ — รูปนี้ถูกย้าย/ลบไปแล้วหลังจากนั้น", status: 409 };
  }
  // ที่เดิมต้องยังเป็นของใบงานนี้ (comment เดิมอาจถูกลบไปแล้ว → กลับไปแกลเลอรีแทน)
  let backType = u.from_type, backId = u.from_id;
  if (backType === GALLERY_TYPE && backId !== sheetId) return { ok: false, error: "ข้อมูลย้อนกลับไม่ตรงกับใบงานนี้", status: 400 };
  if (backType === COMMENT_TYPE) {
    const { data: c } = await admin.from("design_sheet_comments").select("id").eq("id", backId).eq("sheet_id", sheetId).maybeSingle();
    if (!c) { backType = GALLERY_TYPE; backId = sheetId; }
  }
  const primary = backType === GALLERY_TYPE && u.from_primary;
  if (primary) await admin.from("erp_playground_attachments").update({ is_primary: false }).eq("entity_type", GALLERY_TYPE).eq("entity_id", sheetId);
  const sort = u.from_sort ?? (await nextSort(admin, backType, backId)).sort;
  const { error } = await admin.from("erp_playground_attachments")
    .update({ entity_type: backType, entity_id: backId, sort_order: sort, is_primary: primary })
    .eq("id", u.attachment_id);
  if (error) return { ok: false, error: "ย้อนกลับไม่สำเร็จ ลองใหม่อีกครั้ง", status: 500 };
  if (u.to_type === GALLERY_TYPE) await ensureGalleryPrimary(admin, sheetId);

  let removedComment = false;
  if (u.created_comment_id) {
    const { data: c } = await admin.from("design_sheet_comments").select("id, body").eq("id", u.created_comment_id).eq("sheet_id", sheetId).maybeSingle();
    const { count } = await admin.from("erp_playground_attachments").select("id", { count: "exact", head: true })
      .eq("entity_type", COMMENT_TYPE).eq("entity_id", u.created_comment_id);
    if (c && String((c as Rec).body) === AUTO_COMMENT_BODY && !count) {
      await admin.from("design_sheet_comments").delete().eq("id", u.created_comment_id);
      removedComment = true;
    }
  }
  await writeAudit(admin, {
    action: "undo_image_move", entityType: GALLERY_TYPE, entityId: sheetId, actorId: actor.id, actorName: actor.name,
    metadata: {
      attachment_id: u.attachment_id, file_name: a.file_name ?? null, from: u.to_type, to: backType, removed_comment: removedComment,
      changes: auditDiff({ image_location: locLabel(u.to_type) }, { image_location: locLabel(backType) }),
    },
  });
  return { ok: true };
}

/**
 * รูปในแกลเลอรีตอนนี้ที่ "สลับมาจากคอมเมนต์" (การย้ายครั้งล่าสุดของรูปนั้นคือ comment → แกลเลอรี) — ไว้ติดป้าย "จากคอมเมนต์"
 */
export async function imagesFromComment(admin: Admin, sheetId: string): Promise<string[]> {
  const { data } = await admin.from("audit_logs").select("action, metadata, created_at")
    .eq("entity_type", GALLERY_TYPE).eq("entity_id", sheetId).in("action", ["image_move", "undo_image_move"])
    .order("created_at", { ascending: false }).limit(300);
  const last = new Map<string, string>();
  for (const r of (data ?? []) as Rec[]) {
    const m = (r.metadata ?? {}) as Rec;
    const id = String(m.attachment_id ?? "");
    if (!id || last.has(id)) continue;
    last.set(id, m.from === COMMENT_TYPE && m.to === GALLERY_TYPE ? "from_comment" : "other");
  }
  const ids = [...last].filter(([, v]) => v === "from_comment").map(([k]) => k);
  if (!ids.length) return [];
  const { data: still } = await admin.from("erp_playground_attachments").select("id")
    .eq("entity_type", GALLERY_TYPE).eq("entity_id", sheetId).in("id", ids.slice(0, 200));
  return ((still ?? []) as Rec[]).map((r) => String(r.id));
}
