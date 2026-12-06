// ============================================================
// ภาษาฝั่งเซิร์ฟเวอร์ (ของกลาง · คู่กับ lib/lang) — API อ่านภาษาที่ผู้ใช้เลือกจากคุกกี้ erp-lang
//   const t = reqT(request); return NextResponse.json({ error: t("ไม่พบออเดอร์", "Order not found") })
//   ไม่มีคุกกี้ / อ่านไม่ได้ = ไทย (ค่าเริ่มต้นเดิม) · ไม่ผูก next/headers ใช้กับ Request ธรรมดาได้
// ============================================================
import type { Lang } from "@/lib/lang";

export function reqLang(req: Request | { headers: Headers }): Lang {
  const c = req.headers.get("cookie") ?? "";
  return /(?:^|;\s*)erp-lang=en(?:;|$)/.test(c) ? "en" : "th";
}

/** ตัวแปลตามภาษา — langT("en")("ไทย","English") = "English" */
export const langT = (lang: Lang) => (th: string, en: string): string => (lang === "en" ? en : th);

export const reqT = (req: Request | { headers: Headers }) => langT(reqLang(req));
