"use client";

/**
 * หน้าต่าง "ใช้ตัวละคร 3D เป็นรูปโปรไฟล์": เลือกครอป (หน้า/ครึ่งตัว/เต็มตัว) · หมุนมุมเอง · ซูม · สีพื้นหลัง · เห็นตัวอย่างจริงทุกที่ที่จะใช้
 * เปิดจาก Doll3dFrame เท่านั้น (ต้องมีหน้า 3D เปิดอยู่)
 */
import { useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { SaveButton } from "@/components/save-button";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { AVATAR_SWATCHES } from "@/lib/avatar-parts";
import { A3D_CROPS, A3D_SHOT_DEFAULT, lookSig, normalizeShot, type A3dCrop, type A3dShot, type Avatar3dPhoto } from "@/lib/avatar3d";
import { ColorRow } from "./color-row";
import { drawDoll, postDollPhoto, shootDoll, type DollPhotoResult } from "./doll3d-photo";
import type { DollPage } from "./doll3d-sync";

const DEG = 180 / Math.PI;

export function Photo3dDialog({ page, current, onClose, onDone }: { page: DollPage; current: Avatar3dPhoto | null; onClose: () => void; onDone: (r: DollPhotoResult) => void }) {
  const t = useT(), toast = useToast();
  const first = useRef(current ? normalizeShot(current) : A3D_SHOT_DEFAULT);
  const [shot, setShot] = useState<A3dShot>(first.current);
  const [follow, setFollow] = useState(current?.follow ?? true);
  const big = useRef<HTMLCanvasElement>(null), fig = useRef<HTMLCanvasElement>(null), dot = useRef<HTMLCanvasElement>(null), crops = useRef<Partial<Record<A3dCrop, HTMLCanvasElement | null>>>({});
  const drag = useRef<{ x: number; yaw: number } | null>(null);
  const put = (el: HTMLCanvasElement | null | undefined, from: HTMLCanvasElement) => { if (!el) return; el.width = from.width; el.height = from.height; el.getContext("2d")?.drawImage(from, 0, 0); };

  // ตัวอย่างหลัก: วาดใหม่ทุกครั้งที่ปรับ (รวมเป็นครั้งเดียวต่อเฟรม)
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        put(big.current, drawDoll(page, shot, 400, 400));
        put(dot.current, drawDoll(page, { crop: "face", yaw: shot.yaw, zoom: shot.crop === "face" ? shot.zoom : 1 }, 80, 80));
        put(fig.current, drawDoll(page, { crop: "half", yaw: shot.yaw, zoom: 1 }, 192, 256));
      } catch { /* หน้า 3D ถูกปิด */ }
    });
    return () => cancelAnimationFrame(id);
  }, [page, shot]);
  // รูปบนปุ่มครอป: เปลี่ยนตามมุม (หน่วงไว้ ไม่วาดระหว่างลาก)
  useEffect(() => {
    const id = setTimeout(() => { try { for (const c of A3D_CROPS) put(crops.current[c], drawDoll(page, { crop: c, yaw: shot.yaw, zoom: 1 }, 128, 128)); } catch { /* หน้า 3D ถูกปิด */ } }, 250);
    return () => clearTimeout(id);
  }, [page, shot.yaw]);

  const set = (p: Partial<A3dShot>) => setShot((s) => normalizeShot({ ...s, ...p }));
  const turn = (v: number) => set({ yaw: Math.atan2(Math.sin(v), Math.cos(v)) });
  const save = async () => {
    try {
      const { tab: _t, ...look } = page.get().look; void _t;
      const r = await postDollPhoto(await shootDoll(page, shot), { ...shot, sig: lookSig(look), follow });
      if (r) onDone(r);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Couldn't save")); }
  };
  const names: Record<A3dCrop, string> = { face: t("ใบหน้า", "Face"), half: t("ครึ่งตัว", "Half body"), full: t("เต็มตัว", "Full body") };
  const dirty = JSON.stringify(shot) !== JSON.stringify(first.current) || follow !== (current?.follow ?? true);
  return (
    <ERPModal open onClose={onClose} size="lg" defaultExpanded={false} storageKey="avatar-3d-photo" hasUnsavedChanges={dirty} title={t("ใช้ตัวละคร 3D เป็นรูปโปรไฟล์", "Use your 3D character as profile picture")}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
        <SaveButton onSave={save} label={t("ใช้รูปนี้", "Use this picture")} />
      </div>}>
      <div className="grid gap-5 sm:grid-cols-[220px_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-3">
          <canvas ref={big} role="img" aria-label={t("ตัวอย่างรูปโปรไฟล์ ลากเพื่อหมุน", "Profile picture preview. Drag to turn.")} className="h-[200px] w-[200px] cursor-grab touch-none rounded-full ring-1 ring-slate-200 active:cursor-grabbing" style={{ background: shot.bg }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, yaw: shot.yaw }; }}
            onPointerMove={(e) => { if (drag.current) turn(drag.current.yaw - (e.clientX - drag.current.x) * 0.012); }}
            onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
          <span className="text-xs text-slate-500">{t("ลากที่รูปเพื่อหมุน", "Drag the picture to turn")}</span>
          <div className="flex items-end gap-5">
            <figure className="flex flex-col items-center gap-1 text-[11px] text-slate-500"><canvas ref={fig} className="h-[88px] w-[66px]" /><figcaption>{t("ในผังพนักงาน", "Staff chart")}</figcaption></figure>
            <figure className="flex flex-col items-center gap-1 text-[11px] text-slate-500"><canvas ref={dot} className="h-10 w-10 rounded-full" style={{ background: shot.bg }} /><figcaption>{t("ในรายชื่อ", "In lists")}</figcaption></figure>
          </div>
        </div>
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 text-xs font-medium text-slate-600">{t("แบบรูป", "Crop")}</div>
            <div className="flex flex-wrap gap-2">
              {A3D_CROPS.map((c) => (
                <button key={c} type="button" aria-pressed={shot.crop === c} onClick={() => set({ crop: c })} className={`flex w-[84px] flex-col items-center gap-1 rounded-xl border p-1.5 text-xs ${shot.crop === c ? "border-blue-500 font-semibold text-slate-900 ring-1 ring-blue-500" : "border-slate-200 text-slate-600"}`}>
                  <canvas ref={(el) => { crops.current[c] = el; }} className="h-16 w-16 rounded-lg" style={{ background: shot.bg }} />{names[c]}
                </button>
              ))}
            </div>
          </div>
          <label className="block text-xs font-medium text-slate-600">{t("หมุน", "Turn")}
            <input type="range" min={-180} max={180} step={1} value={Math.round(shot.yaw * DEG)} onChange={(e) => turn(Number(e.target.value) / DEG)} className="mt-1 block h-8 w-full accent-blue-600" /></label>
          <label className="block text-xs font-medium text-slate-600">{t("ซูม", "Zoom")}
            <input type="range" min={0.6} max={1.8} step={0.02} value={shot.zoom} onChange={(e) => set({ zoom: Number(e.target.value) })} className="mt-1 block h-8 w-full accent-blue-600" /></label>
          <ColorRow label={t("พื้นหลัง", "Background")} value={shot.bg} swatches={AVATAR_SWATCHES.bg} onPick={(bg) => set({ bg })} />
          <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="mt-1" />
            <span>{t("แก้ตัวละครเมื่อไหร่ เปลี่ยนรูปตามให้เลย", "Update the picture whenever I edit the character")}</span></label>
          <button type="button" className="text-xs text-blue-600 hover:underline" onClick={() => setShot(A3D_SHOT_DEFAULT)}>{t("กลับค่าเริ่มต้น", "Reset")}</button>
        </div>
      </div>
    </ERPModal>
  );
}
