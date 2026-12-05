"use client";
/**
 * 🖼 ตั้งค่าร้านของหน้าเปลี่ยนปกโปร (ข้อ 5.6) — ร้านไหนเปิดใช้ (เก็บใน ui_config ไม่ฝังโค้ด · ค่าเริ่ม Shopee + Lazada)
 *   ร้านที่ปิด = ในตัวแก้ชุดขึ้น "เร็ว ๆ นี้" ติ๊กไม่ได้ · ระบบไม่ส่งปกไปร้านนั้น · บันทึกแล้วย้อนกลับได้ (ปุ่มในแจ้งผล) · ลงประวัติ
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { PLATFORM_LABEL, PLATFORM_NOTE, PROMO_PLATFORMS, REVIEW_PLATFORMS, type PromoPlatform } from "@/lib/promo-cover";
import { getPlatformSettings, putPlatformSettings } from "./api";
import { Pill } from "./parts";

export function PlatformSettingsModal({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const [saved, setSaved] = useState<PromoPlatform[] | null>(null);
  const [on, setOn] = useState<PromoPlatform[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () => { setErr(null); getPlatformSettings().then((r) => { setSaved(r.enabled); setOn(r.enabled); }).catch((e) => setErr((e as Error).message)); };
  useEffect(load, []);
  const dirty = !!saved && [...saved].sort().join() !== [...on].sort().join();

  const save = async () => {
    if (!on.length) { toast.warning("เปิดใช้อย่างน้อย 1 ร้าน"); return; }
    const before = saved ?? [];
    setBusy(true);
    try {
      const got = await putPlatformSettings(on);
      setSaved(got);
      onClose();
      toast.undo(`บันทึกร้านที่เปิดใช้แล้ว: ${got.map((p) => PLATFORM_LABEL[p]).join(", ")}`, async () => {
        try { await putPlatformSettings(before); toast.success("ย้อนการตั้งค่าร้านแล้ว"); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <ERPModal open onClose={onClose} size="md" title="ร้านที่เปิดใช้เปลี่ยนปกโปร" description="ร้านที่ไม่เปิด จะขึ้น &quot;เร็ว ๆ นี้&quot; ในตัวแก้ชุด และชุดที่ยืนยันหลังจากนี้จะไม่ส่งปกไปร้านนั้น"
      hasUnsavedChanges={dirty} defaultExpanded={false} storageKey="promo-cover-platform-settings"
      footer={<div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50">ยกเลิก</button>
        <button type="button" disabled={busy || !dirty} onClick={() => void save()} className="h-9 rounded-lg bg-sky-600 px-3 text-sm text-white hover:bg-sky-700 disabled:opacity-50">{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
      </div>}>
      {err ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-[13px] text-rose-700">{err} <button type="button" className="ml-2 underline" onClick={load}>ลองใหม่</button></div>
      ) : !saved ? (
        <div className="space-y-1.5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-slate-100" />)}</div>
      ) : (
        <div className="space-y-1.5">
          {PROMO_PLATFORMS.map((p) => {
            const checked = on.includes(p);
            return (
              <label key={p} className={`flex items-start gap-2 rounded-lg border p-2 ${checked ? "border-sky-300 bg-sky-50/40" : "border-slate-200"}`}>
                <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => setOn(e.target.checked ? PROMO_PLATFORMS.filter((x) => x === p || on.includes(x)) : on.filter((x) => x !== p))} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-slate-800">{PLATFORM_LABEL[p]}{REVIEW_PLATFORMS.has(p) && <Pill tone="warn">ต้องรอร้านตรวจ</Pill>}</span>
                  <span className="block text-[11px] text-slate-500">{PLATFORM_NOTE[p]}</span>
                </span>
              </label>
            );
          })}
          <p className="pt-1 text-[11px] text-slate-500">มีผลกับชุดที่ยืนยันหลังจากนี้ · ชุดที่ยืนยันไปแล้วยังส่ง/ย้อนตามเดิม (ปกที่ขึ้นร้านแล้วย้อนกลับได้ตามปกติ)</p>
        </div>
      )}
    </ERPModal>
  );
}
