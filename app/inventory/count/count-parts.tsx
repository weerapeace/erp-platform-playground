"use client";

/**
 * ส่วนนับของรอบ (เปิดจากผังคลัง 3D · เจ้าของเลือก 2026-12-09 แบบ A + ข้อเสนอ 1-3)
 *   CountPartsList — โชว์ขอบเขต + คนนับ ของแต่ละส่วน · เปลี่ยนคนนับ · ยกเลิก (ย้อนกลับได้ในแจ้งผล) · เปิดกลับ
 *   ไม่ลบทิ้ง: ยกเลิก = ใส่ cancelled_at · ทุกการแก้ลง audit log (API action "part")
 * กติกา pure: lib/stock-count-parts.ts · API: POST /api/inventory/count { action: "part" }
 */
import { useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { UserPicker } from "@/components/pickers/master";
import { apiFetch } from "@/lib/api";
import type { CountPart } from "@/lib/stock-count-parts";

export function CountPartsList({ countId, parts, editable, me, onChanged, compact = false }: {
  countId: string; parts: CountPart[] | null | undefined; editable: boolean;
  me?: string | null; onChanged: () => void | Promise<void>; compact?: boolean;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const all = parts ?? [];
  const cancelled = all.filter((p) => p.cancelled_at);
  const shown = all.filter((p) => !p.cancelled_at || showCancelled);
  if (!all.length) return null;

  const call = async (p: CountPart, op: "cancel" | "restore" | "set_by", extra: Record<string, unknown> = {}) => {
    setBusy(p.id);
    try {
      const res = await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "part", count_id: countId, part_id: p.id, op, ...extra }) });
      const j = await res.json();
      if (j.error) throw new Error(j.error);
      await onChanged();
      return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); return false; }
    finally { setBusy(null); }
  };
  const cancel = async (p: CountPart) => {
    if (await call(p, "cancel")) toast.undo(`ยกเลิกส่วน "${p.label}" แล้ว`, () => void call(p, "restore"));
  };

  return (
    <div className={compact ? "mt-1 space-y-1" : "space-y-1.5"}>
      {shown.map((p) => {
        const mine = !!me && (p.by ?? "").toLowerCase() === me.toLowerCase();
        const off = !!p.cancelled_at;
        return (
          <div key={p.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs ${off ? "text-slate-400 line-through" : "text-slate-600"}`}>
            <Icon name="map-pin" className="shrink-0 text-slate-400" />
            <span className="min-w-0 truncate font-medium text-slate-700" title={p.label}>{p.label}</span>
            <span className={`rounded px-1.5 py-0.5 ${mine ? "bg-blue-50 text-blue-700" : "bg-slate-100 text-slate-600"}`}>{p.by_name || p.by || "ใครก็ได้"}{mine ? " (ฉัน)" : ""}</span>
            {editable && !off && editing !== p.id && (
              <>
                <button type="button" disabled={busy === p.id} onClick={() => setEditing(p.id)} className="text-blue-700 hover:underline disabled:opacity-50">เปลี่ยนคนนับ</button>
                <button type="button" disabled={busy === p.id} onClick={() => void cancel(p)} className="text-red-600 hover:underline disabled:opacity-50">ยกเลิกส่วน</button>
              </>
            )}
            {editable && off && (
              <button type="button" disabled={busy === p.id} onClick={() => void call(p, "restore")} className="text-amber-700 no-underline hover:underline disabled:opacity-50" style={{ textDecoration: "none" }}>เปิดกลับ</button>
            )}
            {editing === p.id && (
              <div className="flex w-full items-center gap-1.5 sm:w-72" style={{ textDecoration: "none" }}>
                <div className="min-w-0 flex-1"><UserPicker value={null} placeholder="เลือกคนนับ…"
                  onChange={(u) => { setEditing(null); if (u) void call(p, "set_by", { by: u.email ?? null, by_name: u.name }); }} /></div>
                <button type="button" onClick={() => setEditing(null)} className="text-slate-500 hover:underline">ปิด</button>
              </div>
            )}
          </div>
        );
      })}
      {cancelled.length > 0 && (
        <button type="button" onClick={() => setShowCancelled((v) => !v)} className="text-[11px] text-slate-400 hover:underline">
          {showCancelled ? "ซ่อนส่วนที่ยกเลิก" : `ส่วนที่ยกเลิก ${cancelled.length}`}
        </button>
      )}
    </div>
  );
}
