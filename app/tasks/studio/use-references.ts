"use client";

/**
 * 🎨 Creative Studio รอบ 2 — โหลด/เพิ่มรูปตัวอย่าง (ผ่าน API เท่านั้น)
 *   เพิ่มรูปจากไฟล์ = ย่อรูป → อัปเข้าคลังกลาง /api/assets (กันไฟล์ซ้ำด้วย checksum) → ผูกกับโปรเจกต์
 *   เพิ่มจากลิงก์รูป = ให้เซิร์ฟเวอร์ดึงรูป (/api/studio/fetch-image) แล้วอัปแบบเดียวกัน · จำลิงก์หน้าต้นทางไว้
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { prepareResizedImage } from "@/components/image-attach";
import { imageStepProgress, type UploadProgressState } from "@/components/upload-progress";
import { STUDIO_REF_TAG, type StudioRef } from "@/lib/creative-studio-refs";
import { studioWrite } from "./use-studio";
import { tr } from "@/lib/lang";

export function useReferences(projectId: string) {
  const [refs, setRefs] = useState<StudioRef[]>([]);
  const [can, setCan] = useState({ edit: false, manage: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<UploadProgressState | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch(`/api/studio/${projectId}/references`);
      const json = await res.json();
      if (!res.ok || json.error) throw new Error(json.error || tr("โหลดรูปตัวอย่างไม่สำเร็จ", "Could not load reference images"));
      setRefs(json.data ?? []);
      setCan(json.can ?? { edit: false, manage: false });
    } catch (e) {
      setError((e as Error).message || tr("เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่", "Could not load the data. Please try again"));
    } finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => { setLoading(true); void reload(); }, [reload]);

  const upsert = (r: StudioRef) => setRefs((list) => (list.some((x) => x.id === r.id) ? list.map((x) => (x.id === r.id ? r : x)) : [...list, r]));
  const drop = (id: string) => setRefs((list) => list.filter((x) => x.id !== id));

  /** ผูกรูปในคลัง (asset_id) เข้ากับโปรเจกต์ */
  const attachAsset = useCallback(async (assetId: string, sourceUrl?: string | null): Promise<{ ref: StudioRef; duplicate: boolean }> => {
    const j = await studioWrite<{ data: StudioRef; duplicate?: boolean }>(`/api/studio/${projectId}/references`, "POST", { asset_id: assetId, source_url: sourceUrl ?? null });
    upsert(j.data);
    return { ref: j.data, duplicate: !!j.duplicate };
  }, [projectId]);

  /** ไฟล์รูป → คลังกลาง → โปรเจกต์ · คืนรูปที่เพิ่ม (ไฟล์ที่ไม่ใช่รูปข้าม) */
  const addFiles = useCallback(async (files: File[], sourceUrl?: string | null): Promise<{ added: StudioRef[]; failed: string[] }> => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    const added: StudioRef[] = [], failed: string[] = [];
    try {
      for (let i = 0; i < imgs.length; i++) {
        const f = imgs[i];
        try {
          setProgress(imageStepProgress("prepare", f, i + 1, imgs.length));
          const small = /^image\/(jpeg|png|webp)$/.test(f.type) ? await prepareResizedImage(f, 2400).catch(() => f) : f;
          setProgress(imageStepProgress("upload", small, i + 1, imgs.length));
          const fd = new FormData();
          fd.append("file", small);
          fd.append("title", f.name || "Studio reference");
          fd.append("tags", STUDIO_REF_TAG);
          if (sourceUrl) fd.append("keywords", sourceUrl.slice(0, 300));
          const res = await apiFetch("/api/assets", { method: "POST", body: fd });
          const json = await res.json().catch(() => ({}));
          if (!res.ok || json.error || !json.data?.id) throw new Error(json.error || tr("อัปโหลดไม่สำเร็จ", "Could not upload"));
          added.push((await attachAsset(json.data.id as string, sourceUrl)).ref);
        } catch (e) { failed.push(`${f.name}: ${(e as Error).message}`); }
      }
    } finally { setProgress(null); }
    return { added, failed };
  }, [attachAsset]);

  /** ลิงก์รูป https → ดึงรูป → เพิ่ม (pageUrl = หน้าต้นทางที่จะจำไว้ · ไม่ส่ง = ใช้ลิงก์รูป) */
  const addFromLink = useCallback(async (imageUrl: string, pageUrl?: string | null): Promise<StudioRef> => {
    setProgress({ name: imageUrl, pct: null, label: tr("กำลังดึงรูปจากลิงก์", "Getting the image from the link") });
    let file: File;
    try {
      const res = await apiFetch(`/api/studio/fetch-image?url=${encodeURIComponent(imageUrl)}`);
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || tr("ดึงรูปจากลิงก์ไม่สำเร็จ", "Could not get the image from the link")); }
      const blob = await res.blob();
      const name = (imageUrl.split("/").pop() || "image").split("?")[0].slice(0, 80) || "image";
      file = new File([blob], /\.\w{3,4}$/.test(name) ? name : `${name}.${(blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg")}`, { type: blob.type });
    } finally { setProgress(null); }
    const r = await addFiles([file], pageUrl || imageUrl);
    if (!r.added.length) throw new Error(r.failed[0] || tr("เพิ่มรูปไม่สำเร็จ", "Could not add the image"));
    return r.added[0];
  }, [addFiles]);

  return { refs, setRefs, can, loading, error, reload, progress, upsert, drop, attachAsset, addFiles, addFromLink };
}
export type ReferencesApi = ReturnType<typeof useReferences>;
