/**
 * ถ่ายตัวละคร 3D รอบตัว 12 มุม → เก็บเป็นตัวของพนักงานคนนั้นในผังโกดัง 3D (คู่กับ /api/avatar-3d/around)
 *   ทำเองเบื้องหลังตอนแต่งตัวเสร็จและบัญชีผูกกับพนักงาน · พลาด = ไม่รบกวนผู้ใช้ รอบหน้าลองใหม่
 */
import { apiFetch } from "@/lib/api";
import { PERSON_PIC } from "@/lib/warehouse-people";
import type { DollPage } from "./doll3d-sync";

/** ต่อ 12 มุมเป็นแถวเดียว · ปรับให้ทุกคนสูงเท่ากันและเท้าอยู่ตำแหน่งเดียวกัน (PERSON_PIC) */
export function shootAround(page: DollPage): HTMLCanvasElement {
  const { yaws, w, h, foot, tall } = PERSON_PIC, W = 200, H = 374;
  const pics = Array.from({ length: yaws }, (_, i) => page.pic({ crop: "full", yaw: (i * 2 * Math.PI) / yaws, zoom: 1 }, W, H));
  const px = pics[0].getContext("2d")!.getImageData(0, 0, W, H).data; let top = H, bottom = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 90) { top = Math.min(top, y); bottom = Math.max(bottom, y); break; }
  if (bottom - top < H / 4) throw new Error("empty");
  const k = (h * tall) / (bottom - top), out = document.createElement("canvas"); out.width = w * yaws; out.height = h;
  const g = out.getContext("2d")!; g.imageSmoothingQuality = "high";
  pics.forEach((p, i) => { g.save(); g.beginPath(); g.rect(i * w, 0, w, h); g.clip(); g.drawImage(p, i * w + w / 2 - (W / 2) * k, h * foot - bottom * k, W * k, H * k); g.restore(); });
  return out;
}

let saved: { linked: boolean; sig: string | null } | null = null;
let busy = false;
/** ส่งภาพใหม่ถ้าหน้าตาเปลี่ยนไปจากที่เก็บไว้ · บัญชีไม่ผูกพนักงาน = ไม่ทำอะไร */
export async function syncAround(page: DollPage, sig: string): Promise<void> {
  if (busy || !sig) return; busy = true;
  try {
    if (!saved) { const r = await apiFetch("/api/avatar-3d/around"); if (!r.ok) return; saved = ((await r.json()) as { data: typeof saved }).data; }
    if (!saved?.linked || saved.sig === sig || page.busy() || !page.dressed()) return;
    const k = shootAround(page), one = (t: string) => new Promise<Blob | null>((ok) => k.toBlob(ok, t, 0.88));
    const b = (await one("image/webp")) ?? (await one("image/png")); if (!b) return;
    const fd = new FormData(); fd.append("pic", new File([b], "around", { type: b.type })); fd.append("sig", sig);
    if ((await apiFetch("/api/avatar-3d/around", { method: "POST", body: fd })).ok) saved.sig = sig;
  } catch { /* รอบหน้าลองใหม่ */ } finally { busy = false; }
}
