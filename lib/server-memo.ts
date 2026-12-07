/**
 * จำผลลัพธ์ฝั่ง server ไว้สั้น ๆ ในเครื่อง (ของกลาง) — สำหรับข้อมูลที่ "เปลี่ยนไม่บ่อย แต่ถูกถามซ้ำรัว ๆ"
 *
 * ทำไมมี: รอบตรวจกลางคืน (cron platform-readiness / platform-drift) ตรวจสินค้าเป็นพันตัว × 4 ร้าน
 *   แต่ละตัวถามรหัสแพลตฟอร์ม / ชื่อแบรนด์ / ขนาดกล่อง / หมวดกลาง / ค่าตั้งร้าน "ตัวเดิม" ซ้ำทุกครั้ง
 *   ตรวจ 2026-12-07: ~750,000 คำถามต่อคืน (ช่วงตี 0–5) แย่งช่องต่อฐานข้อมูลกับคนใช้งานจริง
 *
 * กติกา:
 *   - key เดียวกันภายใน ttlMs = คืนค่าที่จำไว้ (ไม่ถามฐานข้อมูล)
 *   - ถามซ้อนพร้อมกันด้วย key เดียวกัน = ยิงจริงครั้งเดียว (4 ร้านตรวจสินค้าตัวเดียวกันพร้อมกัน → ถามครั้งเดียว)
 *   - พัง (throw / error) = ไม่จำ ครั้งหน้าถามใหม่
 *   - จำในเครื่องที่รันอยู่เท่านั้น (เครื่อง serverless แต่ละตัวแยกกัน) · ค่าที่ได้เป็นของใช้ร่วม ห้ามแก้ในที่ (อยากแก้ = คัดลอกก่อน)
 *
 * ห้ามใช้กับ: ยอดเงิน · สต็อก · สิทธิ์ผู้ใช้ · กุญแจ/โทเคนร้าน · อะไรที่ผู้ใช้เพิ่งแก้แล้วต้องเห็นทันทีในคำขอถัดไป
 *   (ค่าตั้งที่ผู้ใช้แก้ได้ ให้ใช้ ttl สั้น เช่น 60 วิ)
 */

const store = new Map<string, { at: number; ttl: number; val: Promise<unknown> }>();
const MAX_KEYS = 3000;

function prune(now: number): void {
  for (const [k, v] of store) if (now - v.at >= v.ttl) store.delete(k);
  // ยังเกิน = ทิ้งตัวเก่าสุดก่อน (Map เรียงตามลำดับที่ใส่)
  for (const k of store.keys()) { if (store.size <= MAX_KEYS) break; store.delete(k); }
}

/** จำผลของ fn ตาม key ไว้ ttlMs · fn throw = ไม่จำ */
export function memoTtl<T>(key: string, ttlMs: number, fn: () => PromiseLike<T> | T): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && now - hit.at < hit.ttl) return hit.val as Promise<T>;
  const val = Promise.resolve().then(fn);
  store.set(key, { at: now, ttl: ttlMs, val });
  val.catch(() => { if (store.get(key)?.val === val) store.delete(key); });
  if (store.size > MAX_KEYS) prune(now);
  return val;
}

/**
 * แบบคำถาม Supabase — คืนหน้าตา { data, error } เหมือนเดิม (ใส่แทนที่เดิมได้เลย)
 * จำเฉพาะตอนสำเร็จ · error = ส่ง error กลับเหมือนเดิมและไม่จำ
 */
export function memoQuery<T>(key: string, ttlMs: number, run: () => PromiseLike<{ data: T | null; error: unknown }>): Promise<{ data: T | null; error: unknown }> {
  return memoTtl(key, ttlMs, async () => {
    const r = await run();
    if (r.error) throw r.error;
    return r.data;
  }).then((data) => ({ data, error: null }), (error: unknown) => ({ data: null, error }));
}

/** ลืมค่าที่ขึ้นต้นด้วย prefix (เช่น หลังบันทึกค่าตั้ง อยากให้คำขอถัดไปในเครื่องนี้เห็นค่าใหม่ทันที) */
export function memoForget(prefix: string): void {
  for (const k of [...store.keys()]) if (k.startsWith(prefix)) store.delete(k);
}
