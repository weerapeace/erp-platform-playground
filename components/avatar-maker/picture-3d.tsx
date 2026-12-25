"use client";

/**
 * รูปตัวละคร 3D ที่เก็บไว้ (ไม่โหลดหน้า 3D) — AvatarView / AvatarPartThumb เรียกเองเมื่อคนนั้นใช้ตัวละคร 3D เป็นรูปโปรไฟล์
 *   Avatar3dPicture  ครึ่งตัวพื้นใส ในกรอบสัดส่วนเดียวกับจิบิ 362:620 · ชิดล่าง กว้างล้นข้างได้นิดหน่อย (ผังพนักงาน หน้าสถานี ผังไหลงาน)
 *   Avatar3dFace     วงกลมเล็ก (รายชื่อคน)
 */
import type { CSSProperties } from "react";
import { pic3dUrl, type Pic3d } from "@/lib/avatar3d-pic";

export function Avatar3dPicture({ pic, className = "", style, title, renderWidth }: { pic: Pic3d; className?: string; style?: CSSProperties; title?: string; renderWidth?: number }) {
  return (
    <span role="img" aria-label={title} title={title} className={`block ${className}`} style={{ aspectRatio: "362 / 620", ...style }}>
      <span className="relative block h-full w-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pic3dUrl(pic.half, (renderWidth ?? 360) > 200 ? 480 : 240)} alt="" loading="lazy" decoding="async" draggable={false}
          className="pointer-events-none absolute bottom-0 left-1/2 h-auto max-w-none -translate-x-1/2 select-none" style={{ width: "128%" }} />
      </span>
    </span>
  );
}

export function Avatar3dFace({ pic, size = 64, className = "" }: { pic: Pic3d; size?: number; className?: string }) {
  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-full ${className}`} style={{ width: size, height: size, background: pic.bg }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={pic3dUrl(pic.face, size > 90 ? 256 : 128)} alt="" loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" />
    </span>
  );
}
