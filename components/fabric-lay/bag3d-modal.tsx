"use client";
/**
 * 🧊 ป๊อป "3D" ของกระดานวาง (พนักงาน + ลูกค้า · รอบ 2 · 2026-12-12) — กระเป๋า 3D หมุนได้ ด้วยผ้าที่วางจริง (ฟรี ไม่ใช้ AI)
 *   โมเดลจาก CLO (ตั้งที่หน้าแบบตัด) หรือทรงกล่องอัตโนมัติ · สลับใบได้ · ขยับชิ้นบนกระดานแล้วเปิดใหม่ = ผ้าเปลี่ยนตาม
 *   "เก็บรูปมุมนี้" = โหลด JPEG + เก็บเป็นรูป 3D ของใบนี้ (ภาพย่อในรายการแผน + รูปตั้งต้นให้ AI)
 *   ใบที่ยังไม่มีรูป 3D → เก็บรูปมุมเฉียงให้เองครั้งแรก (เฉพาะคนที่แก้แผนได้)
 */
import { useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { LoadingState } from "@/components/state-views";
import type { LayBag } from "@/lib/fabric-lay";
import { Bag3DView, type Bag3dApi, type Bag3dPart } from "./bag-3d";
import type { Bag3dFold } from "./bag-fold";
import { downloadBlob } from "./summary-image";

/** canOpen = แบบนี้มีโมเดลตอนเปิด (ปุ่ม "เปิดกระเป๋า") */
export type Bag3dBuild = { parts: Bag3dPart[]; real: boolean; missing: string[]; canOpen?: boolean; /** ท่าปิดปาก (แบบที่ไม่มีโมเดลเปิด/ปิดจาก CLO) */ fold?: Bag3dFold };

export function Bag3dModal({ open, bags, start, sigOf, build, onSave, onClose, extra }: {
  /** ปุ่มเสริมข้างปุ่มเก็บรูป (เช่น โชว์ซับ) */ extra?: React.ReactNode;
  open: boolean; bags: LayBag[]; start: number;
  sigOf: (b: LayBag) => string;
  build: (b: LayBag) => Promise<Bag3dBuild>;
  /** เก็บรูป 3D ของใบนี้ (ไม่มี = ดูอย่างเดียว) · auto = เก็บให้เองครั้งแรก */
  onSave?: (b: LayBag, blob: Blob, auto: boolean) => Promise<void>;
  onClose: () => void;
}) {
  const t = useT();
  const [idx, setIdx] = useState(start);
  const [res, setRes] = useState<Bag3dBuild | "err" | null>(null);
  const [saving, setSaving] = useState(false);
  const apiRef = useRef<Bag3dApi | null>(null);
  const buildRef = useRef(build); buildRef.current = build;
  const autoDone = useRef(new Set<string>());
  useEffect(() => { if (open) setIdx(Math.max(0, Math.min(start, bags.length - 1))); }, [open, start, bags.length]);
  const bag = bags[idx] ?? null;
  const sig = bag ? `${bag.key}|${sigOf(bag)}` : "";
  useEffect(() => {
    if (!open || !bag) return;
    let ok = true;
    setRes(null);
    void buildRef.current(bag).then((r) => ok && setRes(r), () => ok && setRes("err"));
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, sig]);
  // รูป 3D ครั้งแรกของใบนี้ (ภาพย่อในรายการแผน)
  useEffect(() => {
    if (!open || !bag || !onSave || bag.snap3d || !res || res === "err" || !res.parts.length || autoDone.current.has(bag.key)) return;
    autoDone.current.add(bag.key);
    const b = bag;
    const tm = setTimeout(() => { void apiRef.current?.snapshot(900).then((blob) => (blob ? onSave(b, blob, true) : undefined)).catch(() => {}); }, 1200);
    return () => clearTimeout(tm);
  }, [open, bag, res, onSave]);

  const snap = async () => {
    if (!apiRef.current || !bag) return;
    setSaving(true);
    try {
      const blob = await apiRef.current.snapshot(1600);
      if (!blob) return;
      downloadBlob(blob, `${bag.label || "bag"}-3d.jpg`);
      if (onSave) await onSave(bag, blob, false);
    } finally { setSaving(false); }
  };

  return (
    <ERPModal open={open} onClose={onClose} title={t("กระเป๋า 3D", "3D bag")} size="lg" defaultExpanded={false}>
      {bags.length > 1 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {bags.map((b, i) => <button key={b.key} type="button" onClick={() => setIdx(i)} className={`rounded-full px-3 py-1 text-xs ${i === idx ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{b.label}</button>)}
        </div>
      )}
      {res === "err" ? <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">{t("สร้างภาพ 3D ไม่ได้ กรุณาลองใหม่", "Couldn't build the 3D view — please try again")}</div>
        : res === null ? <LoadingState />
        : !res.parts.length ? <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 p-4 text-center text-sm text-slate-500">{t("แบบนี้ยังทำ 3D ไม่ได้ (ไม่มีชิ้นตัวกระเป๋า)", "This pattern can't be shown in 3D yet (no body pieces)")}</div>
        : <>
            <Bag3DView key={bag?.key} parts={res.parts} fold={res.fold} height={380} onApi={(a) => { apiRef.current = a; }} />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 text-xs text-slate-500">
                {res.real ? t("ทรงจริงจาก CLO3D", "Real shape from CLO3D") : t("ทรงกล่องอัตโนมัติ (ยังไม่มีโมเดล CLO)", "Auto box shape (no CLO model yet)")} · {t("ลายตรงตำแหน่งที่วางบนผ้า · ฟรี ไม่ใช้ AI", "fabric exactly as placed · free, no AI")}
                {res.missing.length > 0 && <span className="block text-amber-700">{t("ยังไม่วาง (โชว์สีเทา): ", "Not placed yet (grey): ")}{res.missing.join(", ")}</span>}
              </span>
              {extra}
              <button type="button" disabled={saving} onClick={() => void snap()} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"><Icon value="i:camera" /> {saving ? t("กำลังเก็บ…", "Saving…") : t("เก็บรูปมุมนี้", "Save this view")}</button>
            </div>
          </>}
    </ERPModal>
  );
}
