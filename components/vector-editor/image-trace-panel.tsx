"use client";
/**
 * แผงแปลงรูปเป็นเส้น (ลอยข้างรูป · ลากย้ายได้ · ✕/Esc ปิด) — มือถือเป็นแผ่นล่าง · สถานะ/คำสั่งอยู่ใน use-image-trace.ts
 *   แบบงาน 6 แบบ (ชุดเดียวกับหน้าแปลงรูป) · จำนวนสี · ความละเอียด · ลบพื้นขาว · ตัวเลขชิ้น/จุด + คำแนะนำ · แถบคืบหน้า + ยกเลิก
 *   กดค้าง "ดูต้นฉบับ" = เทียบกับรูปจริง · "ใช้" = แทนที่ตรงที่เดิม (Ctrl+Z ย้อนได้)
 */
import { FloatingPanel } from "@/components/floating-panel";
import { BottomSheet } from "@/components/modal";
import { ToggleSwitch } from "@/components/toggle-switch";
import { Icon } from "@/components/icon";
import { DETAIL_LABELS, TRACE_JOBS } from "@/lib/vector-editor/trace-color";
import { isCustomized, panelPosNear, valuesForJob } from "@/lib/vector-editor/image-trace";
import type { useImageTrace } from "./use-image-trace";

type T = ReturnType<typeof useImageTrace>;
const W = 340, H = 560;

export function ImageTracePanel({ t, phone }: { t: T; phone: boolean }) {
  const v = t.values;
  const set = (p: Partial<typeof v>) => t.setValues({ ...v, ...p });
  const slider = (label: string, show: string, val: number, min: number, max: number, on: (n: number) => void) => (
    <label className="block space-y-1">
      <span className="flex items-center justify-between text-[12px]"><span className="text-[#4A4A46]">{label}</span><span className="font-medium text-[#1C1C1B]">{show}</span></span>
      <input type="range" min={min} max={max} step={1} value={val} onChange={(e) => on(Number(e.target.value))} aria-label={label} className="w-full accent-[#2B55C8]" />
    </label>
  );
  const peekOn = () => t.setPeek(true), peekOff = () => t.setPeek(false);

  const body = (
    <div className="space-y-3 p-3 text-[13px]">
      <div className="grid grid-cols-3 gap-1.5">
        {TRACE_JOBS.map((j) => {
          const on = v.job === j.key;
          return (
            <button key={j.key} type="button" title={j.hint} aria-pressed={on} onClick={() => t.pickJob(j.key)}
              className={`flex flex-col items-start gap-0.5 rounded-lg p-1.5 text-left ${on ? "border-2 border-[#2B55C8] bg-[#EEF2FD] text-[#1D3E9A]" : "border border-[#E6E5E1] bg-white text-[#3E3E3A]"}`}>
              <svg width="30" height="21" viewBox="0 0 40 28" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><path d={j.icon} /></svg>
              <span className="text-[12px] font-medium leading-tight">{j.th}</span>
            </button>
          );
        })}
      </div>
      {slider("จำนวนสี", v.colors <= 1 ? "สีเดียว" : `${v.colors} สี`, v.colors, 1, 12, (n) => set({ colors: n }))}
      {slider("ความละเอียด", DETAIL_LABELS[v.detail - 1] ?? "กลาง", v.detail, 1, 5, (n) => set({ detail: n }))}
      <div className="flex items-center justify-between">
        <span className="text-[12px] text-[#4A4A46]">ลบพื้นขาว</span>
        <ToggleSwitch on={v.dropWhite} onChange={(on: boolean) => set({ dropWhite: on })} title="ลบพื้นขาว" size="sm" />
      </div>
      {isCustomized(v) && <button type="button" onClick={() => t.setValues(valuesForJob(v.job))} className="text-[11px] text-[#2B55C8] underline">คืนค่าแบบงาน</button>}

      <div className="min-h-[52px] rounded-lg bg-[#FAFAF8] p-2">
        {t.busy ? (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px] text-[#2B55C8]"><span className="truncate">{t.loading ? "กำลังอ่านรูป…" : t.busy.msg}</span>
              {!t.loading && <button type="button" onClick={t.cancel} className="text-[11px] text-[#9B2C20]">ยกเลิก</button>}</div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[#E6E5E1]"><div className="h-full bg-[#2B55C8] transition-[width]" style={{ width: `${Math.max(4, Math.min(100, t.busy.pct))}%` }} /></div>
          </div>
        ) : t.result ? (
          <div className="space-y-0.5">
            <div className="text-[12px] text-[#1C1C1B]">{t.result.stats.paths.toLocaleString()} ชิ้น · {t.result.stats.nodes.toLocaleString()} จุด · {t.result.layers.length} สี</div>
            {t.hint && <div className={`text-[11px] ${t.hint.tone === "warn" ? "text-[#B45309]" : "text-[#2F6B3A]"}`}>{t.hint.text}</div>}
          </div>
        ) : <div className="text-[12px] text-[#8A8984]">ปรับค่าแล้วดูผลบนผ้าใบได้ทันที</div>}
      </div>
    </div>
  );
  const footer = (
    <div className="flex items-center gap-2 border-t border-[#F1F0EC] p-2.5">
      <button type="button" disabled={!t.result}
        onPointerDown={peekOn} onPointerUp={peekOff} onPointerLeave={peekOff} onPointerCancel={peekOff} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") peekOn(); }} onKeyUp={peekOff}
        className={`inline-flex h-9 flex-1 select-none items-center justify-center gap-1 rounded-md border text-[13px] disabled:opacity-40 ${t.peek ? "border-[#2B55C8] bg-[#EEF2FD] text-[#1D3E9A]" : "border-[#D9D8D3]"}`}
        title="กดค้างเพื่อดูรูปต้นฉบับ"><Icon name="eye" />ดูต้นฉบับ</button>
      <button type="button" disabled={!t.result || !!t.busy} onClick={t.apply}
        className="inline-flex h-9 flex-1 items-center justify-center gap-1 rounded-md bg-[#1C1C1B] text-[13px] font-medium text-white disabled:opacity-40"><Icon name="check" />ใช้</button>
    </div>
  );

  if (phone) return <BottomSheet open={t.open} onClose={t.close} title="แปลงรูปเป็นเส้น">{body}{footer}</BottomSheet>;
  const pos = t.at && typeof window !== "undefined" ? panelPosNear(t.at, { w: W, h: H }, { w: window.innerWidth, h: window.innerHeight }) : null;
  return <FloatingPanel open={t.open} onClose={t.close} title="แปลงรูปเป็นเส้น" icon="wand" width={W} autoSize initialPos={pos} footer={footer}>{body}</FloatingPanel>;
}
