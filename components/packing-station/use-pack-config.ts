"use client";

/**
 * 🎬 ค่ากลางสถานีแพ็ค (ความยาวคลิป · เพดานเวลา) — อ่าน/บันทึกผ่าน /api/packing/config (lib/packing-config)
 * บันทึกแล้วแจ้งผลมีปุ่ม "ย้อนกลับ" (ส่งค่าเดิมกลับไป · ลงประวัติทุกครั้ง)
 */
import { useCallback, useEffect, useState } from "react";
import { packFetch } from "./trial";   // 🧪 ด่านเดียวของโหมดทดลอง (ปกติ = apiFetch)
import { useToast } from "@/components/toast";
import { tr, getLang } from "@/lib/lang";
import { PACK_CLIP_DEFAULT, clipMaxSec, cleanPackClipConfig, clipMinLabel, type PackClipConfig } from "@/lib/packing-config";

export function usePackClipConfig() {
  const toast = useToast();
  const [config, setConfig] = useState<PackClipConfig>(PACK_CLIP_DEFAULT);
  const [canManage, setCanManage] = useState(false);

  useEffect(() => {
    packFetch("/api/packing/config").then((r) => r.json()).then((j: { config?: unknown; can_manage?: boolean }) => {
      if (j.config) setConfig(cleanPackClipConfig(j.config));
      setCanManage(j.can_manage === true);
    }).catch(() => { /* ใช้ค่าเริ่ม 1 นาที */ });
  }, []);

  const put = useCallback(async (next: PackClipConfig): Promise<boolean> => {
    const r = await packFetch("/api/packing/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || tr("บันทึกไม่สำเร็จ ลองใหม่", "Couldn't save — try again")); return false; }
    setConfig(cleanPackClipConfig(j.config));
    return true;
  }, [toast]);

  const save = useCallback(async (next: PackClipConfig): Promise<boolean> => {
    const before = config;
    const ok = await put(next);
    const lockChanged = next.specialLock !== before.specialLock;
    if (ok) toast.action(lockChanged
      ? next.specialLock ? tr("เปิดล็อกแล้ว — งานพิเศษไม่เสร็จ แพ็คไม่ได้ (ทุกโต๊ะ)", "Lock on — orders with unfinished special work can't be finished (all stations)") : tr("ปิดล็อกแล้ว — แพ็คได้แม้งานพิเศษยังไม่ติ๊กเสร็จ (ทุกโต๊ะ)", "Lock off — orders can be finished before special work is ticked (all stations)")
      : tr(`ตั้งคลิป ${clipMinLabel(next.clipMin)} · เพดาน ${next.capMin} นาที ทุกโต๊ะแล้ว`, `Clip set to ${clipMinLabel(next.clipMin, getLang())} · cap ${next.capMin} min for all stations`), tr("ย้อนกลับ", "Undo"), () => {
      void put(before).then((done) => { if (done) toast.success(tr("ย้อนค่ากลับเป็นแบบเดิมแล้ว", "Changed back to the previous setting")); });
    }, { ms: 10_000 });
    return ok;
  }, [config, put, toast]);

  return { config, canManage, maxSec: clipMaxSec(config), save };
}
