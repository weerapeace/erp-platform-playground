/**
 * สตูดิโอขยับรูปวาด — ตรวจว่าชั้นพร้อมขยับไหม (pure · ข้อเสนอ 2)
 *   alpha(layerId, x, y) = ความทึบ 0-1 ของชั้นนั้น ณ จุดบนแผ่นงาน
 */
import { ARM_IDS } from "./rig";
import type { PuppetDoc } from "./types";

export type CheckFix = "cut-arm" | "mark-eye" | "mark-mouth" | "bind-hair" | null;
export type Check = { key: string; level: "bad" | "warn" | "ok"; th: string; en: string; hintTh?: string; hintEn?: string; layerId?: string; at?: { x: number; y: number }; fix: CheckFix };
type Alpha = (layerId: string, x: number, y: number) => number;

export function checkPuppet(doc: PuppetDoc, alpha: Alpha): Check[] {
  const out: Check[] = [];
  const shown = doc.layers.filter((l) => !l.hidden);
  const bone = (id: string) => doc.bones.find((b) => b.id === id);
  if (shown.length <= 1) out.push({ key: "single", level: "bad", fix: null,
    th: "รูปนี้มีชั้นเดียว", en: "This drawing has only one layer",
    hintTh: "ขยับแล้วจะยืดทั้งแผ่น ใช้กรรไกรตัดแขน ผม ออกเป็นชิ้นก่อน", hintEn: "Everything will stretch together. Cut the arm and hair out with the scissors first." });

  // แขน: ชั้นที่ผูกกับแขนต้องไม่ผูกกับลำตัว/ขา/หัวไปด้วย
  const arm = bone("arm"), fore = bone("fore");
  const isArm = (id: string) => ARM_IDS.includes(id);
  const armLayers = shown.filter((l) => l.bones.length > 0 && l.bones.every(isArm));
  if (arm && fore) {
    const mid = { x: (fore.x + fore.tx) / 2, y: (fore.y + fore.ty) / 2 };
    const stuck = shown.filter((l) => !armLayers.includes(l) && alpha(l.id, mid.x, mid.y) > 0.5);
    if (!armLayers.length) out.push({ key: "arm", level: "bad", fix: "cut-arm", at: mid, layerId: stuck[stuck.length - 1]?.id,
      th: "แขนยังติดกับชั้นอื่น", en: "The arm is still part of another layer",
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
      if (n && hole >= 2) out.push({ key: "hole", level: "warn", fix: null, at: { x: hx / hole, y: hy / hole },
        th: "ใต้แขนไม่มีภาพวาด", en: "Nothing is drawn behind the arm",
        hintTh: "ยกแขนแล้วจะเห็นรู วาดเติมส่วนที่ถูกแขนบังในไฟล์ PSD", hintEn: "Raising the arm will show a hole. Paint the covered area in the PSD." });
      else out.push({ key: "arm", level: "ok", fix: null, th: "แขนแยกเป็นชิ้นแล้ว", en: "The arm is a separate piece" });
    }
  }
  const eye = shown.some((l) => l.role === "eye"), mouth = shown.some((l) => l.role === "mouth"), hair = shown.some((l) => l.bones.includes("hair"));
  out.push(eye ? { key: "eye", level: "ok", fix: null, th: "มีชั้นตา", en: "Eyes are marked" }
    : { key: "eye", level: "warn", fix: "mark-eye", th: "ยังไม่รู้ว่าชั้นไหนคือตา", en: "Eyes are not marked", hintTh: "ใช้กรรไกรวาดล้อมตาทีละข้าง ถึงจะกะพริบและยิ้มได้ · ถ้าวาดแยกชั้นไว้ครบแล้ว ไปตั้ง \"ชั้นนี้คือ\" เป็นตาแทนได้", hintEn: "Cut out each eye with the scissors to allow blinking. If the whole eye is already on its own layer, set \"This layer is\" to Eyes instead." });
  out.push(mouth ? { key: "mouth", level: "ok", fix: null, th: "มีชั้นปาก", en: "Mouth is marked" }
    : { key: "mouth", level: "warn", fix: "mark-mouth", th: "ยังไม่รู้ว่าชั้นไหนคือปาก", en: "Mouth is not marked", hintTh: "ใช้กรรไกรวาดล้อมปาก ถึงจะอ้าปากได้ หรือตั้ง \"ชั้นนี้คือ\" เป็นปาก", hintEn: "Cut out the mouth with the scissors, or set \"This layer is\" to Mouth." });
  if (bone("hair")) out.push(hair ? { key: "hair", level: "ok", fix: null, th: "ผมพลิ้วได้", en: "Hair can sway" }
    : { key: "hair", level: "warn", fix: "bind-hair", th: "ยังไม่มีชั้นที่พลิ้วแบบผม", en: "No layer follows the hair bone", hintTh: "เลือกชั้นผม แล้วติ๊กกระดูก \"ผม\"", hintEn: "Pick the hair layers and tick the Hair bone." });
  const rank = { bad: 0, warn: 1, ok: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
