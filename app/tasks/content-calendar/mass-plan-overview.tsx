"use client";
/**
 * ภาพรวมก่อนร่าง — ฝั่งขวาของขั้น "ตั้งโจทย์" ในวางแผนแบบ Mass (เจ้าของเลือก 2026-12-15)
 *   ชิปต่อชิ้นงาน (เจ้าของเลือก 2027-01-02): สี + ไอคอนตามแบบ (รูปเดียว/อัลบั้ม/คลิป/สตอรี่) ตามด้วยโลโก้ทุกช่องทางที่ลงโพสต์นั้น
 *   สลับดู โพสต์ / Story / ทั้งหมด — เปิดมาเป็นโพสต์ (สตอรี่เยอะจนบัง)
 *   ปฏิทินย่อ: สิ่งที่จะลงแต่ละวัน (กระจายตามความถี่ · ประมาณการ ไม่ใช่ตารางจริง)
 *   จุดเทา = มีโพสต์เดิมของแบรนด์วันนั้น · กรอบแดง = วันแน่นเกิน · ป้ายวันสำคัญ
 *   + แท่งจำนวนต่อแพลตฟอร์ม + ประมาณงานถ่าย
 *   กดวัน = เปิดรายละเอียดของวัน (mass-day-detail · เจ้าของเลือก 2027-01-02) · ถูก = เลือกเรื่องครบแล้ว · ประกาย = มีไอเดีย AI รอเลือก
 *   วันที่ไม่ลง: คลิกขวา/กดค้างที่วันหรือหัววัน = เมนูของกลาง useContextMenu (กดปกติไม่ข้ามวันอีกแล้ว)
 *   ลากไอคอนโพสต์ไปวางวันอื่น = ย้ายวัน (เจ้าของสั่ง 2027-01-02 · มือถือกดค้างที่ไอคอนแล้วลาก) · วันที่ไม่ลงวางไม่ได้
 * ใช้ได้เฉพาะในป๊อปนี้ (ไม่ใช่ปฏิทินทั่วไป — ปฏิทินเต็มใช้ DocCalendar)
 */
import { useMemo, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useDragReorder } from "@/components/sortable-list";
import { PlatformIcon } from "@/components/platform-icon";
import { useT } from "@/components/i18n";
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";
import { addDaysKey, daysInRange, weekdayOf } from "@/lib/marketing/mass-plan";
import { useMediaQuery } from "@/lib/use-media-query";
import { PIECE_KINDS, PIECE_KIND_LOOK, type PieceKind } from "@/lib/marketing/mass-pieces";
import { optionsOf, slotDone, type DaySlot, type MassIdeas } from "@/lib/marketing/mass-ideas";
import { platformMeta } from "../use-options";
import { KindMark } from "./mass-kind-mark";

export type OverviewPlat = { code: string; label: string; count: number };

/** ชิ้นงาน 1 แบบที่ทีมทำ (เชื่อมหลายช่องทาง = ชิ้นเดียว) */
export type OverviewUnit = { id: string; kind: PieceKind; platforms: string[]; count: number };

export function MassPlanOverview({ start, end, units, plats, existingDates, specialDays, production, skipDays, onToggleDays, skipMenu, slots, ideas, openDay, onOpenDay, onMoveSlot }: {
  start: string; end: string;
  units: OverviewUnit[];
  plats: OverviewPlat[];
  /** วันที่มีโพสต์เดิมของแบรนด์ (YYYY-MM-DD) */
  existingDates: string[];
  specialDays: { date: string; label: string }[];
  production: { min: number; max: number };
  /** วันที่ไม่ลง (YYYY-MM-DD) */
  skipDays: ReadonlySet<string>;
  /** ข้าม/เอากลับ วันเหล่านี้ (skip = true ข้าม) */
  onToggleDays: (days: string[], skip: boolean) => void;
  /** คำสั่งเรื่องวันที่ไม่ลงของทั้งแผน (วันหยุดบริษัท · ย้าย/ตัดโพสต์ · ล้าง) ต่อท้ายเมนูคลิกขวา */
  skipMenu: ContextMenuItem[];
  /** โพสต์ไหนตกวันไหน (spreadSlots) */
  slots: DaySlot[];
  ideas: MassIdeas;
  /** วันที่เปิดรายละเอียดอยู่ */
  openDay: string | null;
  onOpenDay: (day: string) => void;
  /** ลากโพสต์ไปวางวันอื่น */
  onMoveSlot: (key: string, day: string) => void;
}) {
  const t = useT();
  const ctx = useContextMenu();
  const drag = useDragReorder(() => {}, { onDropTarget: (i, day) => { const s = slots[i]; if (s && s.date !== day) onMoveSlot(s.key, day); } });   // i = ลำดับใน slots · วันในปฏิทิน = ที่วาง
  const desk = useMediaQuery("(hover: hover) and (min-width: 640px)");
  const [pick, setPick] = useState<"post" | "story" | "all">("post");
  const sumOf = (list: OverviewUnit[]) => list.reduce((a, u) => a + u.count, 0);
  const stories = units.filter((u) => u.kind === "story"), others = units.filter((u) => u.kind !== "story");
  const mixed = stories.length > 0 && others.length > 0;
  const view = mixed ? pick : "all";   // มีแบบเดียว = ไม่ต้องสลับ
  const ok = !!start && !!end && start <= end;
  const n = ok ? Math.min(daysInRange(start, end), 62) : 0;
  const { cells, perDay } = useMemo(() => {
    const unitOf = new Map(units.map((u) => [u.id, u]));
    const per = new Map<string, { s: DaySlot; u: OverviewUnit }[]>();
    let shown = 0;
    for (const s of slots) {
      const u = unitOf.get(s.unit);
      if (!u || (view !== "all" && (u.kind === "story") !== (view === "story"))) continue;
      shown++; per.set(s.date, [...(per.get(s.date) ?? []), { s, u }]);
    }
    // เริ่มวันจันทร์ของสัปดาห์แรก
    const lead = ok ? (weekdayOf(start) + 6) % 7 : 0;
    const totalCells = Math.ceil((lead + n) / 7) * 7;
    const out = Array.from({ length: totalCells }, (_, i) => {
      const di = i - lead;
      const key = ok ? addDaysKey(start, di) : "";
      return { key, inRange: di >= 0 && di < n, list: di >= 0 && di < n ? per.get(key) ?? [] : [] };
    });
    return { cells: out, perDay: shown / Math.max(1, out.filter((c) => c.inRange && !skipDays.has(c.key)).length) };
  }, [units, slots, view, n, start, ok, skipDays]);
  const total = plats.reduce((a, p) => a + p.count, 0);
  const kinds = PIECE_KINDS.filter((k) => units.some((u) => u.kind === k.value && u.count > 0));
  const unitText = (u: OverviewUnit) => { const k = PIECE_KINDS.find((x) => x.value === u.kind); return `${k ? t(k.label, k.label_en) : ""}: ${u.platforms.map((c) => plats.find((p) => p.code === c)?.label ?? c).join(" + ")}`; };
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
  /** เมนูคลิกขวาของหัววัน */
  const weekdayMenu = (i: number, list: string[]): ContextMenuItem[] => {
    const on = allSkipped(list);
    return [{ key: "weekday", label: on ? t(`กลับมาลงทุกวัน${WD_FULL[i]}`, `Post on ${WD_FULL[i]}s again`) : t(`ไม่ลงทุกวัน${WD_FULL[i]} (${list.length} วัน)`, `Skip every ${WD_FULL[i]} (${list.length} days)`), onSelect: () => onToggleDays(list, !on) }, ...skipMenu];
  };
  /** เมนูคลิกขวาของวัน */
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
      { key: "open", label: t("เปิดรายละเอียด", "Open details"), onSelect: () => onOpenDay(key) },
      row("day", [key], `วันนี้ (${dm(key)})`, `this day (${dm(key)})`),
      ...(same.length > 1 ? [row("weekday", same, `ทุกวัน${WD_FULL[wdOf(key)]} (${same.length} วัน)`, `every ${WD_FULL[wdOf(key)]} (${same.length} days)`)] : []),
      ...(week.length > 1 ? [row("week", week, `ทั้งสัปดาห์ของวันนี้ (${dm(week[0])}–${dm(week[week.length - 1])})`, `this whole week (${dm(week[0])}–${dm(week[week.length - 1])})`)] : []),
      ...(rest.length > 1 ? [row("rest", rest, `ตั้งแต่วันนี้ถึงสิ้นช่วง (${rest.length} วัน)`, `from this day to the end (${rest.length} days)`)] : []),
      ...skipMenu,
    ];
  };

  /** ลากที่ไอคอน — ไม่ให้กดค้างของวัน (เมนูไม่ลง) ทำงานซ้อน */
  const dragProps = (s: DaySlot) => {
    const p = drag.holdProps(slots.indexOf(s));
    return { ...p, onPointerDown: (e: ReactPointerEvent<HTMLElement>) => { if (e.pointerType !== "mouse") e.stopPropagation(); p.onPointerDown(e); } };
  };

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <div>
        <div className="text-sm font-medium text-slate-800">{t("ภาพรวมก่อนร่าง", "Preview before drafting")}</div>
        <div className="text-[11px] text-violet-700">{desk ? t("กดวัน = รายละเอียดและไอเดีย · ลากไอคอน = ย้ายวัน · คลิกขวา = ไม่ลง", "Click a day = details and ideas · drag an icon = move the day · right-click = skip") : t("แตะวัน = รายละเอียดและไอเดีย · กดค้างที่ไอคอนแล้วลาก = ย้ายวัน · กดค้างที่ว่างในวัน = ไม่ลง", "Tap a day = details and ideas · hold an icon and drag = move the day · hold an empty spot = skip")}</div>
        <div className="text-[11px] text-slate-500">{t("เปลี่ยนตามที่ตั้งทันที · จุดเทา = โพสต์เดิม · กรอบแดง = วันแน่นเกิน (ประมาณการ)", "Updates as you set · grey dot = existing post · red = crowded day (estimate)")}</div>
      </div>
      {!ok ? <div className="text-xs text-slate-400">{t("เลือกช่วงวันก่อน", "Pick a date range first")}</div> : (
        <>
          {mixed && <Choice use="one" fill collapseAtMobile={false} value={pick} onChange={setPick} options={[
            { key: "post", label: "โพสต์", label_en: "Posts", count: sumOf(others) },
            { key: "story", label: "Story", count: sumOf(stories) },
            { key: "all", label: "ทั้งหมด", label_en: "All", count: sumOf(units) },
          ]} />}
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500">
            {WD.map((d, i) => {
              const list = days.filter((k) => wdOf(k) === i);
              const on = allSkipped(list);
              return (
                <div key={i} title={t(`คลิกขวา/กดค้าง = ไม่ลงทุกวัน${WD_FULL[i]}`, `Right-click / long-press = skip every ${WD_FULL[i]}`)}
                  {...(list.length ? ctx.bind(() => weekdayMenu(i, list), { title: WD_FULL[i] }) : {})}
                  className={`flex h-7 select-none items-center justify-center rounded-md [-webkit-touch-callout:none] ${on ? "bg-rose-100 text-rose-700" : ""}`}>{d}</div>
              );
            })}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((c, i) => {
              const sp = special.get(c.key);
              const crowd = c.list.length >= busy && c.list.length > 2;
              if (!c.inRange) return <div key={i} className="min-h-[44px]" />;
              const off = skipDays.has(c.key);
              const done = c.list.length > 0 && c.list.every(({ s }) => slotDone(s.plan));
              const waiting = !done && c.list.some(({ s }) => !slotDone(s.plan) && optionsOf(ideas, s.key).length > 0);
              const info = [c.key, off ? t("ไม่ลงวันนี้", "Skipped") : "", sp ?? "", ...c.list.map(({ s, u }) => { const title = s.plan?.title.trim(); return title ? `${unitText(u)} — ${title}` : unitText(u); })].filter(Boolean).join(" · ");
              return (
                <button key={i} type="button" aria-pressed={openDay === c.key} aria-label={[info, done ? t("เลือกเรื่องครบแล้ว", "All chosen") : waiting ? t("มีไอเดียรอเลือก", "Ideas waiting") : ""].filter(Boolean).join(" · ")} title={info} onClick={() => onOpenDay(c.key)} data-reorder-drop={c.key}
                  {...ctx.bind(() => dayMenu(c.key), { title: `${WD_FULL[wdOf(c.key)]} ${dm(c.key)}` })}
                  className={`flex min-h-[44px] select-none flex-col justify-start rounded-md border p-1 text-left transition [-webkit-touch-callout:none] data-[drop-over]:ring-2 ${off ? "data-[drop-over]:ring-rose-400" : "data-[drop-over]:bg-violet-50 data-[drop-over]:ring-violet-400"} ${openDay === c.key ? "ring-2 ring-violet-500 " : ""}${off ? "border-rose-200 bg-rose-50" : crowd ? "border-rose-300 bg-white hover:border-violet-300" : "border-slate-200 bg-white hover:border-violet-300"}`}>
                    <>
                      <div className="flex w-full items-center justify-between text-[10px] leading-none">
                        <span className={`font-medium ${off ? "text-rose-600 line-through" : "text-slate-600"}`}>{Number(c.key.slice(8))}</span>
                        <span className="flex items-center gap-0.5">
                          {!off && done && <span className="text-emerald-600"><Icon name="done" /></span>}
                          {!off && waiting && <span className="text-violet-600"><Icon name="ai" /></span>}
                          {sp && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />}
                          {existing.has(c.key) && <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-0.5">
                        {off && <span className="text-[10px] leading-tight text-rose-600">{t("ไม่ลง", "Skip")}</span>}
                        {c.list.slice(0, c.list.length > 3 ? 2 : 3).map(({ s, u }) => (
                          <span key={s.key} {...dragProps(s)} className={`inline-flex max-w-full cursor-grab flex-wrap items-center gap-0.5 rounded px-0.5 py-px text-[11px] ${drag.dragIdx != null && slots[drag.dragIdx]?.key === s.key ? "opacity-40 " : ""}${PIECE_KIND_LOOK[u.kind].cls}`}>
                            <KindMark kind={u.kind} />
                            {u.platforms.map((code) => <PlatformIcon key={code} code={code} iconKey={platformMeta(code)?.icon_key ?? null} size={11} title={false} />)}
                          </span>
                        ))}
                        {c.list.length > 3 && <span className="text-[10px] text-slate-500">+{c.list.length - 2}</span>}
                      </div>
                    </>
                </button>
              );
            })}
          </div>
          {kinds.length > 0 && (
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-600">
              {kinds.map((k) => <span key={k.value} className="inline-flex items-center gap-1"><KindMark kind={k.value} />{t(k.label, k.label_en)}</span>)}
            </div>
          )}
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
