/**
 * ถ่ายรูปจากตัวละคร 3D (ในกรอบ) แล้วตั้งเป็นรูปโปรไฟล์ — คู่กับ /api/avatar-3d/photo
 *   3 รูปต่อครั้ง: photo วงกลมใหญ่ตามครอปที่เลือก (มีพื้นหลัง) · half ครึ่งตัวพื้นใส (ผังพนักงาน/หน้าสถานี) · face วงเล็ก (รายชื่อ)
 */
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { A3dShot, Avatar3dPhoto } from "@/lib/avatar3d-pic";
import type { DollPage } from "./doll3d-sync";

export type DollPhotoResult = { avatar_url: string | null; photo: Avatar3dPhoto | null; use_as_photo: boolean };
export type DollPics = { photo: Blob; half: Blob; face: Blob };

/** รูปเดียว: วาดตัวละครลงบนสีพื้น (bg ว่าง = พื้นใส) */
export function drawDoll(page: DollPage, o: Pick<A3dShot, "crop" | "yaw" | "zoom">, w: number, h: number, bg?: string | null): HTMLCanvasElement {
  const pic = page.pic(o, w, h), k = document.createElement("canvas"); k.width = w; k.height = h;
  const g = k.getContext("2d")!; if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.drawImage(pic, 0, 0); return k;
}
const blob = async (k: HTMLCanvasElement): Promise<Blob> => {
  const one = (type: string, q?: number) => new Promise<Blob | null>((r) => k.toBlob(r, type, q));
  const a = await one("image/webp", 0.9); if (a && a.type === "image/webp") return a;
  const b = await one("image/png"); if (!b) throw new Error(tr("ถ่ายรูปไม่สำเร็จ", "Couldn't take the picture")); return b;   // Safari รุ่นเก่าทำ webp ไม่ได้
};
export async function shootDoll(page: DollPage, s: A3dShot): Promise<DollPics> {
  // วาดให้ครบก่อนรอแปลงไฟล์ (ตัวละครขยับอยู่ · ตอนปิดหน้ากรอบจะหายไป)
  const a = drawDoll(page, s, 512, 512, s.bg), b = drawDoll(page, { crop: "half", yaw: s.yaw, zoom: 1 }, 480, 640), c = drawDoll(page, { crop: "face", yaw: s.yaw, zoom: s.crop === "face" ? s.zoom : 1 }, 256, 256, s.bg);
  const [photo, half, face] = await Promise.all([blob(a), blob(b), blob(c)]);
  return { photo, half, face };
}
const out = async (r: Response): Promise<DollPhotoResult> => {
  const j = (await r.json().catch(() => ({}))) as { data?: DollPhotoResult | null; error?: string | null };
  if (!r.ok || !j.data) throw new Error(j.error || tr("บันทึกไม่สำเร็จ", "Couldn't save"));
  return j.data;
};
/** auto = ถ่ายใหม่ตามตัวที่แก้ (ถ้าเลิกใช้รูป 3D ไปแล้วจากที่อื่น = ไม่ทำอะไร คืน null) */
export async function postDollPhoto(p: DollPics, meta: A3dShot & { sig: string; follow: boolean }, auto = false): Promise<DollPhotoResult | null> {
  const fd = new FormData();
  for (const k of ["photo", "half", "face"] as const) fd.append(k, new File([p[k]], `${k}.${p[k].type === "image/png" ? "png" : "webp"}`, { type: p[k].type }));
  fd.append("meta", JSON.stringify(meta)); if (auto) fd.append("auto", "1");
  const r = await apiFetch("/api/avatar-3d/photo", { method: "POST", body: fd });
  if (auto && r.status === 409) return null;
  return out(r);
}
/** false = กลับไปใช้รูปเดิม · true = เอารูป 3D กลับมา */
export const setDollPhoto = async (on: boolean): Promise<DollPhotoResult> => out(await apiFetch("/api/avatar-3d/photo", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ on }) }));
