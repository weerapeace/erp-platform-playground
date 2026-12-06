"use client";

/**
 * 🧭 StepGuideModal — ป๊อปสอนทีละขั้น หน้าตาเดียวกับการ์ดแนะนำหน้า (PageGuideLayer · แถบขั้นสีม่วง · ก่อนหน้า/ถัดไป)
 * ใช้เมื่อ: ปุ่ม "วิธีตั้งค่า (?)" ข้างช่องตั้งค่าที่ต้องทำหลายขั้น (เช่น ที่เก็บคลิปสถานีแพ็ค · สเปก 6 ธ.ค. ข้อ 4.1)
 *   ขั้นสุดท้ายมีปุ่ม "ไปตั้งค่าเลย" → ปิดป๊อปแล้วให้ผู้เรียกโฟกัสช่องที่เกี่ยวข้อง (onDone)
 * ห้ามใช้เมื่อ: คู่มือทั้งหน้า/ทัวร์ครั้งแรก → PageGuideLayer (เนื้อหาแก้ที่ /master/help-guides) · คำอธิบายสั้นข้างช่อง → InfoHint
 */
import { useEffect, useState, type ReactNode } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";

export type GuideStep = { title: string; body: ReactNode; /** รูป/GIF ประกอบ (ถ้ามี) */ image?: string | null; /** ไอคอนใหญ่แทนรูป */ icon?: string };

export function StepGuideModal({ open, onClose, title, steps, doneLabel = "ไปตั้งค่าเลย", onDone }: {
  open: boolean; onClose: () => void; title: string; steps: GuideStep[]; doneLabel?: string; onDone?: () => void;
}) {
  const [i, setI] = useState(0);
  useEffect(() => { if (open) setI(0); }, [open]);
  const cur = steps[i];
  if (!open || !cur) return null;
  const last = i >= steps.length - 1;
  return (
    <ERPModal open onClose={onClose} size="sm" title={title}
      footer={
        <div className="flex w-full items-center gap-2">
          <span className="text-xs text-indigo-600">ขั้น {i + 1} / {steps.length}</span>
          {i > 0 && <button type="button" onClick={() => setI(i - 1)} className="ml-auto h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50">ก่อนหน้า</button>}
          {!last && <button type="button" onClick={() => setI(i + 1)} className={`${i > 0 ? "" : "ml-auto "}h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700`}>ถัดไป</button>}
          {(last || onDone) && <button type="button" onClick={() => { onClose(); onDone?.(); }}
            className={`${last ? (i > 0 ? "" : "ml-auto ") + "bg-indigo-600 text-white hover:bg-indigo-700" : "border border-indigo-200 text-indigo-700 hover:bg-indigo-50"} h-9 rounded-lg px-4 text-sm font-medium`}>{doneLabel}</button>}
        </div>
      }>
      <div className="grid gap-3">
        <div className="flex gap-1" aria-hidden>
          {steps.map((_, k) => <span key={k} className={`h-1 flex-1 rounded-full ${k <= i ? "bg-indigo-500" : "bg-slate-200"}`} />)}
        </div>
        {cur.image
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={cur.image} alt="" className="max-h-56 w-full rounded-lg border border-slate-200 object-contain" />
          : <div className="grid h-28 place-items-center rounded-lg bg-indigo-50 text-5xl text-indigo-400"><Icon name={cur.icon ?? "info"} /></div>}
        <p className="text-base font-semibold text-slate-900">{cur.title}</p>
        <div className="text-sm leading-relaxed text-slate-600">{cur.body}</div>
      </div>
    </ERPModal>
  );
}
