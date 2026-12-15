"use client";
/**
 * ภาพรวมก่อนร่าง — ฝั่งขวาของขั้น "ตั้งโจทย์" ในวางแผนแบบ Mass (เจ้าของเลือก 2026-12-15)
 *   ปฏิทินย่อ: โลโก้แพลตฟอร์มที่จะลงแต่ละวัน (กระจายตามความถี่ · ประมาณการ ไม่ใช่ตารางจริง)
 *   จุดเทา = มีโพสต์เดิมของแบรนด์วันนั้น · กรอบแดง = วันแน่นเกิน · ป้ายวันสำคัญ
 *   + แท่งจำนวนต่อแพลตฟอร์ม + ประมาณงานถ่าย
 * ใช้ได้เฉพาะในป๊อปนี้ (ไม่ใช่ปฏิทินทั่วไป — ปฏิทินเต็มใช้ DocCalendar)
 */
import { useMemo } from "react";
import { PlatformIcon } from "@/components/platform-icon";
import { useT } from "@/components/i18n";
import { addDaysKey, daysInRange, weekdayOf } from "@/lib/marketing/mass-plan";
import { platformMeta } from "../use-options";

export type OverviewPlat = { code: string; label: string; count: number };

/** กระจาย n โพสต์ลง days วันให้ห่างเท่า ๆ กัน → index วันที่ได้ */
function spread(n: number, days: number): number[] {
  if (n <= 0 || days <= 0) return [];
  return Array.from({ length: n }, (_, i) => Math.min(days - 1, Math.floor(((i + 0.5) * days) / n)));
}

export function MassPlanOverview({ start, end, plats, existingDates, specialDays, production }: {
  start: string; end: string;
  plats: OverviewPlat[];
  /** วันที่มีโพสต์เดิมของแบรนด์ (YYYY-MM-DD) */
  existingDates: string[];
  specialDays: { date: string; label: string }[];
  production: { min: number; max: number };
}) {
  const t = useT();
  const ok = !!start && !!end && start <= end;
  const n = ok ? Math.min(daysInRange(start, end), 62) : 0;
  const { cells, total, perDay } = useMemo(() => {
    const per: string[][] = Array.from({ length: n }, () => []);
    plats.forEach((p) => spread(p.count, n).forEach((d) => per[d].push(p.code)));
    // เริ่มวันจันทร์ของสัปดาห์แรก
    const lead = ok ? (weekdayOf(start) + 6) % 7 : 0;
    const totalCells = Math.ceil((lead + n) / 7) * 7;
    const out = Array.from({ length: totalCells }, (_, i) => {
      const di = i - lead;
      const key = ok ? addDaysKey(start, di) : "";
      return { key, inRange: di >= 0 && di < n, codes: di >= 0 && di < n ? per[di] : [] };
    });
    return { cells: out, total: plats.reduce((a, p) => a + p.count, 0), perDay: n ? plats.reduce((a, p) => a + p.count, 0) / n : 0 };
  }, [plats, n, start, ok]);
  const busy = Math.max(3, Math.ceil(perDay * 1.8));
  const existing = new Set(existingDates);
  const special = new Map(specialDays.map((d) => [d.date, d.label]));
  const max = Math.max(1, ...plats.map((p) => p.count));
  const WD = [t("จ", "M"), t("อ", "T"), t("พ", "W"), t("พฤ", "T"), t("ศ", "F"), t("ส", "S"), t("อา", "S")];

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div>
        <div className="text-sm font-medium text-slate-800">{t("ภาพรวมก่อนร่าง", "Preview before drafting")}</div>
        <div className="text-[11px] text-slate-500">{t("เปลี่ยนตามที่ตั้งทันที · จุดเทา = โพสต์เดิม · กรอบแดง = วันแน่นเกิน (ประมาณการ)", "Updates as you set · grey dot = existing post · red = crowded day (estimate)")}</div>
      </div>
      {!ok ? <div className="text-xs text-slate-400">{t("เลือกช่วงวันก่อน", "Pick a date range first")}</div> : (
        <>
          <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-slate-400">{WD.map((d, i) => <span key={i}>{d}</span>)}</div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((c, i) => {
              const sp = special.get(c.key);
              const crowd = c.codes.length >= busy && c.codes.length > 2;
              return (
                <div key={i} title={c.inRange ? `${c.key}${sp ? ` · ${sp}` : ""}${c.codes.length ? ` · ${c.codes.length} ${t("โพสต์", "posts")}` : ""}` : undefined}
                  className={`min-h-[44px] rounded-md border p-1 ${!c.inRange ? "border-transparent" : crowd ? "border-rose-300 bg-white" : "border-slate-200 bg-white"}`}>
                  {c.inRange && (
                    <>
                      <div className="flex items-center justify-between text-[10px] leading-none">
                        <span className="font-medium text-slate-600">{Number(c.key.slice(8))}</span>
                        <span className="flex items-center gap-0.5">
                          {sp && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                          {existing.has(c.key) && <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-0.5">
                        {c.codes.slice(0, 4).map((code, j) => <PlatformIcon key={j} code={code} iconKey={platformMeta(code)?.icon_key ?? null} size={11} />)}
                        {c.codes.length > 4 && <span className="text-[9px] text-slate-500">+{c.codes.length - 4}</span>}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          {specialDays.length > 0 && (
            <div className="text-[11px] text-amber-700"><span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" />{specialDays.map((d) => `${Number(d.date.slice(8))}/${Number(d.date.slice(5, 7))} ${d.label}`).join(" · ")}</div>
          )}
        </>
      )}
      <div className="rounded-lg border border-slate-200 bg-white p-2.5">
        <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-700">
          <span>{t("ต่อแพลตฟอร์ม", "Per platform")}</span><span className="text-slate-500">≈ {total} {t("โพสต์", "posts")}</span>
        </div>
        {plats.length === 0 ? <div className="text-xs text-slate-400">{t("ยังไม่ได้เลือกแพลตฟอร์ม", "No platform picked yet")}</div> : plats.map((p) => (
          <div key={p.code} className="my-1 flex items-center gap-2 text-xs">
            <PlatformIcon code={p.code} iconKey={platformMeta(p.code)?.icon_key ?? null} size={14} />
            <span className="w-20 truncate text-slate-600">{p.label}</span>
            <div className="h-2 flex-1 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-violet-500" style={{ width: `${Math.round((p.count / max) * 100)}%` }} /></div>
            <b className="w-7 text-right font-medium tabular-nums">{p.count}</b>
          </div>
        ))}
        {plats.length > 0 && (
          <div className="mt-1.5 text-[11px] text-slate-500">
            {t(`ทีมต้องทำรูป/คลิปจริง ≈ ${production.min === production.max ? production.max : `${production.min}–${production.max}`} ชิ้น`, `Team makes ≈ ${production.min === production.max ? production.max : `${production.min}–${production.max}`} visuals`)}
          </div>
        )}
      </div>
    </div>
  );
}
