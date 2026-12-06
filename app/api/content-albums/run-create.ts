/**
 * ตัวสร้างอัลบั้ม Contents (ย้ายจาก POST ./route.ts · 2026-12-06) — หน้าเว็บกับประตู Claude (create_content_album) ใช้ตัวเดียวกัน
 * ตัวตรวจสิทธิ์อยู่ที่ผู้เรียก · ชื่ออัตโนมัติ <ParentSKU>-N = nextAlbumNameFor (นับทุกอัลบั้ม SAMPLE + Contents รวมที่ลบแล้ว)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { loadContentAlbums, type ContentAlbum } from "@/lib/content-albums-server";
import { nextAlbumName } from "@/lib/caption-platform-rules";
import { cleanAlbumFields } from "./shared";

type Admin = ReturnType<typeof supabaseAdmin>;

/** ชื่ออัลบั้มถัดไปของสินค้านี้ "<code>-N" (ไม่มีรหัส = "") */
export async function nextAlbumNameFor(admin: Admin, parentCode: string): Promise<string> {
  const code = parentCode.trim();
  if (!/^[a-z0-9][a-z0-9_.-]{0,39}$/i.test(code)) return "";
  const safe = code.replace(/[%_,()]/g, "");
  const { data } = await admin.from("asset_collections").select("name, display_name").or(`name.ilike.${safe}-*,display_name.ilike.${safe}-*`).limit(1000);
  const names = ((data ?? []) as { name: string; display_name: string | null }[]).flatMap((r) => [r.name, r.display_name ?? ""]);
  return nextAlbumName(code, names);
}

export async function runAlbumCreate(admin: Admin, body: Record<string, unknown>, actor: { id: string | null; name: string | null }): Promise<{ data?: ContentAlbum; error?: string; status: number }> {
  if (!String(body.name ?? "").trim()) return { error: "ต้องมีชื่ออัลบั้ม", status: 400 };
  const clean = cleanAlbumFields(body);
  if ("error" in clean) return { error: clean.error, status: 400 };
  const { data: col, error: colErr } = await admin.from("asset_collections")
    .insert({ name: clean.collection.name, description: clean.collection.description ?? null }).select("id").single();
  if (colErr || !col) return { error: `สร้างอัลบั้มไม่สำเร็จ: ${colErr?.message ?? ""}`, status: 500 };
  const { error } = await admin.from("content_albums").insert({ id: col.id, ...clean.album, closed_at: null, created_by: actor.name ?? actor.id ?? null });
  if (error) {
    await admin.from("asset_collections").delete().eq("id", col.id);   // ไม่ให้เหลืออัลบั้มกลางลอย ๆ
    return { error: `สร้างอัลบั้มไม่สำเร็จ: ${error.message}`, status: 500 };
  }
  await writeAudit(admin, { action: "create", entityType: "content_album", entityId: col.id as string, actorId: actor.id, actorName: actor.name, metadata: { name: clean.collection.name, ...clean.album } });
  const [created] = await loadContentAlbums(admin, { ids: [col.id as string] });
  return created ? { data: created, status: 200 } : { error: "สร้างแล้วแต่โหลดอัลบั้มไม่ได้", status: 500 };
}
