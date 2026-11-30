/**
 * POST /api/chat/conversations/bulk — ทำหลายห้องพร้อมกัน (ติ๊กหลายห้องในหน้า /chat · ตัวเลือกหลายรายการกลาง select-mode)
 *   { ids, action:"tag_add"|"tag_remove", tag }      ติด/เอาป้ายออก · chat.reply
 *   { ids, action:"assign", user_id|null }           มอบหมาย · chat.assign
 *   { ids, action:"status", status:"open"|"done" }    จบห้อง / เปิดกลับ · chat.assign
 *   { action:"restore", prev:[{id, tags?|assigned_to?+assigned_name?|status?}] }   ย้อนกลับ (ปุ่มในแจ้งผลมุมจอ)
 *   คืน prev = ค่าเดิมของห้องที่เปลี่ยน (ใช้กดย้อนกลับ) · audit ทีละห้อง (ค่าเดิม → ใหม่) · ไม่เกิน 200 ห้อง/ครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAuditMany } from "@/lib/audit";
import { applyTagOp, cleanConvTags, isTagKey, isUuid } from "@/lib/chat/rules";

export const dynamic = "force-dynamic";

type Prev = { id: string; tags?: string[]; assigned_to?: string | null; assigned_name?: string | null; status?: "open" | "done" };
type Row = { id: string; customer_name: string | null; channel: string; tags: string[] | null; assigned_to: string | null; assigned_name: string | null; status: "open" | "done" };

const MAX = 200;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const gate = await guardApi(request, "chat.view"); if (gate) return gate;   // ต้องล็อกอิน + ดูแชทได้ก่อนทุกคำสั่ง (สิทธิ์เฉพาะคำสั่งเช็กต่อด้านล่าง)
  const body = (await request.json().catch(() => ({}))) as { ids?: unknown; action?: string; tag?: unknown; user_id?: unknown; status?: unknown; prev?: unknown };
  const admin = supabaseAdmin();

  // ---- ย้อนกลับ: เขียนค่าเดิมคืนเฉพาะช่องที่ส่งมา
  if (body.action === "restore") {
    const prev = (Array.isArray(body.prev) ? body.prev : []).slice(0, MAX) as Prev[];
    const items = prev.filter((p) => p && isUuid(p.id));
    if (!items.length) return NextResponse.json({ error: "ไม่มีรายการให้ย้อนกลับ" }, { status: 400 });
    const needsAssign = items.some((p) => "assigned_to" in p || "status" in p);
    const denied = await guardApi(request, needsAssign ? "chat.assign" : "chat.reply"); if (denied) return denied;
    const at = new Date().toISOString();
    for (const p of items) {
      const patch: Record<string, unknown> = { updated_at: at };
      if ("tags" in p) patch.tags = cleanConvTags(p.tags);
      if ("assigned_to" in p) { patch.assigned_to = isUuid(p.assigned_to) ? p.assigned_to : null; patch.assigned_name = patch.assigned_to ? String(p.assigned_name ?? "").slice(0, 120) || null : null; }
      if ("status" in p) patch.status = p.status === "done" ? "done" : "open";
      await admin.from("chat_conversations").update(patch).eq("id", p.id);
    }
    const actor = await requestActor(supabaseFromRequest(request));
    await writeAuditMany(admin, items.map((p) => ({
      action: "chat.bulk_undo", entityType: "chat_conversation", entityId: p.id, actorId: actor.id, actorName: actor.name,
      metadata: { name: "ย้อนกลับการทำหลายห้อง", fields: Object.keys(p).filter((k) => k !== "id") },
    })));
    return NextResponse.json({ ok: true, count: items.length, error: null });
  }

  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).filter(isUuid))].slice(0, MAX);
  if (!ids.length) return NextResponse.json({ error: "ยังไม่ได้เลือกห้อง" }, { status: 400 });

  const action = body.action;
  if (action !== "tag_add" && action !== "tag_remove" && action !== "assign" && action !== "status") return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });
  const denied = await guardApi(request, action === "tag_add" || action === "tag_remove" ? "chat.reply" : "chat.assign"); if (denied) return denied;

  let assignName: string | null = null;
  if (action === "tag_add" || action === "tag_remove") {
    if (!isTagKey(body.tag)) return NextResponse.json({ error: "เลือกป้ายก่อน" }, { status: 400 });
  } else if (action === "assign") {
    if (body.user_id !== null && !isUuid(body.user_id)) return NextResponse.json({ error: "ผู้ใช้ไม่ถูกต้อง" }, { status: 400 });
    if (body.user_id) {
      const { data: u } = await admin.from("user_profiles").select("display_name, email, active").eq("id", body.user_id).maybeSingle();
      const p = u as { display_name?: string | null; email?: string | null; active?: boolean | null } | null;
      if (!p) return NextResponse.json({ error: "ไม่พบผู้ใช้นี้" }, { status: 400 });
      if (p.active === false) return NextResponse.json({ error: "บัญชีนี้ปิดใช้งานแล้ว เลือกคนอื่น" }, { status: 400 });
      assignName = p.display_name || p.email || null;
    }
  } else if (body.status !== "open" && body.status !== "done") {
    return NextResponse.json({ error: "สถานะไม่ถูกต้อง" }, { status: 400 });
  }

  const { data, error } = await admin.from("chat_conversations").select("id, customer_name, channel, tags, assigned_to, assigned_name, status").in("id", ids);
  if (error) return NextResponse.json({ error: "โหลดห้องไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  const rows = (data ?? []) as Row[];
  const at = new Date().toISOString();
  const prev: Prev[] = [];
  const audits: Parameters<typeof writeAuditMany>[1] = [];
  const actor = await requestActor(supabaseFromRequest(request));

  for (const r of rows) {
    let patch: Record<string, unknown> | null = null;
    let change: { field: string; label: string; old: unknown; new: unknown } | null = null;
    if (action === "tag_add" || action === "tag_remove") {
      const before = r.tags ?? [];
      const next = applyTagOp(before, action === "tag_add" ? { add: [body.tag as string] } : { remove: [body.tag as string] });
      if (JSON.stringify(next) === JSON.stringify(before)) continue;
      patch = { tags: next }; prev.push({ id: r.id, tags: before });
      change = { field: "tags", label: "ป้าย", old: before.join(", ") || "—", new: next.join(", ") || "—" };
    } else if (action === "assign") {
      const uid = (body.user_id as string | null) ?? null;
      if (r.assigned_to === uid) continue;
      patch = { assigned_to: uid, assigned_name: assignName }; prev.push({ id: r.id, assigned_to: r.assigned_to, assigned_name: r.assigned_name });
      change = { field: "assigned_name", label: "คนรับผิดชอบ", old: r.assigned_name ?? "—", new: assignName ?? "—" };
    } else {
      const st = body.status as "open" | "done";
      if (r.status === st) continue;
      patch = { status: st }; prev.push({ id: r.id, status: r.status });
      change = { field: "status", label: "สถานะห้อง", old: r.status, new: st };
    }
    await admin.from("chat_conversations").update({ ...patch, updated_at: at }).eq("id", r.id);
    audits.push({
      action: `chat.bulk_${action}`, entityType: "chat_conversation", entityId: r.id, actorId: actor.id, actorName: actor.name,
      metadata: { name: r.customer_name ?? "ลูกค้า", channel: r.channel, changes: [change] },
    });
  }
  if (audits.length) await writeAuditMany(admin, audits);
  return NextResponse.json({ ok: true, changed: prev.length, prev, error: null });
}
