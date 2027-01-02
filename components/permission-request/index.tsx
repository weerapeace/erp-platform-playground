"use client";

/**
 * 🔑 ปุ่มขอสิทธิ์ — ของกลาง (เจ้าของสั่ง 2026-12-17 · กติกา/ตัวช่วยล้วน: lib/permission-request · API /api/permission-requests)
 *
 *   <RequestPermissionButton permissionKey="ai.caption" />   ปุ่ม + ช่องเหตุผล (ไม่บังคับ) · ไม่ส่ง key = เซิร์ฟเวอร์หาเองจากเมนูของหน้านี้
 *   <PermissionRequestListener />                            วางครั้งเดียวใน app/layout — apiFetch เจอข้อความ "ไม่มีสิทธิ์ (x.y)"
 *                                                            → แจ้งมุมจอพร้อมปุ่ม "ขอสิทธิ์" ให้เองทุกหน้า (ไม่ต้องแก้ทีละหน้า)
 *   กล่อง AccessDenied กลาง (components/auth) ใส่ปุ่มนี้ให้แล้ว
 *
 * ใช้เมื่อ: ผู้ใช้เจอว่าไม่มีสิทธิ์ และสิทธิ์นั้นอยู่ในทะเบียน erp_permissions
 * ห้ามใช้เมื่อ: "ใครใช้ได้" ของศูนย์ AI ที่เสียเงิน (อีกระบบ) · หน้าสาธารณะที่ยังไม่ล็อกอิน
 * กันกดซ้ำ: คำขอเดิมที่ยังรอ เซิร์ฟเวอร์ไม่ส่งซ้ำ · ฝั่งจอเด้งแจ้งมุมจอครั้งเดียวต่อสิทธิ์ต่อการเปิดหน้า
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { useAuthOptional } from "@/components/auth";
import { Icon } from "@/components/icon";
import { PERMISSION_NEEDED_EVENT, type PermissionAskResult, type PermissionNeededDetail } from "@/lib/permission-request";
import { tr } from "@/lib/lang";

const currentPage = (): string => (typeof location !== "undefined" ? location.pathname + location.search : "");

/** ส่งคำขอสิทธิ์ (ใช้ได้ทุกที่ในจอ) */
export async function askPermission(opts: { permissionKey?: string | null; reason?: string; pageUrl?: string }): Promise<PermissionAskResult> {
  try {
    const r = await apiFetch("/api/permission-requests", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ permission_key: opts.permissionKey ?? null, reason: opts.reason ?? null, page_url: opts.pageUrl ?? currentPage() }),
    });
    const j = await r.json().catch(() => null) as { state?: unknown; error?: unknown } | null;
    if (j && typeof j.state === "string") return j as PermissionAskResult;
    return { ok: false, state: "unknown", error: typeof j?.error === "string" && j.error ? j.error : tr("ส่งคำขอไม่สำเร็จ ลองใหม่อีกครั้ง", "Could not send the request. Please try again") };
  } catch {
    return { ok: false, state: "unknown", error: tr("ส่งคำขอไม่สำเร็จ ลองใหม่อีกครั้ง", "Could not send the request. Please try again") };
  }
}

/** ข้อความผลการขอ 2 ภาษา */
export function askResultText(res: PermissionAskResult, t: (th: string, en: string) => string): string {
  if (!res.ok) return t(res.error, "Couldn't find which permission is needed — please contact an admin directly");
  const name = res.permission_label || res.permission_key;
  return res.state === "sent" ? t(`ส่งคำขอสิทธิ์ "${name}" แล้ว รอผู้ดูแลตอบ (จะแจ้งเตือนเมื่อตอบ)`, `Request for "${name}" sent — you'll be notified when an admin replies`)
    : res.state === "duplicate" ? t(`ขอสิทธิ์ "${name}" ไว้แล้ว กำลังรอผู้ดูแลตอบ`, `You already asked for "${name}" — waiting for an admin`)
    : t(`คุณมีสิทธิ์ "${name}" แล้ว — ลองรีเฟรชหน้า ถ้ายังไม่ได้ แจ้งผู้ดูแลว่าหน้านี้ต้องใช้สิทธิ์อื่น`, `You already have "${name}" — refresh the page; if it still fails, tell an admin this page needs another permission`);
}

/** ปุ่มขอสิทธิ์ + ช่องเหตุผล (ไม่บังคับ) */
export function RequestPermissionButton({ permissionKey, compact = false, className = "" }: { permissionKey?: string | null; compact?: boolean; className?: string }) {
  const t = useT();
  const auth = useAuthOptional();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<PermissionAskResult | null>(null);
  if (!auth?.user) return null;   // ยังไม่ล็อกอิน = ขอไม่ได้

  const send = async () => {
    if (busy) return;
    setBusy(true);
    setRes(await askPermission({ permissionKey, reason }));
    setBusy(false);
  };

  if (res) {
    const good = res.ok;
    return (
      <p className={`flex items-start gap-1.5 text-xs ${good ? "text-emerald-700" : "text-slate-600"} ${className}`}>
        <Icon value={good ? (res.state === "already" ? "i:check" : "i:clock") : "i:info-circle"} />
        <span>{askResultText(res, t)}</span>
      </p>
    );
  }
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {!compact && (
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void send(); } }}
          placeholder={t("เหตุผล (ไม่บังคับ) เช่น ใช้ทำรายละเอียดสินค้า", "Reason (optional), e.g. writing product details")}
          className="h-8 min-w-[12rem] flex-1 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700" />
      )}
      <button type="button" onClick={() => void send()} disabled={busy}
        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60">
        <Icon value="i:hand-stop" /> {busy ? t("กำลังส่ง…", "Sending…") : t("ขอสิทธิ์", "Request access")}
      </button>
    </div>
  );
}

/** ตัวฟังกลาง: apiFetch เจอ "ไม่มีสิทธิ์ (x.y)" → แจ้งมุมจอพร้อมปุ่ม "ขอสิทธิ์" · วางครั้งเดียวใน app/layout */
export function PermissionRequestListener() {
  const t = useT();
  const toast = useToast();
  const auth = useAuthOptional();
  const seen = useRef(new Set<string>());
  const userId = auth?.user?.id ?? null;

  const onNeed = useCallback((key: string) => {
    if (!userId || seen.current.has(key)) return;
    seen.current.add(key);
    toast.action(
      t(`คุณยังไม่มีสิทธิ์ใช้ส่วนนี้ (${key}) — ขอสิทธิ์จากผู้ดูแลได้เลย`, `You don't have access to this (${key}) — you can ask an admin`),
      t("ขอสิทธิ์", "Request access"),
      () => { void askPermission({ permissionKey: key }).then((r) => (r.ok ? toast.success(askResultText(r, t)) : toast.warning(askResultText(r, t)))); },
      { variant: "warning", ms: 15000 },
    );
  }, [userId, toast, t]);

  useEffect(() => {
    const h = (e: Event) => { const d = (e as CustomEvent<PermissionNeededDetail>).detail; if (d?.key) onNeed(d.key); };
    window.addEventListener(PERMISSION_NEEDED_EVENT, h);
    return () => window.removeEventListener(PERMISSION_NEEDED_EVENT, h);
  }, [onNeed]);
  useEffect(() => { seen.current.clear(); }, [userId]);
  return null;
}
