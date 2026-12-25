"use client";

/** 🎁 กล่องงานพิเศษที่หน้าแพ็ค (สเปก 6 ธ.ค. · 🔒 ล็อกจนกว่าเสร็จ: แบบ A + ข้อเสนอ 1-4 · 2026-12-25) — กติกา lib/packing-special
 *   ยังไม่รับทราบ = กล่องชมพูเต็มกว้าง ตัวใหญ่ ติดบนจอตอนเลื่อน + ปุ่มรับทราบ
 *   รับทราบแล้ว แต่งานยังไม่เสร็จ = กล่องเปิดค้าง + ปุ่มติ๊กทีละงาน (แตะซ้ำ = เลิกติ๊ก · การ์ด *PK-SPDONE ก็ได้)
 *   เสร็จครบ / หัวหน้าปลดล็อก / ปิดสวิตช์ล็อก = แถบเล็กติดบน (กดเพื่อดูเต็มอีกครั้ง)
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT, useLang } from "@/components/i18n";
import { specialSummary, type SpecialItem, type SpecialKind } from "@/lib/packing";
import { specialDone, specialJobs, specialLeft, specialTodo, specialUntickable, type SpecialState } from "@/lib/packing-special";

const SPECIAL_ICON: Record<SpecialKind, string> = { engrave: "edit", wrap: "gift", card: "mail", size: "ruler", other: "note" };
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });

export function SpecialAlert({ items, state, lock, canUnlock, busy, ackAt, ackBy, station, onAck, onTick, onUnlock, onRecheck, cardHref }: {
  items: SpecialItem[]; state: SpecialState;
  /** ล็อกการจบออเดอร์จนกว่าจะติ๊กครบไหม (สวิตช์กลาง · งานส่งตาม = ไม่ล็อก) */ lock: boolean;
  /** หัวหน้า (packing.manage) ปลดล็อกได้ */ canUnlock: boolean; busy: boolean;
  ackAt: string | null; ackBy: string | null; station: string; onAck: () => void;
  onTick: (it: SpecialItem, on: boolean) => void; onUnlock: (on: boolean) => void; onRecheck: () => void; cardHref: string | null;
}) {
  const t = useT();
  const { lang } = useLang();
  const [expand, setExpand] = useState(false);
  const jobs = specialJobs(items, state), info = items.filter((i) => !jobs.includes(i));
  const todo = specialTodo(items, state);
  const left = lock ? specialLeft(items, state) : [];
  const unlocked = lock && todo.length > 0 && !left.length ? state.unlock : null;
  if (ackAt && !expand && !left.length) {
    return (
      <button type="button" onClick={(e) => { e.currentTarget.blur(); setExpand(true); }} title={t("กดเพื่อดูงานพิเศษเต็ม ๆ อีกครั้ง", "Tap to see the special work in full again")}
        className="sticky top-2 z-20 flex w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl border border-pink-300 bg-pink-50 px-3 py-2 text-left text-sm text-pink-900 shadow-sm">
        <Icon name="done" /> <b>{t("งานพิเศษ:", "Special work:")}</b> <span className="min-w-0 flex-1 truncate">{specialSummary(items, 120, lang === "en" ? "en" : "th")}</span>
        {todo.length > 0 ? <span className="rounded bg-red-600 px-1.5 text-xs font-bold text-white">{t("ยังไม่เสร็จ", "Not done")} {todo.length}</span>
          : jobs.length > 0 && <span className="rounded bg-emerald-600 px-1.5 text-xs font-bold text-white">{t("เสร็จครบ", "All done")}</span>}
        {unlocked && <span className="rounded bg-amber-200 px-1.5 text-xs font-semibold text-amber-900">{t("หัวหน้าปลดล็อก", "Unlocked")}{unlocked.by ? ` · ${unlocked.by}` : ""}</span>}
        <span className="text-xs text-pink-700">{t("รับทราบ", "Acknowledged")} {hhmm(ackAt)}{station ? ` · ${station}` : ""}{ackBy ? ` · ${ackBy}` : ""}</span>
      </button>
    );
  }
  return (
    <div className={`z-20 rounded-2xl border-4 p-3 shadow-md sm:p-4 ${ackAt ? "border-pink-300 bg-pink-50" : "sticky top-2 border-pink-500 bg-pink-50"}`} role="region" aria-label={t("งานพิเศษ", "Special work")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xl font-black text-pink-900 sm:text-2xl lg:text-3xl" role={ackAt ? undefined : "alert"}><Icon name="warning" /> {t(`ออเดอร์นี้มีงานพิเศษ ${items.length} อย่าง`, `This order has ${items.length} special task(s)`)}</p>
        {jobs.length > 0 && <span className={`rounded-full px-3 py-1 text-sm font-bold tabular-nums text-white ${todo.length ? "bg-red-600" : "bg-emerald-600"}`}>{t("เสร็จ", "Done")} {jobs.length - todo.length}/{jobs.length}</span>}
      </div>
      {ackAt && left.length > 0 && <p className="mt-1 text-sm font-semibold text-red-700">{t("ทำเสร็จแล้วแตะทีละงาน — ยังไม่ครบ กดแพ็คเสร็จไม่ได้", "Tap each task once it's really done — you can't finish until all are ticked")}</p>}
      {jobs.length > 0 && (
        <ul className="mt-2 grid gap-2">
          {jobs.map((i) => {
            const done = specialDone(i, state);
            const can = !!ackAt && !busy && (!done || specialUntickable(i, state));
            return (
              <li key={i.keys.join("|")}>
                <button type="button" aria-pressed={done} disabled={!can} onClick={(e) => { e.currentTarget.blur(); onTick(i, !done); }}
                  className={`flex min-h-[60px] w-full items-center gap-3 rounded-xl border-2 bg-white px-3 py-2 text-left text-lg font-bold lg:text-2xl ${done ? "border-emerald-400 bg-emerald-50 text-emerald-900" : "border-red-400 text-red-800"} ${can ? "hover:shadow" : "cursor-default"} ${busy ? "opacity-60" : ""}`}>
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full border-2 ${done ? "border-emerald-600 bg-emerald-600 text-white" : "border-red-400 bg-white text-transparent"}`}><Icon name="done" /></span>
                  <Icon name={SPECIAL_ICON[i.kind]} />
                  <span className="min-w-0 flex-1 break-words">{i.label}{i.text ? <>: <span className="font-black">{i.text}</span></> : null}</span>
                  {ackAt && <span className="shrink-0 text-xs font-semibold sm:text-sm">{done ? t("เสร็จแล้ว", "Done") : t("แตะเมื่อเสร็จ", "Tap when done")}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {info.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {info.map((i) => (
            <span key={i.keys.join("|")} className="inline-flex max-w-full items-center gap-2 rounded-xl border-2 border-pink-300 bg-white px-3 py-2 text-lg font-bold text-pink-900">
              <Icon name={SPECIAL_ICON[i.kind]} />
              <span className="min-w-0 break-words">{i.label}{i.text ? <>: <span className="font-black">{i.text}</span></> : null}</span>
            </span>
          ))}
        </div>
      )}
      {unlocked && (
        <p className="mt-2 rounded-lg bg-amber-100 px-3 py-2 text-sm text-amber-900">{t("หัวหน้าอนุญาตให้แพ็คก่อน", "Supervisor allowed packing first")}{unlocked.by ? ` · ${unlocked.by}` : ""} {hhmm(unlocked.at)}{unlocked.reason ? ` — ${unlocked.reason}` : ""}
          {canUnlock && <button type="button" disabled={busy} onClick={(e) => { e.currentTarget.blur(); onUnlock(false); }} className="ml-2 underline disabled:opacity-50">{t("ล็อกกลับ", "Lock again")}</button>}
        </p>
      )}
      {cardHref && <a href={cardHref} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-medium text-pink-700 underline">{t("เปิดการ์ด ↗", "Open card ↗")}</a>}
      {!ackAt ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={(e) => { e.currentTarget.blur(); onAck(); }} className="rounded-xl bg-pink-600 px-6 py-3 text-xl font-bold text-white hover:bg-pink-700">{t("รับทราบ", "Acknowledged")}</button>
          <span className="text-sm text-pink-800">{t("ยิงการ์ด \"รับทราบ\" · หรือกด Space / Enter / แป้นเหยียบ", "Scan the \"Acknowledged\" card · or press Space / Enter / pedal")}</span>
        </div>
      ) : !left.length && (
        <button type="button" onClick={(e) => { e.currentTarget.blur(); setExpand(false); }} className="mt-3 text-sm text-pink-700 underline">{t("ย่อ (รับทราบแล้ว", "Collapse (acknowledged")} {hhmm(ackAt)})</button>
      )}
      {left.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-pink-200 pt-2">
          {canUnlock && <button type="button" disabled={busy} onClick={(e) => { e.currentTarget.blur(); onUnlock(true); }} className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900 disabled:opacity-50"><Icon name="lock" /> {t("หัวหน้าอนุญาตให้แพ็คก่อน", "Supervisor: allow packing first")}</button>}
          <button type="button" disabled={busy} onClick={(e) => { e.currentTarget.blur(); onRecheck(); }} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 disabled:opacity-50">{t("เช็กอีกครั้ง", "Check again")}</button>
          {!canUnlock && <span className="text-xs text-pink-800">{t("ต้องแพ็คก่อนงานเสร็จ? ให้หัวหน้าเปิดออเดอร์นี้ในหน้าแพ็คเครื่องหัวหน้า กดอนุญาต แล้วกด \"เช็กอีกครั้ง\"", "Need to pack before it's done? Ask a supervisor to open this order on their own packing page and allow it, then press \"Check again\"")}</span>}
        </div>
      )}
    </div>
  );
}
