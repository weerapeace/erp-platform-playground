"use client";

/**
 * ถ่ายจากมือถือ → รูปเด้งมาจอ PC (เจ้าของขอ 2026-12-01 · ป๊อปแกะจากรูป ข้อเสนอ 2)
 *   PC เปิดป๊อปนี้ → QR ลิงก์ /photo-relay/<รหัสสุ่ม> → มือถือสแกน ถ่าย แล้วกดส่ง → ป๊อปนี้เจอรูปภายใน ~2 วิ → onFiles
 *   รูปพักชั่วคราวใน R2 (app/api/photo-relay) แล้วลบทิ้งทันทีที่ PC ดึงไป
 *   ใช้ผ่าน usePhotoCapture (openPhoneRelay) — รูปที่ได้เข้าถาดตรวจรูปเดิม (ครอป/ดัดให้ตรงได้)
 */
import { useEffect, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { QrCode } from "@/components/qr-code";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";

const newToken = () => {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 32);
};

export function PhoneRelayModal({ open, onClose, onFiles, zIndex }: { open: boolean; onClose: () => void; onFiles: (files: File[]) => void; zIndex?: number }) {
  const [token, setToken] = useState("");
  const [got, setGot] = useState(0);
  const [err, setErr] = useState("");
  const seen = useRef(new Set<string>());
  const onFilesRef = useRef(onFiles); onFilesRef.current = onFiles;

  useEffect(() => {
    if (!open) return;
    const tk = newToken();
    setToken(tk); setGot(0); setErr(""); seen.current = new Set();
    let alive = true;
    const poll = async () => {
      try {
        const j = await apiFetch(`/api/photo-relay?token=${tk}`, { cache: "no-store" }).then((r) => r.json());
        if (!alive) return;
        for (const key of (j.keys ?? []) as string[]) {
          if (seen.current.has(key)) continue;
          seen.current.add(key);
          const blob = await apiFetch(`/api/r2-image?key=${encodeURIComponent(key)}`, { cache: "no-store" }).then((r) => (r.ok ? r.blob() : null));
          void apiFetch(`/api/photo-relay?token=${tk}&key=${encodeURIComponent(key)}`, { method: "DELETE" }).catch(() => {});
          if (!alive || !blob) continue;
          const name = key.split("/").pop() || "phone.jpg";
          setGot((n) => n + 1);
          onFilesRef.current([new File([blob], name, { type: blob.type || "image/jpeg" })]);
        }
        setErr("");
      } catch { if (alive) setErr(tr("เชื่อมต่อไม่ได้ชั่วคราว — กำลังลองใหม่", "Connection lost for a moment — trying again")); }
    };
    const t = setInterval(() => void poll(), 2000);
    return () => { alive = false; clearInterval(t); };
  }, [open]);

  const url = token && typeof window !== "undefined" ? `${window.location.origin}/photo-relay/${token}` : "";
  return (
    <ERPModal open={open} onClose={onClose} title={tr("ถ่ายจากมือถือ", "Use phone camera")} size="sm" zIndex={zIndex}
      description={tr("สแกน QR ด้วยกล้องมือถือ → ถ่ายรูป → กดส่ง รูปจะเด้งมาที่จอนี้เอง (มือถือต้องล็อกอินระบบไว้)", "Scan the QR with your phone → take photos → press send; they appear on this screen (the phone must be signed in)")}>
      <div className="flex flex-col items-center gap-3 py-2 text-center">
        {url ? <QrCode text={url} size={200} /> : <div className="h-[200px] w-[200px] animate-pulse rounded-lg bg-slate-100" />}
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
          {got > 0 ? tr(`ได้รับแล้ว ${got} รูป — ถ่ายต่อได้ หรือปิดหน้าต่างนี้`, `${got} photo(s) received — take more, or close this window`) : tr("รอรูปจากมือถือ…", "Waiting for photos from the phone…")}
        </div>
        {err && <div className="text-[12px] text-amber-700">{err}</div>}
        <div className="flex items-center gap-1 text-[11.5px] text-slate-400"><Icon name="lock" /> {tr("ลิงก์ใช้ได้เฉพาะตอนหน้าต่างนี้เปิดอยู่ · รูปพักชั่วคราวแล้วลบทันที", "The link works only while this window is open · photos are held briefly and then deleted")}</div>
      </div>
    </ERPModal>
  );
}
