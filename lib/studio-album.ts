// ============================================================
// 🎞 อัลบั้มหลายแผ่น (คลังเทมเพลต Photoshop) — กติกาบริสุทธิ์ของแถบแผ่น: เพิ่ม/ลบ/สลับ/ทำซ้ำ · กระจายรูปลงช่องว่าง · สลับรูป
//   ชนิดข้อมูล + ตัวตรวจก่อนเข้าคิวอยู่ lib/studio-psd-templates.ts · มีเทสต์ lib/__tests__/studio-album.test.ts
// ============================================================
import { ALBUM_MAX, ALBUM_MIN, photoId, type JobPage, type JobPhoto, type TplPage } from "@/lib/studio-psd-templates";

export type Album = { pages: JobPage[]; photos: Record<string, JobPhoto>; words: Record<string, string> };
const newUid = (taken: string[]): string => { for (;;) { const u = Math.random().toString(36).slice(2, 8); if (/^[a-z0-9]{4,}$/.test(u) && !taken.includes(u)) return u; } };
/** เปิดครั้งแรก = ทุกแบบแผ่นเรียงกัน 1 รอบ */
export const firstPages = (types: TplPage[]): JobPage[] => types.slice(0, ALBUM_MAX).reduce<JobPage[]>((a, x) => [...a, { uid: newUid(a.map((p) => p.uid)), page: x.key }], []);

export type SlotRef = { uid: string; n: string; id: string };
/** ช่องรูปทั้งอัลบั้ม เรียงซ้าย → ขวา */
export const slotsOf = (pages: JobPage[], types: TplPage[]): SlotRef[] => pages.flatMap((p) => (types.find((t) => t.key === p.page)?.slots ?? []).map((s) => ({ uid: p.uid, n: s.n, id: photoId(p.uid, s.n) })));
/** รูปที่โยนเข้ามา n รูป ลงช่องไหน: ช่องที่เลือกก่อน (แทนรูปเดิมได้เมื่อโยนรูปเดียว) แล้วไล่ช่องว่างซ้าย → ขวา */
export function dropTargets(slots: SlotRef[], photos: Record<string, JobPhoto>, selected: string | null, count: number): string[] {
  const empty = slots.map((s) => s.id).filter((id) => !photos[id]), sel = selected && slots.some((s) => s.id === selected) ? selected : null;
  const order = sel && (count === 1 || !photos[sel]) ? [sel, ...empty.filter((id) => id !== sel)] : empty;
  return order.slice(0, count);
}
const only = <T,>(o: Record<string, T>, keep: (k: string) => boolean): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([k]) => keep(k)));

export function addPage(a: Album, type: string, after: string | null): Album & { uid: string } {
  const uid = newUid(a.pages.map((p) => p.uid));
  if (a.pages.length >= ALBUM_MAX) return { ...a, uid: after ?? a.pages[0].uid };
  const i = a.pages.findIndex((p) => p.uid === after), at = i < 0 ? a.pages.length : i + 1;
  return { ...a, pages: [...a.pages.slice(0, at), { uid, page: type }, ...a.pages.slice(at)], uid };
}
/** ทำซ้ำแผ่น = แบบ + รูป + คำ เหมือนเดิม วางถัดไปทางขวา */
export function copyPage(a: Album, uid: string): Album & { uid: string } {
  const src = a.pages.find((p) => p.uid === uid), b = src ? addPage(a, src.page, uid) : { ...a, uid };
  if (b.uid === uid) return b;
  const clone = <T,>(o: Record<string, T>, sep: string) => ({ ...o, ...Object.fromEntries(Object.entries(o).filter(([k]) => k.startsWith(uid + sep)).map(([k, v]) => [b.uid + k.slice(uid.length), v])) });
  return { ...b, photos: clone(a.photos, ":"), words: clone(a.words, "|") };
}
export function removePage(a: Album, uid: string): Album {
  if (a.pages.length <= ALBUM_MIN) return a;
  return { pages: a.pages.filter((p) => p.uid !== uid), photos: only(a.photos, (k) => !k.startsWith(`${uid}:`)), words: only(a.words, (k) => !k.startsWith(`${uid}|`)) };
}
export function movePage(a: Album, uid: string, by: -1 | 1): Album {
  const i = a.pages.findIndex((p) => p.uid === uid), j = i + by;
  if (i < 0 || j < 0 || j >= a.pages.length) return a;
  const pages = [...a.pages]; [pages[i], pages[j]] = [pages[j], pages[i]];
  return { ...a, pages };
}
/** เปลี่ยนแบบแผ่น: รูปในช่องเลขเดียวกันตามไป · รูปที่ไม่มีช่องรองรับถูกเอาออก */
export function changePage(a: Album, uid: string, type: TplPage): Album {
  const keep = new Set(type.slots.map((s) => photoId(uid, s.n)));
  return { ...a, pages: a.pages.map((p) => (p.uid === uid ? { uid, page: type.key } : p)), photos: only(a.photos, (k) => !k.startsWith(`${uid}:`) || keep.has(k)) };
}
/** สลับรูปสองช่อง (ช่องว่างก็ได้ = ย้าย) · เบลอ/ขนาดเป็นของช่อง จึงอยู่กับที่ */
export function swapPhotos(photos: Record<string, JobPhoto>, x: string, y: string): Record<string, JobPhoto> {
  if (x === y) return photos;
  const out = { ...photos }, a = photos[x], b = photos[y];
  const put = (id: string, p: JobPhoto | undefined, was: JobPhoto | undefined) => {
    if (!p) { delete out[id]; return; }
    const n: JobPhoto = { key: p.key, label: p.label, ...(p.raw ? { raw: p.raw } : {}), ...(p.look ? { look: p.look } : {}) };
    if (was?.blur !== undefined) n.blur = was.blur;
    if (was?.zoom !== undefined) n.zoom = was.zoom;
    out[id] = n;
  };
  put(x, b, a); put(y, a, b);
  return out;
}
