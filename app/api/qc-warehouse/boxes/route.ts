/**
 * โหมด "จัดการสถานะปัจจุบัน" โกดัง QC — ร่างนับ/สถานะต่อกล่อง (เจ้าของเลือก 2026-12-20 · เฟส 1)
 *   กล่อง = erp_wh_boxes ในกองกล่องในโซน QC (ของกลางคลัง 3D) · ร่าง/สถานะ = qc_box_counts
 *   GET  (qc.view)  → { counts: QcBoxCount[] }  ร่าง/ผลนับทุกกล่องที่ยังไม่ลบ
 *   POST (qc.move)  { action, ... }
 *     save        { rows:[{ box_id, label?, label_en?, lines? }] }  → บันทึกร่าง (หลายกล่องพร้อมกัน = ย้ายของ/รวมกล่อง)
 *                   กล่องที่ยืนยันแล้วแต่รายการเปลี่ยน → กลับเป็นร่าง (ของในกล่องจริงยังเป็นค่าที่ยืนยันล่าสุด จนกว่าจะยืนยันใหม่)
 *     confirm     { box_id }  → ของในร่าง (ไม่รวม "ขายก่อน QC") เขียนลงกล่องจริง · จดของเดิมไว้ใน prev_contents
 *     unconfirm   { box_id }  → คืนของในกล่องจริงเป็นค่าก่อนยืนยัน · กลับเป็นร่าง
 *     create_box  { stack_id?, label?, label_en? } → กล่องใหม่บนสุดของกอง (ไม่ส่งกอง = กองแรกในโซน QC · ไม่มีกอง = สร้างกองให้)
 *     add_stack   { label? }  → กองกล่องใหม่ในโซน QC (ย้ายตำแหน่งได้ที่คลัง 3D)
 *     delete_box  { box_id }  → ลบลงถังขยะ (deleted_at · กองยุบ) + ร่างของกล่องนั้น · ย้อนได้ด้วย restore_box
 *     restore_box { box_id }  → คืนกล่อง (วางบนสุดของที่เดิม) + ร่าง
 *   เฟส 1: ไม่แตะชั้น QC เดิม (qc_warehouse_items) และไม่แตะสต็อก — ผูกทีหลังตอนคุยเรื่องของเข้า/ออก QC
 *   แก้ได้เฉพาะกล่องที่อยู่ในโซน QC · ทุกการเปลี่ยนลงประวัติ (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditMany, auditDiff, type AuditEntry } from "@/lib/audit";
import { cleanBoxFields, cleanBoxLines, isUuid } from "@/lib/warehouse-layout";
import { BoxBad, BOXES_TABLE, checkPlace, topLayer, compact, placeOf } from "@/lib/warehouse-boxes-server";
import { cleanQcLines, linesToBoxContents, type QcBoxCount } from "@/lib/qc-box-count";
import { qcZoneRects, boxInQcZone, qcStacks, createQcStack } from "@/lib/qc-box-count-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = Record<string, unknown>;
const T = "qc_box_counts";
const COLS = "id, box_id, label, label_en, lines, state, confirmed_at, confirmed_by_name, updated_at, updated_by_name";
const BOX_COLS = "id, code, floor_id, stack_id, rack_id, level, bin, layer, w_cm, d_cm, h_cm, size_name, color, contents, note, deleted_at";

const toCount = (r: Row): QcBoxCount => ({
  id: String(r.id), box_id: String(r.box_id), label: String(r.label ?? ""), label_en: (r.label_en as string) ?? null,
  lines: cleanQcLines(r.lines), state: r.state === "confirmed" ? "confirmed" : "draft",
  confirmed_at: (r.confirmed_at as string) ?? null, confirmed_by_name: (r.confirmed_by_name as string) ?? null,
  updated_at: String(r.updated_at ?? ""), updated_by_name: (r.updated_by_name as string) ?? null,
});
const cleanLabel = (v: unknown, max = 60) => String(v ?? "").trim().slice(0, max);

async function actor(request: NextRequest): Promise<{ id: string | null; name: string | null }> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return { id: user?.id ?? null, name: user?.email ?? null }; }
  catch { return { id: null, name: null }; }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const { data, error } = await admin.from(T).select(COLS).is("deleted_at", null).order("updated_at", { ascending: false }).limit(5000);
  if (error) return NextResponse.json({ error: "โหลดข้อมูลกล่องไม่ได้ ลองใหม่อีกครั้ง" }, { status: 500 });
  return NextResponse.json({ error: null, counts: ((data ?? []) as Row[]).map(toCount) });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.move"); if (denied) return denied;
  let body: Row;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const who = await actor(request);
  const audits: AuditEntry[] = [];
  const now = () => new Date().toISOString();
  const rects = await qcZoneRects(admin);
  if (!rects.length) return NextResponse.json({ error: "ยังไม่ได้ตั้งโซน QC ในคลัง 3D — ไปตั้งที่คลัง 3D → จัดผัง → ถังสีปูพื้น → \"เป็นโซนของแผนก\"" }, { status: 409 });

  /** กล่องที่แก้ได้: มีอยู่ + อยู่ในโซน QC */
  const qcBox = async (id: unknown, allowDeleted = false): Promise<Row> => {
    if (!isUuid(id)) throw new BoxBad("ไม่พบกล่อง");
    const { data } = await admin.from(BOXES_TABLE).select(BOX_COLS).eq("id", id).maybeSingle();
    if (!data) throw new BoxBad("ไม่พบกล่อง (อาจถูกลบไปแล้ว)", 404);
    if (data.deleted_at && !allowDeleted) throw new BoxBad("กล่องนี้อยู่ในถังขยะ — คืนก่อนแล้วค่อยแก้", 409);
    if (!(await boxInQcZone(admin, data as Row, rects))) throw new BoxBad("กล่องนี้ไม่ได้อยู่ในโซน QC — แก้ที่คลัง 3D", 403);
    return data as Row;
  };
  const countOf = async (boxId: string): Promise<Row | null> => {
    const { data } = await admin.from(T).select("*").eq("box_id", boxId).maybeSingle();
    return (data as Row) ?? null;
  };
  const boxLabel = (b: Row, c?: Row | null) => `กล่อง ${b.code}${c?.label ? ` · ${c.label}` : ""}`;

  try {
    switch (body.action) {
      case "save": {
        const rows = (Array.isArray(body.rows) ? body.rows : []) as Row[];
        if (!rows.length || rows.length > 20) throw new BoxBad("ไม่มีรายการที่จะบันทึก");
        const out: QcBoxCount[] = [];
        for (const r of rows) {
          const box = await qcBox(r.box_id);
          const before = await countOf(String(box.id));
          const next: Row = {};
          if ("label" in r) next.label = cleanLabel(r.label);
          if ("label_en" in r) next.label_en = cleanLabel(r.label_en) || null;
          if ("lines" in r) next.lines = cleanQcLines(r.lines);
          const prev = before ? { label: before.label ?? "", label_en: before.label_en ?? null, lines: cleanQcLines(before.lines) } : { label: "", label_en: null, lines: [] };
          const changes = auditDiff(prev as Row, next);
          if (!changes.length && before) { out.push(toCount(before)); continue; }
          const linesChanged = "lines" in next && JSON.stringify(next.lines) !== JSON.stringify(prev.lines);
          const patch: Row = { ...next, updated_at: now(), updated_by_name: who.name, deleted_at: null };
          if (linesChanged && before?.state === "confirmed") patch.state = "draft";
          const res = before
            ? await admin.from(T).update(patch).eq("id", before.id).select(COLS).single()
            : await admin.from(T).insert({ box_id: box.id, ...patch }).select(COLS).single();
          if (res.error || !res.data) throw new BoxBad("บันทึกร่างไม่ได้ ลองใหม่อีกครั้ง", 500);
          audits.push({ action: before ? "update" : "create", entityType: "qc_box_count", entityId: String(res.data.id), actorId: who.id, actorName: who.name, metadata: { label: boxLabel(box, res.data as Row), box_id: box.id, changes, ...(patch.state === "draft" ? { back_to_draft: true } : {}) } });
          out.push(toCount(res.data as Row));
        }
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, counts: out });
      }

      case "confirm": {
        const box = await qcBox(body.box_id);
        const c = await countOf(String(box.id));
        if (!c) throw new BoxBad("กล่องนี้ยังไม่ได้นับ — ใส่ของในกล่องก่อน");
        const lines = cleanQcLines(c.lines);
        const contents = cleanBoxLines(linesToBoxContents(lines));
        const oldContents = cleanBoxLines(box.contents);
        const t = now();
        const up = await admin.from(BOXES_TABLE).update({ contents, updated_at: t }).eq("id", box.id);
        if (up.error) throw new BoxBad("เขียนของลงกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
        const res = await admin.from(T).update({ state: "confirmed", prev_contents: oldContents, confirmed_at: t, confirmed_by: who.id, confirmed_by_name: who.name, updated_at: t, updated_by_name: who.name }).eq("id", c.id).select(COLS).single();
        if (res.error || !res.data) {
          await admin.from(BOXES_TABLE).update({ contents: oldContents }).eq("id", box.id);   // คืนของเดิม ไม่ให้ค้างครึ่งทาง
          throw new BoxBad("ยืนยันไม่ได้ ลองใหม่อีกครั้ง", 500);
        }
        audits.push({ action: "update", entityType: "wh_box", entityId: String(box.id), actorId: who.id, actorName: who.name, metadata: { label: boxLabel(box, c), via: "qc_box_confirm", changes: auditDiff({ contents: oldContents }, { contents }) } });
        audits.push({ action: "confirm", entityType: "qc_box_count", entityId: String(c.id), actorId: who.id, actorName: who.name, metadata: { label: boxLabel(box, c), box_id: box.id, lines } });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, count: toCount(res.data as Row) });
      }

      case "unconfirm": {
        const box = await qcBox(body.box_id);
        const c = await countOf(String(box.id));
        if (!c || c.state !== "confirmed") throw new BoxBad("กล่องนี้ยังไม่ได้ยืนยัน");
        const back = cleanBoxLines(c.prev_contents);
        const cur = cleanBoxLines(box.contents);
        const t = now();
        const up = await admin.from(BOXES_TABLE).update({ contents: back, updated_at: t }).eq("id", box.id);
        if (up.error) throw new BoxBad("คืนของในกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
        const res = await admin.from(T).update({ state: "draft", confirmed_at: null, confirmed_by: null, confirmed_by_name: null, updated_at: t, updated_by_name: who.name }).eq("id", c.id).select(COLS).single();
        if (res.error || !res.data) throw new BoxBad("ยกเลิกยืนยันไม่ได้ ลองใหม่อีกครั้ง", 500);
        audits.push({ action: "update", entityType: "wh_box", entityId: String(box.id), actorId: who.id, actorName: who.name, metadata: { label: boxLabel(box, c), via: "qc_box_unconfirm", changes: auditDiff({ contents: cur }, { contents: back }) } });
        audits.push({ action: "unconfirm", entityType: "qc_box_count", entityId: String(c.id), actorId: who.id, actorName: who.name, metadata: { label: boxLabel(box, c), box_id: box.id } });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, count: toCount(res.data as Row) });
      }

      case "add_stack": {
        const stacks = await qcStacks(admin, rects);
        const label = cleanLabel(body.label, 40) || `กอง QC ${stacks.length + 1}`;
        const st = await createQcStack(admin, label, rects);
        if (!st) throw new BoxBad("โซน QC ไม่มีที่ว่างวางกองใหม่แล้ว — ขยายโซนหรือจัดผังที่คลัง 3D", 409);
        audits.push({ action: "create", entityType: "wh_floor_item", entityId: st.id, actorId: who.id, actorName: who.name, metadata: { label, via: "qc_box_mode" } });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, stack_id: st.id });
      }

      case "create_box": {
        let stackId = isUuid(body.stack_id) ? String(body.stack_id) : null;
        const stacks = await qcStacks(admin, rects);
        if (stackId && !stacks.some((s) => s.id === stackId)) throw new BoxBad("กองนี้ไม่ได้อยู่ในโซน QC", 403);
        let newStack: string | null = null;
        if (!stackId) {
          stackId = (stacks[0]?.id as string) ?? null;
          if (!stackId) {
            const label = `กอง QC 1`;
            const st = await createQcStack(admin, label, rects);
            if (!st) throw new BoxBad("โซน QC ไม่มีที่ว่างวางกองกล่อง — จัดผังที่คลัง 3D", 409);
            stackId = newStack = st.id;
            audits.push({ action: "create", entityType: "wh_floor_item", entityId: st.id, actorId: who.id, actorName: who.name, metadata: { label, via: "qc_box_mode" } });
          }
        }
        const pl = await checkPlace(admin, { stack_id: stackId });
        const layer = await topLayer(admin, pl);
        const fields = cleanBoxFields({ size_name: "M", w_cm: 40, d_cm: 30, h_cm: 25, contents: [] });
        const { data: row, error } = await admin.from(BOXES_TABLE).insert({ ...pl, layer, ...fields }).select(BOX_COLS).single();
        if (error || !row) throw new BoxBad("สร้างกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
        const label = cleanLabel(body.label), label_en = cleanLabel(body.label_en) || null;
        const { data: c } = await admin.from(T).insert({ box_id: row.id, label, label_en, lines: [], updated_by_name: who.name }).select(COLS).single();
        audits.push({ action: "create", entityType: "wh_box", entityId: String(row.id), actorId: who.id, actorName: who.name, metadata: { label: boxLabel(row as Row, { label }), place: pl, layer, via: "qc_box_mode" } });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null, box_id: row.id, code: row.code, new_stack: newStack, count: c ? toCount(c as Row) : null });
      }

      case "delete_box": {
        const box = await qcBox(body.box_id);
        const t = now();
        const { error } = await admin.from(BOXES_TABLE).update({ deleted_at: t, updated_at: t }).eq("id", box.id);
        if (error) throw new BoxBad("ลบกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
        await compact(admin, placeOf(box));
        const c = await countOf(String(box.id));
        if (c) await admin.from(T).update({ deleted_at: t, updated_at: t }).eq("id", c.id);
        audits.push({ action: "delete", entityType: "wh_box", entityId: String(box.id), actorId: who.id, actorName: who.name, metadata: { label: boxLabel(box, c), soft: true, via: "qc_box_mode" } });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null });
      }

      case "restore_box": {
        const box = await qcBox(body.box_id, true);
        if (box.deleted_at) {
          const pl = await checkPlace(admin, box).catch(() => { throw new BoxBad("กองเดิมของกล่องนี้ถูกลบไปแล้ว คืนกองก่อนที่คลัง 3D", 409); });
          const layer = await topLayer(admin, pl);
          const { error } = await admin.from(BOXES_TABLE).update({ deleted_at: null, layer, updated_at: now() }).eq("id", box.id);
          if (error) throw new BoxBad("คืนกล่องไม่ได้ ลองใหม่อีกครั้ง", 500);
        }
        const c = await countOf(String(box.id));
        if (c?.deleted_at) await admin.from(T).update({ deleted_at: null, updated_at: now() }).eq("id", c.id);
        audits.push({ action: "restore", entityType: "wh_box", entityId: String(box.id), actorId: who.id, actorName: who.name, metadata: { label: boxLabel(box, c), via: "qc_box_mode" } });
        await writeAuditMany(admin, audits);
        return NextResponse.json({ error: null });
      }

      default:
        return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof BoxBad) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[qc-warehouse/boxes]", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
