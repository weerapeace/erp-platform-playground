"use client";
/**
 * แถบเครื่องมือโซนสีในตัวแต่งชิ้นเต็มจอ (PartEditor · แถบตัวเลือก) — โชว์โซนสีบนรูป · พู่กันโซน · ใส่โซนทั้งกรอบ · แบ่งอัตโนมัติ · ทั้งชิ้นคงสีเดิม · ความเข้ม
 *   สีลายทาง: น้ำเงิน = สีหลัก · ม่วง = สีหลักเข้ม · ส้ม = สีผิว · เขียว = สีที่ 2 · ชมพู = สีที่ 3 · ไม่มีลาย = คงสีเดิม
 *   ชื่อโซน + สีตั้งต้น (onInfo): คนอัปโหลดตั้งชื่อโซนไทย/อังกฤษ เช่น "สีขอบ / Trim" และสีตั้งต้นของแต่ละโซน → ตัวแต่งโชว์ชื่อนี้ และปุ่ม "สีเดิม" กลับมาที่สีนี้
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { USER_ZONES, ZONE_DARK_DEFAULT, type UserZone, type ZoneInfo, type ZoneValue } from "@/lib/avatar-zones";

/** สีลายทาง/วงแปรงของแต่ละโซน (index = ค่าโซน) */
export const ZONE_RGB: [number, number, number][] = [[100, 116, 139], [37, 99, 235], [124, 58, 237], [234, 88, 12], [22, 163, 74], [219, 39, 119]];

export function ZoneBar({ show, onShow, zone, onZone, canFill, onFill, onAuto, onKeepAll, hasMap, dark, onDark, info, onInfo }: {
  show: boolean; onShow: (v: boolean) => void;
  zone: ZoneValue | null; onZone: (v: ZoneValue) => void;
  canFill: boolean; onFill: () => void; onAuto: () => void; onKeepAll: () => void;
  hasMap: boolean; dark?: number; onDark?: (v: number) => void;
  /** ชื่อโซน + สีตั้งต้นต่อชิ้น · ใส่ onInfo = แก้ได้ */
  info?: ZoneInfo; onInfo?: (v: ZoneInfo | undefined) => void;
}) {
  const t = useT();
  const [openInfo, setOpenInfo] = useState(false);
  const nm = (k: UserZone, th: string, en: string) => { const n = info?.names?.[k]; return n ? t(n.th, n.en) : t(th, en); };
  const setInfo = (k: UserZone, patch: { color?: string | null; th?: string; en?: string }) => {
    if (!onInfo) return;
    const colors = { ...info?.colors }, names = { ...info?.names };
    if (patch.color !== undefined) { if (patch.color) colors[k] = patch.color; else delete colors[k]; }
    if (patch.th !== undefined || patch.en !== undefined) {
      const cur = names[k] ?? { th: "", en: "" };
      names[k] = { th: patch.th ?? cur.th, en: patch.en ?? cur.en };
      if (!names[k]!.th && !names[k]!.en) delete names[k];
    }
    // เก็บแบบดิบระหว่างพิมพ์ (ชื่อว่างข้างหนึ่งได้) · ทำความสะอาดตอนส่ง
    onInfo(Object.keys(colors).length || Object.keys(names).length ? { colors, names } : undefined);
  };
  const ZNAME: Record<UserZone, [string, string]> = { main: ["สีหลัก", "Main color"], c2: ["สีที่ 2", "Color 2"], c3: ["สีที่ 3", "Color 3"] };
  const ZVAL: Record<UserZone, ZoneValue> = { main: 1, c2: 4, c3: 5 };
  const zones: { v: ZoneValue; th: string; en: string }[] = [
    { v: 1, th: "สีหลัก", en: "Main color" }, { v: 2, th: "สีหลักเข้ม", en: "Darker main" }, { v: 3, th: "สีผิว", en: "Skin" },
    { v: 4, th: "สีที่ 2", en: "Color 2" }, { v: 5, th: "สีที่ 3", en: "Color 3" }, { v: 0, th: "คงสีเดิม", en: "Keep original" },
  ];
  const zlabel = (v: ZoneValue, th: string, en: string) => (v === 1 ? nm("main", th, en) : v === 4 ? nm("c2", th, en) : v === 5 ? nm("c3", th, en) : t(th, en));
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
            {zlabel(z.v, z.th, z.en)}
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
      {onInfo && (
        <div>
          <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-violet-700 hover:underline" onClick={() => setOpenInfo((v) => !v)} aria-expanded={openInfo}>
            <Icon name="chevron-right" className={openInfo ? "rotate-90" : ""} /> {t("ชื่อโซน + สีตั้งต้น", "Zone names and default colors")}
            {(info?.names || info?.colors) && <span className="text-[10px] font-normal text-slate-500">· {t("ตั้งไว้แล้ว", "set")}</span>}
          </button>
          {openInfo && (
            <div className="mt-1.5 space-y-1.5">
              {USER_ZONES.map((k) => {
                const col = info?.colors?.[k], n = info?.names?.[k];
                return (
                  <div key={k} className="flex flex-wrap items-center gap-1.5">
                    <span className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: `repeating-linear-gradient(45deg, rgb(${ZONE_RGB[ZVAL[k]].join(",")}) 0 2px, transparent 2px 5px)` }} />
                    <span className="w-14 text-xs text-slate-600">{t(...ZNAME[k])}</span>
                    <label title={t("สีตั้งต้นของโซนนี้ (ปุ่ม \"สีเดิม\" ในตัวแต่ง)", "Default color for this zone (the \"Original\" button in the maker)")}
                      className="relative h-7 w-7 shrink-0 cursor-pointer overflow-hidden rounded-full border-2 border-white shadow-[0_0_0_1px_#cbd5e1]"
                      style={{ background: col ?? "conic-gradient(#f66,#fc6,#6c6,#6cf,#96f,#f6c,#f66)" }}>
                      <input type="color" value={col ?? "#888888"} onChange={(e) => setInfo(k, { color: e.target.value })} className="absolute -inset-2 h-11 w-11 cursor-pointer opacity-0" />
                    </label>
                    {col && <button type="button" className="text-[11px] text-slate-500 hover:underline" onClick={() => setInfo(k, { color: null })}>{t("ไม่ตั้งสี", "No default")}</button>}
                    <input value={n?.th ?? ""} onChange={(e) => setInfo(k, { th: e.target.value })} maxLength={30} placeholder={t("ชื่อไทย เช่น สีขอบ", "Thai name, e.g. สีขอบ")} className="h-7 w-32 rounded-md border border-slate-300 px-2 text-xs" />
                    <input value={n?.en ?? ""} onChange={(e) => setInfo(k, { en: e.target.value })} maxLength={30} placeholder={t("ชื่ออังกฤษ เช่น Trim", "English name, e.g. Trim")} className="h-7 w-32 rounded-md border border-slate-300 px-2 text-xs" />
                  </div>
                );
              })}
              <p className="text-[10px] text-slate-500">{t("ตัวแต่งจะโชว์ชื่อนี้แทน สีที่ 1/2/3 และปุ่ม \"สีเดิม\" จะกลับมาที่สีตั้งต้น · เลือกชิ้นนี้แล้วได้สีตั้งต้นทันที", "The maker shows these names instead of Color 1/2/3, and its \"Original\" button goes back to these colors. Picking the part applies them.")}</p>
            </div>
          )}
        </div>
      )}
      <p className="text-[10px] leading-relaxed text-slate-500">{t("ลายน้ำเงิน = สีหลัก · ม่วง = สีหลักเข้ม · ส้ม = สีผิว · เขียว = สีที่ 2 · ชมพู = สีที่ 3 · ไม่มีลาย = คงสีเดิม · ใช้วงแปรง / เลือกอัตโนมัติ / วาดขอบเขตแล้ว ใส่โซนนี้ทั้งกรอบ ได้", "Blue = main, purple = darker main, orange = skin, green = color 2, pink = color 3, no stripes = keep. Use the brush, auto select, or select an area and fill it.")}</p>
    </div>
  );
}
