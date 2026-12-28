"use client";

import { supabaseBrowser } from "./supabase-browser";
import { markDirty } from "./refresh-bus";
import { editContextHeaders } from "./edit-context";
import { applyTemplatePreview } from "./report-template-preview";
import { PERMISSION_NEEDED_EVENT, extractPermissionKey, isPermissionKey, looksLikePermissionDenied, type PermissionNeededDetail } from "./permission-request";

/**
 * fetch wrapper ที่แนบ access_token ของ user ปัจจุบันอัตโนมัติ
 * → ให้ API route ส่ง token ต่อไป Supabase (auth.uid ทำงาน + erp_can ตรวจสิทธิ์)
 *
 * ใช้แทน fetch() สำหรับทุก call ที่ต้องการตัวตน (create/update/delete)
 */
/**
 * ทำคำค้นให้ปลอดภัยกับ URL query ของ Cloudflare/OpenNext
 * worker ตัด query string ที่ตัว "#" (มองเป็น fragment) → คำค้นหลัง "#" หาย + param ถัดไปหาย
 * แทน "#" ด้วยช่องว่าง (ตัวค้นหา tokenize/normalize มองเป็นตัวคั่นอยู่แล้ว ผลลัพธ์เหมือนเดิม)
 */
export const safeSearch = (s: string): string => s.replace(/#/g, " ").replace(/\s+/g, " ").trim();

/** อ่านข้อความ "ไม่มีสิทธิ์" เบื้องหลัง (ไม่ขวางคำตอบ) → ยิงเหตุการณ์ให้ PermissionRequestListener */
function notePermissionDenied(res: Response, status: number): void {
  if (typeof window === "undefined") return;
  void res.json().then((j: unknown) => {
    const o = (j && typeof j === "object" ? j : {}) as { error?: unknown; message?: unknown; need_permission?: unknown };
    const text = typeof o.error === "string" ? o.error : typeof o.message === "string" ? o.message : "";
    const key = isPermissionKey(o.need_permission) ? o.need_permission : looksLikePermissionDenied(status, text) ? extractPermissionKey(text) : null;
    if (key) window.dispatchEvent(new CustomEvent<PermissionNeededDetail>(PERMISSION_NEEDED_EVENT, { detail: { key, message: text } }));
  }, () => undefined);
}

/**
 * ด่านกลางของคำขอ (ปิดอยู่เสมอ ยกเว้นหน้าที่อยู่ในโหมดทดลอง — docs/content-trial.md)
 * ตั้งแล้วทุก apiFetch ในหน้านั้นผ่าน fn ก่อน · fn ตัดสินเองว่าจะตอบผลจำลอง หรือเรียก send() ส่งของจริง
 */
export type ApiSend = (input: string, init?: RequestInit) => Promise<Response>;
export type ApiInterceptor = (input: string, init: RequestInit, send: ApiSend) => Promise<Response>;
let interceptor: ApiInterceptor | null = null;
export function setApiInterceptor(fn: ApiInterceptor | null): void { interceptor = fn; }

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  return interceptor ? interceptor(input, init, sendApi) : sendApi(input, init);
}

async function sendApi(input: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabaseBrowser.auth.getSession();
  const token = data.session?.access_token;
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  // 🔁 แก้สินค้าจากในงาน → แนบเลขงาน ให้ server จดเวอร์ชันพร้อมงานที่เป็นต้นเหตุ (lib/edit-context)
  for (const [k, v] of Object.entries(editContextHeaders())) if (!headers.has(k)) headers.set(k, v);
  // กันทั้งระบบ: Cloudflare/OpenNext ตัด query string ที่ตัว "#" (มองเป็น fragment) → param หลัง "#" หาย
  // แทน %23 (=#) ในส่วน query ด้วย %20 (ช่องว่าง) ทุก request — ไม่มี param ไหนต้องการ "#" จริง
  const qi = input.indexOf("?");
  if (qi >= 0) input = input.slice(0, qi) + input.slice(qi).replace(/%23/gi, "%20");
  const res = await fetch(input, { ...init, headers });
  // ของกลาง refresh-bus: บันทึก/ลบสำเร็จ → จำไว้ว่า "มีการแก้" แล้วค่อยรีเฟรชหน้าเบื้องหลังตอนปิด Popup/Drawer
  const method = (init.method ?? "GET").toUpperCase();
  if (res.ok && method !== "GET" && method !== "HEAD") markDirty();
  // 🔑 ของกลาง ขอสิทธิ์: ล็อกอินอยู่แต่ได้ "ไม่มีสิทธิ์ (x.y)" → แจ้งมุมจอพร้อมปุ่มขอสิทธิ์ (components/permission-request · lib/permission-request)
  if (token && (res.status === 401 || res.status === 403) && !input.includes("/api/permission-requests")) notePermissionDenied(res.clone(), res.status);
  // 👁️ หน้าพิมพ์ที่ถูกเปิดใน iframe ของหน้าออกแบบแม่แบบ → ใช้แม่แบบที่กำลังแก้ (lib/report-template-preview) · ปกติไม่มีผล
  if (method === "GET" && input.includes("/api/admin/report-templates")) return applyTemplatePreview(input, method, res);
  return res;
}
