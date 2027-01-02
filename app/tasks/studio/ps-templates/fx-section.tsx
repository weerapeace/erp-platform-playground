"use client";

/** ✨ แต่งรูปที่เลือก (ชิ้นส่วน · รูปสินค้า/นางแบบในช่อง): แผงแต่งรูปกลาง + ปุ่มครอป/ยางลบ (ตัวแต่งรูปกลาง ได้ไฟล์ใหม่) */
import dynamic from "next/dynamic";
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { elementUrl } from "@/lib/studio-tpl-elements";
import type { PhotoLook } from "@/lib/studio-tpl-fx";
import { uploadPicture } from "./cut-photo";
import { BTN } from "./detail-parts";

const PhotoFxPanel = dynamic(() => import("@/components/photo-fx-panel").then((m) => m.PhotoFxPanel), { ssr: false, loading: () => <LoadingState /> });
const ImageEditor = dynamic(() => import("@/components/image-editor").then((m) => m.ImageEditor), { ssr: false });
export type FxHist = { undo: () => void; canUndo: boolean };

export function FxSection({ id, src, label, ratio = 1, look, onLook, flip, onFlip, hist, onCompare, onAll, allLabel, onEdited }: {
  /** ชิ้นที่กำลังแต่ง */ id: string; /** ที่อยู่รูปเดิม */ src: string; label: string; ratio?: number; look: PhotoLook | undefined; onLook: (v: PhotoLook | undefined) => void;
  flip?: boolean; onFlip?: (v: boolean) => void; hist: FxHist; onCompare: (on: boolean) => void;
  /** ใช้กับทุกรูป/ทุกชิ้น · มีชิ้นเดียว = ไม่ส่ง */ onAll?: (v: PhotoLook | undefined) => void; allLabel: string; /** ครอป/ลบแล้วได้ไฟล์ใหม่ · ไม่ส่ง = ไม่มีปุ่ม (ตัวหนังสือที่ยังแก้คำได้) */ onEdited?: (key: string, ratio: number) => void;
}) {
  const t = useT(), toast = useToast(), [edit, setEdit] = useState(false);
  return (
    <div className="space-y-2 border-t border-slate-100 pt-3">
      <PhotoFxPanel targetId={id} prefScope="studio-template" defaultMode="adv" noBlend value={look} onChange={(v) => onLook(v)} preview={{ src: elementUrl(src, 600), wMm: 100, hMm: 100 / ratio }}
        flipX={flip} onFlipX={onFlip} onUndo={hist.undo} canUndo={hist.canUndo} onCompare={onCompare} onApplyAll={onAll} applyAllLabel={allLabel} />
      {onEdited && <button type="button" className={`${BTN} w-full justify-center`} onClick={() => setEdit(true)}><Icon value="i:crop" /> {t("ครอป / ยางลบ", "Crop / eraser")}</button>}
      {edit && onEdited && <ImageEditor open src={elementUrl(src, 2400)} fileName={`${label || "picture"}.png`} outType="image/png" title={t("ครอปและลบบางส่วน", "Crop and erase")} onClose={() => setEdit(false)}
        onSave={async (r) => {
          try { const x = await uploadPicture(r.blob, `${label || "picture"} (edited)`, t("บันทึกรูปไม่สำเร็จ", "Couldn't save the picture")); onEdited(x.key, r.w / Math.max(1, r.h)); setEdit(false); }
          catch (e) { toast.error((e as Error).message); }
        }} />}
    </div>
  );
}
