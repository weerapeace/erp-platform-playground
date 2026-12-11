"use client";
/** การ์ดโมเดล 1 ตัว (รูปตัวอย่างนิ่ง + ชื่อ + หมวด + ขนาด + "ใช้ X ที่") — หน้าคลัง + ป๊อปอัปเลือกโมเดล ใช้ร่วมกัน */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { M3D_CATEGORIES, type Model3d } from "@/lib/models3d";

export function ModelCard({ m, thumb, active, onClick, onDoubleClick, showUses = true }: { m: Model3d; thumb?: string | null; active?: boolean; onClick: () => void; onDoubleClick?: () => void; showUses?: boolean }) {
  const t = useT();
  const c = M3D_CATEGORIES.find((x) => x.key === m.category);
  const n = m.uses?.length ?? 0;
  return (
    <button type="button" onClick={onClick} onDoubleClick={onDoubleClick} aria-pressed={active}
      className={`group overflow-hidden rounded-xl border bg-white text-left hover:shadow-sm ${active ? "border-indigo-500 ring-2 ring-indigo-200" : "border-slate-200 hover:border-indigo-300"}`}>
      <div className="relative grid aspect-square place-items-center bg-gradient-to-b from-slate-50 to-slate-100">
        {thumb ? <img src={thumb} alt="" loading="lazy" className="h-full w-full object-contain p-1" /> : <span className="text-3xl text-slate-300"><Icon name="cube" /></span>}
        {showUses && <span className={`absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${n ? "bg-emerald-100 text-emerald-700" : "bg-white/80 text-slate-500"}`}>{t(`ใช้ ${n} ที่`, `Used ${n}`)}</span>}
      </div>
      <div className="p-2">
        <div className="truncate text-sm font-medium">{t(m.name, m.name_en || m.name)}</div>
        <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-500">{c && <Icon name={c.icon} />}{c ? t(c.th, c.en) : ""} · {Number(m.w)}×{Number(m.d)}×{Number(m.h)} {t("ซม.", "cm")}</div>
        {m.set_label && <div className="truncate text-[11px] text-slate-400">{t("ชุด", "Set")}: {m.set_label}</div>}
      </div>
    </button>
  );
}
