"use client";
/**
 * ⚙️ ตั้งค่าหัวจอกลางของทีวี (ใช้ 2 ที่: /admin/tv แท็บ หน้าตาจอ + แผงแอนิเมชันในหน้าจัดจอ) — ค่าชุดเดียวกัน TvSettings.head
 *   ติ๊กทีละชิ้น · ประกาศขึ้นบนหัวจอหรือแถบล่างเดิม · ปิดหัวจอกลาง = กลับไปหัวจอเดิมในแต่ละจอแผนก
 */
import { TV_HEAD_TOGGLES, type TvHead } from "@/lib/tv-dashboard";

export function TvHeadControls({ head, onChange, compact }: { head: TvHead; onChange: (h: TvHead) => void; compact?: boolean }) {
  const set = (patch: Partial<TvHead>) => onChange({ ...head, ...patch });
  const pill = (on: boolean) => `rounded-lg border px-2.5 py-1 ${compact ? "text-xs" : "text-sm"} ${on ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300 hover:bg-slate-50"}`;
  const text = compact ? "text-xs" : "text-sm";
  return (
    <div className="space-y-2">
      {compact && <div className="text-xs text-slate-500">หัวจอกลาง (ทุกจอ)</div>}
      <label className={`flex items-center gap-2 ${text} font-medium`}>
        <input type="checkbox" checked={head.on} onChange={(e) => set({ on: e.target.checked })} />
        ใช้หัวจอกลาง — แถบบนค้างทุกจอ ไม่กระพริบตอนวนแผนก
      </label>
      {head.on ? (
        <>
          <div className={`grid gap-1 ${compact ? "" : "sm:grid-cols-2"}`}>
            {TV_HEAD_TOGGLES.map(([k, label]) => (
              <label key={k} className={`flex items-center gap-2 ${text}`}>
                <input type="checkbox" checked={head[k]} onChange={(e) => set({ [k]: e.target.checked } as Partial<TvHead>)} />
                <span className={compact ? "truncate" : ""} title={label}>{compact ? label.split(" (")[0] : label}</span>
              </label>
            ))}
          </div>
          <div>
            <div className={`mb-1 ${compact ? "text-xs" : "text-sm"} text-slate-500`}>ประกาศจากหัวหน้าขึ้นที่</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={pill(head.announce === "top")} onClick={() => set({ announce: "top" })}>บนหัวจอ (วิ่งแทนแถบงานเลยกำหนด)</button>
              <button type="button" className={pill(head.announce === "bottom")} onClick={() => set({ announce: "bottom" })}>แถบล่างจอ (แบบเดิม)</button>
            </div>
          </div>
          {!compact && <p className="text-xs text-slate-500">แถบงานเลยกำหนด · QR · นาฬิกามีวินาที ยังตั้งที่ «เลือกทีละอย่าง» ด้านบนเหมือนเดิม · โลโก้ใช้บริษัทตั้งต้นที่หน้า <a href="/admin/companies" className="text-blue-600 underline">ตั้งค่า › บริษัท</a></p>}
        </>
      ) : (
        <p className="text-xs text-slate-500">ปิดอยู่ = ใช้หัวจอเดิม (ชื่อแผนก + นาฬิกา ในแต่ละจอ) · ประกาศอยู่แถบล่าง</p>
      )}
    </div>
  );
}
