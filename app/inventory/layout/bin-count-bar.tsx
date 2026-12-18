"use client";

/**
 * แถบ "นับช่องนี้" ในแผงของในชั้นวาง/ตู้ (คลัง 3D · เจ้าของเลือก 2026-12-18 "แบบ B + ข้อเสนอ 1 2 3")
 *   แทนกล่อง "ใส่ลง" เดิม — เพิ่มของเข้าช่องผ่านการนับสต๊อกทางเดียว (ปิดรอบนับแล้ว ของในช่องอัปเดตเอง · lib/stock-count-bins)
 *   เลือกระดับ/ช่อง → สถานะนับของช่อง → ปุ่ม "นับช่องนี้" พาไปหน้านับสต๊อกเดิม (/inventory/count) ที่ช่องนั้น + ปุ่มกลับผัง
 *   ชั้นนี้ยังไม่อยู่ในรอบนับ → "เริ่มนับชั้นนี้" เปิดรอบเฉพาะที่นี้ (ข้อ 1 · useRackCountStart ตัวเดียวกับป๊อปนับชั้นวาง)
 *   ของกลางที่ใช้: useRackCountStart (rack-count-pop) · countBinHref/holderBinCode · RackCountInfo.bin_state
 */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { holderBinCode, holderBinLabel, holderBinsAt, type WhHolder } from "@/lib/warehouse-layout";
import type { RackCountInfo } from "@/lib/rack-count-status";
import { useRackCountStart, type RackCountApi } from "./rack-count-pop";

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const input = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm";

/** สถานะนับของช่อง (ใช้ทั้งแถบนี้และสีปุ่มช่องในตาราง) */
export function binCountLook(st: RackCountInfo["bin_state"][string] | undefined, t: (th: string, en: string) => string) {
  if (st === "ok") return { label: t("นับแล้ว · ตรงระบบ", "Counted · matches"), cls: "border-emerald-400 bg-emerald-50 text-emerald-800" };
  if (st === "diff") return { label: t("นับแล้ว · ต่างจากระบบ", "Counted · differs"), cls: "border-orange-400 bg-orange-50 text-orange-800" };
  if (st === "busy") return { label: t("กำลังนับ", "Counting"), cls: "border-amber-400 bg-amber-50 text-amber-800" };
  if (st === "skip") return { label: t("ข้ามแล้ว", "Skipped"), cls: "border-slate-300 bg-slate-100 text-slate-600" };
  return { label: t("ยังไม่นับ", "Not counted"), cls: "border-slate-200 bg-white text-slate-500" };
}

export function BinCountBar({ holder, prefix, info, api, level, bin, onSpot, itemCount }: {
  holder: WhHolder; prefix: string; info: RackCountInfo | null; api: RackCountApi;
  level?: number; bin?: number; onSpot: (l: number, b: number) => void;
  /** จำนวนรายการในช่อง (ของในช่องบนผัง) */
  itemCount: (l: number, b: number) => number;
}) {
  const t = useT();
  const [lv, setLv] = useState(level ?? 1), [bn, setBn] = useState(bin ?? 1);
  useEffect(() => { if (level) setLv(level); if (bin) setBn(bin); }, [level, bin]);
  const L = Math.min(lv, holder.levels), total = Math.max(1, holderBinsAt(holder, L)), B = Math.min(bn, total);
  const code = holderBinCode(prefix, holder, L, B);
  const back = `/inventory/layout?loc=${encodeURIComponent(code)}`;
  const { start, starting, err, element } = useRackCountStart(holder, info, prefix, api, { back });
  const look = binCountLook(info?.bin_state?.[code.toUpperCase()], t);
  const counting = info?.state === "counting";
  const n = itemCount(L, B);
  const noun = holder.kind === "rack" ? t("ชั้นวาง", "rack") : t("ชั้น/ตู้", "unit");

  return (
    <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50/40 p-2">
      <div className="grid grid-cols-2 gap-1.5">
        <select className={input} value={L} onChange={(e) => { setLv(Number(e.target.value)); onSpot(Number(e.target.value), B); }} aria-label={t("ระดับ", "Level")}>
          {range(holder.levels).reverse().map((l) => <option key={l} value={l}>{t(`ระดับ ${l}`, `Level ${l}`)}</option>)}
        </select>
        <select className={input} value={B} onChange={(e) => { setBn(Number(e.target.value)); onSpot(L, Number(e.target.value)); }} aria-label={t("ช่อง", "Slot")}>
          {range(total).map((b) => <option key={b} value={b}>{holderBinLabel(holder, b).replace("ช.", t("ช่อง ", "Slot "))}</option>)}
        </select>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-700">{code}</span>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${look.cls}`}>{look.label}</span>
      </div>
      <div className="mt-0.5 text-[11px] text-slate-500">
        {n ? t(`ของในช่องตอนนี้ ${n} รายการ`, `${n} item(s) in this slot`) : t("ช่องนี้ยังว่าง", "This slot is empty")}
        {" · "}
        {counting
          ? t(`รอบ ${info?.round?.count_no ?? ""} · นับแล้ว ${(info?.counted ?? 0) + (info?.skipped ?? 0)}/${info?.total ?? 0} ช่อง`, `Round ${info?.round?.count_no ?? ""} · ${(info?.counted ?? 0) + (info?.skipped ?? 0)}/${info?.total ?? 0} slots counted`)
          : t(`${noun}นี้ยังไม่อยู่ในรอบนับ`, `This ${noun} isn't in a count round yet`)}
      </div>
      {!holder.warehouse_id ? (
        <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800"><Icon name="info-circle" className="mr-0.5" />{t(`ตั้งโซนสต็อกให้${noun}นี้ก่อน ถึงจะนับ/ใส่ของได้`, `Set a stock zone for this ${noun} first to count goods into it`)}</p>
      ) : (
        <button type="button" disabled={starting} onClick={() => start(code)}
          className="mt-1.5 inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          <Icon name="clipboard-check" />
          {starting ? t("กำลังเปิด…", "Opening…") : counting ? t("นับช่องนี้ → ไปหน้านับสต๊อก", "Count this slot → stock count") : t("เริ่มนับชั้นนี้ (เริ่มที่ช่องนี้)", "Start counting this shelf (from this slot)")}
        </button>
      )}
      {err && <p className="mt-1 text-xs text-red-700">{err}</p>}
      <p className="mt-1 text-[11px] text-slate-500">{t("เพิ่ม/แก้ของในช่อง = นับที่หน้านับสต๊อก · ปิดรอบนับแล้วของในช่องอัปเดตเอง", "Add or fix goods by counting · slot contents update when the round closes")}</p>
      {element}
    </div>
  );
}
