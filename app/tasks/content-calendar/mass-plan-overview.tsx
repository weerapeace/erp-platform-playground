"use client";
/**
 * ภาพรวมก่อนร่าง — ฝั่งขวาของขั้น "ตั้งโจทย์" ในวางแผนแบบ Mass (เจ้าของเลือก 2026-12-15)
 *   ปฏิทินย่อ: โลโก้แพลตฟอร์มที่จะลงแต่ละวัน (กระจายตามความถี่ · ประมาณการ ไม่ใช่ตารางจริง)
 *   จุดเทา = มีโพสต์เดิมของแบรนด์วันนั้น · กรอบแดง = วันแน่นเกิน · ป้ายวันสำคัญ
 *   + แท่งจำนวนต่อแพลตฟอร์ม + ประมาณงานถ่าย
 *   วันที่ไม่ลง (เจ้าของเลือก 2026-12-28): กดวัน = ข้าม/เอากลับ · กดหัววัน = วันนั้นทุกสัปดาห์ · คลิกขวา/กดค้าง = เมนูของกลาง useContextMenu
 * ใช้ได้เฉพาะในป๊อปนี้ (ไม่ใช่ปฏิทินทั่วไป — ปฏิทินเต็มใช้ DocCalendar)
 */
import { useMemo } from "react";
import { createPortal } from "react-dom";
import { PlatformIcon } from "@/components/platform-icon";
import { useT } from "@/components/i18n";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { addDaysKey, daysInRange, openDays, weekdayOf } from "@/lib/marketing/mass-plan";
import { platformMeta } from "../use-options";

export type OverviewPlat = { code: string; label: string; count: number };

/** กระจาย n โพสต์ลง days วันให้ห่างเท่า ๆ กัน → index วันที่ได้ */
function spread(n: number, days: number): number[] {
  if (n <= 0 || days <= 0) return [];
  return Array.from({ length: n }, (_, i) => Math.min(days - 1, Math.floor(((i + 0.5) * days) / n)));
}

export function MassPlanOverview({ start, end, plats, existingDates, specialDays, production, skipDays, onToggleDays }: {
  start: string; end: string;
  plats: OverviewPlat[];
  /** วันที่มีโพสต์เดิมของแบรนด์ (YYYY-MM-DD) */
  existingDates: string[];
  specialDays: { date: string; label: string }[];
  production: { min: number; max: number };
  /** วันที่ไม่ลง (YYYY-MM-DD) */
  skipDays: ReadonlySet<string>;
  /** ข้าม/เอากลับ วันเหล่านี้ (skip = true ข้าม) */
  onToggleDays: (days: string[], skip: boolean) => void;
}) {
  const t = useT();
  const ctx = useContextMenu();
  const ok = !!start && !!end && start <= end;
  const n = ok ? Math.min(daysInRange(start, end), 62) : 0;
  const { cells, total, perDay } = useMemo(() => {
    const per: string[][] = Array.from({ length: n }, () => []);
    const open = ok ? openDays(start, addDaysKey(start, n - 1), skipDays).map((d) => daysInRange(start, d) - 1) : [];   // index วันที่ยังลงได้
    plats.forEach((p) => spread(p.count, open.length).forEach((i) => per[open[i]].push(p.code)));
    // เริ่มวันจันทร์ของสัปดาห์แรก
    const lead = ok ? (weekdayOf(start) + 6) % 7 : 0;
    const totalCells = Math.ceil((lead + n) / 7) * 7;
    const out = Array.from({ length: totalCells }, (_, i) => {
      const di = i - lead;
      const key = ok ? addDaysKey(start, di) : "";
      return { key, inRange: di >= 0 && di < n, codes: di >= 0 && di < n ? per[di] : [] };
    });
    const sum = plats.reduce((a, p) => a + p.count, 0);
    return { cells: out, total: sum, perDay: open.length ? sum / open.length : 0 };
  }, [plats, n, start, ok, skipDays]);
  const busy = Math.max(3, Math.ceil(perDay * 1.8));
  const existing = new Set(existingDates);
  const special = new Map(specialDays.map((d) => [d.date, d.label]));
  const max = Math.max(1, ...plats.map((p) => p.count));
  const WD = [t("จ", "M"), t("อ", "T"), t("พ", "W"), t("พฤ", "T"), t("ศ", "F"), t("ส", "S"), t("อา", "S")];
  const WD_FULL = [t("จันทร์", "Monday"), t("อังคาร", "Tuesday"), t("พุธ", "Wednesday"), t("พฤหัส", "Thursday"), t("ศุกร์", "Friday"), t("เสาร์", "Saturday"), t("อาทิตย์", "Sunday")];
  const days = cells.filter((c) => c.inRange).map((c) => c.key);
  const wdOf = (key: string) => (weekdayOf(key) + 6) % 7;   // 0 = จันทร์
  const dm = (key: string) => `${Number(key.slice(8))}/${Number(key.slice(5, 7))}`;
  const allSkipped = (list: string[]) => list.length > 0 && list.every((d) => skipDays.has(d));
  const toggle = (list: string[]) => onToggleDays(list, !allSkipped(list));
  /** เมนูคลิกขวาของวัน — ทุกคำสั่งมีทางกดปกติด้วย (กดวัน / กดหัววัน) */
  const dayMenu = (key: string): ContextMenuItem[] => {
    const monday = addDaysKey(key, -wdOf(key));
    const week = days.filter((d) => d >= monday && d <= addDaysKey(monday, 6));
    const same = days.filter((d) => wdOf(d) === wdOf(key));
    const rest = days.filter((d) => d >= key);
    const row = (k: string, list: string[], th: string, en: string): ContextMenuItem => {
      const on = allSkipped(list);
      return { key: k, label: on ? t(`กลับมาลง${th}`, `Post again: ${en}`) : t(`ไม่ลง${th}`, `Skip ${en}`), onSelect: () => onToggleDays(list, !on) };
    };
    return [
      row("day", [key], `วันนี้ (${dm(key)})`, `this day (${dm(key)})`),
      ...(same.length > 1 ? [row("weekday", same, `ทุกวัน${WD_FULL[wdOf(key)]} (${same.length} วัน)`, `every ${WD_FULL[wdOf(key)]} (${same.length} days)`)] : []),
      ...(week.length > 1 ? [row("week", week, `ทั้งสัปดาห์ของวันนี้ (${dm(week[0])}–${dm(week[week.length - 1])})`, `this whole week (${dm(week[0])}–${dm(week[week.length - 1])})`)] : []),
      ...(rest.length > 1 ? [row("rest", rest, `ตั้งแต่วันนี้ถึงสิ้นช่วง (${rest.length} วัน)`, `from this day to the end (${rest.length} days)`)] : []),
    ];
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div>
        <div className="text-sm font-medium text-slate-800">{t("ภาพรวมก่อนร่าง", "Preview before drafting")}</div>
        <div className="text-[11px] text-violet-700">{t("กดวันที่จะไม่ลงเพื่อข้าม · กดหัววัน = ทุกสัปดาห์ · คลิกขวา/กดค้าง = เมนู", "Click a day to skip it · weekday header = every week · right-click / long-press = menu")}</div>
        <div className="text-[11px] text-slate-500">{t("เปลี่ยนตามที่ตั้งทันที · จุดเทา = โพสต์เดิม · กรอบแดง = วันแน่นเกิน (ประมาณการ)", "Updates as you set · grey dot = existing post · red = crowded day (estimate)")}</div>
      </div>
      {!ok ? <div className="text-xs text-slate-400">{t("เลือกช่วงวันก่อน", "Pick a date range first")}</div> : (
        <>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500">
            {WD.map((d, i) => {
              const list = days.filter((k) => wdOf(k) === i);
              const on = allSkipped(list);
              return (
                <button key={i} type="button" disabled={!list.length} onClick={() => toggle(list)} aria-pressed={on}
                  title={on ? t(`เอาวัน${WD_FULL[i]}กลับมาลง`, `Post on ${WD_FULL[i]}s again`) : t(`ไม่ลงทุกวัน${WD_FULL[i]}`, `Skip every ${WD_FULL[i]}`)}
                  className={`h-7 rounded-md ${on ? "bg-rose-100 text-rose-700" : "hover:bg-slate-200/70"}`}>{d}</button>
              );
            })}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((c, i) => {
              const sp = special.get(c.key);
              const crowd = c.codes.length >= busy && c.codes.length > 2;
              if (!c.inRange) return <div key={i} className="min-h-[44px]" />;
              const off = skipDays.has(c.key);
              const info = [c.key, off ? t("ไม่ลงวันนี้", "Skipped") : "", sp ?? "", c.codes.length ? `${c.codes.length} ${t("โพสต์", "posts")}` : ""].filter(Boolean).join(" · ");
              return (
                <button key={i} type="button" aria-pressed={off} aria-label={info} title={info} onClick={() => toggle([c.key])}
                  {...ctx.bind(() => dayMenu(c.key), { title: `${WD_FULL[wdOf(c.key)]} ${dm(c.key)}` })}
                  className={`flex min-h-[44px] select-none flex-col justify-start rounded-md border p-1 text-left transition [-webkit-touch-callout:none] ${off ? "border-rose-200 bg-rose-50" : crowd ? "border-rose-300 bg-white hover:border-violet-300" : "border-slate-200 bg-white hover:border-violet-300"}`}>
                    <>
                      <div className="flex w-full items-center justify-between text-[10px] leading-none">
                        <span className={`font-medium ${off ? "text-rose-600 line-through" : "text-slate-600"}`}>{Number(c.key.slice(8))}</span>
                        <span className="flex items-center gap-0.5">
                          {sp && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                          {existing.has(c.key) && <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-0.5">
                        {off && <span className="text-[10px] leading-tight text-rose-600">{t("ไม่ลง", "Skip")}</span>}
                        {c.codes.slice(0, 4).map((code, j) => <PlatformIcon key={j} code={code} iconKey={platformMeta(code)?.icon_key ?? null} size={11} />)}
                        {c.codes.length > 4 && <span className="text-[9px] text-slate-500">+{c.codes.length - 4}</span>}
                      </div>
                    </>
                </button>
              );
            })}
          </div>
          {/* แผ่นเมนูมือถืออยู่ชั้นนอกสุด — ไม่โดนกรอบเลื่อน/sticky ของป๊อปบัง */}
          {ctx.element && createPortal(ctx.element, document.body)}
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
