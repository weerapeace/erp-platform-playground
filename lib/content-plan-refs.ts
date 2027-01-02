// ============================================================
// รูป/ลิงก์อ้างอิงของแผนและโพสต์ (ของกลาง · pure) — เพดาน + รวมจากคลัง Ref + โน้ต "ชอบตรงไหน"
//   โน้ตเก็บใน ref_notes คีย์เดียวกันทั้งรูป (ไฟล์ R2) และลิงก์ (url)
// ใช้ร่วม: app/tasks/content/ref-box · ป๊อปเพิ่มแผน · ป๊อปสร้างคอนเทนต์ · api/creative-content/shared
// ============================================================
import { MAX_TASK_LINKS, parseTaskLinkUrl } from "@/lib/record-tasks";
import type { LibraryRef } from "@/lib/content-ref-library";

export const MAX_PLAN_REF_IMAGES = 12;
/** เท่ากับที่ตัวทำความสะอาดลิงก์ฝั่งเซิร์ฟเวอร์เก็บได้จริง — เกินนี้จะหายตอนบันทึก */
export const MAX_PLAN_REF_LINKS = MAX_TASK_LINKS;
export const MAX_REF_NOTES = MAX_PLAN_REF_IMAGES + MAX_PLAN_REF_LINKS;

export type RefSet = { images: string[]; links: { url: string; label?: string }[]; notes: Record<string, string> };

/** โน้ตเฉพาะของรูป/ลิงก์ที่ยังอยู่ · ตัดโน้ตว่าง */
export function refNotesFor(v: RefSet): Record<string, string> {
  return Object.fromEntries(Object.entries(v.notes).filter(([k, n]) => n.trim() && (v.images.includes(k) || v.links.some((l) => l.url === k))));
}

/** ใส่ชิ้นจากคลัง Ref (ไฟล์เดิม ไม่อัปซ้ำ) — ซ้ำ/เต็ม/ไม่ใช่รูปหรือลิงก์ = ข้าม */
export function mergeLibraryRefs(cur: RefSet, items: Pick<LibraryRef, "kind" | "r2_key" | "url" | "title" | "note">[]): { next: RefSet; added: number; skipped: number } {
  const next: RefSet = { images: [...cur.images], links: [...cur.links], notes: { ...cur.notes } };
  let added = 0;
  for (const it of items) {
    let key: string | null = null;
    if (it.kind === "image" && it.r2_key && !next.images.includes(it.r2_key) && next.images.length < MAX_PLAN_REF_IMAGES) {
      key = it.r2_key; next.images.push(key);
    } else if (it.kind === "link" && it.url) {
      const url = parseTaskLinkUrl(it.url);
      if (url && !next.links.some((l) => l.url === url) && next.links.length < MAX_PLAN_REF_LINKS) { key = url; next.links.push(it.title?.trim() ? { url, label: it.title.trim().slice(0, 60) } : { url }); }
    }
    if (!key) continue;
    added++;
    if (it.note?.trim() && !next.notes[key]) next.notes[key] = it.note.trim().slice(0, 200);
  }
  return { next, added, skipped: items.length - added };
}
