"use client";
// 🎀 สติกเกอร์จากคลังกลางบนภาพ Story (ข้อเสนอ 5): ลากวาง · ย่อขยาย · หมุน · ลบ (ย้อนกลับได้)
//   ตำแหน่งเก็บเป็นสัดส่วนของภาพ → ภาพจริงวาดโดย /api/post-image (lib/social-publish/story-overlay)
import dynamic from "next/dynamic";
import { useRef, useState, type RefObject } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import { STORY_MAX_STICKERS, sanitizeStickers, type StorySticker } from "@/lib/social-publish/story-overlay";

const StickerLibraryModal = dynamic(() => import("@/components/sticker-library").then((m) => m.StickerLibraryModal), { ssr: false });
const round = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;

/** ชั้นสติกเกอร์บนกรอบตัวอย่าง 9:16 */
export function StoryStickerLayer({ list, frame, active, onActive, onChange }: {
  list: StorySticker[]; frame: RefObject<HTMLDivElement | null>; active: number | null; onActive: (i: number) => void; onChange: (l: StorySticker[]) => void;
}) {
  const t = useT();
  const drag = useRef<{ i: number; dx: number; dy: number } | null>(null);
  return <>{list.map((s, i) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img key={i} src={r2ImageUrl(s.key, 400) ?? ""} alt={t(`สติกเกอร์ ${i + 1}`, `Sticker ${i + 1}`)} draggable={false} title={t("ลากเพื่อย้าย", "Drag to move")}
      onPointerDown={(e) => {
        const r = frame.current?.getBoundingClientRect(); if (!r) return;
        e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); onActive(i);
        drag.current = { i, dx: (e.clientX - r.left) / r.width - s.x, dy: (e.clientY - r.top) / r.height - s.y };
      }}
      onPointerMove={(e) => {
        const d = drag.current, r = frame.current?.getBoundingClientRect();
        if (!d || d.i !== i || !r) return;
        onChange(list.map((x, k) => (k === i ? { ...x, x: round((e.clientX - r.left) / r.width - d.dx), y: round((e.clientY - r.top) / r.height - d.dy) } : x)));
      }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
      style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.w * 100}%`, transform: `translate(-50%,-50%) rotate(${s.r}deg)` }}
      className={`absolute h-auto max-w-none cursor-move touch-none ${active === i ? "outline-dashed outline-2 outline-pink-400" : ""}`} />
  ))}</>;
}

/** แถวตั้งค่า: เพิ่ม · ขนาด · หมุน · ลบ */
export function StoryStickerControls({ list, active, onActive, onChange, disabled }: {
  list: StorySticker[]; active: number | null; onActive: (i: number | null) => void; onChange: (next: (l: StorySticker[]) => StorySticker[]) => void; disabled?: boolean;
}) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const cur = active != null ? list[active] : undefined;
  const set = (p: Partial<StorySticker>) => onChange((l) => l.map((x, i) => (i === active ? { ...x, ...p } : x)));
  const remove = () => {
    if (active == null || !cur) return;
    const gone = cur, at = active;
    onChange((l) => l.filter((_, i) => i !== at)); onActive(null);
    toast.undo(t("เอาสติกเกอร์ออกแล้ว", "Sticker removed"), () => onChange((l) => [...l.slice(0, at), gone, ...l.slice(at)].slice(0, STORY_MAX_STICKERS)));
  };
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-600">{t("สติกเกอร์", "Stickers")} <span className="font-normal text-slate-400">{list.length}/{STORY_MAX_STICKERS} · {t("ขึ้นทุกรูปของ Story นี้", "shown on every image of this Story")}</span></div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={disabled || list.length >= STORY_MAX_STICKERS} onClick={() => setOpen(true)} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50 disabled:opacity-40"><Icon name="add" /> {t("เพิ่มสติกเกอร์", "Add sticker")}</button>
        {list.map((s, i) => (
          <button key={i} type="button" aria-pressed={active === i} aria-label={t(`เลือกสติกเกอร์ ${i + 1}`, `Select sticker ${i + 1}`)} onClick={() => onActive(active === i ? null : i)} className={`h-9 w-9 rounded-lg border-2 bg-slate-100 p-0.5 ${active === i ? "border-pink-500" : "border-transparent"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={r2ImageUrl(s.key, 100) ?? ""} alt="" className="h-full w-full object-contain" />
          </button>
        ))}
      </div>
      {cur && (
        <div className="mt-1.5 grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <label>{t("ขนาด", "Size")} {Math.round(cur.w * 100)}%<input type="range" min={5} max={100} value={Math.round(cur.w * 100)} onChange={(e) => set({ w: Number(e.target.value) / 100 })} className="block w-full" /></label>
          <label>{t("หมุน", "Rotate")} {cur.r}°<input type="range" min={-180} max={180} value={cur.r} onChange={(e) => set({ r: Number(e.target.value) })} className="block w-full" /></label>
          <button type="button" onClick={remove} aria-label={t("ลบสติกเกอร์", "Remove sticker")} className="grid h-9 w-9 place-items-center rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-600"><Icon name="delete" /></button>
        </div>
      )}
      {open && <StickerLibraryModal page="story" multiple onClose={() => setOpen(false)} onUse={(rows) => {
        const room = STORY_MAX_STICKERS - list.length;
        const add = sanitizeStickers(rows.map((a, i) => ({ key: a.r2_key, x: 0.5, y: 0.25 + 0.08 * (i % 6), w: 0.35, r: 0 }))).slice(0, room);
        setOpen(false);
        if (!add.length) { toast.error(t("ไฟล์นี้ใช้บน Story ไม่ได้", "This file can't be used on a Story")); return; }
        if (rows.length > add.length) toast.warning(t(`ใส่ได้ ${add.length} ชิ้น จากที่เลือก ${rows.length}`, `Added ${add.length} of ${rows.length}`));
        onChange((l) => [...l, ...add]); onActive(list.length);
      }} />}
    </div>
  );
}
