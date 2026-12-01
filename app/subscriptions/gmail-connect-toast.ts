/**
 * แจ้งเตือน "ยังไม่ได้เชื่อม Gmail" แบบมีปุ่มกดต่อได้ทันที — ใช้ร่วมกัน: แผงบิลในฟอร์ม + พาเนลบิลที่ยังขาด
 * [เชื่อม Gmail เลย] เปิดหน้า Google ในแท็บใหม่ (ฟอร์มไม่หาย) · [เปิดโปรไฟล์ Chrome] เปิดทะเบียนโปรไฟล์ ไฮไลต์บัญชีนี้
 * เชื่อมเสร็จ → แท็บเดิมขึ้น "เชื่อมแล้ว" เอง (ฟังจาก lib/gmail-connect-client)
 */
import type { ToastApi } from "@/components/toast";
import { extractEmail } from "@/lib/gmail-search";
import { onGmailConnected, startGmailConnect } from "@/lib/gmail-connect-client";

/** อีเมลที่ใช้เชื่อม (ช่องอีเมลที่พิมพ์ปนคำอื่นก็อ่านได้) */
export const gmailOf = (accountEmail: string | null | undefined) => extractEmail(accountEmail) ?? (accountEmail ?? "").trim();

/** กดเชื่อม Gmail ของอีเมลนี้ (เรียกตรงจากการกดปุ่มเท่านั้น) + แจ้งผลเมื่อเชื่อมเสร็จในแท็บใหม่ */
export function connectGmailWithToast(toast: ToastApi, email: string) {
  void startGmailConnect(email).then(({ error, newTab }) => {
    if (error) { toast.error(error); return; }
    if (!newTab) return; // พาทั้งหน้าไปแล้ว
    toast.info(`เปิดหน้า Google ในแท็บใหม่แล้ว — เลือกบัญชี ${email} แล้วกด "อนุญาต"`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = onGmailConnected((done) => {
      toast.success(`เชื่อม Gmail ของ ${done || email} แล้ว — ดึงบิลจากเมลได้เลย`);
      off();
      if (timer) clearTimeout(timer);
    });
    timer = setTimeout(off, 20 * 60_000); // เลิกรอหลัง 20 นาที
  });
}

/** แจ้งเตือนยังไม่ได้เชื่อม Gmail + ปุ่มเชื่อมเลย (+ ปุ่มเปิดโปรไฟล์ Chrome ถ้าหน้านั้นเปิดได้) */
export function warnGmailNotConnected(toast: ToastApi, accountEmail: string | null | undefined, opts: { onOpenProfiles?: (email: string) => void } = {}) {
  const email = gmailOf(accountEmail);
  const open = opts.onOpenProfiles;
  toast.action(
    `ยังไม่ได้เชื่อม Gmail ของ ${email} เลยดึงบิลจากเมลไม่ได้`,
    "เชื่อม Gmail เลย",
    () => connectGmailWithToast(toast, email),
    { variant: "warning", ms: 15_000, more: open ? [{ label: "เปิดโปรไฟล์ Chrome", onClick: () => open(email) }] : undefined },
  );
}
