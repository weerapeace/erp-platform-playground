"use client";
/**
 * คลังชิ้นส่วนตัวละคร (ของกลาง avatar-maker) — แท็บ "สร้างชิ้นส่วน" ของหน้า /profile/avatar-parts · หน้าเดียว ไม่มีขั้นตอนเลข
 *   บน  = PartStudio (part-studio.tsx): ซ้าย หมวด/เพศ/prompt · กลาง กรอบอัปโหลด A/B → ที่เก็บขอบ · ขวา ตัวอย่าง/ลองคู่กับ/ชื่อ/ส่ง
 *   ล่าง = PartsGallery (parts-gallery.tsx): การ์ดรูปใหญ่ · แท็บสถานะ · กรองตามหมวดด้านบน · แอดมิน ✓/✕ · กดการ์ด = แก้ · ลากเรียง
 *   แอดมิน (avatar.parts.manage): อนุมัติ / ไม่ผ่าน / แก้ / ลบ (ถังขยะ) / กู้คืน / ลากเรียงลำดับ — ทุกการกดลงประวัติผ่าน /api/avatar-parts
 */
import { useState } from "react";
import type { AvatarCategory } from "@/lib/avatar-parts";
import { PartStudio } from "./part-studio";
import { PartsGallery } from "./parts-gallery";
import { useAvatarParts } from "./use-parts";

export function AvatarPartsLibrary() {
  const use = useAvatarParts("use");
  const mg = useAvatarParts(use.canManage ? "manage" : "use");
  const [cat, setCat] = useState<AvatarCategory>("hair");
  const reloadAll = () => { use.reload(); mg.reload(); };
  return (
    <div className="space-y-5">
      <PartStudio extra={use.extra} cat={cat} onCat={setCat} onDone={reloadAll} />
      <PartsGallery cat={cat} rows={mg.rows} extra={use.extra} canManage={use.canManage} loading={mg.loading} error={mg.error} reloadAll={reloadAll} reloadUse={use.reload} />
    </div>
  );
}
