/**
 * ความพร้อมสินค้าของงาน — ฝั่ง server (ตัวคำนวณจริง = lib/task-readiness ตัวเดียวกับหน้าเว็บ)
 *  • loadReadinessParents  = ข้อมูล Parent/SKU ของงาน (ใช้ร่วมกับปุ่ม "ตรวจเร็ว" /api/creative-tasks/[id]/quick-check)
 *  • computeTaskReadiness  = ผ่านกี่ข้อ/ทั้งหมด ตามข้อเช็กของประเภทงาน — ไม่นับข้อ "ลงครบทุก Platform" (ต้องดึงสถานะร้าน)
 *    ลิ้นชักงานนับข้อลงร้านด้วยแล้วบันทึกทับเองตอนเปิดงาน (POST /api/creative-tasks/[id]/readiness)
 *  • fillMissingReadiness  = เติมผลให้งานที่ยังไม่เคยเช็ก ทีละไม่กี่งาน (เรียกเบื้องหลังจากรายการงาน)
 * ผลเก็บที่ erp_creative_tasks.readiness_done / readiness_total / readiness_at → แถบบนการ์ดบอร์ดงาน (เจ้าของเลือก 2026-11-22)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { loadTaskImages } from "@/lib/task-images-server";
import { plainColor, withSharedImages } from "@/lib/product-listing-checks";
import { memoTtl } from "@/lib/server-memo";
import { cleanReadinessRules, matchTaskSkuCodes, readinessKeysFor, readinessModeFor, readinessSummary, taskReadiness, READINESS_RULES_KEY, type ReadinessKey, type ReadinessParent, type ReadinessScope, type ReadinessSkips } from "@/lib/task-readiness";

type Db = ReturnType<typeof supabaseAdmin>;
const num = (v: unknown): number | null => { const n = Number(v); return v == null || v === "" || !Number.isFinite(n) ? null : n; };
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

export type ReadinessParentsLoad = { ok: true; parents: ReadinessParent[] } | { ok: false; status: number; error: string };

export async function loadReadinessParents(admin: Db, taskId: string): Promise<ReadinessParentsLoad> {
  const r = await loadTaskImages(admin, taskId, {
    parentCols: ", introduction, description, english_description, size_length_cm, size_height_cm, size_thickness_cm, size_not_needed, custom_size, size_description_id, warranty, weight_g, category_id, platform_category_id",
    skuCols: ", color_platform_th, color_platform_en, list_price, fake_price",
  });
  if (!r.ok) return { ok: false, status: r.status, error: r.error };
  const [scopeOf, skips] = await Promise.all([
    loadReadinessScope(admin, taskId, r.data.parents).catch(() => null),   // พลาด = เช็กแบบสินค้าใหม่ (ไม่ทำให้หน้าล้ม)
    loadReadinessSkips(admin, taskId).catch(() => null),                   // พลาด = ไม่มีข้อข้าม
  ]);
  const pRow = new Map(r.parentRows.map((x) => [String(x.id), x]));
  const sRow = new Map(r.skuRows.map((x) => [String(x.id), x]));
  const parents: ReadinessParent[] = r.data.parents.map((p) => {
    const row = pRow.get(p.id) ?? {};
    const l = num(row.size_length_cm), h = num(row.size_height_cm), t = num(row.size_thickness_cm);
    return {
      id: p.id, code: p.code, name: p.name,
      introduction: str(row.introduction), description: str(row.description), english_description: str(row.english_description),
      size: l || h || t ? { length: l, height: h, thickness: t } : null,
      size_not_needed: row.size_not_needed === true, custom_size: str(row.custom_size),
      size_description_id: row.size_description_id != null ? String(row.size_description_id) : null,
      warranty: str(row.warranty), weight_g: num(row.weight_g), category_id: row.category_id != null ? String(row.category_id) : null,
      platform_category_id: row.platform_category_id != null ? String(row.platform_category_id) : null,
      ...(scopeOf?.get(p.id) ? { scope: scopeOf.get(p.id) } : {}),
      ...(skips ? { skips } : {}),
      parent_images: p.images.length, description_images: p.description.length, thumbs: p.images.slice(0, 6).map((x) => x.key),
      skus: withSharedImages(p.skus.map((s) => {
        const sr = sRow.get(s.id) ?? {};
        return {
          code: s.code,
          color_th: str(sr.color_th) ?? (plainColor(str(sr.color_platform_th)) || null),
          color_en: str(sr.color_platform_en),
          list_price: num(sr.list_price), fake_price: num(sr.fake_price),
          images: s.images.length,
        };
      })),
    };
  });
  return { ok: true, parents };
}

/** ข้อที่กดข้ามในงานนี้ (ยังไม่ยกเลิก) — ไม่มี = null */
export async function loadReadinessSkips(admin: Db, taskId: string): Promise<ReadinessSkips | null> {
  const { data, error } = await admin.from("erp_task_readiness_skips").select("item_key, skipped_by_name, created_at").eq("task_id", taskId).is("deleted_at", null);
  if (error) throw error;
  const rows = (data ?? []) as { item_key: string; skipped_by_name: string | null; created_at: string }[];
  if (!rows.length) return null;
  const out: ReadinessSkips = {};
  for (const x of rows) out[x.item_key as ReadinessKey] = { by: x.skipped_by_name, at: x.created_at };
  return out;
}

const UPD_KEYS = new Set(["upd_parent_img", "upd_sku_img", "upd_desc"]);
const DESC_FIELDS = ["description", "english_description", "introduction", "introduction_en"];
const normCode = (s: unknown) => String(s ?? "").toUpperCase().replace(/\s+/g, "");

/**
 * วิธีเช็ก + SKU ของงาน + ผลประวัติเวอร์ชัน ต่อ Parent (เจ้าของสั่ง 2026-12-10)
 *  • สินค้าใหม่ที่ไม่ได้ติ๊กข้อ "อัปเดตแล้ว" = คืน null (ไม่เพิ่มงานให้ฐานข้อมูล)
 *  • ประวัติเวอร์ชันโหลดเฉพาะงานที่มีข้อ "อัปเดตแล้ว" (entity_field_history หลังวันเปิดงาน)
 */
async function loadReadinessScope(admin: Db, taskId: string, parents: { id: string; skus: { id: string; code: string | null }[] }[]): Promise<Map<string, ReadinessScope> | null> {
  if (!parents.length) return null;
  const [tRes, rules] = await Promise.all([
    admin.from("erp_creative_tasks").select("task_type, title, created_at").eq("id", taskId).maybeSingle(),
    memoTtl("task-readiness-rules", 30_000, () => loadReadinessRules(admin)),   // งานวนหลายงานติดกัน (เติมผล/แจ้งเตือน) ถามครั้งเดียว · ตั้งค่าแล้วมีผลภายใน 30 วิ
  ]);
  const task = tRes.data as { task_type: string | null; title: string | null; created_at: string | null } | null;
  if (!task) return null;
  const mode = readinessModeFor(rules, task.task_type);
  const needHistory = readinessKeysFor(rules, task.task_type).some((k) => UPD_KEYS.has(k));
  if ((mode === "new" || mode === "none") && !needHistory) return null;

  const { data: picked } = await admin.from("erp_creative_task_skus").select("sku:skus_v2!sku_id(code)").eq("task_id", taskId);
  const pickedCodes = ((picked ?? []) as { sku: { code: string | null } | { code: string | null }[] | null }[])
    .map((x) => (Array.isArray(x.sku) ? x.sku[0] : x.sku)?.code ?? "").filter(Boolean);
  const allCodes = parents.flatMap((p) => p.skus.map((s) => s.code ?? ""));
  const m = matchTaskSkuCodes(allCodes, pickedCodes, task.title);
  const targetSet = new Set(m.codes);

  type HistRow = { entity_type: string; entity_id: string; field_key: string; kind: string };
  let hist: HistRow[] | null = null;
  if (needHistory) {
    const ids = [...parents.map((p) => p.id), ...parents.flatMap((p) => p.skus.map((s) => s.id))];
    let q = admin.from("entity_field_history").select("entity_type, entity_id, field_key, kind").in("entity_id", ids)
      .in("kind", ["image", "field"]).in("field_key", ["gallery", "description_images", ...DESC_FIELDS]).limit(2000);
    if (task.created_at) q = q.gte("changed_at", task.created_at);
    const { data, error } = await q;
    if (error) throw error;
    const adds = await loadImageAdds(admin, parents.map((p) => p.id), parents.flatMap((p) => p.skus.map((s) => s.id)), task.created_at);
    // รูป = kind image (gallery / description_images) · รายละเอียด = kind field ช่องข้อความ
    hist = [...((data ?? []) as unknown as HistRow[]).filter((h) => (h.kind === "image" ? h.field_key !== "" : DESC_FIELDS.includes(h.field_key))),
      // ประวัติเก็บเฉพาะ "รูปเก่าที่ถูกเอาออก" → ใส่รูปเพิ่มเฉย ๆ ไม่มีแถว จึงดูรูปที่ใส่หลังเปิดงานด้วย (เจ้าของแจ้ง 2027-01-01 · TTM133)
      ...adds.map((a) => ({ entity_type: "", entity_id: a.entity_id, field_key: "gallery", kind: "image" }))];
  }
  const out = new Map<string, ReadinessScope>();
  for (const p of parents) {
    const mine = hist?.filter((h) => h.entity_id === p.id) ?? [];
    const skuById = new Map(p.skus.map((s) => [s.id, normCode(s.code)]));
    out.set(p.id, {
      mode, source: m.source, since: task.created_at,
      targets: p.skus.map((s) => normCode(s.code)).filter((c) => targetSet.has(c)),
      ...(hist ? { history: {
        parentImg: mine.some((h) => h.kind === "image"),
        desc: mine.some((h) => h.kind === "field" && DESC_FIELDS.includes(h.field_key)),
        skuImg: [...new Set(hist.filter((h) => h.kind === "image" && skuById.has(h.entity_id)).map((h) => skuById.get(h.entity_id)!))],
      } } : {}),
    });
  }
  return out;
}

/** รูปที่ใส่เพิ่มในสินค้า/SKU หลังเวลา since (แกลเลอรี + รูปที่ผูกจากคลัง รวมรูป Description) */
export async function loadImageAdds(admin: Db, parentIds: string[], skuIds: string[], since: string | null): Promise<{ entity_id: string; at: string }[]> {
  const ids = [...parentIds, ...skuIds];
  if (!ids.length || !since) return [];
  const [a, u] = await Promise.all([
    admin.from("erp_playground_attachments").select("entity_id, content_type, created_at").in("entity_type", ["parent_skus_v2", "skus_v2"]).in("entity_id", ids).gte("created_at", since).order("created_at", { ascending: false }).limit(1000),
    admin.from("asset_usages").select("record_id, created_at").in("module", ["parent_sku", "product_sku", "parent_sku_description"]).in("record_id", ids).gte("created_at", since).order("created_at", { ascending: false }).limit(1000),
  ]);
  if (a.error || u.error) throw a.error ?? u.error;
  return [
    ...((a.data ?? []) as { entity_id: string; content_type: string | null; created_at: string }[]).filter((x) => !x.content_type || x.content_type.startsWith("image/")).map((x) => ({ entity_id: x.entity_id, at: x.created_at })),
    ...((u.data ?? []) as { record_id: string; created_at: string }[]).map((x) => ({ entity_id: x.record_id, at: x.created_at })),
  ];
}

/** ข้อเช็กที่ตั้งไว้ต่อประเภทงาน (ui_config) — ใช้ร่วมกับประตู Claude/Codex (get_task_readiness) */
export async function loadReadinessRules(admin: Db) {
  const { data } = await admin.from("ui_config").select("value").eq("key", READINESS_RULES_KEY).maybeSingle();
  return cleanReadinessRules((data as { value?: unknown } | null)?.value ?? null);
}

/** ผ่าน/ทั้งหมด (ไม่นับข้อลงร้าน) · งานยังไม่ผูกสินค้า = null */
export async function computeTaskReadiness(admin: Db, task: { id: string; task_type: string | null }, rules?: Awaited<ReturnType<typeof loadReadinessRules>>): Promise<{ done: number; total: number } | null> {
  const r = await loadReadinessParents(admin, task.id);
  if (!r.ok || !r.parents.length) return null;
  const keys = readinessKeysFor(rules ?? await loadReadinessRules(admin), task.task_type).filter((k) => k !== "platform");
  if (!keys.length) return null;   // ประเภทที่ไม่เช็กความพร้อม (งานอื่น ๆ) = ไม่มีคะแนน ไม่มีป้าย ไม่ย้ายอัตโนมัติ
  const s = readinessSummary(taskReadiness(r.parents, keys, {}));
  return { done: s.done, total: s.total };
}

export async function saveTaskReadiness(admin: Db, taskId: string, v: { done: number; total: number } | null): Promise<void> {
  await admin.from("erp_creative_tasks").update({ readiness_done: v?.done ?? null, readiness_total: v?.total ?? null, readiness_at: new Date().toISOString() }).eq("id", taskId);
}

/** เติมผลให้งานที่ยังไม่ปิดและยังไม่เคยเช็ก (ทีละ limit งาน) — คืนจำนวนที่ทำ */
export async function fillMissingReadiness(admin: Db, limit = 8): Promise<number> {
  const { data: term } = await admin.from("erp_creative_statuses").select("key").eq("is_terminal", true);
  const closed = ((term ?? []) as { key: string }[]).map((x) => x.key);
  const q = admin.from("erp_creative_tasks").select("id, task_type, status").eq("is_active", true).is("readiness_at", null).order("updated_at", { ascending: false }).limit(limit * 3);
  const { data } = await q;
  const rows = ((data ?? []) as { id: string; task_type: string | null; status: string }[]).filter((x) => !closed.includes(x.status)).slice(0, limit);
  if (!rows.length) return 0;
  const rules = await loadReadinessRules(admin);
  for (const row of rows) {
    try { await saveTaskReadiness(admin, row.id, await computeTaskReadiness(admin, row, rules)); } catch { /* ข้ามงานที่โหลดไม่ได้ รอบหน้าค่อยลองใหม่ */ }
  }
  return rows.length;
}
