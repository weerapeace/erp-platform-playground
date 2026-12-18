"use client";

// ============================================================
// 🖨 ใบสลักชื่อ 1 แถบ (ของกลาง) — หน้าพิมพ์ /print/engrave-sheets และตัวอย่างในหน้าต่าง "ตรวจก่อนพิมพ์ใบสลัก" ใช้ตัวเดียวกัน
//   ตัวอย่างที่เห็นก่อนพิมพ์ = หน้าตาที่พิมพ์ออกจริง (เจ้าของเลือก 2026-12-08 แบบ B)
//   aside = ช่องขวาสุด (รูปจริงของงาน — components/engrave-look · เจ้าของเลือก 2026-12-12 ข้อเสนอ 4) · ไม่ส่ง = หน้าตาเดิม
// ============================================================

import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { DEFAULT_ENGRAVE_FONT, ENGRAVE_POSITION_EN, ENGRAVE_POSITION_ICON, ENGRAVE_TYPE_EN, invalidEngraveChars, splitEngraveChars, type EngravePosition, type EngraveType } from "@/lib/order-ops";

export type EngraveSheetRow = { order_no: string; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null; engrave_font?: string | null };

const TYPE_COLOR: Record<string, string> = { "พิมพ์จม": "#2563eb", "ฟอยเงิน": "#6b7280", "ฟอยทอง": "#ca8a04" };
/** เส้นปะสูงจากเส้นฐานตัวอักษร (px) · ตัวพิมพ์เล็กขนาด LOWER_PX ทั้งตัวอยู่ใต้เส้นนี้ ตัวใหญ่ 52px ทะลุขึ้นไป */
const GUIDE_PX = 20;
const LOWER_PX = 30;

/** address = ส่งไปที่อยู่อื่น (คำสั่ง "อื่นๆ" ของออเดอร์นี้ · 2026-12-18) — ขึ้นเป็นกรอบเด่นใต้ชื่อ */
export function EngraveSheet({ r, first = true, specials, aside, address }: { r: EngraveSheetRow; first?: boolean; specials: readonly string[]; aside?: ReactNode; address?: string | null }) {
  const chars = splitEngraveChars(r.engrave_text ?? "");
  const font = r.engrave_font || DEFAULT_ENGRAVE_FONT;
  const bad = invalidEngraveChars(r.engrave_text ?? "", specials);
  const type = (r.engrave_type ?? "พิมพ์จม") as EngraveType;
  const pos = (r.engrave_position ?? "มุมขวา") as EngravePosition;
  /** แนวตั้ง ↕ / แนวนอน ↔ — ช่างเห็นทิศชัด (เจ้าของเลือก 2026-12-13 ข้อเสนอ 2) */
  const posIcon = ENGRAVE_POSITION_ICON[pos];
  const rowsOfChars = chars.length > 10 ? [chars.slice(0, 10), chars.slice(10, 20)] : [chars];
  const cell = "flex items-center justify-center border-r-[1.5px] border-black last:border-r-0";
  return (
    <div className="sheet flex border-[2.5px] border-black font-[Arial,sans-serif]" style={first ? undefined : { borderTop: "none" }}>
      <div className="min-w-0 flex-1">
      <div className="flex items-center gap-4 border-b-[1.5px] border-black px-3 py-1.5">
        <span className="text-lg font-extrabold">สลักชื่อ</span>
        <span className="text-lg font-extrabold leading-tight" style={{ color: TYPE_COLOR[type] ?? "#111" }}>{type}<small className="block text-[10px] uppercase tracking-wide">{ENGRAVE_TYPE_EN[type] ?? ""}</small></span>
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-800 px-3 py-0.5 text-base font-black leading-tight text-white [print-color-adjust:exact]">
          {posIcon && <Icon name={posIcon} className="h-6 w-6" strokeWidth={2.5} />}
          <span>{pos}<small className="block text-[10px] uppercase tracking-wide">{ENGRAVE_POSITION_EN[pos] ?? ""}</small></span>
        </span>
        <span className="text-xs font-bold text-slate-600">ฟอนต์: {font}</span>
        <span className="ml-auto font-mono text-sm font-bold text-slate-700">{r.order_no}</span>
      </div>
      {bad.length > 0 && <div className="border-b-[1.5px] border-black bg-rose-100 px-3 py-1 text-sm font-bold text-rose-700 [print-color-adjust:exact]">⚠ มีตัวที่เครื่องสลักทำไม่ได้: {bad.join(" ")} — เช็กกับคนรับออเดอร์ก่อนสลัก</div>}
      {rowsOfChars.map((line, li) => (
        <div key={li}>
          <div className="grid border-b-[1.5px] border-black" style={{ gridTemplateColumns: "200px repeat(10, 1fr)" }}>
            <div className={`${cell} bg-slate-50 py-1 text-xs font-bold`}>{li === 0 ? "ชื่อ" : "ต่อ (11-20)"}</div>
            {Array.from({ length: 10 }, (_, i) => <div key={i} className={`${cell} bg-slate-50 text-[13px] font-extrabold`}>{li * 10 + i + 1}</div>)}
          </div>
          <div className="grid border-b-[1.5px] border-black last:border-b-0" style={{ gridTemplateColumns: "200px repeat(10, 1fr)" }}>
            <div className={`${cell} min-h-[60px] justify-center break-all px-2 text-[22px] font-bold`} style={{ fontFamily: `"${font}", serif` }}>{li === 0 ? r.engrave_text : "-"}</div>
            {Array.from({ length: 10 }, (_, i) => {
              const ch = line[i] ?? "";
              const lower = ch >= "a" && ch <= "z";
              // ทุกช่องใช้ "เส้นฐาน" เดียวกัน (ชั้นนอกขนาด/ระยะบรรทัดเท่ากันทุกช่อง) · เส้นปะสูงจากเส้นฐาน GUIDE_PX
              // ตัวพิมพ์เล็กย่อให้ทั้งตัว (รวมหาง l/i) อยู่ใต้เส้นปะ · ช่องตัวใหญ่/ตัวเลข/สัญลักษณ์ไม่มีเส้นปะ (ดูง่ายกว่า) — เจ้าของขอ 2026-11-25
              const strut = { fontFamily: `"${font}", serif`, fontSize: 52, lineHeight: "66px" } as const;
              const guide = lower || !ch;
              return (
                <div key={i} className={`${cell} relative min-h-[66px] items-end`}>
                  <div className="relative w-full px-1 font-bold" style={strut}>
                    <span className={`inline-block w-full border-t-2 border-dashed align-baseline ${guide ? "border-slate-500" : "border-transparent"}`} style={{ height: GUIDE_PX }} />
                    <div className="absolute inset-0 px-1 text-center" style={strut}>
                      <span className="align-baseline" style={{ fontSize: lower ? LOWER_PX : 52 }}>{ch}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {address && <div className="flex items-start gap-2 border-t-[1.5px] border-black bg-amber-50 px-3 py-1.5 text-sm font-bold [print-color-adjust:exact]"><Icon name="map-pin" className="mt-0.5 h-4 w-4 shrink-0" /><span className="min-w-0 whitespace-pre-line break-words">ส่งไปที่ (ไม่ใช่ตามใบปะหน้า): {address}</span></div>}
      </div>
      {aside && <div className="flex w-[170px] shrink-0 items-center border-l-[1.5px] border-black p-1 [print-color-adjust:exact]">{aside}</div>}
    </div>
  );
}
