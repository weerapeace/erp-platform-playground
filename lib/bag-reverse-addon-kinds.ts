/**
 * 🔩 คลังอะไหล่ของงานแกะแบบ — ข้อมูลล้วน (ชื่อ ขนาดตั้งต้น วิธีติด สีโลหะ ชุดสำเร็จ) ไม่มีสูตรและไม่มีภาพ
 *   รูปทรง 3 มิติของแต่ละชนิดอยู่ components/bag-reverse/addon-shapes · ตำแหน่ง/คำสั่งอยู่ lib/bag-reverse-addons
 *   เพิ่มอะไหล่ชนิดใหม่ = เพิ่ม 1 แถวที่นี่ + ฟังก์ชันรูปทรงชื่อเดียวกันใน addon-shapes (เทสต์จะเตือนถ้าลืม)
 */
import type { L2, MatRef, PieceId, ReverseState } from "@/lib/bag-reverse";

export type AddGroup = "ring" | "buckle" | "hook" | "lock" | "stud" | "strap" | "charm";
export const ADD_GROUP: Record<AddGroup, L2> = { ring: ["ห่วง", "Rings"], buckle: ["หัวเข็มขัด", "Buckles"], hook: ["ตะขอ", "Hooks"], lock: ["ตัวล็อก", "Closures"], stud: ["หมุดและแผ่นโลหะ", "Studs and plates"], strap: ["สาย หู โซ่", "Straps, handles"], charm: ["ของตกแต่ง", "Decoration"] };
/** วิธีติด: hole = เจาะรูเดียว · two = เจาะ 2 รู · four = 4 มุม · box = เย็บทับ · tab = เย็บเฉพาะโคน · tabs = เย็บโคน 2 ข้าง · eyes = รู 2 แถว · clip = คล้องทีหลัง ไม่ทำรอยบนผ้า */
export type AddFix = "hole" | "two" | "four" | "box" | "tab" | "tabs" | "eyes" | "clip";
export type AddDef = {
  name: L2; group: AddGroup; /** ขนาดตั้งต้น มม. [กว้าง, สูง, หนา] */ size: [number, number, number]; fix: AddFix;
  /** แนบไปตามผิวผ้า (ผ้า หนัง ยาง) — ไม่มี = ของแข็ง */ soft?: true; /** ห้อยลงตามแรงโน้มถ่วง */ hang?: true;
  /** ยืดด้านเดียวได้ (ไม่ล็อกสัดส่วน) */ free?: true; /** ยกตั้งได้ (ห่วง หู) · ค่าตั้งต้นองศา */ tilt?: number;
  /** ส่วนที่ไม่ใช่โลหะ: leather = หนัง/ผ้า (สีสาย) · plastic = พลาสติก (ดำ) */ body?: "leather" | "plastic";
  /** ใช้สีโลหะไหม */ metal?: false; word?: string;
};
const d = (th: string, en: string, group: AddGroup, size: [number, number, number], fix: AddFix, o: Partial<AddDef> = {}): AddDef => ({ name: [th, en], group, size, fix, ...o });
export const ADDONS = {
  dring: d("ห่วงตัว D", "D-ring", "ring", [25, 20, 3], "tab", { body: "leather", tilt: 0, word: "ดีริง" }),
  dtab: d("ห่วง D หูหนัง", "D-ring on a tab", "ring", [25, 45, 3], "tab", { body: "leather", word: "หู" }),
  oring: d("ห่วงกลม", "O-ring", "ring", [30, 30, 3.5], "tab", { body: "leather", tilt: 0 }),
  oval: d("ห่วงรี", "Oval ring", "ring", [36, 20, 3.5], "tab", { body: "leather", tilt: 0 }),
  sqring: d("ห่วงสี่เหลี่ยม", "Rectangular ring", "ring", [30, 16, 3], "tab", { body: "leather", tilt: 0 }),
  triring: d("ห่วงสามเหลี่ยม", "Triangle ring", "ring", [28, 26, 3], "tab", { body: "leather", tilt: 0 }),
  gatering: d("ห่วงสปริงเปิดได้", "Spring gate ring", "ring", [32, 32, 4], "clip", { hang: true }),
  pin: d("หัวเข็มขัดเข็มเดี่ยว", "Pin buckle", "buckle", [34, 38, 4], "tab", { body: "leather" }),
  roller: d("หัวเข็มขัดลูกกลิ้ง", "Roller buckle", "buckle", [36, 30, 4], "tab", { body: "leather" }),
  oval2: d("หัวเข็มขัดรี", "Oval buckle", "buckle", [36, 44, 4], "tab", { body: "leather" }),
  release: d("ก้ามปู", "Side-release buckle", "buckle", [32, 58, 9], "tab", { body: "plastic", metal: false, word: "ตัวล็อกกดข้าง" }),
  slider: d("ตัวปรับสาย 3 ช่อง", "Tri-glide slider", "buckle", [32, 24, 3.5], "tab", { body: "leather", word: "เลื่อนสาย" }),
  ladder: d("ตัวรั้งสายเป้", "Ladder lock", "buckle", [30, 28, 6], "tab", { body: "plastic", metal: false }),
  lobster: d("ก้ามปูโลหะ", "Lobster clasp", "hook", [16, 40, 5], "clip", { hang: true }),
  swivel: d("ตะขอหมุน", "Swivel hook", "hook", [26, 52, 5], "clip", { hang: true, word: "ตะขอสาย" }),
  carabiner: d("คาราบิเนอร์", "Carabiner", "hook", [28, 56, 4.5], "clip", { hang: true }),
  gclip: d("ตะขอตัว G", "G-hook", "hook", [28, 34, 4], "tab"),
  keyhook: d("พวงกุญแจ", "Key and ring", "hook", [24, 58, 3], "clip", { hang: true }),
  turnlock: d("ตัวบิดล็อก", "Turn lock", "lock", [36, 22, 9], "two", { word: "บิด" }),
  tuck: d("ตัวล็อกเสียบ", "Tuck lock", "lock", [32, 38, 8], "four"),
  press: d("ตัวล็อกกดแผ่นกลม", "Round press lock", "lock", [30, 30, 8], "four"),
  kiss: d("ปุ่มไขว้ปิดปาก", "Kiss lock", "lock", [26, 18, 9], "two", { word: "ปิ๊กแป๊ก" }),
  padlock: d("แม่กุญแจ", "Padlock", "lock", [22, 32, 8], "clip", { hang: true }),
  magnet: d("กระดุมแม่เหล็ก", "Magnetic snap", "lock", [18, 18, 4], "hole"),
  snap: d("กระดุมแป๊ก", "Press stud", "lock", [13, 13, 4], "hole"),
  toggle: d("กระดุมเขาคล้องเชือก", "Toggle and loop", "lock", [52, 26, 9], "box", { body: "leather", metal: false }),
  rivet: d("หมุดย้ำหน้าโค้ง", "Domed rivet", "stud", [8, 8, 3], "hole"),
  flatrivet: d("หมุดย้ำหน้าแบน", "Flat rivet", "stud", [9, 9, 1.8], "hole"),
  screw: d("หมุดสกรู", "Screw stud", "stud", [10, 10, 3], "hole"),
  pyramid: d("หมุดพีระมิด", "Pyramid stud", "stud", [11, 11, 5], "hole"),
  spike: d("หมุดหนาม", "Spike", "stud", [9, 9, 14], "hole"),
  gem: d("หมุดเพชร", "Crystal stud", "stud", [8, 8, 4], "hole"),
  eyelet: d("ตาไก่", "Eyelet", "stud", [13, 13, 2.5], "hole"),
  foot: d("ขารองก้น", "Bag foot", "stud", [13, 13, 7], "hole"),
  corner: d("เหล็กหุ้มมุม", "Corner cap", "stud", [32, 32, 2], "two", { soft: true }),
  plate: d("แผ่นป้ายโลหะ", "Metal plate", "stud", [52, 16, 1.8], "two", { free: true }),
  chain: d("โซ่", "Chain", "strap", [200, 11, 3], "tabs", { free: true }),
  bead: d("สายลูกปัด", "Bead chain", "strap", [200, 5, 5], "tabs", { free: true }),
  handle: d("หูหิ้วหนังโค้ง", "Rolled handle", "strap", [120, 60, 9], "tabs", { free: true, tilt: 0, body: "leather" }),
  flatloop: d("หูจับแบน", "Flat grab handle", "strap", [110, 28, 4], "tabs", { free: true, tilt: 90, body: "leather" }),
  belt: d("สายหนังหัวเข็มขัด", "Strap with buckle", "strap", [150, 22, 3], "box", { soft: true, free: true, body: "leather", word: "เข็มขัด" }),
  strip: d("แถบหนัง", "Leather strip", "strap", [150, 20, 2.2], "box", { soft: true, free: true, body: "leather", metal: false }),
  webbing: d("แถบเทปทอ", "Webbing", "strap", [180, 25, 1.8], "box", { soft: true, free: true, body: "leather", metal: false, word: "สายกระเป๋า" }),
  elastic: d("ยางรัด", "Elastic band", "strap", [160, 20, 1.6], "tabs", { soft: true, free: true, body: "leather", metal: false }),
  molle: d("แถบ MOLLE", "MOLLE loops", "strap", [160, 60, 2.5], "box", { soft: true, free: true, body: "leather", metal: false }),
  laces: d("เชือกร้อยตาไก่", "Lace-up", "strap", [50, 90, 4], "eyes", { soft: true, free: true, body: "leather" }),
  piping: d("เส้นกุ๊นไส้ไก่", "Piping", "strap", [180, 4, 4], "box", { soft: true, free: true, body: "leather", metal: false }),
  tassel: d("พู่หนัง", "Tassel", "charm", [20, 78, 20], "clip", { hang: true, body: "leather" }),
  pompom: d("ปอมปอม", "Pompom", "charm", [55, 72, 55], "clip", { hang: true, body: "leather" }),
  heart: d("จี้หัวใจ", "Heart charm", "charm", [24, 38, 4], "clip", { hang: true }),
  star: d("จี้ดาว", "Star charm", "charm", [26, 40, 4], "clip", { hang: true }),
  bow: d("โบว์", "Bow", "charm", [78, 48, 16], "box", { body: "leather", metal: false }),
  flower: d("ดอกไม้หนัง", "Leather flower", "charm", [46, 46, 12], "box", { body: "leather" }),
  patch: d("ป้ายเย็บ/อาร์ม", "Sewn patch", "charm", [55, 40, 2], "box", { soft: true, free: true, body: "leather", metal: false, word: "ป้าย" }),
  sidetag: d("ป้ายผ้าข้าง", "Side tag", "charm", [12, 24, 1.6], "tab", { soft: true, free: true, body: "leather", metal: false }),
  fringe: d("ชายครุย", "Fringe", "charm", [110, 55, 2], "tab", { soft: true, free: true, body: "leather", metal: false }),
  button: d("กระดุม 4 รู", "Four-hole button", "charm", [20, 20, 4], "hole", { body: "plastic", metal: false }),
  cordlock: d("ตัวล็อกเชือก", "Cord lock", "charm", [18, 70, 14], "clip", { hang: true, body: "plastic" }),
  model: d("โมเดลจากคลัง", "Library model", "charm", [30, 30, 10], "hole", {}),
} satisfies Record<string, AddDef>;
export type AddKind = keyof typeof ADDONS;
export const ADD_KINDS = Object.keys(ADDONS) as AddKind[];
export const addDef = (k: AddKind): AddDef => ADDONS[k];

/** อะไหล่ 1 ตัวบนกระเป๋า: x,y = จุดติดเป็นส่วนของกว้าง/สูงของชิ้น · w,h,t = มม. · rot องศา (ทวนเข็มบนแพทเทิร์น) · bend โค้งนูน · side โค้งข้าง (−100…100) · tilt ยกตั้ง */
export type Addon = { k: number; kind: AddKind; on: PieceId; x: number; y: number; w: number; h: number; t: number; rot: number; bend: number; side: number; tilt: number; /** ลอยจากผิว มม. · เอียงรอบแกน X/Y องศา (ภาพ 3 มิติเท่านั้น) */ z?: number; rx?: number; ry?: number; fin?: AddMetal; col?: string; mat?: MatRef; mold?: { ref: string; name: string } };
export const MAX_ADDONS = 60;
export const ADD_LIM = { w: [3, 400], h: [3, 300], t: [0.5, 80], rot: [-180, 180], bend: [-100, 100], side: [-100, 100], tilt: [0, 180], z: [-20, 60], rx: [-180, 180], ry: [-180, 180] } as const;

export type AddMetal = "gold" | "silver" | "rose" | "gun" | "brass" | "satin" | "matte" | "black" | "white";
export const ADD_METAL: Record<AddMetal, { name: L2; hex: string; rough: number; metal: number }> = {
  gold: { name: ["ทอง", "Gold"], hex: "#e0b768", rough: 0.2, metal: 1 }, silver: { name: ["เงิน", "Silver"], hex: "#dfe2e6", rough: 0.18, metal: 1 }, rose: { name: ["โรสโกลด์", "Rose gold"], hex: "#e0a591", rough: 0.2, metal: 1 },
  gun: { name: ["รมดำ", "Gunmetal"], hex: "#4a494e", rough: 0.24, metal: 1 }, brass: { name: ["ทองเหลืองเก่า", "Antique brass"], hex: "#94713a", rough: 0.44, metal: 1 }, satin: { name: ["ทองด้าน", "Satin gold"], hex: "#cfae72", rough: 0.5, metal: 1 },
  matte: { name: ["เงินด้าน", "Satin silver"], hex: "#b9bcc0", rough: 0.52, metal: 1 }, black: { name: ["ดำด้าน", "Matte black"], hex: "#1b1b1d", rough: 0.6, metal: 0.3 }, white: { name: ["ขาว", "White"], hex: "#f1efea", rough: 0.4, metal: 0 },
};

/** สรุปเป็นข้อความ: หมุด 4 ตัว, ห่วง … */
export const countKinds = (ps: Pick<Addon, "kind">[]): L2 => { const n = new Map<AddKind, number>(); for (const p of ps) n.set(p.kind, (n.get(p.kind) ?? 0) + 1); return [[...n].map(([k, c]) => `${ADDONS[k].name[0]}${c > 1 ? ` ${c} ตัว` : ""}`).join(", "), [...n].map(([k, c]) => `${ADDONS[k].name[1]}${c > 1 ? ` ×${c}` : ""}`).join(", ")]; };
/* ── ตรวจก่อนเก็บ ── */
export function cleanAddons(raw: unknown, h: { num: (v: unknown, lo: number, hi: number, d: number) => number; text: (v: unknown, n: number) => string; key: (v: unknown) => string; hosts: (id: string) => boolean }): Addon[] {
  if (!Array.isArray(raw)) return []; const out: Addon[] = [], used = new Set<number>();
  for (const v of raw.slice(0, MAX_ADDONS)) {
    if (!v || typeof v !== "object") continue; const o = v as Record<string, unknown>, k = Number(o.k), kind = o.kind as AddKind; if (!Number.isInteger(k) || k < 1 || k > 999 || used.has(k) || typeof kind !== "string" || !Object.prototype.hasOwnProperty.call(ADDONS, kind) || typeof o.on !== "string" || !h.hosts(o.on)) continue; used.add(k);
    const s = ADDONS[kind].size, n = (q: keyof typeof ADD_LIM, d: number) => h.num(o[q], ADD_LIM[q][0], ADD_LIM[q][1], d), a: Addon = { k, kind, on: o.on as PieceId, x: h.num(o.x, -0.5, 0.5, 0), y: h.num(o.y, 0, 1, 0.5), w: n("w", s[0]), h: n("h", s[1]), t: n("t", s[2]), rot: n("rot", 0), bend: n("bend", 0), side: n("side", 0), tilt: n("tilt", 0) };
    for (const q of ["z", "rx", "ry"] as const) { const v = n(q, 0); if (v) a[q] = v; }
    if (typeof o.fin === "string" && Object.prototype.hasOwnProperty.call(ADD_METAL, o.fin)) a.fin = o.fin as AddMetal; if (typeof o.col === "string" && /^#[0-9a-f]{6}$/i.test(o.col)) a.col = o.col.toLowerCase();
    const q = (o.mat ?? {}) as Record<string, unknown>, id = h.text(q.id, 60), name = h.text(q.name, 160); if (/^[\w-]+$/.test(id) && name) a.mat = { id, code: h.text(q.code, 80), name, image: h.key(q.image) || null };
    const z = (o.mold ?? {}) as Record<string, unknown>, ref = h.text(z.ref, 320); if (/^(sb|r2):[\w.\-/]{3,300}$/.test(ref) && !ref.includes("..")) a.mold = { ref, name: h.text(z.name, 120) || "โมเดล" }; if (kind === "model" && !a.mold) continue;
    out.push(a);
  }
  return out;
}
export const addonText = (S: ReverseState): string[] => (S.ad.length ? [`อะไหล่ที่วาง ${S.ad.length} ตัว: ${countKinds(S.ad)[0]}`] : []);
