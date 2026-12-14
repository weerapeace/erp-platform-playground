"use client";
/**
 * แถบคิวรูปบนกรอบทำชิ้นส่วน — รูปเล็ก + ป้ายสถานะ (พร้อมส่ง / ยังขาดชื่อ / ส่งแล้ว / กำลังตัด / ผิดพลาด)
 *   กดรูป = ไปรายการนั้น · ก่อนหน้า / ถัดไป (หรือ ← →) · ช่อง "+ เพิ่มหลายรูป" ท้ายแถบ · x = เอาออกจากคิว
 */
import { useEffect, useRef } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { curOf, statusOf, type QItem, type QStatus } from "./part-queue";
import { useCatLabel } from "./parts-common";

const fileUrls = new WeakMap<File, string>();
const fileUrl = (f: File | null) => { if (!f) return null; let u = fileUrls.get(f); if (!u) { u = URL.createObjectURL(f); fileUrls.set(f, u); } return u; };

export function useQueueStatusLabel() {
  const t = useT();
  return (s: QStatus) => ({
    ready: { text: t("พร้อมส่ง", "Ready"), cls: "bg-emerald-100 text-emerald-700" },
    noname: { text: t("ยังขาดชื่อ", "Needs name"), cls: "bg-amber-100 text-amber-700" },
    sent: { text: t("ส่งแล้ว", "Sent"), cls: "bg-slate-200 text-slate-600" },
    sending: { text: t("กำลังส่ง", "Sending"), cls: "bg-blue-100 text-blue-700" },
    cutting: { text: t("กำลังตัด", "Cutting"), cls: "bg-slate-100 text-slate-500" },
    error: { text: t("ผิดพลาด", "Error"), cls: "bg-red-100 text-red-700" },
  })[s];
}

export function QueueStrip({ items, active, onSelect, onRemove, onAdd, onMove }: {
  items: QItem[]; active: string | null; onSelect: (id: string) => void; onRemove: (id: string) => void; onAdd: () => void; onMove: (d: 1 | -1) => void;
}) {
  const t = useT(); const label = useQueueStatusLabel(); const catLabel = useCatLabel();
  const box = useRef<HTMLDivElement>(null);
  const idx = items.findIndex((x) => x.id === active);
  useEffect(() => { box.current?.querySelector<HTMLElement>(`[data-q="${active}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [active]);
  const nav = "inline-flex h-8 items-center gap-1 rounded-full border border-slate-300 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <button type="button" className={nav} onClick={() => onMove(-1)} disabled={items.length < 2} aria-label={t("ก่อนหน้า", "Previous")}><Icon name="chevron-right" className="rotate-180" /><span className="hidden sm:inline">{t("ก่อนหน้า", "Previous")}</span></button>
      <div ref={box} className="flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
        {items.map((it, i) => {
          const s = statusOf(it); const c = curOf(it); const l = label(s);
          const src = c?.url ?? fileUrl(it.fileA ?? it.fileB);
          return (
            <div key={it.id} data-q={it.id} className="group relative shrink-0">
              <button type="button" onClick={() => onSelect(it.id)} aria-current={it.id === active} title={`${i + 1}. ${it.nameTh || l.text}`}
                className={`flex w-[68px] flex-col items-center gap-1 rounded-xl border bg-white p-1 ${it.id === active ? "border-blue-500 ring-2 ring-blue-200" : "border-slate-200 hover:border-slate-300"}`}>
                <span className={`relative block h-[52px] w-[52px] overflow-hidden rounded-lg bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:10px_10px] ${s === "sent" ? "opacity-50" : ""}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {src && <img src={src} alt="" className="h-full w-full object-contain" draggable={false} />}
                  <span className="absolute left-0.5 top-0.5 rounded bg-white/90 px-1 text-[9px] font-semibold text-slate-600">{i + 1}</span>
                  <span className="absolute inset-x-0 bottom-0 truncate bg-slate-800/75 px-0.5 text-center text-[9px] font-semibold leading-[13px] text-white">{catLabel(it.cat)}</span>
                  {s === "sent" && <span className="absolute inset-0 flex items-center justify-center text-emerald-600"><Icon name="check" size={22} /></span>}
                </span>
                <span className={`w-full truncate rounded-full px-1 text-center text-[9px] font-medium leading-4 ${l.cls}`}>{l.text}</span>
              </button>
              <button type="button" onClick={() => onRemove(it.id)} aria-label={t("เอาออกจากคิว", "Remove from queue")} title={t("เอาออกจากคิว", "Remove from queue")}
                className="absolute -right-1 -top-1 hidden h-5 w-5 items-center justify-center rounded-full bg-white text-slate-500 shadow ring-1 ring-slate-200 hover:text-red-600 group-hover:flex"><Icon name="x" size={12} /></button>
            </div>
          );
        })}
        <button type="button" onClick={onAdd} className="flex w-[68px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 p-1 text-[10px] text-slate-500 hover:border-blue-400 hover:text-blue-600">
          <Icon name="plus" size={18} /> {t("เพิ่มหลายรูป", "Add images")}
        </button>
      </div>
      <span className="hidden text-xs tabular-nums text-slate-500 sm:inline">{idx + 1}/{items.length}</span>
      <button type="button" className={nav} onClick={() => onMove(1)} disabled={items.length < 2} aria-label={t("ถัดไป", "Next")}><span className="hidden sm:inline">{t("ถัดไป", "Next")}</span><Icon name="chevron-right" /></button>
    </div>
  );
}
