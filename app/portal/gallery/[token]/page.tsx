"use client";
// ============================================================
// isgtrading.com/portal/gallery/<token> — ลิงก์อัลบั้มตัวอย่างที่พนักงานส่งให้ลูกค้า (สร้างจากหน้า SAMPLE Images)
//   ไม่ต้องล็อกอิน · ใช้ได้จนพนักงานยกเลิก · ลูกค้ากดหัวใจ ตั้งชื่อรุ่น คุยงาน อนุมัติได้
//   หน้าตา = components/customer-gallery · API /api/sample-gallery · คู่มือ docs/sample-customer-gallery.md
// ============================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { useT } from "@/components/i18n";
import { ErrorState, LoadingState } from "@/components/state-views";
import type { CustomerGallery, GalleryDetail, GalleryReplyInput } from "@/lib/sample-gallery";

const CustomerGalleryView = dynamic(() => import("@/components/customer-gallery").then((m) => m.CustomerGalleryView), { ssr: false });

async function post<T>(body: Record<string, unknown>, fallback: string): Promise<T> {
  const r = await fetch("/api/sample-gallery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store" });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error || fallback);
  return j.data as T;
}

export default function CustomerGalleryPage() {
  const t = useT();
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<CustomerGallery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    post<CustomerGallery>({ token }, "โหลดไม่สำเร็จ กรุณาลองใหม่").then(setData).catch((e: Error) => setError(e.message));
  }, [token]);
  useEffect(() => { load(); }, [load]);
  const submit = useCallback(async (reply: GalleryReplyInput) => { await post({ token, reply }, "ส่งไม่สำเร็จ กรุณาลองใหม่"); }, [token]);
  const actions = useMemo(() => ({
    open: (card: string) => post<GalleryDetail>({ token, card }, "โหลดไม่สำเร็จ กรุณาลองใหม่"),
    act: <T,>(card: string, body: Record<string, unknown>) => post<T>({ token, card, ...body }, "ทำรายการไม่สำเร็จ กรุณาลองใหม่"),
  }), [token]);

  if (data) return <CustomerGalleryView data={data} storageKey={`sample-gallery:${token}`} onSubmit={submit} actions={actions} />;
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f3dfbd] p-6 text-[#12395b]">
      {error ? <ErrorState title={t("เปิดลิงก์นี้ไม่ได้", "Couldn't open this link")} hint={error} onRetry={load} /> : <LoadingState label={t("กำลังเปิดห้องตัวอย่าง…", "Opening the sample room…")} />}
    </main>
  );
}
