"use client";
/**
 * แถบของพนักงานที่เลือกในภาพ (2026-12-30 · เจ้าของเลือก "ปรับพนักงานในผังโกดัง 3D" แบบ A + ข้อเสนอ 1, 2, 3, 5)
 *   กดตัวคน → จุดส้มรอบโต๊ะ = ย้ายไปยืนตรงนั้น · เลือกนั่ง/ยืน · หมุนตัวทีละ 90° · ย้อน · เอาออก
 */
import { Choice } from "@/components/choice";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { WhPerson } from "@/lib/warehouse-people";
import { LookPic } from "./people-panel";

export function PersonBar({ person, name, place, spots, free, sit, canUndo, onPose, onTurn, onUndo, onRemove, onClose }: {
  person: WhPerson | undefined; name: string; place: string;
  /** โต๊ะ = เลือกจุด/ท่า/ทิศได้ · เครื่องจักร = นั่งตรงเก้าอี้เสมอ */
  spots: boolean; free: number; sit: boolean; canUndo: boolean;
  onPose: (v: "sit" | "stand") => void; onTurn: () => void; onUndo: () => void; onRemove: () => void; onClose: () => void;
}) {
  const t = useT();
  const btn = "inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-sm sm:px-2.5 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div className="flex w-[calc(100vw-3rem)] max-w-md flex-col gap-1.5 rounded-xl border border-amber-200 bg-white/95 px-2 py-1.5 text-slate-700 shadow-sm">
      <div className="flex min-w-0 items-center gap-2">
        {person && <LookPic look={person.look} own={person.own} size={22} />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-800">{name}<span className="ml-1.5 text-xs font-normal text-slate-500">{place}</span></span>
          <span className="block text-xs text-amber-700">{!spots ? t("คนที่เครื่องนั่งตรงเก้าอี้เสมอ", "At a machine, people always sit at the chair") : free ? t("กดจุดส้มรอบโต๊ะ = ย้ายไปตรงนั้น", "Press an orange dot to move there") : t("รอบโต๊ะไม่มีจุดว่างแล้ว", "No free spot around this table")}</span>
        </span>
        <button type="button" className={`${btn} w-9 shrink-0 px-0`} onClick={onClose} title={t("ปิด (Esc)", "Close (Esc)")} aria-label={t("ปิด", "Close")}><Icon name="x" /></button>
      </div>
      <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
        {spots && <Choice use="one" collapseAtMobile={false} value={sit ? "sit" : "stand"} onChange={onPose} options={[{ key: "sit", label: "นั่ง", label_en: "Sit", icon: "i:armchair" }, { key: "stand", label: "ยืน", label_en: "Stand", icon: "i:user" }]} />}
        {spots && <button type="button" className={btn} onClick={onTurn}><Icon value="i:refresh" />{t("หมุน 90°", "Turn 90°")}</button>}
        <button type="button" className={btn} onClick={onUndo} disabled={!canUndo} title={t("ย้อน (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อน", "Undo")}><Icon name="arrow-back-up" /></button>
        <button type="button" className={`${btn} text-rose-600 max-sm:w-9 max-sm:px-0`} onClick={onRemove} title={t("เอาออก", "Remove")} aria-label={t("เอาออก", "Remove")}><Icon name="trash" className="sm:hidden" /><span className="max-sm:hidden">{t("เอาออก", "Remove")}</span></button>
      </div>
    </div>
  );
}
