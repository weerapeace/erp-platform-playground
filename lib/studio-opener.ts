/**
 * 🎭 ตัวเปิดฉากของเทมเพลตภาพขยับ (เจ้าของเลือกแบบ A + ชุดชิ้นใหม่ + แบบของฉัน + ของร่วงตามชุด · 2027-01-02)
 *   ชิ้นเรียงเต็มจอแล้วแหวก/บาน/ร่วง/ยกออก ตอนจบกลับมาปิดด้วยชุดเดียวกัน (วนไม่สะดุด) · จำนวนมาก = ชิ้นเล็กลงเอง จอยังเต็ม
 *   เพิ่มชุดใหม่ = ใส่ภาพใน public/studio/motion/opener + เพิ่มแถวใน OPENER_ART และ OPENER_SETS
 */
export type OpenerMove = "side" | "out" | "fall" | "up";
export const OPENER_MOVES: { key: OpenerMove; label: string; label_en: string }[] = [{ key: "side", label: "แหวกซ้ายขวา", label_en: "Part sideways" }, { key: "out", label: "บานออก", label_en: "Burst out" }, { key: "fall", label: "ร่วงลง", label_en: "Fall down" }, { key: "up", label: "ยกขึ้น", label_en: "Lift up" }];
export type OpenerSetKey = "cloud" | "flower" | "leaf" | "tree";
/** ชิ้นที่ใช้ปิดจอ · key = "m:<ชื่อ>" (มากับแบบ) หรือ key ในคลังไฟล์ · off = พักไว้ไม่ใช้ */
export type OpenerArt = { key: string; th: string; en: string; off?: boolean };
export type Opener = { set: OpenerSetKey; move: OpenerMove; /** จำนวนชิ้นบนโพสต์ 3:4 */ count: number; /** ขนาดเทียบกับพอดีจอ (%) */ size: number; art: OpenerArt[] };
export const OPENER_COUNT: [number, number] = [8, 40], OPENER_SIZE: [number, number] = [70, 150], OPENER_ART_MAX = 12;
export const OPENERS_TABLE = "studio_scene_openers";

/** ภาพที่มากับระบบ: ชื่อไฟล์ → ชื่อไทย อังกฤษ */
export const OPENER_ART: Record<string, [string, string]> = {
  "cloud-cream": ["เมฆครีม", "Cream cloud"], "cloud-red": ["เมฆแดง", "Red cloud"],
  "fl-peony-red": ["โบตั๋นแดง", "Red peony"], "fl-peony-cream": ["โบตั๋นครีม", "Cream peony"], "fl-trio": ["ช่อดอกชมพู", "Pink blossoms"], "fl-lotus": ["ดอกบัวชมพู", "Pink lotus"], "fl-plum": ["พุ่มดอกเหมย", "Plum blossoms"], "fl-mum": ["เบญจมาศทอง", "Golden chrysanthemum"],
  "lf-palm": ["ใบปาล์มพัด", "Fan palm"], "lf-tropic": ["ใบมอนสเตอร่า", "Monstera"], "lf-bamboo": ["ช่อใบไผ่", "Bamboo leaves"], "lf-ginkgo": ["ใบแปะก๊วยทอง", "Golden ginkgo"], "lf-lotus": ["ใบบัว", "Lotus leaf"], "lf-laurel": ["ใบเขียวผลทอง", "Laurel and berries"],
  "tr-pine": ["ต้นสนจีน", "Chinese pine"], "tr-round": ["ต้นไม้พุ่มกลม", "Round tree"], "tr-plum": ["ต้นเหมย", "Plum tree"], "tr-hedge": ["พุ่มไม้เตี้ย", "Hedge"], "tr-ginkgo": ["ต้นแปะก๊วยทอง", "Golden ginkgo tree"], "tr-bamboo": ["กอไผ่", "Bamboo"],
};
const art = (...names: string[]): OpenerArt[] => names.map((n) => ({ key: `m:${n}`, th: OPENER_ART[n][0], en: OPENER_ART[n][1] }));
export const OPENER_SETS: { key: OpenerSetKey; th: string; en: string; make: () => Opener }[] = [
  { key: "cloud", th: "เมฆ", en: "Clouds", make: () => ({ set: "cloud", move: "side", count: 18, size: 110, art: art("cloud-cream", "cloud-red") }) },
  { key: "flower", th: "ดอกไม้", en: "Flowers", make: () => ({ set: "flower", move: "out", count: 22, size: 100, art: art("fl-peony-red", "fl-peony-cream", "fl-trio", "fl-lotus", "fl-plum", "fl-mum") }) },
  { key: "leaf", th: "ใบไม้", en: "Leaves", make: () => ({ set: "leaf", move: "fall", count: 24, size: 110, art: art("lf-tropic", "lf-palm", "lf-lotus", "lf-laurel", "lf-ginkgo", "lf-bamboo") }) },
  { key: "tree", th: "ต้นไม้", en: "Trees", make: () => ({ set: "tree", move: "side", count: 20, size: 115, art: art("tr-round", "tr-ginkgo", "tr-hedge", "tr-plum", "tr-pine", "tr-bamboo") }) },
];
export const openerSet = (key: OpenerSetKey): Opener => (OPENER_SETS.find((s) => s.key === key) ?? OPENER_SETS[0]).make();
export const liveArt = (o: Opener): OpenerArt[] => o.art.filter((a) => !a.off);
/** ของที่ร่วงในฉากเปลี่ยนตามชุด */
export const fallKind = (o: Opener): "petal" | "leaf" => (o.set === "leaf" || o.set === "tree" ? "leaf" : "petal");

/* ───────── การเรียงและการเคลื่อนที่ ───────── */
export type OpenerSpot = { key: string; x: number; y: number; w: number; /** ครึ่งของด้านยาว ใช้คำนวณระยะพ้นจอ */ r: number; rot: number; flip: boolean; /** ลำดับก่อนหลัง 0–0.36 วินาที */ d: number; ph: number };
const random = (seed: number) => { let s = seed; const f = () => (s = (s * 16807) % 2147483647) / 2147483647; f(); f(); f(); return f; };
/** ratio = กว้าง/สูงของภาพ (null = โหลดไม่ได้ ข้ามไปใช้ชิ้นอื่น) */
export function openerSpots(o: Opener, W: number, H: number, ratio: (key: string) => number | null): OpenerSpot[] {
  const use = liveArt(o).flatMap((a) => { const q = ratio(a.key); return q ? [{ key: a.key, q }] : []; }); if (!use.length) return [];
  const r = random(77), n = Math.round((o.count * H) / 1440), mean = use.reduce((a, b) => a + b.q, 0) / use.length, nx = Math.max(2, Math.round(Math.sqrt((n * W) / H / Math.max(0.7, mean)))), ny = Math.max(2, Math.ceil(n / nx)), side = 1.95 * Math.sqrt((W * H) / (nx * ny)) * (o.size / 100), turn = o.set === "flower" ? Math.PI : o.set === "leaf" ? 1.1 : o.set === "tree" ? 0.07 : 0, out: OpenerSpot[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const x = ((i + 0.5 + (j % 2 ? 0.28 : -0.18)) * W) / nx + (r() - 0.5) * 70, y = ((j + 0.5) * H) / ny + (r() - 0.5) * 50, m = out.length;
    // ชุดเมฆ: แดงแทรกทุกก้อนที่ห้า · ชุดอื่นสลับให้ครบทุกแบบ แถวถัดไปเลื่อนลำดับ
    const a = o.set === "cloud" && use.length === 2 ? use[(i + j * 3) % 5 === 2 ? 1 : 0] : use[(m + j) % use.length], w = Math.min(side * (0.88 + r() * 0.24) * Math.sqrt(a.q), W * 1.3);
    out.push({ key: a.key, x, y, w, r: (w / 2) * Math.hypot(1, 1 / a.q), rot: (r() - 0.5) * 2 * turn, flip: r() < 0.5, d: Math.abs(y / H - 0.5) * 0.35 + r() * 0.18, ph: r() * Math.PI * 2 });
  }
  return o.set === "tree" ? out.sort((a, b) => a.y - b.y) : out.sort((a, b) => b.d - a.d);
}
/** u: 0 = ปิดจอ · 1 = พ้นจอ */
export function openerPose(s: OpenerSpot, move: OpenerMove, u: number, W: number, H: number): { x: number; y: number; rot: number } {
  const dir = s.x < W / 2 ? -1 : 1, far = s.r + 24;
  if (move === "side") return { x: s.x + dir * u * (W / 2 + far), y: s.y + (s.y / H - 0.5) * 380 * u, rot: s.rot };
  if (move === "fall") return { x: s.x + Math.sin(u * 5 + s.ph) * 40 * u, y: s.y + u * (H + far), rot: s.rot + u * dir * 0.9 };
  if (move === "up") return { x: s.x, y: s.y - u * (H + far), rot: s.rot + u * dir * 0.12 };
  const a = Math.atan2(s.y - H / 2, s.x - W / 2 || 1), q = u * (Math.hypot(W, H) / 2 + far); return { x: s.x + Math.cos(a) * q, y: s.y + Math.sin(a) * q, rot: s.rot + u * dir * 0.8 };
}

/* ───────── ตรวจก่อนบันทึก (หน้าเว็บและ API) ───────── */
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v), str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const int = (v: unknown, [a, b]: [number, number], d: number) => (typeof v === "number" && isFinite(v) ? Math.round(Math.max(a, Math.min(b, v))) : d);
export const isOpenerArt = (key: string): boolean => key.startsWith("m:") && Object.hasOwn(OPENER_ART, key.slice(2));
/** key ในคลังไฟล์เท่านั้น ไม่รับลิงก์นอก */
export const isFileKey = (k: string): boolean => !!k && !/^(m:|\w+:\/\/|\/)/.test(k) && !k.includes("..");
export function cleanOpener(v: unknown): Opener {
  if (!isObj(v)) return openerSet("cloud");
  const base = openerSet(OPENER_SETS.find((s) => s.key === v.set)?.key ?? "cloud"), seen = new Set<string>(), list: OpenerArt[] = [];
  for (const x of Array.isArray(v.art) ? v.art : []) { if (list.length >= OPENER_ART_MAX) break; if (!isObj(x)) continue; const key = str(x.key, 400); if (seen.has(key) || !(isOpenerArt(key) || isFileKey(key))) continue; seen.add(key); const th = str(x.th, 80) || "ชิ้นส่วน"; list.push({ key, th, en: str(x.en, 80) || th, ...(x.off === true ? { off: true } : {}) }); }
  if (!list.length) list.push(...base.art); if (list.every((a) => a.off)) delete list[0].off;
  return { set: base.set, move: OPENER_MOVES.find((m) => m.key === v.move)?.key ?? base.move, count: int(v.count, OPENER_COUNT, base.count), size: int(v.size, OPENER_SIZE, base.size), art: list };
}
/** ตัวเปิดที่ผู้ใช้เก็บไว้ใช้กับงานอื่น */
export type OpenerRow = { id: string; name: string; name_en: string; data: Opener; created_by_name: string | null; updated_at: string; deleted_at: string | null };
