"use client";

/**
 * ตัวละครพนักงานบนผังพนักงาน (/payroll/board) — ยืนเต็มตัว + ป้ายชื่อสีตามหมวด + เครื่องหมายบนตัว
 *   ⭐ มงกุฎ = หัวหน้าแผนก · 👥 = มีลูกน้อง · ⚠ = ใบเตือน · ↻ = รายการประจำ · จุดเหลือง = ย้ายแล้วยังไม่บันทึก
 *   ตัวละครขยับตามท่าประจำตัว/อารมณ์วันนี้ (AvatarMotion · เฉพาะตัวที่เห็นบนจอ) · ชี้ = ตอบสนอง · รูปถ่าย/3D ชี้แล้วขยับขึ้นลงเบา ๆ (ปิดเองถ้าเครื่องตั้ง "ลดการเคลื่อนไหว")
 * หน้าตั้งค่า "หน้าการ์ด = รูปถ่าย" → ใช้รูปวงกลม/ตัวย่อแทนตัวละคร
 */
import type { CSSProperties, KeyboardEvent, PointerEvent as RPE } from "react";
import { AvatarMotion } from "@/components/avatar-maker/motion";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { r2ImageUrl } from "@/lib/r2-image";
import { FIG, type BoardCard } from "@/lib/payroll-board";
import type { AvatarConfig, AvatarExtraPart, AvatarMoodState } from "@/lib/avatar-parts";
import type { Pic3d } from "@/lib/avatar3d-pic";
import { ChibiMoodFrame } from "@/components/avatar-maker/mood";

/** ตัวละครของการ์ด (null = โหมดรูปถ่าย) */
/** cfg = ใส่หน้าตามอารมณ์วันนี้แล้ว · mood = ไว้วาดสติ๊กเกอร์/ข้อความเหนือหัว */
export type OrgFace = { cfg: AvatarConfig; extra: AvatarExtraPart[]; mood: AvatarMoodState | null; /** ใช้ตัวละคร 3D เป็นรูปโปรไฟล์ → รูปครึ่งตัวที่เก็บไว้ */ pic3d?: Pic3d | null } | null;

/** keyframes ขยับตัวตอนชี้ — วางครั้งเดียวที่รากของกระดาน */
export const ORG_FIGURE_CSS = "@keyframes orgbob{from{transform:translateY(0)}to{transform:translateY(-4px)}}";

const SIZES = { md: { cell: FIG.cell, w: FIG.width }, lg: { cell: 84, w: 64 } } as const;

export function OrgFigure({
  c, face, color, size = "md", showPhoto = true, isHead = false, moved = false, dim = false, dragging = false, draggable = false, res = 1,
  onPointerDown, onOpen, style,
}: {
  c: BoardCard; face: OrgFace; color: string; size?: keyof typeof SIZES; showPhoto?: boolean;
  isHead?: boolean; moved?: boolean; dim?: boolean; dragging?: boolean; draggable?: boolean;
  /** ความคมของภาพ (ซูมเข้ามาก = วาดใหญ่ขึ้น) */
  res?: number;
  onPointerDown?: (e: RPE<HTMLDivElement>) => void;
  /** กด Enter ตอนโฟกัส = เปิดรายละเอียด */
  onOpen?: () => void;
  style?: CSSProperties;
}) {
  const t = useT();
  const sz = SIZES[size];
  const name = c.nickname || c.full_name || c.employee_code;
  const onKey = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen?.(); } };
  return (
    <div data-figure={c.id} role="button" tabIndex={0} onPointerDown={onPointerDown} onKeyDown={onKey}
      aria-label={`${name} · ${c.employee_code}`} title={`${name}${c.full_name && c.full_name !== name ? ` · ${c.full_name}` : ""} · ${c.employee_code}`}
      className={`group relative flex select-none flex-col items-center rounded-xl outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-sky-400 ${draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"} ${dragging ? "opacity-25" : dim ? "opacity-25" : ""}`}
      style={{ width: sz.cell, touchAction: draggable ? "none" : undefined, ...style }}>
      <div className={`relative ${face && !face.pic3d ? "" : "motion-safe:group-hover:animate-[orgbob_.6s_ease-in-out_infinite_alternate]"}`}>
        <span aria-hidden className="absolute bottom-0.5 left-1/2 h-2 -translate-x-1/2 rounded-[50%] bg-slate-900/10" style={{ width: sz.w * 0.7 }} />
        {face ? (
          <ChibiMoodFrame mood={face.mood?.mood} note={face.mood?.note} emoteSize={size === "lg" ? 20 : 16} animate={!!face.pic3d}>
            <AvatarMotion config={face.cfg} extra={face.extra} img3d={face.pic3d} mood={face.mood?.mood} hover={!dragging} renderWidth={sz.w * 2 * res} className="relative" style={{ width: sz.w }} />
          </ChibiMoodFrame>
        ) : (
          <PhotoFace c={c} color={color} showPhoto={showPhoto} px={Math.round(sz.w * 0.92)} />
        )}
        {/* เครื่องหมายบนตัว */}
        {isHead ? (
          <span title={t("หัวหน้าแผนก", "Department head")} className="absolute -left-1.5 top-0 flex h-5 w-5 items-center justify-center rounded-full bg-amber-400 text-white shadow ring-2 ring-white">
            <Icon value="i:crown" size={12} />
          </span>
        ) : c.is_supervisor ? (
          <span title={t("มีลูกน้อง", "Has team members")} className="absolute -left-1.5 top-0 flex h-5 w-5 items-center justify-center rounded-full bg-slate-600 text-white shadow ring-2 ring-white">
            <Icon value="i:users" size={11} />
          </span>
        ) : null}
        <span className="absolute -right-2 top-0 flex flex-col items-end gap-0.5">
          {c.warning_count > 0 && (
            <span title={t(`ใบเตือน ${c.warning_count} ใบ`, `${c.warning_count} warning(s)`)} className="inline-flex h-4 items-center gap-0.5 rounded-full bg-red-500 px-1 text-[10px] font-bold text-white shadow ring-2 ring-white">
              <Icon value="i:alert-triangle" size={9} />{c.warning_count}
            </span>
          )}
          {c.recurring_count > 0 && (
            <span title={t(`รายการประจำ ${c.recurring_count} รายการ`, `${c.recurring_count} recurring pay item(s)`)} className="inline-flex h-4 items-center gap-0.5 rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white shadow ring-2 ring-white">
              <Icon value="i:repeat" size={9} />{c.recurring_count}
            </span>
          )}
        </span>
        {moved && (
          <span title={t("ย้ายแล้ว ยังไม่บันทึก", "Moved, not saved yet")} className="absolute -left-1 bottom-3 h-3 w-3 rounded-full bg-amber-400 ring-2 ring-white" />
        )}
      </div>
      <span className="relative -mt-1 max-w-full truncate rounded-full px-2 py-[1px] text-[11px] font-semibold leading-4 text-white shadow-sm"
        style={{ background: color, textShadow: "0 1px 1px rgba(0,0,0,.25)" }}>{name}</span>
    </div>
  );
}

/** หน้าแบบรูปถ่าย (หรือตัวย่อชื่อ ถ้าไม่มีรูป) */
export function PhotoFace({ c, color, showPhoto, px }: { c: BoardCard; color: string; showPhoto: boolean; px: number }) {
  const src = showPhoto ? r2ImageUrl(c.photo_key, px * 2) : null;
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={c.nickname} width={px} height={px} loading="lazy" draggable={false}
        className="relative mb-2 rounded-full object-cover ring-2 ring-white shadow" style={{ width: px, height: px }} />
    );
  }
  return (
    <span className="relative mb-2 flex items-center justify-center rounded-full font-bold ring-2 ring-white shadow"
      style={{ width: px, height: px, background: `${color}22`, color, fontSize: px * 0.32 }}>
      {(c.nickname || c.full_name || c.employee_code).slice(0, 2)}
    </span>
  );
}

/** ตัวที่ลอยตามเมาส์ตอนลาก */
export function OrgFigureGhost({ c, face, color, showPhoto, x, y, hint }: { c: BoardCard; face: OrgFace; color: string; showPhoto: boolean; x: number; y: number; hint?: string | null }) {
  return (
    <div className="pointer-events-none fixed z-[60] -translate-x-1/2 -translate-y-[70%] rotate-3" style={{ left: x, top: y }}>
      <OrgFigure c={c} face={face} color={color} showPhoto={showPhoto} size="lg" style={{ filter: "drop-shadow(0 10px 14px rgba(15,23,42,.25))" }} />
      {hint ? <div className="mt-1 whitespace-nowrap rounded-full bg-slate-900/85 px-2 py-0.5 text-center text-[11px] text-white">{hint}</div> : null}
    </div>
  );
}
