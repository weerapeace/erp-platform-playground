/**
 * คลังไฟล์กลาง › ที่มา "Supabase" — ฝั่ง server เท่านั้น
 *   listBucketFiles   อ่านรายชื่อไฟล์สดจาก Supabase Storage (ไล่ทุกโฟลเดอร์) — ไม่ทำดัชนี (เจ้าของเลือก "อ่านสด" 2026-12-06)
 *   loadSbUsageMap    หาว่าเอกสารไหนชี้ไฟล์ไหน (ref `sb:<bucket>/<path>` ในตารางเอกสาร + ตารางทะเบียนไฟล์ของแต่ละ bucket)
 *   buildSbFiles      รวมสองอย่าง → รายการไฟล์พร้อม "ใช้ที่ไหน"
 * ตารางที่ชี้ไฟล์ = สำรวจทั้งฐานข้อมูล 2026-12-06 (ทุกคอลัมน์ text/jsonb ที่มี "sb:") → เพิ่มตารางใหม่ที่เก็บ ref ต้องเพิ่มที่ REF_SOURCES
 * ส่วนที่ไม่แตะฐานข้อมูลอยู่ lib/supabase-storage.ts
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import {
  extractSbRefs, fileNameOf, fromTrashPath, isTrashPath, refsKnown, sbFileKind, topFolder,
  type SbFile, type SbUsage,
} from "@/lib/supabase-storage";

type Admin = ReturnType<typeof supabaseAdmin>;

export type RawObject = { path: string; size: number; mime: string | null; created_at: string | null };

const MAX_FOLDERS = 400;   // กันวนไม่รู้จบ — ตอนนี้ทั้งระบบมีไม่ถึง 60 โฟลเดอร์

/** ไล่รายชื่อไฟล์ทั้ง bucket (โฟลเดอร์ซ้อนกี่ชั้นก็ได้) · ไฟล์ placeholder ของ Supabase (.emptyFolderPlaceholder) ข้าม */
export async function listBucketFiles(admin: Admin, bucket: string): Promise<{ files: RawObject[]; truncated: boolean }> {
  const files: RawObject[] = [];
  const queue: string[] = [""];
  let folders = 0;
  while (queue.length && folders < MAX_FOLDERS) {
    const batch = queue.splice(0, 8);
    folders += batch.length;
    const results = await Promise.all(batch.map(async (dir) => {
      const out: { name: string; id: string | null; metadata: Record<string, unknown> | null; created_at: string | null }[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await admin.storage.from(bucket).list(dir, { limit: 1000, offset, sortBy: { column: "name", order: "asc" } });
        if (error) throw new Error(`${bucket}/${dir}: ${error.message}`);
        out.push(...((data ?? []) as typeof out));
        if (!data || data.length < 1000) break;
      }
      return { dir, items: out };
    }));
    for (const { dir, items } of results) {
      for (const it of items) {
        const path = dir ? `${dir}/${it.name}` : it.name;
        if (!it.id) { queue.push(path); continue; }   // ไม่มี id = โฟลเดอร์
        if (it.name === ".emptyFolderPlaceholder") continue;
        const meta = it.metadata ?? {};
        files.push({ path, size: Number(meta.size) || 0, mime: (meta.mimetype as string | undefined) ?? null, created_at: it.created_at ?? null });
      }
    }
  }
  return { files, truncated: queue.length > 0 };
}

type UsageMap = Map<string, SbUsage[]>;   // key = `${bucket}/${path}`

function add(map: UsageMap, bucket: string, path: string, u: SbUsage) {
  const k = `${bucket}/${path}`;
  const list = map.get(k) ?? [];
  if (!list.some((x) => x.label === u.label)) list.push(u);
  map.set(k, list);
}

const shortId = (id: unknown) => String(id ?? "").slice(0, 8);

/** ตารางเอกสารที่เก็บ ref แบบ sb:<bucket>/<path> (คอลัมน์ text หรือ jsonb) */
const REF_SOURCES: { table: string; cols: string[]; select: string; label: (r: Record<string, unknown>) => string; href: (r: Record<string, unknown>) => string | null }[] = [
  { table: "purchase_delivery_bills", cols: ["r2_key", "raw"], select: "id,bill_no,tracking_no",
    label: (r) => `ใบส่งของ/บิล ${r.bill_no || r.tracking_no || shortId(r.id)}`, href: () => "/master/goods-receipts" },
  { table: "goods_receipts_v2", cols: ["bill_doc_r2_key", "receipt_doc_r2_key"], select: "id,gr_no",
    label: (r) => `ใบรับของ ${r.gr_no || shortId(r.id)}`, href: () => "/master/goods-receipts" },
  { table: "china_transfers", cols: ["attachments", "tx_slips"], select: "id,transfer_no,ref_no",
    label: (r) => `โอนเงินจีน ${r.transfer_no || r.ref_no || shortId(r.id)}`, href: () => "/app/china-pay" },
  { table: "china_bills", cols: ["attachments", "slips", "wechat_image", "bill_image"], select: "id,bill_date",
    label: (r) => `บิลจีน ${r.bill_date ? String(r.bill_date).slice(0, 10) : shortId(r.id)}`, href: () => "/app/china-pay" },
  { table: "after_sales_cases", cols: ["images", "evidence"], select: "id,order_no",
    label: (r) => `งานหลังขาย ${r.order_no || shortId(r.id)}`, href: () => "/order-ops/after-sales" },
  { table: "shop_plans", cols: ["data"], select: "id,name",
    label: (r) => `แผนร้าน ${r.name || shortId(r.id)}`, href: () => "/misc/shop-planner" },
  { table: "shop_plan_versions", cols: ["data"], select: "id,plan_id,version",
    label: (r) => `ประวัติแผนร้าน v${r.version ?? "?"}`, href: () => "/misc/shop-planner" },
  { table: "shop_planner_models", cols: ["model_ref"], select: "id,name",
    label: (r) => `คลังโมเดลจัดร้าน ${r.name || shortId(r.id)}`, href: () => "/misc/shop-planner" },
  { table: "work_log_sheets", cols: ["file_ref"], select: "id,mo_no,page_no",
    label: (r) => `ใบจดผลงาน ${r.mo_no || ""} หน้า ${r.page_no ?? "?"}`.replace("  ", " "), href: () => "/master/work-logs" },
];

async function fetchAll(admin: Admin, table: string, select: string, orFilter: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from(table).select(select).or(orFilter).range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as Record<string, unknown>[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** หาเอกสารที่ชี้ไฟล์ทุกตัว · พลาดตารางไหน = throw (ห้ามสรุปว่า "ไม่มีใครใช้" จากข้อมูลไม่ครบ) */
export async function loadSbUsageMap(admin: Admin): Promise<UsageMap> {
  const map: UsageMap = new Map();

  await Promise.all(REF_SOURCES.map(async (src) => {
    // jsonb/text → กรองแถวที่มีคำว่า sb: (cast เป็น text ผ่าน ::text ใน PostgREST ไม่ได้ → ใช้ ilike กับคอลัมน์ text, jsonb ใช้ cs ไม่ได้กับข้อความบางส่วน)
    // วิธีที่ใช้ได้ทั้งสองแบบ: ดึงคอลัมน์มาแล้วแกะเองใน JS (ตารางพวกนี้เล็ก — ใหญ่สุด ~ไม่กี่พันแถว) โดยกรอง not.is.null ก่อน
    const orFilter = src.cols.map((c) => `${c}.not.is.null`).join(",");
    const rows = await fetchAll(admin, src.table, `${src.select},${src.cols.join(",")}`, orFilter);
    for (const r of rows) {
      const refs = src.cols.flatMap((c) => extractSbRefs(r[c]));
      if (!refs.length) continue;
      const u = { label: src.label(r), href: src.href(r) };
      for (const ref of refs) add(map, ref.bucket, ref.path, u);
    }
  }));

  // ตารางทะเบียนไฟล์ของแต่ละ bucket (เก็บ path ตรง ๆ ไม่มีคำนำหน้า sb:)
  const [rec, inv, subs, slips] = await Promise.all([
    fetchAll(admin, "erp_record_files", "id,entity_type,entity_id,storage_path,file_name", "storage_path.not.is.null"),
    fetchAll(admin, "subscription_invoices", "id,subscription_id,file_path,file_name", "file_path.not.is.null"),
    fetchAll(admin, "subscriptions", "id,name", "id.not.is.null"),
    fetchAll(admin, "store_payments", "id,order_id,slip_path", "slip_path.not.is.null"),
  ]);
  const ENTITY_LABEL: Record<string, string> = { parent_skus_v2: "สินค้า Parent", skus_v2: "SKU", quotations: "ใบเสนอราคา", sales_orders: "ใบสั่งขาย", employees: "พนักงาน" };
  for (const r of rec) {
    add(map, "record-files", String(r.storage_path), { label: `ไฟล์แนบ${ENTITY_LABEL[String(r.entity_type)] ?? String(r.entity_type)} ${shortId(r.entity_id)}`, href: null });
  }
  const subName = new Map(subs.map((s) => [String(s.id), String(s.name ?? "")]));
  for (const r of inv) {
    add(map, "invoices", String(r.file_path), { label: `ใบแจ้งหนี้ ${subName.get(String(r.subscription_id)) || "ค่าบริการ"}`, href: "/subscriptions" });
  }
  for (const r of slips) {
    add(map, "payment-slips", String(r.slip_path), { label: `สลิปออเดอร์เว็บ ${shortId(r.order_id)}`, href: null });
  }
  return map;
}

/** ไฟล์ดิบ + แผนที่การใช้งาน → รายการไฟล์ที่หน้าเว็บใช้ */
export function buildSbFiles(bucket: string, raw: RawObject[], usage: UsageMap): SbFile[] {
  return raw.map((o) => {
    const trash = isTrashPath(o.path) ? fromTrashPath(o.path) : null;
    const logical = trash?.original ?? o.path;
    const known = refsKnown(bucket, logical);
    return {
      path: o.path,
      name: fileNameOf(o.path),
      size: o.size,
      mime: o.mime,
      created_at: o.created_at,
      kind: sbFileKind(o.path, o.mime),
      sub: topFolder(logical),
      usages: known ? (usage.get(`${bucket}/${o.path}`) ?? []) : null,
      ...(trash ? { trashed_at: new Date(trash.trashedAt).toISOString(), original_path: trash.original } : {}),
    };
  });
}
