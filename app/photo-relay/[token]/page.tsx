"use client";

/**
 * หน้ามือถือ: ถ่ายรูปแล้วส่งไปจอ PC (สแกน QR จากป๊อป "ถ่ายจากมือถือ" · components/photo-capture/phone-relay)
 *   หน้าเบา เต็มจอ ไม่ผูก PlaygroundShell (แบบเดียวกับ /s/[code]) · ต้องล็อกอิน (ไม่ได้ล็อกอิน → พาไปหน้าเข้าสู่ระบบแล้วกลับมา)
 *   ถ่าย/เลือกรูป → ถาดตรวจรูปกลาง (ครอป/ดัดให้ตรง) → ย่อ ≤ 2600 px → POST /api/photo-relay
 */
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { PhotoCapture } from "@/components/photo-capture";
import { prepareResizedImage } from "@/components/image-attach";
import { Icon } from "@/components/icon";

export default function PhotoRelayPage() {
  const params = useParams();
  const router = useRouter();
  const token = String(params?.token ?? "");
  const valid = /^[a-z0-9]{24,64}$/.test(token);
  const [sent, setSent] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const upload = async (files: File[]) => {
    setBusy(true); setErr("");
    try {
      for (const f of files) {
        // เพดานคำขอ ~4 MB → รูปที่ยังใหญ่ย่อเพิ่มอีกรอบ
        let file = f;
        if (file.size > 3.5 * 1024 * 1024) { try { file = await prepareResizedImage(file, 1800); } catch { /* ส่งตัวเดิม */ } }
        const fd = new FormData();
        fd.append("token", token); fd.append("file", file, file.name || "phone.jpg");
        const res = await apiFetch("/api/photo-relay", { method: "POST", body: fd });
        if (res.status === 401) { router.replace(`/login?next=${encodeURIComponent(`/photo-relay/${token}`)}`); return; }
        const j = await res.json().catch(() => ({}));
        if (!res.ok || j.error) { setErr(j.error ?? "ส่งรูปไม่สำเร็จ ลองใหม่อีกครั้ง"); return; }
        setSent((n) => n + 1);
      }
    } catch { setErr("ส่งรูปไม่สำเร็จ — เช็กอินเทอร์เน็ตแล้วลองใหม่"); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center">
      <div className="text-lg font-bold text-slate-800">ถ่ายรูปส่งไปจอ PC</div>
      {!valid ? (
        <div className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">ลิงก์ไม่ถูกต้อง — สแกน QR ใหม่จากจอ PC</div>
      ) : (
        <>
          <p className="max-w-xs text-sm text-slate-500">ถ่ายรูปแพทเทิร์นให้ตรงจากด้านบน กดส่ง แล้วรูปจะเด้งไปที่จอ PC เอง (เปิดหน้าต่าง QR บน PC ค้างไว้)</p>
          <PhotoCapture onFiles={upload} multiple={false} maxSide={2600} disabled={busy} libraryLabel="เลือกจากคลังรูป" webLink={false} className="justify-center" />
          {busy && <div className="text-sm text-slate-500">กำลังส่ง…</div>}
          {sent > 0 && !busy && <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-medium text-emerald-700"><Icon name="check" /> ส่งแล้ว {sent} รูป — ดูที่จอ PC ได้เลย</div>}
          {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</div>}
        </>
      )}
    </div>
  );
}
