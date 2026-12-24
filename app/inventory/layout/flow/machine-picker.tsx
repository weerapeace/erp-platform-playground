"use client";

/** เลือกเครื่อง/โต๊ะของจุดงาน (Workflow รอบ 2) — รูปจากตัวถ่ายรูปของคลังวัตถุ 3D (useLibThumb) */
import { useRef } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useLibThumb } from "@/components/warehouse-3d/lib-thumbs";
import { MOUNT_KIND, WH_CAT_BY_KEY } from "@/lib/warehouse-catalog";
import { libraryEntries, type LibEntry } from "@/lib/warehouse-library";
import { FLOW_MACHINES, machineOf } from "@/lib/warehouse-flow-station";
import type { FlowStep } from "@/lib/warehouse-flow";

let entries: Map<string, LibEntry> | null = null;
const entryOf = (key: string) => { entries ??= new Map(libraryEntries().map((e) => [e.id, e])); return entries.get(`item:${MOUNT_KIND[WH_CAT_BY_KEY[key].mount]}:${key}`)!; };

export function MachineThumb({ machine, className = "h-24" }: { machine: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null), pic = useLibThumb(entryOf(machine), ref);
  return <div ref={ref} className={`flex items-center justify-center overflow-hidden rounded-lg bg-slate-200 ${className}`}>{pic ? <img src={pic} alt="" className="h-full w-full object-contain" /> : <Icon value="i:needle-thread" className="text-2xl text-slate-500" />}</div>;
}

export function MachinePicker({ step, onPick, onClose }: { step: FlowStep | null; onPick: (key: string) => void; onClose: () => void }) {
  const t = useT(), cur = step ? machineOf(step).key : null;
  return (
    <ERPModal open={!!step} onClose={onClose} size="lg" title={t("เปลี่ยนเครื่อง / โต๊ะ", "Change machine / table")}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {FLOW_MACHINES.map(({ key, each }) => {
          const m = WH_CAT_BY_KEY[key], on = key === cur;
          return (
            <button key={key} type="button" aria-pressed={on} onClick={() => onPick(key)} className={`min-w-0 rounded-xl border p-2 text-left hover:bg-slate-50 ${on ? "border-blue-500 ring-2 ring-blue-500" : "border-slate-200"}`}>
              <MachineThumb machine={key} />
              <div className="mt-2 text-sm font-medium text-slate-800">{t(m.th, m.en)}</div>
              <div className="text-xs text-slate-500">{m.w} × {m.d} {t("ม.", "m")} · {each ? t("คนละเครื่อง", "one each") : t("ใช้ร่วมกัน", "shared")}</div>
            </button>
          );
        })}
      </div>
    </ERPModal>
  );
}
