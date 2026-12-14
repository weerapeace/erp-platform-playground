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

/** view: create = กรอบสร้าง/ส่งชิ้น · library = คลังชิ้นส่วน (อนุมัติ/แก้/เรียง) — ทั้งสองค้างไว้ในหน้า สลับแท็บแล้วงานไม่หาย */
export function AvatarPartsLibrary({ view = "create" }: { view?: "create" | "library" }) {
  const use = useAvatarParts("use");
  const mg = useAvatarParts(use.canManage ? "manage" : "use");
  const [cat, setCat] = useState<AvatarCategory>("hair");
  const reloadAll = () => { use.reload(); mg.reload(); };
  return (
    <div>
      <div hidden={view !== "create"}><PartStudio extra={use.extra} cat={cat} onCat={setCat} onDone={reloadAll} /></div>
      <div hidden={view !== "library"}><PartsGallery cat={cat} onCat={setCat} hidden={use.hidden} rows={mg.rows} extra={use.extra} canManage={use.canManage} loading={mg.loading} error={mg.error} reloadAll={reloadAll} reloadUse={use.reload} /></div>
    </div>
  );
}
