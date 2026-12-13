"use client";
/**
 * แถบเครื่องมือโซนสีในตัวเก็บขอบ (CutEditor) — โชว์โซนสีบนรูป · พู่กันโซน · ใส่โซนทั้งกรอบ · แบ่งอัตโนมัติ · ทั้งชิ้นคงสีเดิม · ความเข้ม
 *   สีลายทาง: น้ำเงิน = สีหลัก · ม่วง = สีหลักเข้ม · ส้ม = สีผิว · เขียว = สีที่ 2 · ไม่มีลาย = คงสีเดิม
 */
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ZONE_DARK_DEFAULT, type ZoneValue } from "@/lib/avatar-zones";

/** สีลายทาง/วงแปรงของแต่ละโซน (index = ค่าโซน) */
export const ZONE_RGB: [number, number, number][] = [[100, 116, 139], [37, 99, 235], [124, 58, 237], [234, 88, 12], [22, 163, 74]];

export function ZoneBar({ show, onShow, zone, onZone, canFill, onFill, onAuto, onKeepAll, hasMap, dark, onDark }: {
  show: boolean; onShow: (v: boolean) => void;
  zone: ZoneValue | null; onZone: (v: ZoneValue) => void;
  canFill: boolean; onFill: () => void; onAuto: () => void; onKeepAll: () => void;
  hasMap: boolean; dark?: number; onDark?: (v: number) => void;
}) {
  const t = useT();
  const zones: { v: ZoneValue; th: string; en: string }[] = [
    { v: 1, th: "สีหลัก", en: "Main color" }, { v: 2, th: "สีหลักเข้ม", en: "Darker main" }, { v: 3, th: "สีผิว", en: "Skin" },
    { v: 4, th: "สีที่ 2", en: "Second color" }, { v: 0, th: "คงสีเดิม", en: "Keep original" },
  ];
  const chip = (on: boolean) => `inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`;
  const k = dark ?? ZONE_DARK_DEFAULT;
  return (
    <div className="space-y-1.5 rounded-xl border border-violet-200 bg-violet-50/40 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-semibold text-violet-700">{t("โซนสี", "Color zones")}</span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
          <input type="checkbox" checked={show} onChange={(e) => onShow(e.target.checked)} /> {t("โชว์โซนสีบนรูป", "Show color zones")}
        </label>
        {!hasMap && <span className="text-[11px] text-slate-500">{t("ตอนนี้: ระบายสีอัตโนมัติ (ระบบเดา)", "Now: automatic (guessed)")}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {zones.map((z) => (
          <button key={z.v} type="button" className={chip(zone === z.v)} onClick={() => onZone(z.v)} aria-pressed={zone === z.v}>
            <span className="h-3.5 w-3.5 rounded-full ring-1 ring-black/10" style={z.v ? { background: `repeating-linear-gradient(45deg, rgb(${ZONE_RGB[z.v].join(",")}) 0 2px, transparent 2px 5px)` } : { background: "#fff" }} />
            {t(z.th, z.en)}
          </button>
        ))}
        {canFill && <button type="button" className={chip(false)} onClick={onFill}><Icon name="check" /> {t("ใส่โซนนี้ทั้งกรอบ", "Fill selection")}</button>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={chip(false)} onClick={onAuto}><Icon name="sparkles" /> {t("แบ่งโซนอัตโนมัติ", "Auto zones")}</button>
        <button type="button" className={chip(false)} onClick={onKeepAll}>{t("ทั้งชิ้นคงสีเดิม", "Keep whole part")}</button>
        {onDark && (
          <label className="flex items-center gap-1.5 text-xs text-slate-600">{t("ความเข้ม", "Darkness")}
            {/* ค่าที่เก็บ = ตัวคูณสี (0.3–0.95) · แถบโชว์เป็น "เข้มขึ้นกี่ %" ให้เข้าใจง่าย */}
            <input type="range" min={5} max={70} step={5} value={Math.round((1 - k) * 100)} onChange={(e) => onDark(Math.round((1 - +e.target.value / 100) * 100) / 100)} className="w-24" />
            <span className="w-8 tabular-nums">{Math.round((1 - k) * 100)}%</span>
          </label>
        )}
      </div>
      <p className="text-[10px] leading-relaxed text-slate-500">{t("ลายน้ำเงิน = สีหลัก · ม่วง = สีหลักเข้ม · ส้ม = สีผิว · เขียว = สีที่ 2 · ไม่มีลาย = คงสีเดิม · ใช้วงแปรง / วาดขอบเขตแล้ว ใส่โซนนี้ทั้งกรอบ ได้", "Blue = main, purple = darker main, orange = skin, green = second color, no stripes = keep. Use the brush, or select an area and fill it.")}</p>
    </div>
  );
}
