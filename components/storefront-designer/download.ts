/**
 * 🏪 โหลดรูปหน้าร้านทั้งชุดเป็น zip (ให้พนักงานเอาไปแต่งในหน้าผู้ขายจริง — ระบบไม่โพสต์ขึ้นร้าน)
 * โฟลเดอร์ละร้าน · ไฟล์ตั้งชื่อตามลำดับบล็อก + ชื่อบล็อกในร้านนั้น · "อ่านก่อน.txt" บอกลำดับ/ข้อความ/รหัสสินค้าที่ต้องลิงก์
 * ของกลาง: lib/zip buildZip · fetchR2Blob (โหลดจากตัวเสิร์ฟรูปตรง) · แผนไฟล์ = storefrontZipPlan
 */
import { buildZip, type ZipEntry } from "@/lib/zip";
import { fetchR2Blob, r2ImageUrl } from "@/lib/r2-image";
import { storefrontZipPlan, type StorefrontBlock } from "@/lib/storefront-blocks";

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

/** คืน { images, total } = จำนวนรูปที่ใส่ใน zip ได้ / ทั้งหมด (0 รูป + ไม่มีคู่มือ = ไม่ดาวน์โหลด) */
export async function downloadStorefrontZip(blocks: StorefrontBlock[], zipName: string, onProgress?: (done: number, total: number) => void): Promise<{ images: number; total: number }> {
  const plan = storefrontZipPlan(blocks);
  const enc = new TextEncoder();
  const entries: ZipEntry[] = plan.guides.map((g) => ({ name: g.path, data: enc.encode(`﻿${g.text}`) }));
  const cache = new Map<string, Promise<Blob | null>>();   // รูปเดียวกันหลายร้าน = โหลดครั้งเดียว
  let done = 0, ok = 0;
  const total = plan.files.length;
  let next = 0;
  const worker = async () => {
    while (next < plan.files.length) {
      const f = plan.files[next++];
      let p = cache.get(f.key);
      if (!p) { p = fetchR2Blob(r2ImageUrl(f.key) ?? "").catch(() => null); cache.set(f.key, p); }
      const blob = await p;
      if (blob) {
        const ext = EXT[blob.type] ?? "jpg";
        entries.push({ name: f.path.replace(/\.jpg$/, `.${ext}`), data: new Uint8Array(await blob.arrayBuffer()) });
        ok += 1;
      }
      done += 1;
      onProgress?.(done, total);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (!ok && !plan.guides.length) return { images: 0, total };
  entries.sort((a, b) => a.name.localeCompare(b.name));
  const bytes = buildZip(entries);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${zipName.replace(/[\\/:*?"<>|]+/g, "-")}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return { images: ok, total };
}
