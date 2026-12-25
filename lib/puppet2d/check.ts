/**
 * สตูดิโอขยับรูปวาด — ตรวจว่าชั้นพร้อมขยับไหม (pure · ข้อเสนอ 2)
 *   alpha(layerId, x, y) = ความทึบ 0-1 ของชั้นนั้น ณ จุดบนแผ่นงาน
 */
import { ARM_IDS, LEG_IDS, SIDES, isFullBody } from "./rig";
import type { PuppetDoc } from "./types";

export type CheckFix = "cut" | "mark-eye" | "mark-mouth" | "bind-hair" | "hide" | "fill" | "full-body" | null;
export type Check = { key: string; level: "bad" | "warn" | "ok"; th: string; en: string; hintTh?: string; hintEn?: string; layerId?: string; at?: { x: number; y: number }; fix: CheckFix; /** ส่วนที่กรรไกรจะเลือกไว้ให้ */ part?: string };
type Alpha = (layerId: string, x: number, y: number) => number;

export function checkPuppet(doc: PuppetDoc, alpha: Alpha): Check[] {
  const out: Check[] = [];
  const shown = doc.layers.filter((l) => !l.hidden);
  const bone = (id: string) => doc.bones.find((b) => b.id === id);
  if (shown.length <= 1) out.push({ key: "single", level: "bad", fix: null,
    th: "รูปนี้มีชั้นเดียว", en: "This drawing has only one layer",
    hintTh: "ขยับแล้วจะยืดทั้งแผ่น ใช้กรรไกรตัดแขน ผม ออกเป็นชิ้นก่อน", hintEn: "Everything will stretch together. Cut the arm and hair out with the scissors first." });

  // ภาพรวมทั้งตัวซ้อนอยู่กับชิ้นแยก → ขยับแล้วเห็นตัวซ้อนสองตัว
  if (shown.length > 3 && doc.bones.length) {
    const xs = doc.bones.flatMap((b) => [b.x, b.tx]), ys = doc.bones.flatMap((b) => [b.y, b.ty]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), N = 16;
    const hit = shown.map((l) => { const s: boolean[] = []; for (let j = 0; j < N * 2; j++) for (let i = 0; i < N; i++) s.push(alpha(l.id, x0 + ((x1 - x0) * (i + 0.5)) / N, y0 + ((y1 - y0) * (j + 0.5)) / (N * 2)) > 0.5); return s; });
    const all = hit[0].map((_, i) => hit.some((h) => h[i])), total = all.filter(Boolean).length;
    shown.forEach((l, k) => {
      const own = hit[k].filter(Boolean).length, rest = all.filter((_, i) => hit.some((h, q) => q !== k && h[i])).length;
      if (total > 20 && own > total * 0.9 && rest > total * 0.7) out.push({ key: "flat-" + l.id, level: "bad", fix: "hide", layerId: l.id, th: `ชั้น "${l.name}" เป็นภาพรวมทั้งตัว`, en: `Layer "${l.name}" is the whole picture`, hintTh: "ซ้อนอยู่กับชิ้นที่แยกแล้ว ขยับแล้วจะเห็นตัวซ้อนกัน ควรซ่อนชั้นนี้", hintEn: "It overlaps the separate pieces, so you would see two characters. Hide it." });
    });
  }
  // แขน: ชั้นที่ผูกกับแขนต้องไม่ผูกกับลำตัว/ขา/หัวไปด้วย
  if (bone("body") && !isFullBody(doc.bones)) out.push({ key: "full", level: "warn", fix: "full-body", th: "โครงนี้ยังไม่มีขาสองข้างหรือแขนอีกข้าง", en: "This skeleton has no separate legs or second arm", hintTh: "เพิ่มแล้วจะกระโดด พับขา เต้นได้ ของเดิมอยู่ครบ", hintEn: "Add them to jump, kick and dance. Existing work stays." });
  for (const s of SIDES) {
  const arm = bone("arm" + s), fore = bone("fore" + s), K = "arm" + s, nTh = s ? "แขนซ้าย" : bone("arm2") ? "แขนขวา" : "แขน", nEn = s ? "left arm" : bone("arm2") ? "right arm" : "arm";
  const isArm = (id: string) => ARM_IDS.some((a) => a + s === id);
  const armLayers = shown.filter((l) => l.bones.length > 0 && l.bones.every(isArm));
  if (arm && fore) {
    const mid = { x: (fore.x + fore.tx) / 2, y: (fore.y + fore.ty) / 2 };
    const stuck = shown.filter((l) => !armLayers.includes(l) && alpha(l.id, mid.x, mid.y) > 0.5);
    if (!armLayers.length) out.push({ key: K, part: K, level: s ? "warn" : "bad", fix: "cut", at: mid, layerId: stuck[stuck.length - 1]?.id,
      th: `${nTh}ยังติดกับชั้นอื่น`, en: `The ${nEn} is still part of another layer`,
      hintTh: stuck.length ? `แขนอยู่ในชั้น "${stuck[stuck.length - 1].name}" ใช้กรรไกรวาดล้อมแขนเพื่อแยกออก` : "ใช้กรรไกรวาดล้อมแขนเพื่อแยกออก หรือเลือกชั้นแขนแล้วติ๊กกระดูกแขน",
      hintEn: stuck.length ? `It is in layer "${stuck[stuck.length - 1].name}". Draw around it with the scissors.` : "Draw around the arm with the scissors, or tick the arm bones on its layer." });
    else {
      // ใต้แขน: ถ้าหลังแขนไม่มีภาพเลย ยกแขนแล้วจะเห็นรู (นับเฉพาะจุดที่อยู่ในตัว = ซ้ายและขวามีภาพชั้นอื่น)
      const others = shown.filter((l) => !armLayers.includes(l));
      const cover = (x: number, y: number) => others.reduce((a, l) => Math.max(a, alpha(l.id, x, y)), 0);
      const R = Math.max(12, Math.hypot(arm.tx - arm.x, arm.ty - arm.y) * 0.45);
      let hole = 0, n = 0, hx = 0, hy = 0;
      for (let i = 0; i <= 8; i++) {
        const px = arm.x + ((fore.tx - arm.x) * i) / 8, py = arm.y + ((fore.ty - arm.y) * i) / 8;
        for (const k of [-0.5, 0, 0.5]) {
          const x = px + R * k; if (!armLayers.some((l) => alpha(l.id, x, py) > 0.5)) continue;
          n++;
          if (cover(x, py) < 0.3 && cover(x - R * 1.6, py) > 0.5 && cover(x + R * 1.6, py) > 0.5) { hole++; hx += x; hy += py; }
        }
      }
      if (n && hole >= 2) out.push({ key: "hole" + s, level: "warn", fix: "fill", layerId: others.filter((l) => l.bones.includes("body")).pop()?.id, at: { x: hx / hole, y: hy / hole },
        th: `ใต้${nTh}ไม่มีภาพวาด`, en: `Nothing is drawn behind the ${nEn}`,
        hintTh: "ยกแขนแล้วจะเห็นรู ให้ระบบเติมภาพให้ หรือวาดเติมในไฟล์ PSD", hintEn: "Raising the arm will show a hole. Let the studio fill it, or paint it in the PSD." });
      else out.push({ key: K, level: "ok", fix: null, th: `${nTh}แยกเป็นชิ้นแล้ว`, en: `The ${nEn} is a separate piece` });
    }
  }
  // ขา: ต้องมีชั้นที่ผูกกับขาข้างนี้ข้างเดียว ถึงจะพับ/กระโดดได้สวย
  if (bone("shin" + s)) {
    const mine = LEG_IDS.map((l) => l + s), ok = shown.some((l) => l.bones.length > 0 && l.bones.every((b) => mine.includes(b)));
    const th = s ? "ขาซ้าย" : "ขาขวา", en = s ? "left leg" : "right leg";
    out.push(ok ? { key: "leg" + s, level: "ok", fix: null, th: `${th}แยกเป็นชิ้นแล้ว`, en: `The ${en} is a separate piece` }
      : { key: "leg" + s, part: "leg" + s, level: "warn", fix: "cut", th: `${th}ยังไม่แยก`, en: `The ${en} is not separate`, hintTh: "ใช้กรรไกรวาดล้อมขาทั้งข้าง ถึงจะพับขาและกระโดดได้สวย", hintEn: "Cut the whole leg out with the scissors for clean kicks and jumps." });
  }
  }
  const brow = shown.some((l) => l.role === "brow");
  const eye = shown.some((l) => l.role === "eye"), mouth = shown.some((l) => l.role === "mouth"), hair = shown.some((l) => l.bones.some((b) => doc.bones.some((x) => x.id === b && x.kind === "sway" && x.parent === "head")));
  out.push(eye ? { key: "eye", level: "ok", fix: null, th: "มีชั้นตา", en: "Eyes are marked" }
    : { key: "eye", level: "warn", fix: "mark-eye", th: "ยังไม่รู้ว่าชั้นไหนคือตา", en: "Eyes are not marked", hintTh: "ใช้กรรไกรวาดล้อมตาทีละข้าง ถึงจะกะพริบและยิ้มได้ · ถ้าวาดแยกชั้นไว้ครบแล้ว ไปตั้ง \"ชั้นนี้คือ\" เป็นตาแทนได้", hintEn: "Cut out each eye with the scissors to allow blinking. If the whole eye is already on its own layer, set \"This layer is\" to Eyes instead." });
  out.push(mouth ? { key: "mouth", level: "ok", fix: null, th: "มีชั้นปาก", en: "Mouth is marked" }
    : { key: "mouth", level: "warn", fix: "mark-mouth", th: "ยังไม่รู้ว่าชั้นไหนคือปาก", en: "Mouth is not marked", hintTh: "ใช้กรรไกรวาดล้อมปาก ถึงจะอ้าปากได้ หรือตั้ง \"ชั้นนี้คือ\" เป็นปาก", hintEn: "Cut out the mouth with the scissors, or set \"This layer is\" to Mouth." });
  if (eye && !brow) out.push({ key: "brow", part: "brow", level: "warn", fix: "cut", th: "ยังไม่ได้แยกคิ้ว", en: "Eyebrows are not separate", hintTh: "ไม่บังคับ แต่แยกแล้วหน้าโกรธและตกใจจะชัดขึ้น", hintEn: "Optional, but angry and surprised faces read better with separate brows." });
  if (bone("hair")) out.push(hair ? { key: "hair", level: "ok", fix: null, th: "ผมพลิ้วได้", en: "Hair can sway" }
    : { key: "hair", level: "warn", fix: "bind-hair", th: "ยังไม่มีชั้นที่พลิ้วแบบผม", en: "No layer follows the hair bone", hintTh: "เลือกชั้นผม แล้วติ๊กกระดูก \"ผม\"", hintEn: "Pick the hair layers and tick the Hair bone." });
  const rank = { bad: 0, warn: 1, ok: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/* ── แผนที่ชิ้นส่วน (ภาพกระจายชิ้น 240×300) ── */
export type GuidePart = { key: string; th: string; en: string; /** กระดูกของชิ้นนี้ */ bone?: string; role?: "eye" | "mouth" | "brow"; /** ชื่อส่วนในกรรไกร */ cut: string; d: string };
const box = (x: number, y: number, w: number, h: number, r = 7) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`;
const limbs = (s: "" | "2"): GuidePart[] => {
  const n = s ? ["ซ้าย", "Left"] : ["ขวา", "Right"], X = (x: number, w: number) => (s ? 240 - x - w : x), p = (bone: string, cut: string, th: string, en: string, x: number, y: number, w: number, h: number): GuidePart => ({ key: bone + s, bone: bone + s, cut: cut + s, th: th + n[0], en: `${n[1]} ${en}`, d: box(X(x, w), y, w, h) });
  return [p("arm", "arm", "ต้นแขน", "upper arm", 62, 114, 18, 36), p("fore", "fore", "ปลายแขน", "forearm", 50, 156, 18, 36), p("hand", "hand", "มือ", "hand", 42, 198, 20, 20),
    p("thigh", "leg", "ต้นขา", "thigh", 92, 200, 24, 38), p("shin", "shin", "หน้าแข้ง", "shin", 90, 243, 22, 34), p("foot", "foot", "เท้า", "foot", 78, 281, 34, 15)];
};
export const GUIDE: GuidePart[] = [
  { key: "hair2", bone: "hair2", cut: "hair2", th: "ผมขวา", en: "Hair, right", d: "M72 28q-26 30 -16 72q10 6 14 -4q-6 -36 12 -58z" },
  { key: "hair", bone: "hair", cut: "hair", th: "ผมซ้าย", en: "Hair, left", d: "M168 28q26 30 16 72q-10 6 -14 -4q6 -36 -12 -58z" },
  { key: "head", bone: "head", cut: "head", th: "หัว", en: "Head", d: "M120 12c26 0 38 18 38 42c0 26 -20 44 -38 44c-18 0 -38 -18 -38 -44c0 -24 12 -42 38 -42z" },
  { key: "brow", role: "brow", cut: "brow", th: "คิ้ว", en: "Eyebrows", d: "M94 44q8 -7 17 -3l-1 4q-8 -3 -15 3zM146 44q-8 -7 -17 -3l1 4q8 -3 15 3z" },
  { key: "eye", role: "eye", cut: "eye", th: "ตา", en: "Eyes", d: "M94 59a9 7 0 1 0 18 0a9 7 0 1 0 -18 0zM128 59a9 7 0 1 0 18 0a9 7 0 1 0 -18 0z" },
  { key: "mouth", role: "mouth", cut: "mouth", th: "ปาก", en: "Mouth", d: "M110 80h20q-3 9 -10 9q-7 0 -10 -9z" },
  { key: "body", bone: "body", cut: "body", th: "ลำตัว", en: "Torso", d: box(88, 108, 64, 50, 10) },
  { key: "skirt", bone: "skirt", cut: "skirt", th: "กระโปรง", en: "Skirt", d: "M94 164h52l14 30h-80z" },
  ...limbs(""), ...limbs("2"),
];
const LIMB = (bone: string) => { const s = bone.endsWith("2") ? "2" : "", b = bone.replace(/2$/, ""); return (ARM_IDS.includes(b) ? ARM_IDS : LEG_IDS.includes(b) ? LEG_IDS : [b]).map((x) => x + s); };
/** own = มีชั้นของชิ้นนี้เอง · joined = ทั้งแขน/ขาเป็นชั้นเดียว · none = ยังรวมกับส่วนอื่น */
export function partState(doc: Pick<PuppetDoc, "layers">, g: Pick<GuidePart, "bone" | "role">): "own" | "joined" | "none" {
  const ls = doc.layers.filter((l) => !l.hidden);
  if (g.role) return ls.some((l) => l.role === g.role) ? "own" : "none";
  const b = g.bone!, plain = ls.filter((l) => l.role === "none");
  if (b.startsWith("hair") || b === "skirt") return plain.some((l) => l.bones.includes(b) && l.bones.length <= 3 && !l.bones.includes(b === "skirt" ? "head" : "body")) ? "own" : "none";
  if (plain.some((l) => l.bones.length === 1 && l.bones[0] === b)) return "own";
  const limb = LIMB(b); return limb.length > 1 && plain.some((l) => l.bones.includes(b) && l.bones.every((x) => limb.includes(x))) ? "joined" : "none";
}
/** ชิ้นที่ท่านี้ต้องใช้แต่ยังไม่แยก */
export const missingFor = (doc: Pick<PuppetDoc, "layers">, needs: readonly string[]): GuidePart[] => needs.flatMap((n) => { const g = GUIDE.find((x) => x.key === n); return g && partState(doc, g) === "none" ? [g] : []; });
