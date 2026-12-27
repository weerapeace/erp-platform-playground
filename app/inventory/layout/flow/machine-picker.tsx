"use client";

/** เลือกเครื่อง/โต๊ะของจุดงาน (Workflow รอบ 2) — รูปจากตัวถ่ายรูปของคลังวัตถุ 3D (useLibThumb) */
import { useRef } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useLibThumb } from "@/components/warehouse-3d/lib-thumbs";
import { WH_CAT_BY_KEY } from "@/lib/warehouse-catalog";
import { catEntry, type LibEntry } from "@/lib/warehouse-library";
import { FLOW_MACHINES } from "@/lib/warehouse-flow-station";

const entries = new Map<string, LibEntry>();
const entryOf = (key: string) => { let e = entries.get(key); if (!e) entries.set(key, (e = catEntry(WH_CAT_BY_KEY[key]))); return e; };

export function MachineThumb({ machine, className = "h-24" }: { machine: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null), pic = useLibThumb(entryOf(machine), ref);
  return <div ref={ref} className={`flex items-center justify-center overflow-hidden rounded-lg bg-slate-200 ${className}`}>{pic ? <img src={pic} alt="" className="h-full w-full object-contain" /> : <Icon value="i:needle-thread" className="text-2xl text-slate-500" />}</div>;
}

/** keys = เครื่องที่ให้เลือก (ไม่ส่ง = ทุกเครื่องของ Workflow พร้อมป้ายคนละเครื่อง/ใช้ร่วมกัน) */
export function MachinePicker({ open, current: cur, keys, onPick, onClose }: { open: boolean; current: string | null; keys?: string[]; onPick: (key: string) => void; onClose: () => void }) {
  const t = useT(), each = new Map(FLOW_MACHINES.map((m) => [m.key, m.each]));
  return (
    <ERPModal open={open} onClose={onClose} size="lg" title={keys ? t("เปลี่ยนชนิดเครื่อง", "Change machine type") : t("เปลี่ยนเครื่อง / โต๊ะ", "Change machine / table")}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {(keys ?? FLOW_MACHINES.map((m) => m.key)).map((key) => {
          const m = WH_CAT_BY_KEY[key], on = key === cur;
          return (
            <button key={key} type="button" aria-pressed={on} onClick={() => onPick(key)} className={`min-w-0 rounded-xl border p-2 text-left hover:bg-slate-50 ${on ? "border-blue-500 ring-2 ring-blue-500" : "border-slate-200"}`}>
              <MachineThumb machine={key} />
              <div className="mt-2 text-sm font-medium text-slate-800">{t(m.th, m.en)}</div>
              <div className="text-xs text-slate-500">{m.w} × {m.d} {t("ม.", "m")}{!keys && ` · ${each.get(key) ? t("คนละเครื่อง", "one each") : t("ใช้ร่วมกัน", "shared")}`}</div>
            </button>
          );
        })}
      </div>
    </ERPModal>
  );
}
