"use client";

/**
 * 🎞 ไอคอนประเภทงานแบบขยับได้ (เจ้าของขอ 2026-12-04 "icon ขยับได้ตามประเภทงาน")
 *  • แต่ละประเภทมีไอคอน + ท่าขยับของตัวเอง (ส่าย / เด้ง / เต้น / หมุน) — ขยับเมื่อชี้ที่กล่องที่มี class "tt-host" หรือกล่องที่เลือกอยู่ ("tt-play")
 *  • ไม่ขยับเองตลอดเวลา (ไม่รก) · ผู้ใช้ตั้งลดการเคลื่อนไหวในเครื่อง = ไม่ขยับ · CSS อยู่ใน app/globals.css (tt-*)
 * ใช้ที่: ช่อง "งานอื่นๆ" บนบอร์ด WIP (overview-kanban) + ป๊อปเพิ่มงานอื่นๆ (other-task-create-modal)
 */
import type { CSSProperties } from "react";
import { Icon } from "@/components/icon";

type Anim = "ttWiggle" | "ttBob" | "ttPulse" | "ttSpin";
const MAP: Record<string, { icon: string; anim: Anim }> = {
  promote_banner: { icon: "i:speakerphone", anim: "ttWiggle" },
  banner: { icon: "i:ad", anim: "ttWiggle" },
  print_arrange: { icon: "i:printer", anim: "ttBob" },
  video: { icon: "i:movie", anim: "ttPulse" },
  social_post: { icon: "i:message-circle", anim: "ttBob" },
  caption: { icon: "i:pencil", anim: "ttWiggle" },
  hashtag: { icon: "i:bulb", anim: "ttPulse" },
  campaign_plan: { icon: "i:calendar", anim: "ttBob" },
  approval: { icon: "i:circle-check", anim: "ttPulse" },
  photo_shoot: { icon: "i:photo", anim: "ttPulse" },
  photo_edit: { icon: "i:palette", anim: "ttWiggle" },
  product_image: { icon: "i:photo", anim: "ttBob" },
  product_listing: { icon: "i:file-text", anim: "ttBob" },
};
const FALLBACK = { icon: "i:sparkles", anim: "ttSpin" as Anim };

export const taskTypeIconOf = (type?: string | null) => (type && MAP[type]) || FALLBACK;

export function TaskTypeIcon({ type, className }: { type?: string | null; className?: string }) {
  const m = taskTypeIconOf(type);
  return <span className={`tt-anim ${className ?? ""}`} style={{ "--tt-anim": m.anim } as CSSProperties}><Icon value={m.icon} /></span>;
}
