"use client";

/**
 * ข้อมูลหมู่บ้าน (กฎ · บ้านในแผน · ภาพ) จาก /api/flow-map/village + เซฟแบบเช็กเวอร์ชัน + ย้อนกลับ
 *   save(next, msg) → เปลี่ยนบนจอทันที → PUT → สำเร็จ = แจ้งผลมุมจอพร้อมปุ่ม "ย้อนกลับ" (เซฟฉากก่อนหน้ากลับ)
 *   มีคนเซฟแทรก (conflict) = โหลดของล่าสุดมาแทน + บอกให้ทำซ้ำ (ไม่ทับงานคนอื่น)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useToast } from "@/components/toast";
import { tr } from "@/lib/lang";
import { cleanVillage, emptyVillage, type VillageScene } from "@/lib/flow-village";

export type VillageRuns = Record<string, { n: number; last: string }>;
export type VillageApi = ReturnType<typeof useVillage>;

export function useVillage() {
  const toast = useToast();
  const [scene, setScene] = useState<VillageScene>(emptyVillage);
  const [rev, setRev] = useState(0);
  const [canEdit, setCanEdit] = useState(false);
  const [runs, setRuns] = useState<VillageRuns>({});
  const [artUrl, setArtUrl] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const revRef = useRef(0);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;

  const reload = useCallback(async () => {
    try {
      const r = await apiFetch("/api/flow-map/village");
      const j = await r.json();
      if (!r.ok || j?.error) throw new Error(j?.error || "load");
      const d = j.data;
      setScene(cleanVillage(d.scene)); setRev(d.rev ?? 0); revRef.current = d.rev ?? 0;
      setCanEdit(!!d.can_edit); setRuns(d.runs ?? {}); setArtUrl(d.art_url ?? {}); setError(null);
    } catch {
      setError(tr("โหลดข้อมูลหมู่บ้านไม่สำเร็จ", "Couldn't load the village"));
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const put = useCallback(async (next: VillageScene): Promise<boolean> => {
    setSaving(true);
    try {
      const r = await apiFetch("/api/flow-map/village", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scene: next, base_rev: revRef.current }) });
      const j = await r.json().catch(() => ({}));
      if (j?.conflict) {
        setScene(cleanVillage(j.scene)); setRev(j.rev ?? 0); revRef.current = j.rev ?? 0;
        toast.warning(tr("มีคนแก้หมู่บ้านพร้อมกัน — โหลดของล่าสุดให้แล้ว ลองทำอีกครั้ง", "Someone else changed the village — reloaded, please try again"));
        return false;
      }
      if (!r.ok || j?.error) throw new Error(j?.error || "save");
      setRev(j.rev); revRef.current = j.rev;
      if (j.scene) setScene(cleanVillage(j.scene));
      return true;
    } catch (e) {
      toast.error(e instanceof Error && e.message !== "save" ? e.message : tr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Save failed — try again"));
      void reload();
      return false;
    } finally { setSaving(false); }
  }, [reload, toast]);

  /** เซฟฉากใหม่ · msg = ข้อความแจ้งผล (มีปุ่มย้อนกลับ) · ไม่ส่ง msg = เงียบ */
  const save = useCallback(async (next: VillageScene, msg?: string): Promise<boolean> => {
    const prev = sceneRef.current;
    setScene(next);
    const ok = await put(next);
    if (ok && msg) toast.undo(msg, async () => { const back = await put(prev); if (back) toast.info(tr("ย้อนกลับแล้ว", "Undone")); });
    return ok;
  }, [put, toast]);

  return { scene, rev, canEdit, runs, artUrl, loading, error, saving, reload, save };
}
