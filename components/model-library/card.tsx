"use client";
/** การ์ดโมเดล 1 ตัว (รูปตัวอย่างนิ่ง + ชื่อ + หมวด + ขนาด + "ใช้ X ที่") — หน้าคลัง + ป๊อปอัปเลือกโมเดล ใช้ตัวเดียวกัน
 *  ไม่มีรูปตัวอย่าง/รูปโหลดไม่ขึ้น → วาดให้อัตโนมัติตอนการ์ดโผล่ในจอ (auto-thumb · ทีละตัว) · onRegen = ปุ่ม "สร้างรูปตัวอย่างใหม่" */
import { useRef } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useAuth } from "@/components/auth";
import { M3D_CATEGORIES, M3D_MANAGE, M3D_UPLOAD, type Model3d } from "@/lib/models3d";
import { useModelThumb } from "./auto-thumb";

/** กรอบรูปตัวอย่าง (ใช้ร่วม: การ์ด + ช่องหมวด "โมเดลของฉัน" ในคลัง 3D) */
export function ModelThumb({ m, signed, className = "", compact = false }: { m: Pick<Model3d, "id" | "model_ref" | "thumb_ref">; signed: string | null | undefined; className?: string; compact?: boolean }) {
  const t = useT();
  const { can, permsReady } = useAuth();
  const box = useRef<HTMLDivElement>(null);
  const save = permsReady && (can(M3D_UPLOAD) || can(M3D_MANAGE));
  const th = useModelThumb(m, signed, box, save);
  return (
    <div ref={box} className={`relative grid place-items-center ${className}`}>
      {th.url ? <img src={th.url} alt="" loading="lazy" onError={th.onImgError} className={`h-full w-full object-contain ${compact ? "" : "p-1"}`} />
        : th.state === "queued" || th.state === "loading" ? (
          <span className="flex flex-col items-center gap-1 text-slate-400" role="status" aria-label={t("กำลังสร้างรูปตัวอย่าง", "Making a preview")}>
            <span className={`animate-spin rounded-full border-2 border-slate-200 border-t-indigo-400 ${compact ? "h-4 w-4" : "h-6 w-6"}`} />
            {!compact && <span className="text-[10px]">{th.state === "queued" ? t("รอคิวสร้างรูป…", "Queued…") : t("กำลังสร้างรูป…", "Making preview…")}</span>}
          </span>
        ) : (
          <span className={`flex flex-col items-center gap-1 px-2 text-center text-slate-300 ${compact ? "" : "text-3xl"}`} title={th.reason}>
            <Icon name="cube" size={compact ? 16 : undefined} />
            {!compact && th.state === "error" && th.reason && <span className="text-[10px] leading-tight text-amber-700">{th.reason}</span>}
          </span>
        )}
    </div>
  );
}

export function ModelCard({ m, thumb, active, onClick, onDoubleClick, showUses = true, onRegen }: { m: Model3d; thumb?: string | null; active?: boolean; onClick: () => void; onDoubleClick?: () => void; showUses?: boolean; onRegen?: () => void }) {
  const t = useT();
  const c = M3D_CATEGORIES.find((x) => x.key === m.category);
  const n = m.uses?.length ?? 0;
  return (
    <div className={`group relative overflow-hidden rounded-xl border bg-white hover:shadow-sm ${active ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200 hover:border-indigo-300"}`}>
      <button type="button" onClick={onClick} onDoubleClick={onDoubleClick} aria-pressed={active} className="block w-full text-left">
        <div className="relative bg-gradient-to-b from-slate-50 to-slate-100">
          <ModelThumb m={m} signed={m.thumb_ref ? thumb : undefined} className="aspect-square" />
          {showUses && <span className={`absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${n ? "bg-emerald-100 text-emerald-700" : "bg-white/80 text-slate-500"}`}>{t(`ใช้ ${n} ที่`, `Used ${n}`)}</span>}
        </div>
        <div className="p-2">
          <div className="truncate text-sm font-medium">{t(m.name, m.name_en || m.name)}</div>
          <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">{c && <Icon name={c.icon} />}{c ? t(c.th, c.en) : ""} · {Number(m.w)}×{Number(m.d)}×{Number(m.h)} {t("ซม.", "cm")}</div>
          {m.set_label && <div className="truncate text-[11px] text-slate-400">{t("ชุด", "Set")}: {m.set_label}</div>}
        </div>
      </button>
      {onRegen && (
        <button type="button" onClick={onRegen} title={t("สร้างรูปตัวอย่างใหม่", "Remake preview")} aria-label={t(`สร้างรูปตัวอย่างใหม่ ${m.name}`, `Remake preview of ${m.name_en || m.name}`)}
          className="absolute left-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md bg-white/90 text-slate-500 opacity-0 shadow-sm hover:text-indigo-700 focus:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
          <Icon name="refresh" size={13} />
        </button>
      )}
    </div>
  );
}
