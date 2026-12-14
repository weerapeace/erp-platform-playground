"use client";

// ข้อความการ์ดสำเร็จรูป — ชิ้นเบา (ไม่ดึงตัวออกแบบ/ตัวเลือกสินค้า) ใช้ทั้งกล่องการ์ดในคำสั่งพิเศษและหน้าเขียนการ์ดไม่ผูกออเดอร์

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { applyCardPhrase, bumpPhraseUsage, cardMessageTooLong, rankPhrases, readPhraseUsage, type PhraseMode } from "@/lib/card-phrase";
import type { OptionRow } from "./shared";
import { useT } from "@/components/i18n";

/**
 * ข้อความการ์ดสำเร็จรูป (สเปก 1.7) — กดเลือก → ข้อความเดิมว่าง = ใส่เลย · มีข้อความแล้ว = ถาม "แทนที่ / ต่อท้าย"
 * {ชื่อลูกค้า} เติมชื่อให้ (ไม่มีชื่อ = เตือน) · ข้อที่ใช้บ่อยขึ้นก่อน · ค้นได้ · ข้อความยาวเกิน = เตือนว่าอาจล้นการ์ด
 * ใช้ที่กล่องการ์ดในคำสั่งพิเศษ + หน้าเขียนการ์ดไม่ผูกออเดอร์ + หน้าทำตัวอย่าง · กติกา lib/card-phrase · ตั้งข้อความที่ ตั้งค่า › ข้อความสำเร็จรูป
 * onSettings = ปุ่มฟันเฟือง "ตั้งค่า" ท้ายแถว (ส่งมาเฉพาะคนที่มีสิทธิ์ order_ops.manage)
 */
export function CardPhrasePicker({ options, message, onMessage, customerName, disabled = false, onSettings }: {
  options: OptionRow[]; message: string; onMessage: (v: string) => void; customerName?: string | null; disabled?: boolean; onSettings?: () => void;
}) {
  const t = useT();
  const all = useMemo(() => options.filter((o) => o.kind === "card_phrase" && o.is_active), [options]);
  const groups = useMemo(() => [...new Set(all.slice().sort((a, b) => a.sort_order - b.sort_order).map((o) => o.value || "ทั่วไป"))], [all]);
  const [tab, setTab] = useState<string>("");
  const [q, setQ] = useState("");
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [pending, setPending] = useState<OptionRow | null>(null);
  const [noName, setNoName] = useState(false);
  useEffect(() => { setUsage(readPhraseUsage()); }, []);
  const gear = onSettings && (
    <button type="button" onClick={onSettings} title={t("ตั้งค่าข้อความสำเร็จรูป", "Ready-made message settings")}
      className="inline-flex h-6 items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] text-slate-600 hover:bg-slate-50">
      <Icon value="i:settings" className="h-3.5 w-3.5" />{t("ตั้งค่า", "Settings")}
    </button>
  );
  if (!all.length) return gear ? <div className="flex items-center gap-1.5 text-[11px] text-slate-500">{t("ยังไม่มีข้อความสำเร็จรูป", "No ready-made messages yet")}{gear}</div> : null;
  const g = tab && groups.includes(tab) ? tab : groups[0] ?? "";
  const list = rankPhrases(q.trim() ? all : all.filter((o) => (o.value || "ทั่วไป") === g), usage, q).slice(0, 30);
  const use = (o: OptionRow, mode: PhraseMode) => {
    const r = applyCardPhrase(message, o.label, mode, customerName);
    onMessage(r.text); setNoName(r.missingName); setPending(null); setUsage(bumpPhraseUsage(o.id));
  };
  const pick = (o: OptionRow) => { if (!message.trim() || message.trim() === o.label) use(o, "replace"); else setPending(o); };
  const chip = "max-w-full truncate rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] text-slate-600 hover:border-sky-300 hover:bg-sky-50 disabled:opacity-50";
  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-1">
        <span className="text-[11px] text-slate-500">{t("ข้อความสำเร็จรูป:", "Ready-made:")}</span>
        {!q.trim() && groups.length > 1 && groups.map((x) => <button key={x} type="button" onClick={() => setTab(x)} className={`rounded px-1.5 py-0.5 text-[11px] ${g === x ? "bg-slate-800 text-white" : "text-slate-600 hover:bg-slate-200"}`}>{x === "ทั่วไป" ? t("ทั่วไป", "General") : x}</button>)}
        {(all.length > 6 || gear) && (
          <span className="ml-auto flex items-center gap-1">
            {all.length > 6 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้น…", "Search…")} aria-label={t("ค้นข้อความสำเร็จรูป", "Search ready-made messages")} className="h-6 w-28 rounded-md border border-slate-200 px-2 text-[11px] focus:w-40 focus:outline-none focus:ring-1 focus:ring-sky-300 motion-safe:transition-[width]" />}
            {gear}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {list.map((o) => <button key={o.id} type="button" disabled={disabled} onClick={() => pick(o)} title={o.label} className={`${chip} ${pending?.id === o.id ? "border-sky-400 bg-sky-50 text-sky-800" : ""}`}>{o.label}</button>)}
        {!list.length && <span className="text-[11px] text-slate-400">{t("ไม่เจอข้อความที่ค้น", "No matching messages")}</span>}
      </div>
      {pending && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2 py-1.5 text-[11px] text-sky-900" role="group" aria-label={t("ใช้ข้อความสำเร็จรูป", "Use a ready-made message")}>
          <span className="min-w-0 flex-1 truncate">{t("มีข้อความอยู่แล้ว — ใช้", "There's already a message — use")} “{pending.label}” {t("แบบไหน?", "how?")}</span>
          <button type="button" onClick={() => use(pending, "replace")} className="rounded-md bg-sky-600 px-2 py-0.5 font-medium text-white hover:bg-sky-700">{t("แทนที่ข้อความเดิม", "Replace")}</button>
          <button type="button" onClick={() => use(pending, "append")} className="rounded-md border border-sky-300 bg-white px-2 py-0.5 hover:bg-sky-100">{t("ต่อท้าย", "Add to end")}</button>
          <button type="button" onClick={() => setPending(null)} className="px-1 text-slate-500 hover:text-slate-700">{t("ยกเลิก", "Cancel")}</button>
        </div>
      )}
      {noName && <p className="mt-1 text-[11px] text-amber-700"><Icon name="alert-triangle" className="mr-1 inline h-3.5 w-3.5" />{t("ไม่มีชื่อลูกค้าในออเดอร์ — ตัด {ชื่อลูกค้า} ออกให้แล้ว เติมชื่อเองได้", "No customer name in the order — {ชื่อลูกค้า} was removed, type the name yourself")}</p>}
      {cardMessageTooLong(message) && <p className="mt-1 text-[11px] text-amber-700"><Icon name="alert-triangle" className="mr-1 inline h-3.5 w-3.5" />{t(`ข้อความยาว (${message.trim().length} ตัว) อาจล้นช่องบนการ์ด — ดูตัวอย่างการ์ดก่อนพิมพ์`, `Long message (${message.trim().length} characters) may overflow the card — check the preview before printing`)}</p>}
    </div>
  );
}
