/**
 * 💬 Discord เรื่อง 7 "Content: อัปอัลบั้ม" (ฝั่งเซิร์ฟเวอร์) — เรียกจาก /api/content-albums/[id]/upload-done บรรทัดเดียว
 * นับรูป/วิดีโอทั้งอัลบั้ม + แบรนด์ + ชื่อคนอัป แล้วลงคิวกลาง (lib/discord-events-server)
 * ไม่ throw · ปิดเรื่องนี้อยู่ = ไม่ลงคิว · ช่วงเงียบ/สรุปรายวัน/ลองใหม่/ประวัติ จัดการโดยคิวกลาง
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { absoluteUrl } from "@/lib/app-url";
import { enqueueDiscordEvent } from "@/lib/discord-events-server";

type Admin = ReturnType<typeof supabaseAdmin>;

/** "12 รูป · 2 วิดีโอ" */
export function albumCountText(images: number, videos: number, added?: number): string {
  const parts = [images ? `${images} รูป` : "", videos ? `${videos} วิดีโอ` : ""].filter(Boolean);
  const base = parts.join(" · ") || "ยังไม่มีไฟล์";
  return added && added !== images + videos ? `${base} (เพิ่ม ${added} ไฟล์)` : base;
}

export async function notifyAlbumUploadDiscord(admin: Admin, p: { albumId: string; album: string; userId: string; added: number }): Promise<void> {
  try {
    const [files, alb, me] = await Promise.all([
      admin.from("asset_collection_map").select("asset:assets!asset_id(asset_type)").eq("collection_id", p.albumId).limit(5000),
      admin.from("content_albums").select("brand:brands!brand_id(name)").eq("id", p.albumId).maybeSingle(),
      admin.from("user_profiles").select("display_name, email").eq("id", p.userId).maybeSingle(),
    ]);
    const types = ((files.data ?? []) as { asset: { asset_type?: string } | { asset_type?: string }[] | null }[])
      .map((r) => (Array.isArray(r.asset) ? r.asset[0] : r.asset)?.asset_type ?? "");
    const videos = types.filter((x) => x === "video").length;
    const brandRaw = (alb.data as { brand?: { name?: string } | { name?: string }[] | null } | null)?.brand;
    const brand = (Array.isArray(brandRaw) ? brandRaw[0] : brandRaw)?.name ?? "-";
    const u = me.data as { display_name: string | null; email: string | null } | null;
    await enqueueDiscordEvent(admin, "content_album", {
      dedupeKey: `${p.albumId}:${new Date().toISOString().slice(0, 16)}`,   // กดซ้ำในนาทีเดียวกัน = ไม่ส่งซ้ำ
      vars: { album: p.album, brand, count: albumCountText(types.length - videos, videos, p.added), by: u?.display_name || (u?.email ?? "").split("@")[0] || "-" },
      link: absoluteUrl(`/master/assets?source=contents&album=${encodeURIComponent(p.albumId)}`) ?? "",
      createdBy: u?.display_name ?? undefined, sendNow: true,
    });
  } catch (e) { console.error("[discord-events] content_album", p.albumId, e); }
}
