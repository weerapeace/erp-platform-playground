"use client";
/** 🖼 โหมด "รูป" — ช่องวันเดียวในปฏิทินเป็นรูป: 1-2 โพสต์ = รูปเต็มช่อง · มากกว่านั้น = รูปแรกใหญ่ ที่เหลือ 2 คอลัมน์ (มือถือ 3) · ไม่มีรูป = แถบชื่อเล็กต่อท้าย · คลิก/ลาก/คลิกขวา เหมือนการ์ดข้อความ */
import { useT } from "@/components/i18n";
import { visualOf, type VisualEntry } from "@/lib/content-visual";
import { VisualImage } from "./visual-image";

export function PictureDay<T extends VisualEntry>({ list, cap = 4, phone = false, brandColor, bind, canDrag, onDragStart, onDragEnd, onOpen, onMore, isSelected, cls }: {
  list: T[]; cap?: number; phone?: boolean;
  brandColor: (id: string | null) => string;
  bind: (e: T) => Record<string, unknown>;
  canDrag: (e: T) => boolean; onDragStart: (e: T) => void; onDragEnd: () => void;
  onOpen: (e: T, ev: React.MouseEvent) => void; onMore?: () => void;
  isSelected: (e: T) => boolean; cls: (e: T) => string;
}) {
  const t = useT();
  // มีรูปขึ้นก่อน · ไม่มีรูป = แถบชื่อต่อท้าย
  const items = list.map((e) => ({ e, v: visualOf(e) }));
  const sorted = [...items.filter((x) => x.v.kind !== "none"), ...items.filter((x) => x.v.kind === "none")];
  const shown = phone ? sorted : sorted.slice(0, cap);
  const pics = shown.filter((x) => x.v.kind !== "none").length;
  return (
    <div className={`grid gap-1 ${phone ? "grid-cols-3" : "grid-cols-2"}`}>
      {shown.map(({ e, v }, i) => {
        const none = v.kind === "none";
        const wide = none || (!phone && (pics <= 2 || i === 0));   // เต็มความกว้างช่อง
        const label = `${e.time ? `${e.time} ` : ""}${e.title}`;
        return (
        <div key={e.id} className={`min-w-0 ${wide ? "col-span-full" : ""} ${cls(e)}`} {...bind(e)}>
          <button type="button" draggable={!phone && canDrag(e)} onDragStart={() => onDragStart(e)} onDragEnd={onDragEnd}
            onClick={(ev) => { ev.stopPropagation(); onOpen(e, ev); }} title={label}
            className={`relative block w-full overflow-hidden rounded-md bg-slate-100 ${none ? "h-6" : phone || pics === 1 ? "aspect-[4/5]" : "aspect-square"} ${isSelected(e) ? "ring-2 ring-blue-500" : "hover:ring-2 hover:ring-violet-300"}`}>
            {none ? (
              <span className="flex h-full items-center gap-1 px-1.5 text-left text-[10px] text-slate-500"><span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: brandColor(e.brand_id) }} /><span className="truncate">{label}</span></span>
            ) : (<>
            <VisualImage v={v} title={e.title} />
            <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/70 to-transparent px-1 pb-0.5 pt-3 text-left text-[9px] leading-tight text-white">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full ring-1 ring-white/70" style={{ background: brandColor(e.brand_id) }} />
              <span className="truncate">{wide || phone ? label : e.time ?? e.title}</span>
            </span>
            </>)}
          </button>
        </div>
        );
      })}
      {list.length > shown.length && <button type="button" onClick={(ev) => { ev.stopPropagation(); onMore?.(); }} className="col-span-full text-left text-[10px] text-violet-600 hover:underline">+{list.length - shown.length} {t("อื่น ๆ", "more")}</button>}
    </div>
  );
}
