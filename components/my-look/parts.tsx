"use client";
/** 🎨 หน้าตาของฉัน — ชิ้นเล็กใช้ร่วม (แถวหัวข้อ + ป้ายล็อก · ปุ่มชิป · บันทึกพร้อมปุ่มย้อนกลับ) */
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import type { MyLook } from "@/lib/my-look";
import { useMyLook } from "./store";

/** ใช้ร่วม: แถวหัวข้อ + ป้ายล็อก */
export function LookRow({ label, hint, locked, children }: { label: ReactNode; hint?: ReactNode; locked?: boolean; children: ReactNode }) {
  const t = useT();
  return (
    <section className={locked ? "opacity-70" : ""}>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-800">{label}</p>
        {locked && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800"><Icon name="lock" /> {t("หัวหน้าล็อกไว้", "Locked by manager")}</span>}
      </div>
      {hint && <p className="-mt-1 mb-1.5 text-xs text-slate-500">{hint}</p>}
      <fieldset disabled={locked} className="contents">{children}</fieldset>
    </section>
  );
}

/** ใช้ร่วม: ปุ่มเลือกแบบชิป */
export function LookChips<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string; swatch?: string }[]; onChange: (v: V) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs ${value === o.value ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 hover:border-slate-400"}`}>
          {o.swatch && <span className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-black/10" style={{ background: o.swatch }} />}{o.label}
        </button>
      ))}
    </div>
  );
}

/** บันทึก + แจ้งผลมีปุ่มย้อนกลับ */
export function useLookSave() {
  const toast = useToast();
  const t = useT();
  const { me, setMe } = useMyLook();
  return (next: MyLook, msg?: string) => {
    const before = me;
    setMe(next);
    if (msg) toast.action(msg, t("ย้อนกลับ", "Undo"), () => setMe(before), { ms: 8_000 });
  };
}

