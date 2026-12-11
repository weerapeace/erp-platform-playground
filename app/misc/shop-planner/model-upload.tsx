"use client";

/**
 * 🛋️ แอปจัดร้าน — ช่องโมเดล 3D (.glb) ของชิ้น
 *   อัปผ่านตัวอัปกลาง lib/file-upload หมวด "shop_models" (กฎ /master/storage-rules · ไฟล์ใหญ่ส่งตรงเข้า Supabase มี %)
 *   ระหว่างอัปโชว์ของกลาง UploadProgress · อัปเสร็จ = วัดขนาดโมเดล แล้วเสนอปรับกล่อง ก×ล×ส ของชิ้นให้ตรง
 *   ภาพ 3D ย่อ/ขยายโมเดลให้พอดีกล่องของชิ้นเสมอ (ขนาดจริงคุมด้วยช่อง กว้าง/ลึก/สูง)
 */
import { useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { UploadProgress, type UploadProgressState } from "@/components/upload-progress";
import { FileUploadError, uploadFileByRule, type FileUploadHandle } from "@/lib/file-upload";
import { apiFetch } from "@/lib/api";
import { loadGltfLoader, type Three } from "@/lib/three-loader";
import type { PlanItem } from "@/lib/shop-planner";
import { useT } from "@/components/i18n";
import nextDynamic from "next/dynamic";
import type { Model3d } from "@/lib/models3d";
// ป๊อปอัปเลือกโมเดลกลาง (คลังโมเดล 3D กลาง · รอบ 2) — โหลดเมื่อกด
const ModelPicker = nextDynamic(() => import("@/components/model-library/picker").then((m) => m.ModelPicker), { ssr: false });

export const SHOP_MODEL_CATEGORY = "shop_models";
const MAX_MB = 50;

/** ขอลิงก์เปิดไฟล์จาก ref (ตัวกลาง /api/files/sign) */
export async function signModelRef(ref: string): Promise<string | null> {
  try {
    const j = await apiFetch("/api/files/sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refs: [ref] }) }).then((r) => r.json());
    return (j?.data?.[ref] as string | null) ?? null;
  } catch { return null; }
}

/** ขนาดโมเดล (ซม.) — โมเดลส่วนใหญ่เป็นหน่วยเมตร: ด้านยาวสุด < 20 = ถือเป็นเมตร ×100 */
export async function measureGlb(url: string): Promise<{ w: number; d: number; h: number } | null> {
  try {
    const T = await loadGltfLoader();
    const gltf = await new Promise<Three>((res, rej) => new T.GLTFLoader().load(url, res, undefined, rej));
    const s = new T.Vector3(); new T.Box3().setFromObject(gltf.scene).getSize(s);
    const k = Math.max(s.x, s.y, s.z) < 20 ? 100 : 1;
    const r = (v: number) => Math.max(1, Math.round(v * k));
    return { w: r(s.x), d: r(s.z), h: r(s.y) };
  } catch { return null; }
}

export function ModelSlot({ it, readOnly, onPatch }: { it: PlanItem; readOnly?: boolean; onPatch: (p: Partial<PlanItem>) => void }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [up, setUp] = useState<UploadProgressState | null>(null);
  const handle = useRef<FileUploadHandle | null>(null);
  const t = useT();
  const [picker, setPicker] = useState(false);
  // เลือกจากคลังโมเดลกลาง = ใช้ไฟล์ + ขนาดจริงที่ตั้งไว้ในคลัง
  const fromLibrary = (m: Model3d) => { onPatch({ model: { ref: m.model_ref, name: m.model_name || m.name }, w: Number(m.w), d: Number(m.d), h: Number(m.h) }); toast.success(t(`ใส่โมเดล "${m.name}" แล้ว · ขนาด ${Number(m.w)}×${Number(m.d)}×${Number(m.h)} ซม.`, `Model "${m.name_en || m.name}" added · ${Number(m.w)}×${Number(m.d)}×${Number(m.h)} cm`)); };
  const libBtn = (cls: string) => !readOnly && <button type="button" onClick={() => setPicker(true)} className={cls}>{t("เลือกจากคลัง", "From library")}</button>;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.glb$/i.test(file.name)) { toast.error(t("รับเฉพาะไฟล์ .glb (ถ้าได้ .gltf / .obj / .fbx ให้แปลงเป็น .glb ก่อน)", "Only .glb files (convert .gltf / .obj / .fbx to .glb first)")); return; }
    if (file.size > MAX_MB * 1024 * 1024) { toast.error(t(`ไฟล์ใหญ่เกิน ${MAX_MB} MB — ลดรายละเอียดโมเดลก่อน`, `File is over ${MAX_MB} MB — simplify the model first`)); return; }
    setUp({ name: file.name, size: file.size, pct: null });
    try {
      const ref = await uploadFileByRule({ category: SHOP_MODEL_CATEGORY, file, r2Folder: "shop-models", onProgress: (pct) => setUp((u) => (u ? { ...u, pct } : u)), onStart: (h) => { handle.current = h; } });
      setUp({ name: file.name, size: file.size, pct: 100, label: t("กำลังวัดขนาดโมเดล…", "Measuring the model…") });
      const url = await signModelRef(ref);
      const size = url ? await measureGlb(url) : null;
      const name = file.name.replace(/\.glb$/i, "");
      onPatch({ model: { ref, name } });
      if (size) toast.action(t(`ใส่โมเดลแล้ว · ขนาดในไฟล์ ${size.w}×${size.d}×${size.h} ซม.`, `Model added · file size ${size.w}×${size.d}×${size.h} cm`), t("ใช้ขนาดนี้", "Use this size"), () => onPatch({ ...size }));
      else toast.success(t("ใส่โมเดลแล้ว", "Model added"));
    } catch (e) {
      if (!(e instanceof FileUploadError && e.aborted)) toast.error(e instanceof Error ? e.message : t("อัปโหลดไม่สำเร็จ", "Upload failed"));
    } finally {
      setUp(null); handle.current = null;
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 p-2">
      <div className="flex items-center gap-1.5 text-sm font-medium text-slate-700"><Icon value="i:cube" /> {t("โมเดล 3D ของจริง", "Real 3D model")}</div>
      {up ? <UploadProgress {...up} className="mt-1.5" onCancel={handle.current ? () => handle.current?.abort() : undefined} />
        : it.model ? (
          <div className="mt-1 flex items-center gap-1.5 text-xs">
            <span className="min-w-0 flex-1 truncate text-slate-600" title={it.model.name}>{it.model.name}.glb</span>
            {!readOnly && <button type="button" onClick={() => input.current?.click()} className="rounded border border-slate-200 px-1.5 py-0.5 hover:bg-slate-50">{t("เปลี่ยน", "Change")}</button>}
            {libBtn("rounded border border-indigo-200 px-1.5 py-0.5 text-indigo-700 hover:bg-indigo-50")}
            {!readOnly && <button type="button" onClick={() => onPatch({ model: undefined })} className="rounded border border-rose-200 px-1.5 py-0.5 text-rose-600 hover:bg-rose-50">{t("เอาออก", "Remove")}</button>}
          </div>
        ) : (
          <div className="mt-1 space-y-1">
            <div className="text-[11px] leading-relaxed text-slate-500">{t("มีโมเดลจากร้านเฟอร์ฯ หรือทำจาก AI (Meshy / Hunyuan3D) ใส่ไฟล์ .glb แทนกล่องได้", "Have a model from a furniture shop or made with AI (Meshy / Hunyuan3D)? Use the .glb instead of the box")} · <a href="/misc/learn?lesson=4e2a8d31-b77c-47cf-a618-0b3ea3025577" target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">{t("วิธีทำด้วย ChatGPT", "How to make one with ChatGPT")}</a></div>
            {!readOnly && <button type="button" onClick={() => input.current?.click()} className="w-full rounded-md border border-dashed border-slate-300 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50"><Icon value="i:upload" /> {t(`ใส่ไฟล์ .glb (ไม่เกิน ${MAX_MB} MB)`, `Add a .glb file (max ${MAX_MB} MB)`)}</button>}
            {libBtn("w-full rounded-md border border-indigo-200 px-2 py-1.5 text-xs text-indigo-700 hover:bg-indigo-50")}
          </div>
        )}
      {picker && <ModelPicker open onClose={() => setPicker(false)} onPick={fromLibrary} placeLabel={t("ใช้โมเดลนี้", "Use this model")} />}
      <input ref={input} type="file" accept=".glb,model/gltf-binary" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
    </div>
  );
}
