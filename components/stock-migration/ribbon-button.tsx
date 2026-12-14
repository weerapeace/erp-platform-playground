"use client";

/**
 * ปุ่มใหญ่ "พร้อมใช้แล้ว ✂️ ตัดริบบิ้น" (ตั้งค่า › ย้ายระบบ · เจ้าของเลือก 2026-12-14 ข้อ 6: แอนิเมชันกรรไกรสั้น ๆ เบา ๆ)
 *   ยังไม่พร้อม = ปุ่มเส้นประเทา กดแล้วบอกว่าขาดอะไร · พร้อม = ปุ่มเขียวมีแถบริบบิ้นแดงพาดกลาง
 *   หลังตัด = ริบบิ้นขาดสองท่อน + กรรไกรวิ่งผ่าน (~0.9 วิ · ปิดแอนิเมชันเองถ้าเครื่องตั้ง "ลดการเคลื่อนไหว")
 *   ใช้ CSS ล้วน ไม่โหลดไลบรารีเพิ่ม
 */
import { Icon } from "@/components/icon";

const CSS = `
.rb-wrap{position:relative;overflow:hidden}
.rb-band{position:absolute;top:50%;height:10px;margin-top:-5px;background:#dc2626;box-shadow:0 1px 0 rgba(0,0,0,.08)}
.rb-l{left:0;width:50%;transform-origin:left center}.rb-r{right:0;width:50%;transform-origin:right center}
.rb-cut .rb-l{animation:rbL .9s ease-out forwards}.rb-cut .rb-r{animation:rbR .9s ease-out forwards}
.rb-sc{position:absolute;top:50%;left:-24px;margin-top:-12px;opacity:0}
.rb-cut .rb-sc{animation:rbS .6s ease-in forwards}
@keyframes rbL{0%{transform:none}30%{transform:none}100%{transform:translate(-8%,40px) rotate(-18deg);opacity:0}}
@keyframes rbR{0%{transform:none}30%{transform:none}100%{transform:translate(8%,40px) rotate(18deg);opacity:0}}
@keyframes rbS{0%{left:-24px;opacity:1}90%{opacity:1}100%{left:calc(50% - 12px);opacity:0}}
@media (prefers-reduced-motion:reduce){.rb-cut .rb-l,.rb-cut .rb-r,.rb-cut .rb-sc{animation:none;opacity:0}}
`;

export function RibbonButton({ ready, cut, cutting, label, onClick }: {
  ready: boolean; cut: boolean; cutting: boolean; label: string; onClick: () => void;
}) {
  const base = "rb-wrap w-full rounded-xl px-4 py-4 text-base sm:text-lg font-semibold transition-colors inline-flex items-center justify-center gap-2";
  const cls = cut ? `${base} border-2 border-emerald-300 bg-emerald-50 text-emerald-800`
    : ready ? `${base} border-2 border-emerald-500 bg-emerald-500 text-white hover:bg-emerald-600`
      : `${base} border-2 border-dashed border-slate-300 bg-slate-50 text-slate-400`;
  return (
    <>
      <style>{CSS}</style>
      <button type="button" onClick={onClick} className={`${cls} ${cutting ? "rb-cut" : ""}`} aria-label={label}>
        {ready && !cut && <><span className="rb-band rb-l" aria-hidden /><span className="rb-band rb-r" aria-hidden /></>}
        {cutting && <><span className="rb-band rb-l" aria-hidden /><span className="rb-band rb-r" aria-hidden /><span className="rb-sc text-slate-700" aria-hidden><Icon value="i:scissors" /></span></>}
        <span className="relative z-10 inline-flex items-center gap-2 rounded-lg px-2" style={ready && !cut ? { background: "rgba(16,185,129,.95)" } : undefined}>
          <Icon value={cut ? "i:confetti" : "i:scissors"} /> {label}
        </span>
      </button>
    </>
  );
}
