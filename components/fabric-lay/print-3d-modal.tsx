"use client";
/**
 * 📸 เลือกมุม 3D ใส่ใบตัดผ้าลาย (เจ้าของเลือกข้อ 1-5 · 2026-12-18)
 *   หมุนโมเดลผ้าจริง (Bag3DView กลาง) → "ถ่ายมุมนี้" / "ถ่าย 4 มุมเลย" (หน้า·ข้าง·หลัง·เฉียง) · พื้นขาวตอนถ่าย (ประหยัดหมึก)
 *   เรียงซ้าย/ขวา · เอาออก · ย้อนกลับ · ขนาดบนใบพิมพ์ เล็ก/ใหญ่ · โชว์รูปทรงจากแบบตัดด้วยไหม
 *   รูปใหม่อัปตอนกด "ใช้ในใบตัด" เท่านั้น (ยกเลิก = ไม่มีไฟล์ค้าง) · ค่าจำไว้ในแผน (bag.print3d)
 */
import { useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { MAX_PRINT3D, type LayBag, type Print3d } from "@/lib/fabric-lay";
import { Bag3DView, type Bag3dApi } from "./bag-3d";
import type { Bag3dBuild } from "./bag3d-modal";
import { bagImgUrl } from "./shared";

type Shot = { key?: string; blob?: Blob; url: string };
/** ตัดขอบขาวรอบกระเป๋าออก (เหลือขอบ 5%) — ใบพิมพ์จะได้เห็นกระเป๋าใหญ่เต็มช่อง */
async function trimWhite(b: Blob): Promise<Blob> {
  try {
    const bm = await createImageBitmap(b);
    const cv = document.createElement("canvas"); cv.width = bm.width; cv.height = bm.height;
    const cx = cv.getContext("2d", { willReadFrequently: true })!; cx.drawImage(bm, 0, 0);
    const d = cx.getImageData(0, 0, cv.width, cv.height).data;
    let x0 = cv.width, y0 = cv.height, x1 = -1, y1 = -1;
    for (let y = 0; y < cv.height; y += 2) for (let x = 0; x < cv.width; x += 2) {
      const i = (y * cv.width + x) * 4;
      if (d[i] < 244 || d[i + 1] < 244 || d[i + 2] < 244) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 < 0) return b;
    const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.05);
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(cv.width, x1 + pad); y1 = Math.min(cv.height, y1 + pad);
    const out = document.createElement("canvas"); out.width = x1 - x0; out.height = y1 - y0;
    const oc = out.getContext("2d")!; oc.fillStyle = "#ffffff"; oc.fillRect(0, 0, out.width, out.height);
    oc.drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return await new Promise<Blob>((res) => out.toBlob((x) => res(x ?? b), "image/jpeg", 0.9));
  } catch { return b; }
}
/** รอให้มุมใหม่ตั้งตัว — ไม่ใช้ requestAnimationFrame (แท็บอยู่เบื้องหลัง = ไม่ยิง ป๊อปค้าง) · snapshot วางกล้องเองอยู่แล้ว */
const nextFrame = () => new Promise<void>((r) => setTimeout(r, 60));

type Props = {
  bag: LayBag; build: (b: LayBag) => Promise<Bag3dBuild>; onClose: () => void;
  /** อัปรูปที่ถ่ายใหม่ → คืน key รูป */ upload: (b: Blob) => Promise<string>;
  /** บันทึกค่าลงแผน · null = ไม่ใส่มุม 3D (throw = บันทึกไม่ได้ ป๊อปยังเปิดอยู่) */ onSave: (v: Print3d | null) => Promise<void>;
};
export function Print3dModal({ open, bag, ...rest }: Omit<Props, "bag"> & { open: boolean; bag: LayBag | null }) {
  return open && bag ? <Inner key={bag.key} bag={bag} {...rest} /> : null;
}

function Inner({ bag, build, onClose, upload, onSave }: Props) {
  const t = useT();
  const [res, setRes] = useState<Bag3dBuild | "err" | null>(null);
  const [shots, setShots] = useState<Shot[]>(() => (bag.print3d?.shots ?? []).map((k) => ({ key: k, url: bagImgUrl(k, 400) ?? "" })));
  const [size, setSize] = useState<"s" | "l">(bag.print3d?.size ?? "s");
  const [shape, setShape] = useState(!bag.print3d?.noShape);
  const [busy, setBusy] = useState(false);
  const hist = useRef<Shot[][]>([]);
  const api = useRef<Bag3dApi | null>(null);
  const [dirty, setDirty] = useState(false);
  const buildRef = useRef(build); buildRef.current = build;
  useEffect(() => { let ok = true; void buildRef.current(bag).then((r) => ok && setRes(r), () => ok && setRes("err")); return () => { ok = false; }; }, [bag]);
  useEffect(() => () => { for (const s of shots) if (s.blob) URL.revokeObjectURL(s.url); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (n: Shot[]) => { hist.current.push(shots); setShots(n); setDirty(true); };
  const take = async (): Promise<Shot | null> => {
    const raw = await api.current?.snapshot(1600, { bg: "#ffffff" });
    const b = raw ? await trimWhite(raw) : null;
    return b ? { blob: b, url: URL.createObjectURL(b) } : null;
  };
  const snapOne = async () => {
    if (shots.length >= MAX_PRINT3D) return;
    setBusy(true); try { const s = await take(); if (s) change([...shots, s]); } finally { setBusy(false); }
  };
  const snapFour = async () => {
    setBusy(true);
    try {
      const out: Shot[] = [];
      for (const k of ["front", "side", "back", "iso"] as const) {
        if (shots.length + out.length >= MAX_PRINT3D) break;
        api.current?.view(k); await nextFrame();
        const s = await take(); if (s) out.push(s);
      }
      if (out.length) change([...shots, ...out]);
    } finally { setBusy(false); }
  };
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= shots.length) return; const n = [...shots]; [n[i], n[j]] = [n[j], n[i]]; change(n); };
  const undo = () => { const p = hist.current.pop(); if (p) { setShots(p); setDirty(true); } };

  /** รูปใหม่อัปตอนนี้ (ตามลำดับ) แล้วบันทึกลงแผน */
  const submit = async () => {
    setBusy(true);
    try {
      const keys: string[] = [];
      for (const sh of shots) keys.push(sh.key ?? await upload(sh.blob!));
      await onSave(keys.length ? { shots: keys, ...(size === "l" ? { size: "l" as const } : {}), ...(!shape ? { noShape: true } : {}) } : null);
    } finally { setBusy(false); }
  };
  const pill = (on: boolean) => `h-8 rounded-full border px-3 text-xs ${on ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  return (
    <ERPModal open onClose={onClose} title={t(`เลือกมุม 3D ใส่ใบตัด · ${bag.label}`, `3D angles for the cut sheet · ${bag.label}`)} size="lg" hasUnsavedChanges={dirty}
      footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={undo} disabled={!hist.current.length || busy} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon value="i:arrow-back-up" size={16} /> {t("ย้อนกลับ", "Undo")}</button>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-sm text-slate-700 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" disabled={busy} onClick={() => void submit()} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("ใช้ในใบตัด", "Use on the cut sheet")}</button>
        </div>
      </div>}>
      <div className="flex flex-col gap-3 md:flex-row">
        <div className="min-w-0 md:w-[58%]">
          {res === "err" ? <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">{t("ทำภาพ 3D ไม่ได้", "Couldn't build the 3D view")}</div>
            : res === null ? <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-400">{t("กำลังทำ 3D…", "Building 3D…")}</div>
            : !res.parts.length ? <div className="flex h-72 items-center justify-center rounded-xl bg-slate-100 p-4 text-center text-sm text-slate-500">{t("แบบนี้ยังทำ 3D ไม่ได้", "This bag has no 3D view yet")}</div>
            : <Bag3DView parts={res.parts} fold={res.fold} height={340} onApi={(a) => { api.current = a; }} />}
          {res && res !== "err" && res.missing.length > 0 && <p className="mt-1 text-[11px] text-amber-700">{t("ยังไม่วาง (เป็นสีเทาในรูป): ", "Not placed (grey): ")}{res.missing.join(", ")}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button type="button" disabled={busy || !res || res === "err" || shots.length >= MAX_PRINT3D} onClick={() => void snapOne()} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"><Icon value="i:camera" size={16} /> {t("ถ่ายมุมนี้", "Take this angle")}</button>
            <button type="button" disabled={busy || !res || res === "err" || shots.length >= MAX_PRINT3D} onClick={() => void snapFour()} className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">{t("ถ่าย 4 มุมเลย", "Take 4 angles")}</button>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">{t("ลากหมุน · ปุ่ม หน้า/ข้าง/หลัง/เฉียง ใต้กระเป๋า · รูปที่ถ่ายเป็นพื้นขาว (ประหยัดหมึก)", "Drag to turn · front/side/back/angle buttons under the bag · shots use a white background")}</p>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="text-sm font-semibold">{t("มุมที่จะพิมพ์", "Angles to print")} <span className="font-normal text-slate-400">{shots.length}/{MAX_PRINT3D}</span></div>
          {shots.length === 0 ? <div className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-400">{t("ยังไม่มีมุม — หมุนแล้วกด “ถ่ายมุมนี้”", "No angles yet — turn the bag and tap “Take this angle”")}</div>
            : <div className="grid grid-cols-3 gap-2">
                {shots.map((s, i) => (
                  <div key={s.url} className="relative overflow-hidden rounded-lg border border-slate-200 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.url} alt={t(`มุมที่ ${i + 1}`, `Angle ${i + 1}`)} className="aspect-square w-full object-contain" />
                    <span className="absolute left-1 top-1 rounded bg-slate-900/70 px-1 text-[10px] text-white">{i + 1}</span>
                    <button type="button" onClick={() => change(shots.filter((_, k) => k !== i))} aria-label={t("เอาออก", "Remove")} className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-rose-600 shadow hover:bg-white"><Icon value="i:x" size={12} /></button>
                    <div className="flex justify-between border-t border-slate-100">
                      <button type="button" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("เลื่อนไปก่อน", "Move earlier")} className="h-6 flex-1 text-slate-500 hover:bg-slate-50 disabled:opacity-30"><span className="inline-flex rotate-180"><Icon value="i:chevron-right" size={12} /></span></button>
                      <button type="button" disabled={i === shots.length - 1} onClick={() => move(i, 1)} aria-label={t("เลื่อนไปหลัง", "Move later")} className="h-6 flex-1 text-slate-500 hover:bg-slate-50 disabled:opacity-30"><Icon value="i:chevron-right" size={12} /></button>
                    </div>
                  </div>
                ))}
              </div>}
          <span className="mt-1 text-[11px] text-slate-500">{t("ขนาดบนใบพิมพ์", "Size on the sheet")}</span>
          <div className="flex gap-1.5">
            <button type="button" onClick={() => { setSize("s"); setDirty(true); }} className={pill(size === "s")}>{t("เล็ก (2 รูปต่อแถว)", "Small (2 per row)")}</button>
            <button type="button" onClick={() => { setSize("l"); setDirty(true); }} className={pill(size === "l")}>{t("ใหญ่ (แถวละรูป)", "Large (1 per row)")}</button>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={shape} onChange={(e) => { setShape(e.target.checked); setDirty(true); }} /> {t("โชว์รูปทรงจากแบบตัดด้วย", "Also show the pattern's bag picture")}</label>
        </div>
      </div>
    </ERPModal>
  );
}
