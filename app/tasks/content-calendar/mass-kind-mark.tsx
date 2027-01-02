"use client";
/**
 * ป้ายประเภทชิ้นงานในแผน Mass (เจ้าของขอให้ดูง่ายขึ้น 2027-01-03)
 *   สี่เหลี่ยมทึบสีเข้ม ไอคอนขาว · อัลบั้ม = สี่เหลี่ยมซ้อนสองชั้น แยกจากรูปเดียวได้ตั้งแต่แวบแรก
 */
import { Icon } from "@/components/icon";
import { PIECE_KIND_LOOK, type PieceKind } from "@/lib/marketing/mass-pieces";

// สีต้องอยู่ในไฟล์ใต้ app/ — Tailwind ไม่ได้สแกน lib/ สีที่ไม่มีที่อื่นใช้จะหาย
const SOLID: Record<PieceKind, string> = {
  image: "bg-sky-700", album: "bg-emerald-700", reel: "bg-orange-700", video: "bg-orange-700",
  story: "bg-violet-700", text: "bg-slate-600", banner: "bg-amber-700", article: "bg-slate-600",
};

export function KindMark({ kind, size = 16 }: { kind: PieceKind; size?: number }) {
  const solid = SOLID[kind], stack = kind === "album", box = stack ? size - 3 : size;
  return (
    <span aria-hidden className="relative inline-block shrink-0 align-middle" style={{ width: size, height: size }}>
      {stack && <span className={`absolute right-0 top-0 rounded-[3px] opacity-50 ${solid}`} style={{ width: box, height: box }} />}
      <span className={`absolute bottom-0 left-0 flex items-center justify-center rounded-[3px] leading-none text-white ring-1 ring-white ${solid}`} style={{ width: box, height: box, fontSize: Math.round(box * 0.78) }}>
        <Icon value={PIECE_KIND_LOOK[kind].icon} />
      </span>
    </span>
  );
}
