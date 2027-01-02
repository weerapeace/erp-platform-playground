// ============================================================
// 🔤 Typography ในหน้าแก้เทมเพลต (เจ้าของเลือกแบบ A + ข้อ 1–6 · 2027-01-02) — กติกาบริสุทธิ์ มีเทสต์
//   ระหว่างแก้ ร่างเก็บ "คำ + สไตล์ + สี + รูปประกอบ" เป็นที่อยู่รูปเสมือน "type:[…]" แล้ววาดสดในเครื่อง จึงแก้คำซ้ำได้เสมอและไม่รกคลัง
//   ตอนส่งเข้า Photoshop ค่อยเก็บเป็นรูปจริงในชุดตัวหนังสือ (ตัววาดและตัวเก็บ = app/tasks/studio/ps-templates/type-art.ts)
// ============================================================
import { cleanLettering, type Lettering, type LetteringInput } from "@/lib/studio-lettering";

const TYPE = "type:";
export type TypeSpec = LetteringInput;
export const typeKey = (x: Pick<Lettering, "line1" | "line2" | "style_key" | "color" | "decor">): string => {
  const c = cleanLettering({ ...x });
  return c.ok ? TYPE + JSON.stringify([c.input.line1, c.input.line2, c.input.style_key, c.input.color, c.input.decor]) : "";
};
/** ที่อยู่รูปเสมือน → คำและสไตล์ · ไม่ใช่/ผิดรูปแบบ = null */
export function typeOf(key: unknown): TypeSpec | null {
  if (typeof key !== "string" || !key.startsWith(TYPE) || key.length > 900) return null;
  try {
    const a: unknown = JSON.parse(key.slice(TYPE.length));
    if (!Array.isArray(a)) return null;
    const c = cleanLettering({ line1: a[0], line2: a[1], style_key: a[2], color: a[3], decor: a[4] });
    return c.ok ? c.input : null;
  } catch { return null; }
}
/** ช่อง type ที่ติดไปกับชิ้น/งาน เก็บเฉพาะที่อ่านได้ */
export const typeTag = (v: unknown): { type?: string } => { const s = typeOf(v); return s ? { type: typeKey(s) } : {}; };
export const typeLabel = (x: Pick<TypeSpec, "line1" | "line2">) => [x.line1, x.line2].filter(Boolean).join(" ");

// ─── รูปที่วาดไว้ในเครื่อง (ตัววาดเป็นคนใส่) ───
const urls = new Map<string, string>(), KEEP = 80;
export const isTypeKey = (key: string) => key.startsWith(TYPE);
export function typeUrl(key: string): string {
  const u = urls.get(key); if (!u) return "";
  urls.delete(key); urls.set(key, u); return u;   // ใช้ล่าสุด = เก็บไว้นานสุด
}
export function putTypeUrl(key: string, url: string) {
  urls.set(key, url);
  while (urls.size > KEEP) { const [k, u] = urls.entries().next().value as [string, string]; urls.delete(k); URL.revokeObjectURL(u); }
}

/** ไฟล์ Photoshop ของชุดโลหะใน Google Drive (ผิวฟอยล์และรอยขัดละเอียดกว่าที่วาดบนเว็บ) */
export type TypePsd = { id: string; th: string; en: string; mb: number };
export const METAL_PSDS: TypePsd[] = [
  { id: "14dPWZ9XkCZkybNl4kftviub-oxwiUVbR", th: "ฟอยล์พองนูน", en: "Puffy foil", mb: 106 },
  { id: "14QJdQtrdrNgRpo-Qjtwdi619dtVGCm_L", th: "แผ่นป้ายปั๊มลาย", en: "Embossed plate", mb: 84 },
  { id: "1PHXeL4s-aZqTP02witVb4FTwuQEd_aGH", th: "ป้ายไดคัตตามคำ", en: "Die-cut badge", mb: 34 },
  { id: "1muiN1R1lLaGhCDwTseo75iBcra8G7l0u", th: "ทองเหลว", en: "Liquid gold", mb: 9 },
  { id: "1fkhteLmy6aZAXfHPhk86nm2DzXMyUnIv", th: "ฟอยล์ทองประกาย", en: "Sparkling gold foil", mb: 64 },
  { id: "1zIAE7uuECZF6vcug2w9AE-Xp-HmGhQBS", th: "โลหะขัด นูน ลึก เจาะ", en: "Brushed metal: raised, pressed, cut", mb: 141 },
  { id: "1bCIow8vh2Ym25LIL2uI3EHBF5dr81aE0", th: "ฟอยล์วงดาว", en: "Star-ring foil", mb: 84 },
];
