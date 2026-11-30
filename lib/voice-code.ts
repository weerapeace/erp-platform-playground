/**
 * 🎙 ฟังรหัสจากเสียง (pure · เทสต์ได้) — สั่งงานด้วยเสียงผ่านแอป Claude (เจ้าของเลือก 2026-11-30 ข้อ 2)
 *   เสียงพูด → ตัวหนังสือ มักได้รหัสเป็นคำอ่าน เช่น "ทีทีเอ็มศูนย์ศูนย์สี่" / "T T M zero zero four" / "ทีที เอ็ม 004"
 *   spokenToCode  = แปลงคำอ่านตัวอักษร/ตัวเลขไทย-อังกฤษ เป็นรหัส (TTM004) · ไม่ใช่คำอ่าน = คืนตามเดิมแบบตัดช่องว่าง
 *   codeDistance  = ความต่างของรหัส 2 ตัว (Levenshtein) — ใช้หา "รหัสที่ใกล้เคียง" ให้ผู้ใช้เลือก
 * ใช้ที่: lib/parent-sku-search-server (ค้นสินค้า) · lib/mcp/* (หางาน CT- / ใบงาน DS-)
 */

/** คำอ่านตัวอักษรอังกฤษแบบไทย + คำอ่านตัวเลขไทย/อังกฤษ (ยาวก่อน — "เอ็ม" ต้องจับก่อน "เอ") */
const SPOKEN: [string, string][] = ([
  ["ดับเบิลยู", "W"], ["ดับบลิว", "W"], ["ดับเบิ้ลยู", "W"], ["เอ็กซ์", "X"], ["เอ็กซ", "X"], ["เอ็ม", "M"], ["เอ็น", "N"], ["เอฟ", "F"], ["เอช", "H"], ["เอส", "S"], ["เอ", "A"],
  ["บี", "B"], ["ซี", "C"], ["ดี", "D"], ["อี", "E"], ["จี", "G"], ["ไอ", "I"], ["เจ", "J"], ["เค", "K"], ["แอล", "L"], ["โอ", "O"], ["พี", "P"], ["คิว", "Q"],
  ["อาร์", "R"], ["อา", "R"], ["ที", "T"], ["ยู", "U"], ["วี", "V"], ["วาย", "Y"], ["แซด", "Z"], ["เซด", "Z"],
  ["ศูนย์", "0"], ["หนึ่ง", "1"], ["เอ็ด", "1"], ["สอง", "2"], ["สาม", "3"], ["สี่", "4"], ["ห้า", "5"], ["หก", "6"], ["เจ็ด", "7"], ["แปด", "8"], ["เก้า", "9"],
  ["ขีด", "-"], ["ลบ", "-"], ["dash", "-"], ["hyphen", "-"],
  ["zero", "0"], ["oh", "0"], ["one", "1"], ["two", "2"], ["three", "3"], ["four", "4"], ["five", "5"], ["six", "6"], ["seven", "7"], ["eight", "8"], ["nine", "9"],
] as [string, string][]).sort((a, b) => b[0].length - a[0].length);

const THAI_DIGITS: Record<string, string> = { "๐": "0", "๑": "1", "๒": "2", "๓": "3", "๔": "4", "๕": "5", "๖": "6", "๗": "7", "๘": "8", "๙": "9" };

/** มีคำอ่านอยู่ในข้อความไหม (ไทย หรือคำอ่านตัวเลขอังกฤษ) */
export function looksSpoken(text: string): boolean {
  const t = text.toLowerCase();
  return /[฀-๿]/.test(t) || /\b(zero|oh|one|two|three|four|five|six|seven|eight|nine|dash|hyphen)\b/.test(t);
}

/**
 * แปลงคำอ่านเป็นรหัส — ทีละช่วง: คำอ่านที่รู้จัก → ตัวอักษร/ตัวเลข · ตัวอักษร/ตัวเลขละติน → คงไว้ · อื่น ๆ (เว้นวรรค ฯลฯ) → ตัดทิ้ง
 * คืน null ถ้ามีคำไทยที่ไม่ใช่คำอ่าน (เช่น "กระเป๋า") — แปลว่าเป็นชื่อสินค้า ไม่ใช่รหัส
 */
export function spokenToCode(text: string): string | null {
  let s = text.trim().replace(/[๐-๙]/g, (d) => THAI_DIGITS[d] ?? d);
  if (!s) return null;
  let out = "";
  const low = s.toLowerCase();
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s|[.,_/]/.test(ch)) { i++; continue; }
    const hit = SPOKEN.find(([w]) => low.startsWith(w, i));
    // คำอ่านอังกฤษต้องเป็นคำเต็ม (กัน "one" ใน "phone")
    if (hit && (!/^[a-z]/.test(hit[0]) || !/[a-z]/i.test(s[i + hit[0].length] ?? ""))) { out += hit[1]; i += hit[0].length; continue; }
    if (/[A-Za-z0-9-]/.test(ch)) {
      // คำละตินยาว (ไม่ใช่รหัส เช่น "wallet") → ไม่ใช่รหัส
      const m = /^[A-Za-z]+/.exec(s.slice(i));
      if (m && m[0].length > 4 && !/\d/.test(s.slice(i, i + m[0].length + 1))) return null;
      out += ch.toUpperCase(); i++; continue;
    }
    if (/[฀-๿]/.test(ch)) return null;   // คำไทยที่ไม่ใช่คำอ่าน
    i++;
  }
  out = out.replace(/-+/g, "-").replace(/^-|-$/g, "");
  return out.length >= 2 ? out : null;
}

/** Levenshtein (ไม่สนตัวพิมพ์) — รหัสสั้น ใช้ตารางธรรมดาพอ */
export function codeDistance(a: string, b: string): number {
  const x = a.toUpperCase(), y = b.toUpperCase();
  const dp = Array.from({ length: x.length + 1 }, (_, i) => [i, ...Array(y.length).fill(0)] as number[]);
  for (let j = 1; j <= y.length; j++) dp[0][j] = j;
  for (let i = 1; i <= x.length; i++)
    for (let j = 1; j <= y.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
  return dp[x.length][y.length];
}

/** รหัสที่ใกล้เคียงที่สุด (ต่างไม่เกิน maxDist) เรียงใกล้สุดก่อน */
export function nearestCodes(heard: string, codes: string[], max = 3, maxDist = 2): string[] {
  const h = heard.toUpperCase();
  return [...new Set(codes)]
    .map((c) => ({ c, d: codeDistance(h, c) }))
    .filter((x) => x.d <= maxDist)
    .sort((a, b) => a.d - b.d || a.c.localeCompare(b.c))
    .slice(0, max).map((x) => x.c);
}

/**
 * รหัสเอกสารที่พูดแบบไม่มีขีด → ใส่ขีดตามรูปแบบจริง (งาน CT-YYYYMM-NNNN · ใบงานออกแบบ DS-YYYY-NNNN)
 * รับได้ทั้งพิมพ์และคำอ่าน · ไม่ตรงรูปแบบ = คืนตามที่แปลงได้
 */
export function docCodeFromSpeech(text: string): string {
  const raw = text.trim();
  const c = (looksSpoken(raw) ? spokenToCode(raw) : raw.toUpperCase().replace(/\s+/g, "")) ?? raw;
  const flat = c.replace(/-/g, "");
  let m = /^CT(\d{6})(\d{3,4})$/.exec(flat);
  if (m) return `CT-${m[1]}-${m[2].padStart(4, "0")}`;
  m = /^DS(\d{4})(\d{3,4})$/.exec(flat);
  if (m) return `DS-${m[1]}-${m[2].padStart(4, "0")}`;
  return c;
}
