/**
 * ที่มาของเงินเข้า-ออก (กระแสเงินสด › ตั้งค่า) — lib/cashflow-sources
 *   GET                                                        → { map, requests } (cashflow.view)
 *   POST { action:"set", sourceId, dir:"in"|"out"|"off"|null, confirmed? } → เลือก/ยืนยัน/ล้างค่า (cashflow.manage · audit cashflow.source_set)
 *   POST { action:"setMany", items:[{ sourceId, dir, confirmed? }] } → บันทึกหลายแหล่งทีเดียว (ปุ่ม "บันทึก" ของหน้าตั้งค่า · cashflow.manage · audit cashflow.source_set_many ครั้งเดียว)
 *   POST { action:"request", name, dir, note }                 → ขอเพิ่มที่มาของเงิน (cashflow.view · audit cashflow.source_request)
 *   POST { action:"cancelRequest" | "restoreRequest", id }     → ยกเลิก/เอาคืนคำขอ (cashflow.view)
 * เก็บที่ china_app_settings skey cashflow_source_map / cashflow_source_requests — ไม่มีตารางใหม่
 * dir:null = กลับเป็น "ยังไม่เคยเลือก" (ใช้ตอนกดย้อนกลับจากแจ้งผล)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import {
  BASE_SOURCES, CHOICE_LABEL, SOURCE_MAP_KEY, SOURCE_REQUESTS_KEY, cleanSourceMap, cleanSourceRequests,
  type SourceChoice, type SourceMapEntry, type SourceRequest,
} from "@/lib/cashflow-sources";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;

async function readKey(admin: Admin, skey: string): Promise<unknown> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", skey).maybeSingle();
  return (data as { sval?: unknown } | null)?.sval;
}
async function writeKey(admin: Admin, skey: string, sval: unknown): Promise<boolean> {
  const { error } = await admin.from("china_app_settings")
    .upsert({ skey, sval, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  return !error;
}
async function actorName(request: NextRequest): Promise<string | null> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user?.email ?? null; }
  catch { return null; }
}

/** รหัสแหล่งที่รับ: แหล่งในทะเบียน หรือก้อนร้านค้า shop_orders:<uuid> */
const validSourceId = (id: string) =>
  BASE_SOURCES.some((d) => d.id === id) || /^shop_orders:[0-9a-f-]{36}$/i.test(id);

const choiceText = (e: SourceMapEntry | undefined) =>
  !e ? "ยังไม่เลือก" : `${CHOICE_LABEL[e.dir]}${e.confirmed ? " (ยืนยันผิดทิศ)" : ""}`;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [map, reqs] = await Promise.all([readKey(admin, SOURCE_MAP_KEY), readKey(admin, SOURCE_REQUESTS_KEY)]);
  return NextResponse.json({ data: { map: cleanSourceMap(map), requests: cleanSourceRequests(reqs).filter((r) => r.status === "pending") }, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  // ต้องล็อกอิน + ดูกระแสเงินสดได้ก่อนอ่านคำสั่งใด ๆ (เปลี่ยนที่มาเช็ก cashflow.manage เพิ่มด้านล่าง)
  const deniedView = await guardApi(request, "cashflow.view"); if (deniedView) return deniedView;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const action = String(body.action ?? "");
  const admin = supabaseAdmin();

  if (action === "set") {
    const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
    const sourceId = String(body.sourceId ?? "");
    if (!validSourceId(sourceId)) return NextResponse.json({ error: "ไม่รู้จักที่มาของเงินนี้" }, { status: 400 });
    const dir = body.dir === null ? null : body.dir;
    if (dir !== null && dir !== "in" && dir !== "out" && dir !== "off") return NextResponse.json({ error: "เลือกได้แค่ เข้า / ออก / ไม่นับ" }, { status: 400 });

    const map = cleanSourceMap(await readKey(admin, SOURCE_MAP_KEY));
    const before = map[sourceId];
    const by = await actorName(request);
    if (dir === null) delete map[sourceId];
    else map[sourceId] = { dir: dir as SourceChoice, confirmed: body.confirmed === true, by, at: new Date().toISOString() };
    if (!(await writeKey(admin, SOURCE_MAP_KEY, map))) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });

    await writeAuditFor(request, admin, {
      action: "cashflow.source_set", entityType: "cashflow_source_map", entityId: null,
      metadata: {
        sourceId,
        changes: auditDiff({ [sourceId]: choiceText(before) }, { [sourceId]: choiceText(map[sourceId]) }),
        before: before ?? null, after: map[sourceId] ?? null,
      },
    });
    return NextResponse.json({ data: { map, previous: before ?? null }, error: null });
  }

  if (action === "setMany") {
    const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
    const raw = Array.isArray(body.items) ? body.items as Record<string, unknown>[] : [];
    if (!raw.length || raw.length > 100) return NextResponse.json({ error: "ไม่มีรายการให้บันทึก" }, { status: 400 });
    const items: { sourceId: string; dir: SourceChoice | null; confirmed: boolean }[] = [];
    for (const it of raw) {
      const sourceId = String(it?.sourceId ?? "");
      if (!validSourceId(sourceId)) return NextResponse.json({ error: "ไม่รู้จักที่มาของเงินนี้" }, { status: 400 });
      const dir = it?.dir === null || it?.dir === undefined ? null : it.dir;
      if (dir !== null && dir !== "in" && dir !== "out" && dir !== "off") return NextResponse.json({ error: "เลือกได้แค่ เข้า / ออก / ไม่นับ" }, { status: 400 });
      items.push({ sourceId, dir: dir as SourceChoice | null, confirmed: it?.confirmed === true });
    }
    const map = cleanSourceMap(await readKey(admin, SOURCE_MAP_KEY));
    const by = await actorName(request);
    const at = new Date().toISOString();
    const beforeText: Record<string, string> = {}; const afterText: Record<string, string> = {};
    const before: Record<string, SourceMapEntry | null> = {};
    for (const it of items) {
      before[it.sourceId] = map[it.sourceId] ?? null;
      beforeText[it.sourceId] = choiceText(map[it.sourceId]);
      if (it.dir === null) delete map[it.sourceId];
      else map[it.sourceId] = { dir: it.dir, confirmed: it.confirmed, by, at };
      afterText[it.sourceId] = choiceText(map[it.sourceId]);
    }
    if (!(await writeKey(admin, SOURCE_MAP_KEY, map))) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
    await writeAuditFor(request, admin, {
      action: "cashflow.source_set_many", entityType: "cashflow_source_map", entityId: null,
      metadata: { count: items.length, changes: auditDiff(beforeText, afterText), before },
    });
    return NextResponse.json({ data: { map, previous: before }, error: null });
  }

  if (action === "request" || action === "cancelRequest" || action === "restoreRequest") {
    const reqs = cleanSourceRequests(await readKey(admin, SOURCE_REQUESTS_KEY));
    let changed: SourceRequest | undefined;
    let before: SourceRequest | undefined;

    if (action === "request") {
      const name = String(body.name ?? "").trim();
      if (!name) return NextResponse.json({ error: "ใส่ชื่อที่มาของเงินก่อน" }, { status: 400 });
      changed = {
        id: `rq_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        name: name.slice(0, 200), dir: body.dir === "in" ? "in" : "out", note: String(body.note ?? "").trim().slice(0, 1000),
        by: await actorName(request), at: new Date().toISOString(), status: "pending",
      };
      reqs.push(changed);
    } else {
      const r = reqs.find((x) => x.id === String(body.id ?? ""));
      if (!r) return NextResponse.json({ error: "ไม่พบคำขอนี้" }, { status: 404 });
      before = { ...r };
      r.status = action === "cancelRequest" ? "cancelled" : "pending";
      changed = r;
    }
    if (!(await writeKey(admin, SOURCE_REQUESTS_KEY, reqs))) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
    await writeAuditFor(request, admin, {
      action: `cashflow.source_${action === "request" ? "request" : action === "cancelRequest" ? "request_cancel" : "request_restore"}`,
      entityType: "cashflow_source_requests", entityId: null,
      metadata: { request: changed, ...(before ? { changes: auditDiff({ status: before.status }, { status: changed.status }) } : {}) },
    });
    return NextResponse.json({ data: { request: changed, requests: reqs.filter((x) => x.status === "pending") }, error: null });
  }

  return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
}
