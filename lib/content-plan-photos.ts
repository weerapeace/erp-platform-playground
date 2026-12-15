// ============================================================
// 📷 รูป → แผนคอนเทนต์ (ขั้น "เริ่มจากรูป" ในป๊อปวางแผนแบบ Mass) — กติกาบริสุทธิ์ (เทสต์ได้ · ไม่แตะ DB)
//   เจ้าของเลือก 2026-12-15: แบบ B (ขั้นในป๊อป Mass) + ข้อ 1 ลากรูปลงช่องวัน · 2 รหัสจากชื่อไฟล์ · 3 เก็บเข้าอัลบั้ม
//     · 8 วางเพิ่ม = ถาม "เพิ่มเข้ากลุ่ม ▾ / แผนใหม่" · 9 รหัสตรงกลุ่มเดิม = เข้าเอง · 10 รวม/แยกกลุ่มด้วยการติ๊ก
//   1 กลุ่ม = 1 แผน (erp_creative_content.plan_state 'plan') · หน้าจอ app/tasks/content-calendar/mass-plan-photos.tsx
// ============================================================

export type PlanPhoto = {
  /** r2_key หลังอัป (ใช้เป็น id ของรูปในป๊อปด้วย) */
  key: string;
  name: string;
  /** รหัสสินค้าที่อ่านได้จากชื่อไฟล์ (ตัวใหญ่) · null = อ่านไม่ได้ */
  code: string | null;
};
export type PlanPhotoProduct = { id: string; code: string; name: string; image_url?: string | null };
export type PlanPhotoGroup = {
  id: string;
  photos: PlanPhoto[];
  product: PlanPhotoProduct | null;
  /** รหัสที่ใช้จับกลุ่ม (จากชื่อไฟล์) — ยังหา Parent SKU ไม่เจอก็ยังจับกลุ่มด้วยรหัสนี้ */
  code: string | null;
  title: string;
  /** true = ชื่อตั้งเองแล้ว (ไม่ตั้งอัตโนมัติทับ) */
  titleTouched: boolean;
  date: string;
  time: string;
  timeTouched: boolean;
};
export type PlanGroupMode = "product" | "each" | "all";

export const PLAN_PHOTOS_MAX = 120;
export const PLAN_PHOTO_GROUPS_MAX = 40;

/** คำนำหน้าชื่อไฟล์จากกล้อง/มือถือ — ไม่ใช่รหัสสินค้า */
const CAMERA_PREFIX = /^(IMG|DSC|DSCF|DSCN|DCIM|PXL|MVIMG|VID|GOPR|SAM|PHOTO|IMAGE|SCREENSHOT|SCAN|WA|LINE|FB|PANO|BURST|HDR|EDIT|COPY|FINAL)$/i;
const CODE_RE = /^([A-Z]{2,6})(\d{1,5})([A-Z]{0,2})$/;
const isCamera = (part: string) => CAMERA_PREFIX.test(part.replace(/\d+$/, ""));

/** อ่านรหัสสินค้าจากชื่อไฟล์ (รูปแบบง่าย ตัวอักษร+เลข) เช่น "BT01_front.jpg" → BT01 · "kcpb018-2.png" → KCPB018 · "IMG_0042.jpg" → null
 *  ใช้จับกลุ่มเมื่อยังหาสินค้าจริงไม่เจอ — ตัวหาจริงลองทุกแบบใน codeCandidates ก่อน */
export function codeFromFileName(name: string): string | null {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "");
  for (const tok of base.toUpperCase().split(/[^A-Z0-9]+/)) {
    const m = CODE_RE.exec(tok);
    if (!m || CAMERA_PREFIX.test(m[1])) continue;
    return tok;
  }
  return null;
}

/** รหัสที่น่าจะเป็นจากชื่อไฟล์ เรียงจากยาวสุด (ไว้ลองหา Parent SKU ทีละตัว)
 *  รหัสจริงมีขีดได้ (IG-KEY001 · CTL106-03 · NL-S20-07) หรือเลขหลักเดียว (ZT3) — เช็กข้อมูลจริง 2026-12-15 รูปแบบง่ายครอบคลุมแค่ 76% */
export function codeCandidates(name: string, max = 4): string[] {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, "").toUpperCase();
  const out: string[] = [];
  const push = (c: string) => { if (c.length >= 2 && /[A-Z]/.test(c) && /\d/.test(c) && !out.includes(c)) out.push(c); };
  for (const seg of base.split(/[\s_.,()[\]{}+]+/).filter(Boolean)) {
    const parts = seg.split("-").filter(Boolean);
    if (!parts.length || isCamera(parts[0])) continue;
    for (let k = parts.length; k >= 1; k--) push(parts.slice(0, k).join("-"));
  }
  const simple = codeFromFileName(name);
  if (simple) push(simple);
  return out.slice(0, max);
}

let seq = 0;
export const newGroupId = () => `g${Date.now().toString(36)}${(seq++).toString(36)}`;

export function emptyGroup(photos: PlanPhoto[], code: string | null = null): PlanPhotoGroup {
  return { id: newGroupId(), photos, product: null, code, title: "", titleTouched: false, date: "", time: "", timeTouched: false };
}

/** จัดกลุ่มชุดรูปที่เพิ่งวาง: ตามรหัสสินค้า (ไม่รู้รหัส = รวมกลุ่มเดียว "ยังไม่รู้สินค้า") · 1 รูป = 1 แผน · ทั้งหมด = 1 แผน */
export function groupPhotos(photos: PlanPhoto[], mode: PlanGroupMode): PlanPhotoGroup[] {
  if (!photos.length) return [];
  if (mode === "all") return [emptyGroup(photos, photos.find((p) => p.code)?.code ?? null)];
  if (mode === "each") return photos.map((p) => emptyGroup([p], p.code));
  const byCode = new Map<string, PlanPhoto[]>();
  const unknown: PlanPhoto[] = [];
  for (const p of photos) {
    if (!p.code) { unknown.push(p); continue; }
    byCode.set(p.code, [...(byCode.get(p.code) ?? []), p]);
  }
  const out = [...byCode.entries()].map(([code, ps]) => emptyGroup(ps, code));
  if (unknown.length) out.push(emptyGroup(unknown, null));
  return out;
}

/** รหัสของกลุ่ม (Parent SKU ที่เลือกแล้ว ก่อน · ไม่งั้นรหัสจากชื่อไฟล์) */
export const groupCode = (g: Pick<PlanPhotoGroup, "product" | "code">) => (g.product?.code || g.code || "").toUpperCase() || null;

/** ข้อ 9: รูปที่รหัสตรงกับกลุ่มเดิม → เข้ากลุ่มนั้นเลย · ที่เหลือคืนไปถาม (ข้อ 8) */
export function autoJoin(groups: PlanPhotoGroup[], photos: PlanPhoto[]): { groups: PlanPhotoGroup[]; joined: number; rest: PlanPhoto[] } {
  const idx = new Map<string, number>();
  groups.forEach((g, i) => { const c = groupCode(g); if (c && !idx.has(c)) idx.set(c, i); });
  const next = groups.map((g) => ({ ...g, photos: [...g.photos] }));
  const rest: PlanPhoto[] = [];
  let joined = 0;
  for (const p of photos) {
    const i = p.code ? idx.get(p.code) : undefined;
    if (i == null) { rest.push(p); continue; }
    next[i].photos.push(p); joined++;
  }
  return { groups: joined ? next : groups, joined, rest };
}

/** ข้อ 8: เอารูปเข้ากลุ่มที่เลือก */
export function addToGroup(groups: PlanPhotoGroup[], groupId: string, photos: PlanPhoto[]): PlanPhotoGroup[] {
  return groups.map((g) => (g.id === groupId ? { ...g, photos: [...g.photos, ...photos.filter((p) => !g.photos.some((x) => x.key === p.key))] } : g));
}

/** ข้อ 10: รวมหลายกลุ่มเป็นกลุ่มเดียว — กลุ่มแรก (ตามลำดับบนจอ) เก็บชื่อ/วัน/สินค้า · รูปเรียงตามลำดับกลุ่ม */
export function mergeGroups(groups: PlanPhotoGroup[], ids: ReadonlySet<string>): PlanPhotoGroup[] {
  const picked = groups.filter((g) => ids.has(g.id));
  if (picked.length < 2) return groups;
  const head = picked[0];
  const merged: PlanPhotoGroup = {
    ...head,
    photos: picked.flatMap((g) => g.photos),
    product: head.product ?? picked.find((g) => g.product)?.product ?? null,
    code: head.code ?? picked.find((g) => g.code)?.code ?? null,
  };
  return groups.filter((g) => g === head || !ids.has(g.id)).map((g) => (g === head ? merged : g));
}

/** ข้อ 10: แยกรูปที่ติ๊กออกเป็นกลุ่มใหม่ (ต่อท้ายกลุ่มเดิม · สินค้าเดียวกัน) — แยกทุกรูป = ไม่ทำ */
export function splitGroup(groups: PlanPhotoGroup[], groupId: string, photoKeys: ReadonlySet<string>): { groups: PlanPhotoGroup[]; newId: string | null } {
  const i = groups.findIndex((g) => g.id === groupId);
  if (i < 0) return { groups, newId: null };
  const g = groups[i];
  const out = g.photos.filter((p) => photoKeys.has(p.key));
  const keep = g.photos.filter((p) => !photoKeys.has(p.key));
  if (!out.length || !keep.length) return { groups, newId: null };
  const fresh: PlanPhotoGroup = { ...emptyGroup(out, g.code), product: g.product };
  return { groups: [...groups.slice(0, i), { ...g, photos: keep }, fresh, ...groups.slice(i + 1)], newId: fresh.id };
}

/** เอารูปออก (กลุ่มที่ไม่เหลือรูปถูกลบไปด้วย) */
export function removePhotos(groups: PlanPhotoGroup[], keys: ReadonlySet<string>): PlanPhotoGroup[] {
  return groups.map((g) => ({ ...g, photos: g.photos.filter((p) => !keys.has(p.key)) })).filter((g) => g.photos.length > 0);
}

/** YYYY-MM-DD + n วัน (UTC ล้วน ไม่เพี้ยนโซนเวลา) */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + n)).toISOString().slice(0, 10);
}

/** กลุ่มที่ยังไม่มีวัน → วันละ 1 แผน ต่อจากวันล่าสุดที่ใช้ไป (เริ่มที่ start) */
export function fillDates(groups: PlanPhotoGroup[], start: string): PlanPhotoGroup[] {
  const used = groups.map((g) => g.date).filter(Boolean).sort();
  let next = used.length ? addDays(used[used.length - 1], 1) : start;
  if (next < start) next = start;
  return groups.map((g) => {
    if (g.date) return g;
    const d = next; next = addDays(next, 1);
    return { ...g, date: d };
  });
}

/** ตรวจก่อนบันทึก — คืนข้อความที่ต้องแก้ (ว่าง = พร้อม) */
export function groupIssues(g: PlanPhotoGroup, todayKey: string): ("no_title" | "no_date" | "past" | "no_photo")[] {
  const out: ("no_title" | "no_date" | "past" | "no_photo")[] = [];
  if (!g.photos.length) out.push("no_photo");
  if (!g.title.trim()) out.push("no_title");
  if (!g.date) out.push("no_date");
  else if (g.date < todayKey) out.push("past");
  return out;
}
