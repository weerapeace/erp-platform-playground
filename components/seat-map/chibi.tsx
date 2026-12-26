"use client";

/**
 * ตัวละครจิบิของ PersonAvatar / ป๊อปเลือกคน (components/seat-map) — แยกไฟล์ให้ seat-map โหลดตัววาดจิบิ
 * (avatar-maker · อารมณ์ · ชิ้นส่วน) เฉพาะตอนมีคนที่มีตัวละครจริง ไม่ติดไปกับทุกหน้าที่โชว์หน้าคน (วัดแล้ว 2026-12-13)
 * ห้าม import ไฟล์นี้ตรง — ใช้ผ่าน PersonAvatar / SeatPersonPicker (โหลดด้วย import() ใน index.tsx)
 */
import { applyAvatarMood, autoMood, type AvatarMoodKey, type PersonChibi } from "@/lib/avatar-parts";
import { ChibiMoodFrame } from "@/components/avatar-maker/mood";
import { AvatarPartThumb } from "@/components/avatar-maker";
import { AvatarMotion } from "@/components/avatar-maker/motion";

/** หน้าตัวละครในวงกลม · busy = งานค้าง (ว่างยิ้ม · ค้างเยอะหน้าบึ้ง) */
export function ChibiFace({ chibi, size, busy }: { chibi: PersonChibi; size: number; busy?: number }) {
  const m = autoMood(chibi.mood as AvatarMoodKey | null, busy);
  return <ChibiMoodFrame mood={m} emoteSize={Math.max(12, size * 0.4)} animate={false}><AvatarPartThumb config={applyAvatarMood(chibi.cfg, m)} cat="hair" extra={chibi.extra} size={size} img3d={chibi.img3d} /></ChibiMoodFrame>;
}

/** ตัวละครเต็มตัว (ครอปถึงสะโพก) · className = ใส่ที่กรอบครอป (ท่าขยับตอนชี้) */
export function ChibiBody({ chibi, busy, className = "" }: { chibi: PersonChibi; busy: number; className?: string }) {
  // อารมณ์: ตั้งเองวันนี้ > อัตโนมัติจากงานค้าง (ว่าง = อารมณ์ดี · ค้าง ≥3 = เหนื่อย)
  const m = autoMood(chibi.mood as AvatarMoodKey | null, busy);
  return (
    <ChibiMoodFrame mood={m} note={chibi.note} emoteSize={16} animate={!!chibi.img3d}>
      {/* ตัดแค่ขอบล่าง (หลังโต๊ะ) — ด้านบน/ข้างเผื่อกระโดด โบกมือ */}
      <span className={`relative block h-[78px] w-[56px] [clip-path:inset(-14px_-10px_0)] ${chibi.img3d ? className : ""}`}>
        <AvatarMotion config={applyAvatarMood(chibi.cfg, m)} extra={chibi.extra} img3d={chibi.img3d} mood={m} hover renderWidth={112} className={`absolute max-w-none ${chibi.img3d ? "bottom-0 left-[6px] w-[44px]" : "-top-1 left-0 w-[56px]"}`} />
      </span>
    </ChibiMoodFrame>
  );
}
