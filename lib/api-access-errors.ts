/**
 * 🔒 ของกลาง (pure) — แปลง error จากฐานข้อมูลที่ "เกี่ยวกับการล็อกอิน/สิทธิ์" เป็นข้อความภาษาคน
 *
 * ปัญหาที่แก้ (audit 2026-12-07): เส้นเก่าที่เรียก RPC ด้วยตัวตนผู้ใช้ (ใบสั่งซื้อ/ใบสั่งขาย/ใบเสนอราคา/ใบวางบิล/ใบส่งของ/
 *   รายชื่อผู้ใช้) ส่ง error ดิบกลับ เช่น "permission denied for function erp_playground_po_list" (500)
 *   → คนนอกเห็นชื่อฟังก์ชันภายใน · ผู้ใช้เห็นข้อความที่อ่านไม่รู้เรื่อง
 *
 * ใช้คู่ `rpcAccessDenied()` / `requireSignedIn()` ใน lib/api-auth.ts
 * error อื่นที่ไม่ใช่เรื่องสิทธิ์ (เช่นข้อความแจ้งเตือนที่ฟังก์ชันตั้งใจส่ง) → คืน null ให้ route จัดการแบบเดิม
 */

export type DbErrorLike = { code?: string | null; message?: string | null } | null | undefined;
export type AccessProblem = "login" | "denied";

export const ACCESS_TEXT: Record<AccessProblem, string> = {
  login: "ต้องเข้าสู่ระบบก่อน (หรือการเข้าสู่ระบบหมดอายุ — ลองรีเฟรชหน้า)",
  denied: "คุณไม่มีสิทธิ์ทำรายการนี้",
};

/** error นี้เป็นเรื่องล็อกอิน/สิทธิ์ไหม — login = ไม่มี/บัตรผ่านเสีย · denied = ล็อกอินแล้วแต่ไม่มีสิทธิ์ */
export function classifyAccessError(error: DbErrorLike): AccessProblem | null {
  if (!error) return null;
  const code = String(error.code ?? "");
  const msg = String(error.message ?? "");
  // PostgREST: PGRST301 บัตรผ่านเสีย/หมดอายุ · PGRST302 ไม่ให้เข้าแบบไม่ล็อกอิน · PGRST303 JWT claims ไม่ถูก
  if (/^PGRST30[123]$/.test(code) || /\bJWT\b|jwt expired|invalid token|anonymous access/i.test(msg)) return "login";
  // Postgres 42501 = insufficient_privilege (เช่น permission denied for function/table/schema)
  if (code === "42501" || /permission denied for (function|table|relation|schema|sequence|view)/i.test(msg)) return "denied";
  return null;
}
