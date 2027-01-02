"use client";
// ============================================================
// ⏰ แถวเวลาแนะนำ + สถานะ "ว่าง / มีโพสต์แล้ว" + เตือนชนเวลา — ใช้ร่วม: ลิ้นชักโพสต์ · ป๊อปสร้างโพสต์ · การ์ด Story
//   (เจ้าของเลือก 2026-12-14 แบบ A + ข้อเสนอ 1 ปุ่มบอกสถานะ · 2 เตือนชนบอกเลขโพสต์ กดเปิดได้)
//   กฎเลือกเวลา = lib/content-post-slot (นับทุกแบรนด์) · โหลดโพสต์ของวัน = getDaySlots (app/tasks/data.ts)
// ============================================================
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { clashesAt, recTimesForDay, slotStates, type SlotKind, type SlotTaken } from "@/lib/content-post-slot";
import { getDaySlots, type RecommendedTimes } from "../data";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WD_TH = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const WD_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** โพสต์ที่จองเวลาไว้แล้วของวัน (โหลดใหม่เมื่อเปลี่ยนวัน) */
export function useDaySlots(day: string, kind: SlotKind, excludeId?: string | null) {
  const [taken, setTaken] = useState<SlotTaken[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!DAY_RE.test(day)) { setTaken([]); return; }
    let alive = true;
    getDaySlots(day, { kind, excludeId }).then((r) => { if (alive) setTaken(r); }).catch(() => { if (alive) setTaken([]); });
    return () => { alive = false; };
  }, [day, kind, excludeId, tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { taken, reload };
}

const openPost = (id: string) => window.open(`/tasks/content-calendar?content=${encodeURIComponent(id)}`, "_blank", "noopener");
const who = (x: SlotTaken) => x.brand_label || x.content_no || "";

/** บรรทัดเตือนชนเวลา (ใช้ทั้งแถวเต็มและแบบชิปเหนือช่องเวลา) */
function ClashNote({ clash, allTaken, cur }: { clash: SlotTaken[]; allTaken: boolean; cur: string }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-1 text-[11px] text-amber-700">
      <Icon value="i:alert-triangle" />
      {allTaken
        ? t(`ทุกเวลาแนะนำของวันนี้มีโพสต์แล้ว — ${cur} ชนกับ`, `Every suggested time is taken — ${cur} clashes with`)
        : t(`${cur} ชนกับ`, `${cur} clashes with`)}
      {clash.map((x) => (
        <button key={x.id} type="button" onClick={() => openPost(x.id)} title={x.title ?? ""} className="underline hover:text-amber-900">{x.content_no || t("โพสต์อื่น", "another post")}{x.brand_label ? ` (${x.brand_label})` : ""}</button>
      ))}
      <span className="text-amber-600/80">· {t("แก้เวลาเองได้", "you can change the time")}</span>
    </div>
  );
}

/** ช่องวันที่+เวลา พร้อมเวลาแนะนำเป็นชิปเล็กเหนือช่อง (ป๊อปเพิ่มแผน/สร้างคอนเทนต์ · เจ้าของเลือก 2027-01-02)
 *  children = ช่องวันที่/เวลา · ขีดฆ่า = มีโพสต์แล้ว (ยังกดได้) · ยังไม่เลือกวัน = มีแต่ป้าย */
export function PostSlotField({ label, value, rec, excludeId, onPick, children }: {
  label: string; value: string; rec: RecommendedTimes; excludeId?: string | null; onPick: (time: string) => void; children: ReactNode;
}) {
  const t = useT();
  const day = value.slice(0, 10), cur = value.slice(11, 16);
  const { taken } = useDaySlots(day, "post", excludeId);
  const states = useMemo(() => (DAY_RE.test(day) ? slotStates(recTimesForDay(rec, day), taken) : []), [day, rec, taken]);
  const clash = useMemo(() => (DAY_RE.test(day) ? clashesAt(taken, cur) : []), [day, taken, cur]);
  return (
    <div>
      <div className="flex min-h-6 flex-wrap items-center gap-1">
        <span className="mr-auto text-xs font-medium text-slate-600">{label}</span>
        {states.length > 0 && <Icon value="i:bulb" size={12} className="text-violet-400" title={t("เวลาแนะนำของวันนี้", "Suggested times for this day")} />}
        {states.map((s) => {
          const busy = s.takenBy.length > 0, sel = s.time === cur;
          const tip = busy ? t(`มีโพสต์แล้ว: ${s.takenBy.map(who).join(", ")} กดใช้ได้ แต่จะชน`, `Taken: ${s.takenBy.map(who).join(", ")}. Click to use anyway`) : s.note || t("เวลาแนะนำ ยังว่าง", "Suggested, free");
          return (
            <button key={s.time} type="button" onClick={() => onPick(s.time)} title={tip} aria-label={`${s.time} ${tip}`} aria-pressed={sel}
              className={`h-6 rounded-full border px-2 text-[11px] tabular-nums ${sel ? "border-violet-600 bg-violet-600 text-white" : busy ? "border-slate-200 bg-slate-50 text-slate-400 line-through" : "border-violet-200 bg-white text-violet-700 hover:bg-violet-50"}`}>{s.time}</button>
          );
        })}
      </div>
      <div className="mt-1">{children}</div>
      {clash.length > 0 && <div className="mt-1"><ClashNote clash={clash} allTaken={states.length > 0 && states.every((s) => s.takenBy.length > 0)} cur={cur} /></div>}
    </div>
  );
}

/** แถวเวลาแนะนำของวัน · value = "YYYY-MM-DDTHH:MM" · onPick(HH:MM) */
export function PostSlotRow({ value, rec, kind = "post", excludeId, onPick, tone = "violet", autoNote }: {
  value: string; rec: RecommendedTimes; kind?: SlotKind; excludeId?: string | null;
  onPick: (time: string) => void; tone?: "violet" | "pink";
  /** ข้อความบอกว่าระบบเลือกเวลาให้ (โชว์ใต้แถว) */
  autoNote?: string | null;
}) {
  const t = useT();
  const day = value.slice(0, 10);
  const cur = value.slice(11, 16);
  const { taken } = useDaySlots(day, kind, excludeId);
  const states = useMemo(() => (DAY_RE.test(day) ? slotStates(recTimesForDay(rec, day), taken) : []), [day, rec, taken]);
  const clash = useMemo(() => clashesAt(taken, cur), [taken, cur]);
  if (!DAY_RE.test(day)) return null;
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  const c = tone === "pink"
    ? { lab: "text-pink-400", on: "bg-pink-600 text-white border-pink-600", free: "text-pink-700 bg-white border-pink-200 hover:bg-pink-100" }
    : { lab: "text-violet-400", on: "bg-violet-600 text-white border-violet-600", free: "text-violet-700 bg-white border-violet-200 hover:bg-violet-100" };
  return (
    <div className="mt-1.5 space-y-1">
      {states.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`text-[11px] ${c.lab}`}><Icon value="i:bulb" className="mr-1" />{t("เวลาแนะนำ", "Suggested")} ({t(WD_TH[dow], WD_EN[dow])}):</span>
          {states.map((s) => {
            const busy = s.takenBy.length > 0; const sel = s.time === cur;
            const tip = busy
              ? t(`มีโพสต์แล้ว: ${s.takenBy.map((x) => `${x.content_no ?? ""} ${x.brand_label ?? ""}`.trim()).join(", ")} — กดใช้เวลานี้ได้ (จะชน)`, `Taken: ${s.takenBy.map((x) => x.content_no ?? "").join(", ")} — click to use anyway`)
              : (s.note || t("ว่าง — กดใช้เวลานี้", "Free — click to use"));
            return (
              <button key={s.time} type="button" onClick={() => onPick(s.time)} title={tip}
                className={`inline-flex items-center gap-1 text-[11px] rounded-full border px-2.5 py-1 ${sel ? c.on : busy ? "bg-slate-50 text-slate-400 border-slate-200 line-through decoration-slate-300 hover:bg-slate-100" : c.free}`}>
                {s.time}
                {busy ? <span className="no-underline text-[10px]">· {who(s.takenBy[0])}{s.takenBy.length > 1 ? ` +${s.takenBy.length - 1}` : ""}</span>
                  : <span className={`text-[10px] ${sel ? "text-white/80" : "text-emerald-600"}`}>✓ {t("ว่าง", "free")}</span>}
              </button>
            );
          })}
        </div>
      )}
      {autoNote && !clash.length && <div className="text-[11px] text-slate-500">{autoNote}</div>}
      {clash.length > 0 && <ClashNote clash={clash} allTaken={states.length > 0 && states.every((x) => x.takenBy.length > 0)} cur={cur} />}
    </div>
  );
}
