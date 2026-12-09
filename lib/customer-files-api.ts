/**
 * 📥 ไฟล์จากลูกค้า — ตัวช่วยฝั่ง API (อ่านรายการอัลบั้มให้หน้าคลัง/หน้าใบสั่งขาย) · server เท่านั้น
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { r2ImageUrl } from "@/lib/r2-image";
import { albumTitle } from "@/lib/customer-files";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
const s = (v: unknown) => String(v ?? "").trim();
const one = (v: unknown): Rec | null => (Array.isArray(v) ? ((v[0] as Rec) ?? null) : v && typeof v === "object" ? (v as Rec) : null);

export type CustomerFileItemView = {
  id: string; asset_id: string | null; name: string; ext: string; size: number | null; status: string; storage: string | null;
  thumb: string | null; drive_url: string | null; trashed: boolean; sender_name: string | null; created_at: string;
  /** ประเภทรายการ (key CUSTOMER_ITEM_TYPES) · เลขที่ใบ — ใส่ตอนส่งจากหน้าระบบ (2026-12-09) */
  item_type: string | null; doc_no: string | null;
  /** ที่เก็บไฟล์ในคลัง (R2 key หรือ "drive:<id>") — ใช้ปุ่ม "เปิดใน Vector Editor" (lib/open-with) */
  r2_key: string | null;
};
export type CustomerFileAlbumView = {
  id: string; title: string; custom_title: string | null; partner: { id: string; name: string } | null; so: { id: string; order_no: string } | null;
  group: { id: string; name: string | null } | null; sender_name: string | null; message_text: string | null;
  started_at: string; last_at: string; deleted_at: string | null; items: CustomerFileItemView[];
};

/** รูปย่อ: R2 → /api/r2-image · Drive ("drive:<id>") → /api/drive/thumb (Drive ทำพรีวิว .ai/.psd/.pdf ให้เอง) */
export function thumbFor(key: string | null | undefined): string | null {
  const k = s(key);
  if (!k) return null;
  if (k.startsWith("drive:")) return `/api/drive/thumb?id=${encodeURIComponent(k.slice(6))}&w=400`;
  return r2ImageUrl(k, 400);
}

export async function listCustomerFileAlbums(admin: Admin, f: { partnerId?: string | null; groupId?: string | null; soOrderId?: string | null; unlinked?: boolean; albumId?: string | null; q?: string | null; trash?: boolean; limit?: number }): Promise<CustomerFileAlbumView[]> {
  let q = admin.from("customer_file_submissions")
    .select("id, title, partner_id, so_order_id, group_id, sender_name, message_text, started_at, last_at, deleted_at, partners_v2(display_name, code), so_orders(order_no), customer_file_groups(name)")
    .order("last_at", { ascending: false }).limit(Math.min(200, f.limit ?? 60));
  q = f.trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  if (f.albumId) q = q.eq("id", f.albumId);
  if (f.partnerId) q = q.eq("partner_id", f.partnerId);
  if (f.groupId) q = q.eq("group_id", f.groupId);
  if (f.soOrderId) q = q.eq("so_order_id", f.soOrderId);
  if (f.unlinked) q = q.is("partner_id", null);
  const term = s(f.q).replace(/[%,()*]/g, " ").trim();
  if (term) q = q.or(`title.ilike.%${term}%,message_text.ilike.%${term}%,sender_name.ilike.%${term}%`);
  const { data: subs, error } = await q;
  if (error) throw new Error(error.message);
  const ids = (subs ?? []).map((x) => x.id as string);
  if (!ids.length) return [];
  const { data: items } = await admin.from("customer_file_items")
    .select("id, submission_id, asset_id, original_name, ext, size_bytes, status, storage, drive_url, sender_name, created_at, item_type, doc_no, assets(r2_key, file_name, title, status)")
    .in("submission_id", ids).in("status", ["queued", "processing", "stored", "drive", "pending_drive", "failed"]).order("created_at");
  const by = new Map<string, CustomerFileItemView[]>();
  for (const it of items ?? []) {
    const a = one(it.assets);
    const v: CustomerFileItemView = {
      id: it.id as string, asset_id: (it.asset_id as string | null) ?? null,
      name: s(a?.title) ? `${s(a?.title)}${it.ext ? `.${it.ext}` : ""}` : s(it.original_name) || s(a?.file_name) || "รูป",
      ext: s(it.ext), size: (it.size_bytes as number | null) ?? null, status: s(it.status), storage: (it.storage as string | null) ?? null,
      thumb: thumbFor(a?.r2_key as string | null), r2_key: (a?.r2_key as string | null) ?? null, drive_url: (it.drive_url as string | null) ?? null, trashed: s(a?.status) === "trashed",
      sender_name: (it.sender_name as string | null) ?? null, created_at: s(it.created_at),
      item_type: (it.item_type as string | null) ?? null, doc_no: (it.doc_no as string | null) ?? null,
    };
    const k = it.submission_id as string;
    by.set(k, [...(by.get(k) ?? []), v]);
  }
  const out: CustomerFileAlbumView[] = (subs ?? []).map((x) => {
    const p = one(x.partners_v2); const so = one(x.so_orders); const g = one(x.customer_file_groups);
    const pname = s(p?.display_name) || s(p?.code);
    return {
      id: x.id as string, custom_title: (x.title as string | null) ?? null,
      title: albumTitle({ title: x.title as string | null, partner_name: pname, started_at: s(x.started_at) }),
      partner: x.partner_id ? { id: x.partner_id as string, name: pname || "ลูกค้า" } : null,
      so: x.so_order_id ? { id: x.so_order_id as string, order_no: s(so?.order_no) || "ใบสั่งขาย" } : null,
      group: x.group_id ? { id: x.group_id as string, name: (g?.name as string | null) ?? null } : null,
      sender_name: (x.sender_name as string | null) ?? null, message_text: (x.message_text as string | null) ?? null,
      started_at: s(x.started_at), last_at: s(x.last_at), deleted_at: (x.deleted_at as string | null) ?? null,
      items: (by.get(x.id as string) ?? []).filter((i) => f.trash || !i.trashed),
    };
  });
  // อัลบั้มที่ไฟล์ถูกลบหมดแล้ว ไม่ต้องโชว์ (ยกเว้นดูถังขยะ)
  return f.trash ? out : out.filter((a) => a.items.length > 0);
}

/** ลูกค้าที่มีอัลบั้ม (แถบซ้าย) + จำนวนที่ยังไม่ระบุลูกค้า */
export async function customerFileSidebar(admin: Admin): Promise<{ customers: { id: string; name: string; count: number }[]; unlinked: number; recent: number }> {
  const { data } = await admin.from("customer_file_submissions").select("partner_id, last_at, partners_v2(display_name, code)").is("deleted_at", null).order("last_at", { ascending: false }).limit(2000);
  const map = new Map<string, { id: string; name: string; count: number }>();
  let unlinked = 0; let recent = 0;
  const dayAgo = Date.now() - 24 * 3600_000;
  for (const r of data ?? []) {
    if (Date.parse(s(r.last_at)) > dayAgo) recent++;
    if (!r.partner_id) { unlinked++; continue; }
    const p = one(r.partners_v2);
    const cur = map.get(r.partner_id as string) ?? { id: r.partner_id as string, name: s(p?.display_name) || s(p?.code) || "ลูกค้า", count: 0 };
    cur.count++;
    map.set(cur.id, cur);
  }
  return { customers: [...map.values()], unlinked, recent };
}
