"use client";

/**
 * กฎของเส้นทางงาน (แดชบอร์ดผลิต) จาก /api/flow-map/steps + เซฟแบบเช็กเวอร์ชัน + ย้อนกลับ
 *   save(next, msg) → เปลี่ยนบนจอทันที → PUT → สำเร็จ = แจ้งผลมุมจอพร้อมปุ่ม "ย้อนกลับ" (เซฟของก่อนหน้ากลับ)
 *   มีคนเซฟแทรก (conflict) = โหลดของล่าสุดมาแทน + บอกให้ทำซ้ำ (ไม่ทับงานคนอื่น)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { tr } from "@/lib/lang";
import { cleanFlowSteps, emptyFlowSteps, type FlowStepsScene } from "@/lib/flow-steps";

export type FlowStepRuns = Record<string, { n: number; n7?: number; last: string }>;   // n = 90 วัน · n7 = 7 วัน (กฎแจ้งเตือน + กฎอัตโนมัติ)
export type FlowStepsApi = ReturnType<typeof useFlowSteps>;

export function useFlowSteps() {
  const toast = useToast();
  const [scene, setScene] = useState<FlowStepsScene>(emptyFlowSteps);
  const [canEdit, setCanEdit] = useState(false);
  const [runs, setRuns] = useState<FlowStepRuns>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const revRef = useRef(0);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const reload = useCallback(async () => {
    try {
      const r = await apiFetch("/api/flow-map/steps");
      const j = await r.json();
      if (!r.ok || j?.error) throw new Error(j?.error || "load");
      const d = j.data;
      setScene(cleanFlowSteps(d.scene)); revRef.current = d.rev ?? 0;
      setCanEdit(!!d.can_edit); setRuns(d.runs ?? {}); setError(null);
    } catch {
      setError(tr("โหลดกฎอัตโนมัติไม่สำเร็จ", "Couldn't load automation rules"));
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  // ส่ง about เสมอ (ว่าง = ลบข้อความที่แก้ · ย้อนกลับได้ — เซิร์ฟเวอร์เก็บของเดิมเมื่อไม่มีช่องนี้)
  const put = useCallback(async (next: FlowStepsScene): Promise<boolean> => {
    setSaving(true);
    try {
      const r = await apiFetch("/api/flow-map/steps", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scene: { ...next, about: next.about ?? {} }, base_rev: revRef.current }) });
      const j = await r.json().catch(() => ({}));
      if (j?.conflict) {
        setScene(cleanFlowSteps(j.scene)); revRef.current = j.rev ?? 0;
        toast.warning(tr("มีคนแก้กฎพร้อมกัน — โหลดของล่าสุดให้แล้ว ลองทำอีกครั้ง", "Someone else changed the rules — reloaded, please try again"));
        return false;
      }
      if (!r.ok || j?.error) throw new Error(j?.error || "save");
      revRef.current = j.rev;
      if (j.scene) setScene(cleanFlowSteps(j.scene));
      return true;
    } catch (e) {
      toast.error(e instanceof Error && e.message !== "save" ? e.message : tr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Save failed — try again"));
      void reload();
      return false;
    } finally { setSaving(false); }
  }, [reload, toast]);

  /** เซฟก้อนใหม่ · msg = ข้อความแจ้งผล (มีปุ่มย้อนกลับ) */
  const save = useCallback(async (next: FlowStepsScene, msg?: string): Promise<boolean> => {
    const prev = sceneRef.current;
    setScene(next);
    const ok = await put(next);
    if (ok && msg) toast.undo(msg, async () => { const back = await put(prev); if (back) toast.info(tr("ย้อนกลับแล้ว", "Undone")); });
    return ok;
  }, [put, toast]);

  return { scene, canEdit, runs, loading, error, saving, reload, save };
}
