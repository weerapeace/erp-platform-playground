/**
 * ✏️ เรียกเปลี่ยนชื่อเรื่องทั้งเรื่อง (ฝั่งหน้าเว็บ) + แจ้งผลพร้อมปุ่ม "ย้อนกลับ" ทั้งรอบ
 * ใช้ร่วม: ป๊อปแก้ชื่อเรื่อง (app/book-library/series-rename-modal) · ป๊อปจัดการชุด (series-edit-modal)
 * ทางทำงานจริงอยู่ฝั่งเซิร์ฟเวอร์: /api/book-library/series-rename → lib/book-series-rename-server
 */
import { apiFetch } from "@/lib/api";
import type { ToastApi } from "@/components/toast";

type RenameArgs = { from: string; to: string; toEn?: string | null; renameTitles?: boolean };
type Before = { id: string; series: string; title: string; title_en: string };

async function post(body: unknown): Promise<Record<string, unknown>> {
  const r = await apiFetch("/api/book-library/series-rename", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return (await r.json().catch(() => ({ error: `HTTP ${r.status}` }))) as Record<string, unknown>;
}

/**
 * เปลี่ยนชื่อ → คืนจำนวนเล่มที่เปลี่ยน (โยน Error ถ้าไม่สำเร็จ)
 * notify=true → แจ้งผลมุมจอพร้อมปุ่มย้อนกลับ 15 วินาที · onChanged เรียกหลังเปลี่ยนและหลังย้อน
 */
export async function renameBookSeries(
  args: RenameArgs, opts: { toast: ToastApi; onChanged?: () => void; notify?: boolean },
): Promise<number> {
  const j = await post({ op: "rename", from: args.from, to: args.to, to_en: args.toEn, rename_titles: args.renameTitles !== false });
  if (j.error) throw new Error(String(j.error));
  const before = (j.before ?? []) as Before[];
  const changed = Number(j.changed ?? before.length);
  opts.onChanged?.();
  if (opts.notify !== false && before.length > 0) {
    const to = args.to.trim();
    opts.toast.undo(`เปลี่ยนชื่อเรื่อง ${changed} เล่มแล้ว`, async () => {
      const u = await post({ op: "undo", to, items: before });
      if (u.error) opts.toast.error(String(u.error));
      else opts.toast.success(`ย้อนกลับแล้ว ${u.restored ?? 0} เล่ม${Number(u.skipped) ? ` · ข้าม ${u.skipped} เล่มที่มีคนแก้ต่อแล้ว` : ""}`);
      opts.onChanged?.();
    }, { ms: 15000 });
  }
  return changed;
}
