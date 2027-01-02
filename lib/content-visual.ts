/**
 * 🖼 โหมดดูรูปของปฏิทินคอนเทนต์ (เจ้าของเลือก 2027-01-02 · แบบ A + ข้อ 1,2,3,5,6) — ตรรกะล้วน ไม่แตะหน้าจอ
 *  • รูปของโพสต์: รูปจริงก่อนเสมอ → ไม่มีค่อยใช้รูปอ้างอิง → ปกงาน (สองอย่างหลังต้องติดป้าย ห้ามดูเหมือนของจริง)
 *  • แถว Instagram: วันหลังสุดอยู่บนสุด · โพสต์ที่ลงแล้วต่อท้าย
 *  • ลากสลับ = สลับวันเวลาของ 2 โพสต์ (ไม่เลื่อนโพสต์อื่น)
 * ใช้ที่: content-calendar/visual/* · เทสต์ lib/__tests__/content-visual.test.ts
 */
export type VisualEntry = {
  id: string; kind: string; title: string; dateKey: string | null; time: string | null; status: string;
  brand_id: string | null; thumb: string | null; platforms: string[];
  imageKeys: string[]; platformImages: Record<string, string[]>; fileCount: number;
  postStatus: Record<string, string>; formats: Record<string, string>; isStory: boolean;
  refKeys?: string[]; refUrl?: string | null; planKind?: string;
};
/** real = รูปที่จะโพสต์จริง · ref = อ้างอิง · link = อ้างอิงที่มีแต่ลิงก์ (รูปต้องไปดึง) · task = ปกงานที่ผูก · none = ไม่มีรูป */
export type VisualKind = "real" | "ref" | "link" | "task" | "none";
export type Visual = { kind: VisualKind; key?: string; url?: string };

const isVideoKey = (k: string) => /\.(mp4|mov|webm|m4v)$/i.test(k);
const firstImage = (keys: string[] | undefined) => (keys ?? []).find((k) => !!k && !isVideoKey(k));

/** รูปที่ใช้แทนโพสต์นี้ — ใส่ platform = เอารูปที่เลือกแยกของช่องทางนั้นก่อน */
export function visualOf(e: VisualEntry, platform?: string): Visual {
  const real = (platform && firstImage(e.platformImages[platform])) || firstImage(e.imageKeys);
  if (real) return { kind: "real", key: real };
  const ref = firstImage(e.refKeys);
  if (ref) return { kind: "ref", key: ref };
  if (e.refUrl) return { kind: "link", url: e.refUrl };
  if (e.thumb) return { kind: "task", url: e.thumb };
  return { kind: "none" };
}

export const isIgPosted = (e: VisualEntry) => e.postStatus.instagram === "posted" || (e.status === "published" && e.postStatus.instagram !== "skip");
/** สลับวันไม่ได้: ลงไปแล้ว หรือเข้าคิวโพสต์อัตโนมัติไว้แล้ว (คิวไม่เลื่อนตามวันในปฏิทิน) */
export const swapLock = (e: VisualEntry): "posted" | "scheduled" | null => {
  const st = Object.values(e.postStatus);
  return e.status === "published" || st.includes("posted") ? "posted" : st.includes("scheduled") ? "scheduled" : null;
};

const at = (e: VisualEntry) => `${e.dateKey ?? ""}T${e.time ?? ""}`;
/** โพสต์ที่จะขึ้นหน้าโปรไฟล์ Instagram เรียงใหม่ → เก่า · ลงแล้วต่อท้าย · ไม่เอา Story / ยกเลิก / ข้าม / เทมเพลตประจำ */
export function igGrid<T extends VisualEntry>(entries: T[]): T[] {
  const list = entries.filter((e) => e.kind === "content" && !!e.dateKey && e.platforms.includes("instagram") && e.planKind !== "recurring"
    && e.status !== "cancelled" && e.postStatus.instagram !== "skip" && e.formats.instagram !== "story");
  const desc = (a: T, b: T) => at(b).localeCompare(at(a)) || a.id.localeCompare(b.id);
  return [...list.filter((e) => !isIgPosted(e)).sort(desc), ...list.filter(isIgPosted).sort(desc)];
}

type Dated = { id: string; scheduled_at?: string | null };
/** สลับวันเวลาของ 2 รายการ · null = สลับไม่ได้ (หาไม่เจอ / ไม่มีวัน / วันเวลาเดียวกัน) */
export function swapDates(rows: Dated[], a: string, b: string): { id: string; from: string; to: string }[] | null {
  const x = rows.find((r) => r.id === a)?.scheduled_at, y = rows.find((r) => r.id === b)?.scheduled_at;
  if (a === b || !x || !y || x === y) return null;
  return [{ id: a, from: x, to: y }, { id: b, from: y, to: x }];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
export type SheetCell = { src: string | null; title: string; date: string; tag: string | null };
/** ภาพรวม Instagram เป็นเอกสาร html → SaveImageButton แปลงเป็น JPG (ใช้ <img> เท่านั้น พื้นหลัง CSS ไม่ติดไปกับรูป) */
export function igSheetHtml(head: { name: string; logo: string | null; sub: string }, cells: SheetCell[], width = 900): string {
  const gap = 4, w = Math.floor((width - 40 - gap * 2) / 3), h = Math.round((w * 4) / 3);
  const cell = (c: SheetCell) => `<div style="position:relative;width:${w}px;height:${h}px;overflow:hidden;background:#f1f5f9;${c.tag ? "outline:2px dashed #f59e0b;outline-offset:-2px;" : ""}">`
    + (c.src ? `<img src="${esc(c.src)}" style="width:100%;height:100%;object-fit:cover;display:block${c.tag ? ";opacity:.8" : ""}"/>` : `<div style="padding:40px 16px 16px;font-size:16px;color:#64748b">${esc(c.title)}</div>`)
    + `<span style="position:absolute;left:6px;bottom:6px;background:rgba(15,23,42,.72);color:#fff;font-size:13px;padding:2px 7px;border-radius:6px">${esc(c.date)}</span>`
    + (c.tag ? `<span style="position:absolute;left:6px;top:6px;background:#fef3c7;color:#92400e;font-size:13px;padding:2px 7px;border-radius:6px">${esc(c.tag)}</span>` : "") + `</div>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>*{box-sizing:border-box}body{margin:0;width:${width}px;padding:20px;font-family:"Sarabun","Noto Sans Thai",sans-serif;background:#fff}</style></head><body>`
    + `<div style="display:flex;align-items:center;gap:14px;margin-bottom:16px">${head.logo ? `<img src="${esc(head.logo)}" style="width:64px;height:64px;border-radius:50%;object-fit:contain;border:1px solid #e2e8f0"/>` : ""}`
    + `<div><div style="font-size:24px;font-weight:700;color:#0f172a">${esc(head.name)}</div><div style="font-size:15px;color:#64748b">${esc(head.sub)}</div></div></div>`
    + `<div style="display:flex;flex-wrap:wrap;gap:${gap}px">${cells.map(cell).join("")}</div></body></html>`;
}
