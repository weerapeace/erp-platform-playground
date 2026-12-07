// ============================================================
// 🛡️ กติกาให้ AI โพสต์จริง (สเปกโพสต์ทุกแพลตฟอร์ม รอบ 1 · เจ้าของตัดสิน 2026-12-07 ข้อ ก.)
//  ค่าเริ่มต้น = ผู้ใช้ต้องพิมพ์ "ยืนยันโพสต์" เอง · ตั้งรายแบรนด์ × แพลตฟอร์มได้ที่ /admin/platform-accounts:
//    confirm = พิมพ์ยืนยันก่อน (ค่าเริ่มต้น) · auto = ตกลงในแชตแล้วโพสต์ได้เลย · off = AI ส่งลิงก์หน้ายืนยันอย่างเดียว
//  คนไม่มีสิทธิ์ "อนุมัติงาน" (tasks.approve) → ไม่โพสต์เอง แต่ส่งคำขอเข้ากระดิ่งหัวหน้าให้กดอนุมัติในเว็บ (ข้อเสนอ 1)
//  ไฟล์นี้ pure (ใช้ได้ทั้งหน้าเว็บ + เซิร์ฟเวอร์) · เก็บค่าใน ui_config คีย์ POST_POLICY_KEY
// ============================================================

export const POST_POLICY_KEY = "social_post_policy";
export const CONFIRM_PHRASE = "ยืนยันโพสต์";

export type PostPolicyMode = "confirm" | "auto" | "off";
export const POST_POLICY_MODES: PostPolicyMode[] = ["confirm", "auto", "off"];
export const POST_POLICY_LABEL: Record<PostPolicyMode, { th: string; en: string; hint: string }> = {
  confirm: { th: "พิมพ์ยืนยันก่อน", en: "Type to confirm", hint: "ผู้ใช้ต้องพิมพ์ “ยืนยันโพสต์” ในแชตก่อน AI โพสต์" },
  auto: { th: "โพสต์ได้เลย", en: "Post after a yes", hint: "ผู้ใช้ตอบตกลงในแชต แล้ว AI โพสต์ได้ทันที" },
  off: { th: "ห้าม AI โพสต์", en: "AI can't post", hint: "AI ส่งลิงก์หน้ายืนยันให้กดโพสต์เองในเว็บเท่านั้น" },
};

/** brands[brandId][platform] = โหมด · ไม่ได้ตั้ง = def */
export type PostPolicy = { def: PostPolicyMode; brands: Record<string, Record<string, PostPolicyMode>> };
export const DEFAULT_POST_POLICY: PostPolicy = { def: "confirm", brands: {} };

const isMode = (v: unknown): v is PostPolicyMode => typeof v === "string" && (POST_POLICY_MODES as string[]).includes(v);

export function normalizePostPolicy(raw: unknown): PostPolicy {
  const r = (raw && typeof raw === "object" ? raw : {}) as { def?: unknown; brands?: unknown };
  const brands: PostPolicy["brands"] = {};
  if (r.brands && typeof r.brands === "object") {
    for (const [bid, v] of Object.entries(r.brands as Record<string, unknown>)) {
      if (!bid || !v || typeof v !== "object") continue;
      const per: Record<string, PostPolicyMode> = {};
      for (const [p, m] of Object.entries(v as Record<string, unknown>)) if (/^[a-z_]{2,30}$/.test(p) && isMode(m)) per[p] = m;
      if (Object.keys(per).length) brands[bid] = per;
    }
  }
  return { def: isMode(r.def) ? r.def : "confirm", brands };
}

export function policyFor(policy: PostPolicy, brandId: string | null | undefined, platform: string): PostPolicyMode {
  return (brandId && policy.brands[brandId]?.[platform]) || policy.def;
}

/** ตรวจคำยืนยันที่ผู้ใช้พิมพ์ (ช่องว่าง/ตัวพิมพ์ไม่สำคัญ) */
export function phraseOk(v: unknown): boolean {
  if (typeof v !== "string") return false;
  const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
  return norm(v) === norm(CONFIRM_PHRASE) || norm(v) === "confirmpost";
}

export type PublishDecision =
  | { kind: "preview" }               // ยังไม่ส่ง confirm → แสดงตัวอย่างก่อน
  | { kind: "post" }                  // โพสต์/ตั้งคิวจริง
  | { kind: "need_phrase" }           // ต้องให้ผู้ใช้พิมพ์ "ยืนยันโพสต์"
  | { kind: "off"; platforms: string[] } // แบรนด์นี้ห้าม AI โพสต์ → ส่งลิงก์หน้ายืนยัน
  | { kind: "request" };              // ไม่มีสิทธิ์อนุมัติ → ส่งคำขอให้หัวหน้า

/** ตัดสินว่าคำสั่งโพสต์ครั้งนี้ทำอะไรได้ · modes = โหมดของแต่ละแพลตฟอร์มที่จะโพสต์ */
export function decidePublish(i: { modes: Record<string, PostPolicyMode>; canApprove: boolean; confirm: boolean; phrase?: unknown }): PublishDecision {
  const off = Object.entries(i.modes).filter(([, m]) => m === "off").map(([p]) => p);
  if (off.length) return { kind: "off", platforms: off };
  if (!i.confirm) return { kind: "preview" };
  if (!i.canApprove) return { kind: "request" };
  const needPhrase = Object.values(i.modes).some((m) => m === "confirm");
  if (needPhrase && !phraseOk(i.phrase)) return { kind: "need_phrase" };
  return { kind: "post" };
}
