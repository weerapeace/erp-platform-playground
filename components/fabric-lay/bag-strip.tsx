"use client";
/**
 * 👜 แถวรูปกระเป๋าในแผน (เจ้าของเลือก 2026-12-22 · รอบ 1 แบบ A + ข้อ 1–5)
 *   BagStrip     = รูปเล็กต่อใบ: กดสลับ · จำนวนชิ้นที่วางแล้ว · เอาออก · ทำซ้ำใบนี้ · เพิ่มกระเป๋า
 *   useBagShots  = รูปเล็กสีจริงถ่ายจาก 3D ของแต่ละใบ (ทำทีละใบหลังหยุดแก้ · ทำไม่ได้/ยังไม่เสร็จ = รูปแบบกระเป๋า)
 *   ใช้ที่: plan-editor (หน้าลูกค้า + พนักงานแบบ 2 จอ · ทั้งเต็มจอและไม่เต็มจอ)
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { LayBag } from "@/lib/fabric-lay";
import { snapParts } from "./bag-3d";
import type { Bag3dBuild } from "./bag3d-modal";

const WAIT_MS = 1200;

/** รูปเล็กของทุกใบ (key → data URL) · items.sig เปลี่ยน = ถ่ายใบนั้นใหม่ */
export function useBagShots(items: { bag: LayBag; sig: string }[], build: (b: LayBag) => Promise<Bag3dBuild>, enabled: boolean): Record<string, string> {
  const [shots, setShots] = useState<Record<string, string>>({});
  const done = useRef(new Map<string, string>());
  const buildRef = useRef(build); buildRef.current = build;
  const itemsRef = useRef(items); itemsRef.current = items;
  const all = enabled ? items.map((x) => `${x.bag.key}=${x.sig}`).join("\n") : "";
  useEffect(() => {
    if (!all) return;
    let ok = true;
    const tm = setTimeout(async () => {
      for (const { bag, sig } of itemsRef.current) {
        if (!ok) return;
        if (done.current.get(bag.key) === sig) continue;
        try {
          const r = await buildRef.current(bag);
          if (!ok) return;
          const url = r.parts.length ? await snapParts(r.parts, 160, r.fold) : null;
          if (!ok) return;
          done.current.set(bag.key, sig);
          if (url) setShots((m) => ({ ...m, [bag.key]: url }));
        } catch { done.current.set(bag.key, sig); /* ทำ 3D ไม่ได้ = ใช้รูปแบบกระเป๋า */ }
      }
    }, WAIT_MS);
    return () => { ok = false; clearTimeout(tm); };
  }, [all]);
  return shots;
}

export type BagStripItem = { key: string; label: string; color: string; image: string | null; need: number; placed: number };

export function BagStrip({ items, current, dark = false, className = "", onPick, onAdd, onDuplicate, onRemove }: {
  items: BagStripItem[]; current: string | null; className?: string;
  /** วางบนพื้นเข้ม (เหนือผ้าตอนเต็มจอ) */ dark?: boolean;
  onPick: (key: string) => void;
  /** ไม่ส่ง = ดูอย่างเดียว */ onAdd?: () => void; onDuplicate?: (key: string) => void; onRemove?: (key: string) => void;
}) {
  const t = useT();
  const curRef = useRef<HTMLDivElement>(null);
  const cur = items.find((x) => x.key === current) ?? null;
  // เพิ่ม/สลับใบ → เลื่อนแถวให้เห็นใบที่เลือก (เลื่อนเฉพาะในแถว ไม่ขยับทั้งหน้า)
  useEffect(() => {
    const el = curRef.current, box = el?.parentElement; if (!el || !box) return;
    if (el.offsetLeft < box.scrollLeft) box.scrollLeft = el.offsetLeft - 8;
    else if (el.offsetLeft + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = el.offsetLeft + el.offsetWidth - box.clientWidth + 8;
  }, [current, items.length]);
  const tile = `flex h-[84px] w-[68px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-[11px] leading-tight ${dark ? "border-slate-500 text-slate-200 hover:bg-white/10" : "border-slate-400 bg-white text-slate-700 hover:bg-slate-50"}`;
  return (
    <div className={`relative flex shrink-0 items-start gap-2 scrollbar-hide overflow-x-auto px-1.5 pb-1 pt-2 ${className}`} role="group" onWheel={(e) => { if (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY; }} aria-label={t("กระเป๋าในแผนนี้", "Bags in this plan")}>
      {items.map((b) => {
        const on = b.key === current, full = b.need > 0 && b.placed >= b.need;
        return (
          <div key={b.key} ref={on ? curRef : undefined} className="relative shrink-0">
            <button type="button" onClick={() => onPick(b.key)} aria-pressed={on} title={b.label}
              className={`flex h-[84px] w-[68px] flex-col items-center rounded-lg border-2 bg-white p-1 text-[11px] leading-tight ${on ? "border-indigo-600 ring-2 ring-indigo-200" : "border-slate-200 hover:border-indigo-300"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {b.image ? <img src={b.image} alt="" draggable={false} className="h-11 w-full object-contain" />
                : <span className="flex h-11 w-full items-center justify-center"><span className="h-6 w-6 rounded" style={{ background: b.color }} /></span>}
              <span className="flex w-full items-center justify-center gap-1"><span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: b.color }} /><span className="truncate text-slate-700">{b.label}</span></span>
              <span className={`inline-flex items-center gap-0.5 ${full ? "text-green-700" : b.need ? "text-orange-700" : "text-slate-500"}`}>{b.need ? `${b.placed}/${b.need}` : t("สีพื้น", "plain")}{full && <Icon value="i:check" size={11} />}</span>
            </button>
            {onRemove && <button type="button" onClick={() => onRemove(b.key)} title={t("เอาใบนี้ออก", "Remove this bag")} aria-label={t(`เอา ${b.label} ออก`, `Remove ${b.label}`)}
              className="absolute -right-1.5 -top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm hover:bg-red-50 hover:text-red-600"><Icon value="i:x" size={12} /></button>}
          </div>
        );
      })}
      {onAdd && <button type="button" onClick={onAdd} className={tile}><Icon value="i:plus" size={18} />{t("เพิ่มกระเป๋า", "Add bag")}</button>}
      {onDuplicate && cur && <button type="button" onClick={() => onDuplicate(cur.key)} title={t(`ทำซ้ำ ${cur.label} (สีเดิม) แล้วแก้ต่อได้`, `Copy ${cur.label} with its colours, then edit it`)} className={tile}><Icon value="i:copy" size={18} />{t("ทำซ้ำใบนี้", "Duplicate")}</button>}
    </div>
  );
}
