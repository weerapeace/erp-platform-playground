/**
 * 🎞 รวมภาพ WebP หลายใบเป็นไฟล์ภาพเคลื่อนไหวพื้นใส (เขียนตัวรวมเอง ไม่ใช้ไลบรารี · ตรรกะล้วน มีเทสต์)
 * แต่ละเฟรม = ไฟล์ .webp ที่เบราว์เซอร์สร้าง (canvas.toBlob) → ดึงเฉพาะเนื้อภาพ (ALPH/VP8/VP8L) มาเรียงต่อกัน
 */
const tag = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
const u32 = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
const le = (v: number, n: number) => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 255);
const chunk = (name: string, body: Uint8Array) => { const o = new Uint8Array(8 + body.length + (body.length & 1)); for (let i = 0; i < 4; i++) o[i] = name.charCodeAt(i); o.set(le(body.length, 4), 4); o.set(body, 8); return o; };
const join = (list: Uint8Array[]) => { const o = new Uint8Array(list.reduce((a, b) => a + b.length, 0)); let p = 0; for (const b of list) { o.set(b, p); p += b.length; } return o; };

/** เนื้อภาพของ .webp ใบเดียว (ตัดหัว VP8X ออก) */
export function webpImageChunks(file: Uint8Array): Uint8Array {
  if (tag(file, 0) !== "RIFF" || tag(file, 8) !== "WEBP") throw new Error("not webp");
  const keep: Uint8Array[] = [];
  for (let p = 12; p + 8 <= file.length; ) { const n = tag(file, p), size = u32(file, p + 4), end = p + 8 + size + (size & 1); if (n === "ALPH" || n === "VP8 " || n === "VP8L") keep.push(chunk(n, file.subarray(p + 8, p + 8 + size))); p = end; }
  if (!keep.length) throw new Error("empty webp");
  return join(keep);
}
/** frames = ไฟล์ .webp ขนาดเท่ากันทุกใบ · ms = เวลาต่อเฟรม · วนไม่รู้จบ */
export function animatedWebp(frames: Uint8Array[], w: number, h: number, ms: number): Uint8Array {
  const body: Uint8Array[] = [
    chunk("VP8X", new Uint8Array([0x12, 0, 0, 0, ...le(w - 1, 3), ...le(h - 1, 3)])),
    chunk("ANIM", new Uint8Array([0, 0, 0, 0, 0, 0])),
    // 0x02 = ไม่ผสมกับเฟรมก่อน (วาดทับทั้งใบ) → พื้นใสไม่ทิ้งเงา
    ...frames.map((f) => chunk("ANMF", join([new Uint8Array([...le(0, 3), ...le(0, 3), ...le(w - 1, 3), ...le(h - 1, 3), ...le(Math.round(ms), 3), 0x02]), webpImageChunks(f)]))),
  ];
  const all = join(body), head = new Uint8Array([82, 73, 70, 70, ...le(all.length + 4, 4), 87, 69, 66, 80]);
  return join([head, all]);
}
