"use client";
/** 🔩 เลือกโลหะ (ทอง · เงิน · รมดำ) + ปุ่มเฉด (เจ้าของเลือก 2026-12-22 แบบ B: ปุ่มเฉด ไม่มีแถบเลื่อน) — ใช้ที่หน้าลูกค้าและพนักงาน
 *  กดโลหะ = เฉดแรก (ทองอ่อน / เงินสว่าง) · สีเดิมของแผนเก่าที่ไม่ตรงเฉด = คงไว้ จนกว่าจะกดเปลี่ยน */
import { useT } from "@/components/i18n";
import { HW_SHADES, hwMetalOf, type LayHardware } from "@/lib/fabric-lay";
import { toneColor } from "./tone";

const sheen = (c: string) => `linear-gradient(135deg,${toneColor(c, 22, 0)},${c} 48%,${toneColor(c, -24, 0)})`;
const LONG: Record<string, [string, string]> = { "#d4a72c": ["ทองเดิม", "Classic gold"] };

export function MetalShades({ value, ro, compact, onPick }: { value: LayHardware | null; ro?: boolean; compact?: boolean; onPick: (h: LayHardware) => void }) {
  const t = useT();
  const cur = hwMetalOf(value?.color);
  const btn = (on: boolean) => on ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50";
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const dot = compact ? "h-6 w-6" : "h-9 w-9";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {HW_SHADES.map((m) => (
          <button key={m.metal} type="button" disabled={ro} aria-pressed={cur === m} onClick={() => cur !== m && onPick(m.shades[0])}
            className={`flex items-center gap-1 rounded-lg border-2 text-xs disabled:opacity-60 ${compact ? "px-2 py-1" : "min-w-[4.5rem] flex-col px-2.5 py-1.5"} ${btn(cur === m)}`}>
            <span className={`${dot} rounded-full border border-slate-300`} style={{ background: sheen((cur === m && value ? value : m.shades[0]).color) }} />{t(m.th, m.en)}
          </button>
        ))}
      </div>
      {cur && cur.shades.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("เฉดสี", "Shade")}>
          {cur.shades.map((s) => {
            const on = s.color === value?.color.toLowerCase(), l = LONG[s.color] ?? [s.th, cap(s.en)];
            return (
              <button key={s.color} type="button" disabled={ro} aria-pressed={on} onClick={() => !on && onPick(s)} className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs disabled:opacity-60 ${btn(on)}`}>
                <span className="h-4 w-4 rounded-full border border-slate-300" style={{ background: sheen(s.color) }} />{t(l[0], l[1])}
              </button>
            );
          })}
        </div>
      )}
      {value && !cur?.shades.some((s) => s.color === value.color.toLowerCase()) && <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500"><span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: value.color }} />{t(`สีเดิม: ${value.th}`, `Current: ${value.en}`)}</span>}
    </div>
  );
}
