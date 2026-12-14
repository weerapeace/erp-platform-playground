"use client";
/**
 * ส่ง "ต้นฉบับ" รูปขึ้น Google Drive แบบเบื้องหลัง (ฝั่งจอ · ของกลาง) — เจ้าของเลือก 2026-12-14 "ย่อรูปในการ์ด รอบ 2" ข้อ 7, 8
 *   ใช้หลังอัปตัวย่อเข้าคลังแล้ว: queueOriginalToDrive({ spot, file, assetIds })
 *   · วิ่งในกล่องงานเบื้องหลังมุมจอ (lib/background-tasks) — ปิดป๊อป/ทำงานต่อได้ · ปิดแท็บระหว่างส่ง = เตือนก่อน
 *   · ส่งไม่ผ่าน (เน็ตหลุด/Drive เต็ม) → รูปบนงานยังใช้ตัวย่อตามปกติ · กล่องค้างพร้อมปุ่ม "ส่งต้นฉบับใหม่"
 *   · โยนรูปเดิมซ้ำที่มีต้นฉบับแล้ว = ไม่ส่งซ้ำ
 * ฝั่งเซิร์ฟเวอร์: /api/upload-original (+ /finish) · lib/upload-original-drive-server.ts · ตั้งค่าเปิด/ปิด+โฟลเดอร์ /master/storage-rules?tab=image
 */
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { runBackgroundTask } from "@/lib/background-tasks";
import { uploadFileToDrive } from "@/lib/drive-chunk-upload";
import { formatKb, type UploadSpotKey } from "@/lib/image-upload-rules";

export type OriginalJob = { spot: UploadSpotKey; file: File; assetIds: string[] };

/** ส่งต้นฉบับ 1 ไฟล์ (รอจนจบ) → รหัสไฟล์ + ลิงก์โฟลเดอร์ · already = มีต้นฉบับแล้ว ไม่ได้ส่งซ้ำ */
export async function sendOriginalToDrive(job: OriginalJob, onProgress?: (sent: number, total: number) => void): Promise<{ fileId: string; folderUrl: string | null; already: boolean }> {
  const start = await apiFetch("/api/upload-original", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ spot: job.spot, name: job.file.name, mime: job.file.type, size: job.file.size, asset_ids: job.assetIds }),
  });
  const s = await start.json().catch(() => ({}));
  if (!start.ok || s.error) throw new Error(s.error || tr("เริ่มส่งต้นฉบับไม่สำเร็จ", "Couldn't start sending the original"));
  if (s.data?.already) return { fileId: String(s.data.file_id), folderUrl: null, already: true };
  const fileId = await uploadFileToDrive(job.file, String(s.data.upload_url), onProgress);
  const fin = await apiFetch("/api/upload-original/finish", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ spot: job.spot, file_id: fileId, asset_ids: job.assetIds }),
  });
  const f = await fin.json().catch(() => ({}));
  if (!fin.ok || f.error) throw new Error(f.error || tr("ส่งต้นฉบับแล้ว แต่ผูกกับรูปในคลังไม่สำเร็จ", "Original sent, but linking it to the library failed"));
  return { fileId, folderUrl: (s.data.folder_url as string) ?? null, already: false };
}

/** ส่งต้นฉบับหลายไฟล์ในกล่องงานเบื้องหลังมุมจอ (ไม่ต้องรอ) · onDone = ส่งครบแล้ว (เช่น รีเฟรชรายการรูป) */
export function queueOriginalsToDrive(jobs: OriginalJob[], onDone?: () => void): void {
  const list = jobs.filter((j) => j.file.size > 0);
  if (!list.length) return;
  const total = list.reduce((n, j) => n + j.file.size, 0);
  const mb = (b: number) => Math.round((b / 1024 / 1024) * 10) / 10;
  runBackgroundTask({
    label: list.length > 1 ? tr(`ส่งต้นฉบับ ${list.length} รูปไป Google Drive`, `Sending ${list.length} originals to Google Drive`) : tr(`ส่งต้นฉบับไป Google Drive · ${list[0].file.name}`, `Sending original to Google Drive · ${list[0].file.name}`),
    icon: "i:cloud-upload", unit: "MB", total: mb(total), keepOnError: true,
    errorAction: { label: tr("ส่งต้นฉบับใหม่", "Resend original"), run: () => queueOriginalsToDrive(list, onDone) },
    run: async (report) => {
      let base = 0, ok = 0, fail = 0, lastErr = "", folderUrl: string | null = null;
      const failed: OriginalJob[] = [];
      for (const job of list) {
        try {
          const r = await sendOriginalToDrive(job, (sent) => report(mb(base + sent), mb(total), job.file.name));
          if (r.folderUrl) folderUrl = r.folderUrl;
          ok++;
        } catch (e) { fail++; failed.push(job); lastErr = (e as Error).message; }
        base += job.file.size;
        report(mb(base), mb(total));
      }
      if (ok) onDone?.();
      if (fail) {
        return {
          ok, fail,
          message: tr(`ส่งต้นฉบับไม่สำเร็จ ${fail} รูป — รูปบนงานใช้ตัวย่อได้ตามปกติ · ${lastErr}`, `${fail} original(s) not sent — the resized image still works · ${lastErr}`),
          action: { label: tr("ส่งต้นฉบับใหม่", "Resend original"), run: () => queueOriginalsToDrive(failed, onDone) },
        };
      }
      return {
        ok, message: tr(`เก็บต้นฉบับ ${ok} รูปที่ Drive แล้ว (${formatKb(total / 1024)})`, `${ok} original(s) saved to Drive (${formatKb(total / 1024)})`),
        ...(folderUrl ? { action: { label: tr("เปิดโฟลเดอร์", "Open folder"), run: () => window.open(folderUrl!, "_blank", "noopener") } } : {}),
      };
    },
  });
}
