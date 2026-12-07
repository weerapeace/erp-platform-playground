/**
 * อ่านหัวไฟล์ฟอนต์แบบเบา (ไม่ต้องใช้ไลบรารี) — ใช้ตอนอัปฟอนต์เข้าคลังกลาง
 *   fontTables(buf)   → รายชื่อตาราง (GPOS, GSUB, OS/2, cmap …) ของ .ttf/.otf/.woff · .woff2 อ่านไม่ได้ (บีบอัด) → null
 *   fontCoversThai()  → ฟอนต์บอกว่ามีอักษรไทย (OS/2 ulUnicodeRange1 บิต 24) · .woff อ่านตาราง OS/2 ไม่ได้ถ้าบีบอัด → ดูจากชื่อ
 *   thaiNoGpos(buf, name) → true = ฟอนต์ไทยที่ไม่มีตาราง GPOS (ฟอนต์ไทยรุ่นเก่า วรรณยุกต์/สระบนอาจลอยหรือทับกัน)
 *                           false = มี GPOS / ไม่ใช่ฟอนต์ไทย · null = ตรวจไม่ได้ (woff2)
 * ใช้ที่: lib/brand-fonts-server.ts (saveBrandFontBytes) · Vector Editor ป้าย "ฟอนต์ไทยเก่า วรรณยุกต์อาจลอย"
 */

const tag4 = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
const u16 = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];

export type FontTable = { tag: string; offset: number; length: number; compressed: boolean };

/** รายการตารางในไฟล์ฟอนต์ · ttc/woff2/ไม่รู้จัก = null */
export function fontTables(b: Uint8Array): FontTable[] | null {
  if (b.length < 12) return null;
  const head = tag4(b, 0);
  if (head === "wOFF") {
    if (b.length < 44) return null;
    const n = u16(b, 12);
    const out: FontTable[] = [];
    for (let i = 0; i < n; i++) {
      const o = 44 + i * 20;
      if (o + 20 > b.length) return null;
      const compLen = u32(b, o + 8), origLen = u32(b, o + 12);
      out.push({ tag: tag4(b, o), offset: u32(b, o + 4), length: compLen, compressed: compLen < origLen });
    }
    return out;
  }
  const sfnt = (b[0] === 0 && b[1] === 1 && b[2] === 0 && b[3] === 0) || head === "OTTO" || head === "true";
  if (!sfnt) return null;
  const n = u16(b, 4);
  const out: FontTable[] = [];
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    if (o + 16 > b.length) return null;
    out.push({ tag: tag4(b, o), offset: u32(b, o + 8), length: u32(b, o + 12), compressed: false });
  }
  return out;
}

const THAI_NAME = /thai|ไทย|th[\s_-]?sarabun|sarabun|angsana|cordia|browallia|dillenia|eucrosia|freesia|iris|jasmine|kodchiang|lily|niramit|prompt|kanit|mitr|sukhumvit|tahoma|layiji|psl/i;

/** ฟอนต์บอกว่ามีอักษรไทยไหม · null = ตรวจไม่ได้ */
export function fontCoversThai(b: Uint8Array, tables: FontTable[] | null = fontTables(b)): boolean | null {
  if (!tables) return null;
  const os2 = tables.find((t) => t.tag === "OS/2");
  if (!os2 || os2.compressed || os2.offset + 46 > b.length) return null;
  // ulUnicodeRange1 อยู่ที่ไบต์ 42 ของตาราง OS/2 · บิต 24 = Thai (U+0E00–0E7F)
  const r1 = u32(b, os2.offset + 42);
  return ((r1 >>> 24) & 1) === 1;
}

/**
 * ฟอนต์ไทยที่ไม่มีตาราง GPOS → วรรณยุกต์อาจลอย
 *   ตัดสินจากตาราง OS/2 ก่อน ถ้าอ่านไม่ได้ (woff บีบอัด) ใช้ชื่อฟอนต์ช่วยเดา
 */
export function thaiNoGpos(b: Uint8Array, name = ""): boolean | null {
  const tables = fontTables(b);
  if (!tables) return null;
  const hasGpos = tables.some((t) => t.tag === "GPOS");
  if (hasGpos) return false;
  const thai = fontCoversThai(b, tables) ?? THAI_NAME.test(name);
  return thai;
}
