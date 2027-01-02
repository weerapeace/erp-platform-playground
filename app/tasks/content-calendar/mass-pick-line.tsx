"use client";
/**
 * บรรทัดตั้งค่าแบบสรุปในแผน Mass (เจ้าของขอให้โล่ง 2027-01-03): ชื่อ + ปุ่มสรุปค่า กดแล้วเปิดแผงเล็ก (Popover กลาง)
 * ใช้กับค่าที่ตั้งไม่บ่อยหรือรายการที่โตได้เรื่อย ๆ — หน้าไม่รกขึ้นตามจำนวน
 */
import type { ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Popover } from "@/components/popover";

export function PickLine({ label, text, after, children }: { label: string; text: string; after?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-2 px-3 py-1.5">
      <span className="w-24 shrink-0 text-xs font-medium text-slate-600 sm:w-32">{label}</span>
      <div className="min-w-0 flex-1 [&>div]:block">
        <Popover width={304} panelClassName="w-[19rem] max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg" trigger={(toggle, on) => (
          <button type="button" onClick={toggle} aria-expanded={on} aria-label={`${label}: ${text}`} title={text} className="flex h-8 w-full items-center gap-1.5 rounded-lg px-2 text-left text-sm text-slate-800 hover:bg-slate-50">
            <span className="min-w-0 flex-1 truncate">{text}</span><Icon value="i:chevron-down" className="shrink-0 text-slate-400" />
          </button>
        )}>{() => children}</Popover>
      </div>
      {after}
    </div>
  );
}

export function PickCheck({ on, onChange, children }: { on: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm text-slate-700 hover:bg-slate-50">
      <input type="checkbox" checked={on} onChange={onChange} className="h-4 w-4 accent-violet-600" />
      <span className="min-w-0 truncate">{children}</span>
    </label>
  );
}
