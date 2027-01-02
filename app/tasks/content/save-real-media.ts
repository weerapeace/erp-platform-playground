"use client";
// บันทึกรูป/วิดีโอจริงลงโพสต์ (ไฟล์แนบ) — ใช้ร่วม: ป๊อปสร้างคอนเทนต์ · ป๊อปเพิ่มแผน · กติกา lib/content-real-media
import { addContentAttachment, deleteContentAttachment, updateContent } from "../data";
import { attachmentBody, diffMedia, remapPlatformImages, type RealMedia } from "@/lib/content-real-media";

/** เพิ่มให้ครบก่อนแล้วค่อยเอาของเก่าออก — พลาดกลางทาง รูปเดิมยังอยู่ · before ว่าง = โพสต์เพิ่งสร้าง */
export async function saveRealMedia(contentId: string, before: RealMedia[], after: RealMedia[], platformImages?: Record<string, string[]> | null): Promise<void> {
  const d = diffMedia(before, after);
  if (!d.changed) return;
  for (const m of d.add) await addContentAttachment(contentId, attachmentBody(m));   // ทีละไฟล์ ลำดับไม่สลับ
  if (!before.length && !platformImages) return;   // โพสต์ใหม่: ลำดับ = ลำดับที่แนบ
  await updateContent(contentId, { platform_images: remapPlatformImages(platformImages, before, after) });
  for (const id of d.remove) await deleteContentAttachment(contentId, id);
}
