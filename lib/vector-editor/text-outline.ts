/**
 * Vector Editor — แปลงข้อความ (<text>) เป็นเส้น (เซสชัน 3b/6b · สเปก 5 ข้อความ · 24.3 ไทยเต็มรูปแบบ)
 *   ใช้ fontkit จัดวางตามตารางในไฟล์ฟอนต์ (สระ/วรรณยุกต์ไทยลอยถูกตำแหน่งเหมือนที่เห็นบนจอ) → path d หน่วยของฉาก
 *   ฟังก์ชันล้วน (ไม่แตะ DOM · เทสต์ใน Node ได้): textOutlineD · pickLibraryFont
 * ใช้ที่: components/vector-editor/use-style-actions.ts (outlineText) · ทำให้ส่งออก PDF เวกเตอร์/DXF/เครื่องตัดเห็นตัวอักษร
 */

type FkCmd = { command: string; args: number[] };
export type FkGlyph = { id: number; codePoints?: number[]; path: { commands: FkCmd[] } };
export type FkPos = { xAdvance: number; xOffset: number; yOffset: number };
export type FkFont = { unitsPerEm: number; layout(text: string): { glyphs: FkGlyph[]; positions: FkPos[] } };

/** บรรทัดหนึ่ง: ข้อความ + จุดเริ่ม baseline (หน่วยฉาก ในพิกัดของ <text>) */
export type OutlineLine = { text: string; x: number; y: number };
export type OutlineOpts = {
  sizeU: number;
  /** letter-spacing เป็นหน่วยฉาก (ต่อตัวอักษร) */
  spacingU: number;
  anchor: "start" | "middle" | "end";
  underline: boolean;
};

const r3 = (n: number) => String(Math.round(n * 1000) / 1000);

/** ข้อความหลายบรรทัด → path d (บรรทัดเปล่าข้าม) · ฟอนต์ไม่มีตัวอักษร = throw พร้อมรายชื่อตัวที่ขาด */
export function textOutlineD(font: FkFont, lines: OutlineLine[], o: OutlineOpts): string {
  const s = o.sizeU / font.unitsPerEm;
  const out: string[] = [];
  const missing = new Set<string>();
  for (const ln of lines) {
    if (!ln.text.trim()) continue;
    const run = font.layout(ln.text);
    let width = 0;
    run.positions.forEach((p) => { width += p.xAdvance * s + o.spacingU; });
    const x0 = o.anchor === "middle" ? ln.x - width / 2 : o.anchor === "end" ? ln.x - width : ln.x;
    let pen = x0;
    run.glyphs.forEach((g, i) => {
      const pos = run.positions[i];
      if (g.id === 0 && (g.codePoints ?? []).some((cp) => cp > 32)) (g.codePoints ?? []).forEach((cp) => missing.add(String.fromCodePoint(cp)));
      const X = (x: number) => r3(pen + (pos.xOffset + x) * s), Y = (y: number) => r3(ln.y - (pos.yOffset + y) * s);
      for (const c of g.path.commands) {
        const a = c.args;
        if (c.command === "moveTo") out.push(`M${X(a[0])} ${Y(a[1])}`);
        else if (c.command === "lineTo") out.push(`L${X(a[0])} ${Y(a[1])}`);
        else if (c.command === "quadraticCurveTo") out.push(`Q${X(a[0])} ${Y(a[1])} ${X(a[2])} ${Y(a[3])}`);
        else if (c.command === "bezierCurveTo") out.push(`C${X(a[0])} ${Y(a[1])} ${X(a[2])} ${Y(a[3])} ${X(a[4])} ${Y(a[5])}`);
        else if (c.command === "closePath") out.push("Z");
      }
      pen += pos.xAdvance * s + o.spacingU;
    });
    if (o.underline && width > 0) {
      const top = ln.y + o.sizeU * 0.1, th = o.sizeU * 0.05;
      out.push(`M${r3(x0)} ${r3(top)}L${r3(x0 + width)} ${r3(top)}L${r3(x0 + width)} ${r3(top + th)}L${r3(x0)} ${r3(top + th)}Z`);
    }
  }
  if (missing.size) throw new Error(`ฟอนต์นี้ไม่มีตัวอักษร: ${[...missing].slice(0, 8).join(" ")}`);
  return out.join("");
}

export type LibFont = { id: string; name: string; family: string; weight: number; italic: boolean; deleted_at?: string | null };
/** เลือกไฟล์ฟอนต์ในคลังให้ตรงชื่อ/น้ำหนัก/เอียง · ไม่เจอ = null */
export function pickLibraryFont(fonts: LibFont[], family: string, weight: number, italic: boolean): LibFont | null {
  const lc = family.trim().toLowerCase();
  const live = fonts.filter((f) => !f.deleted_at);
  const exact = live.filter((f) => f.name.trim().toLowerCase() === lc);
  const pool = exact.length ? exact : live.filter((f) => f.family.trim().toLowerCase() === lc);
  if (!pool.length) return null;
  return [...pool].sort((a, b) => (Math.abs(a.weight - weight) + (a.italic === italic ? 0 : 1000)) - (Math.abs(b.weight - weight) + (b.italic === italic ? 0 : 1000)))[0];
}
